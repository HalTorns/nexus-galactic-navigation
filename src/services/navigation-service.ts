import {
  applyCommand,
  isId,
  MODULE_ID,
  parseCommand,
  travelDue,
  ValidationError,
  type Command,
  type Context
} from "../domain";
import type { StateStore } from "../foundry/store";
import { travelMs } from "../ui/module-settings";
import { N_, tr } from "../i18n";

const CHANNEL = `module.${MODULE_ID}`;
const TIMEOUT_MS = 10_000;
const TICK_MS = 100;
const DEDUP_MAX = 500;

export interface Reply {
  requestId: string;
  ok: boolean;
  error?: string;
}

type Rec = Record<string, unknown>;
const isRecord = (value: unknown): value is Rec =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isActiveGM = (): boolean => game.users?.activeGM?.isSelf === true;
export const serverNow = (): number => game.time?.serverTime ?? Date.now();

function randomUnit(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] / 2 ** 32;
}

/**
 * Autorité unique : le MJ actif désigné par Foundry. Les autres clients envoient des intentions
 * par le socket du module ; l'expéditeur est attesté par le serveur (mesuré en P0, Ship Command).
 */
export class NavigationService {
  #queue: Promise<unknown> = Promise.resolve();
  readonly #seen: string[] = [];
  readonly #pending = new Map<string, { authorityId: string; finish: (reply: Reply) => void }>();
  #timer: ReturnType<typeof setInterval> | null = null;
  #finalizing: string | null = null;

  constructor(readonly store: StateStore) {}

  start(): void {
    game.socket?.on(CHANNEL, this.#receive);
    this.#timer ??= setInterval(this.#tick, TICK_MS);
  }

  stop(): void {
    game.socket?.off(CHANNEL, this.#receive);
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = null;
  }

  /** Exécute une commande via l'autorité. Ne lève jamais : renvoie une réponse. */
  execute(command: Command): Promise<Reply> {
    const requestId = foundry.utils.randomID();
    const failure = (error: string): Reply => ({ requestId, ok: false, error });
    const authority = game.users?.activeGM;
    if (!authority) return Promise.resolve(failure(N_("Aucun MJ connecté : action impossible.")));
    if (authority.isSelf) return this.#enqueue(command, game.user!.id, requestId);
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(failure(N_("Le MJ ne répond pas."))), TIMEOUT_MS);
      const finish = (reply: Reply) => {
        clearTimeout(timer);
        this.#pending.delete(requestId);
        resolve(reply);
      };
      this.#pending.set(requestId, { authorityId: authority.id!, finish });
      try {
        game.socket?.emit(
          CHANNEL,
          { type: "command", requestId, command },
          { recipients: [authority.id!] }
        );
      } catch {
        finish(failure(N_("Envoi impossible.")));
      }
    });
  }

  readonly #receive = (...args: unknown[]): void => {
    const raw = args[0];
    const senderId = args.at(-1);
    if (!isRecord(raw) || typeof senderId !== "string") return;
    if (raw.type === "reply" && typeof raw.requestId === "string") {
      const pending = this.#pending.get(raw.requestId);
      if (!pending || senderId !== pending.authorityId) return;
      pending.finish({
        requestId: raw.requestId,
        ok: raw.ok === true,
        error: typeof raw.error === "string" ? raw.error : undefined
      });
      return;
    }
    if (raw.type === "notice" && typeof raw.message === "string") {
      if (senderId === game.users?.activeGM?.id) ui.notifications?.info(tr(raw.message));
      return;
    }
    // requestId borné (isId) : il est conservé dans la mémoire de dédoublonnage de l'autorité.
    if (raw.type !== "command" || !isId(raw.requestId) || !isActiveGM()) return;
    const requestId = raw.requestId;
    void this.#enqueue(raw.command, senderId, requestId).then((reply) =>
      game.socket?.emit(CHANNEL, { type: "reply", ...reply }, { recipients: [senderId] })
    );
  };

  #enqueue(raw: unknown, senderId: string, requestId: string): Promise<Reply> {
    const result = this.#queue.then(() => this.#handle(raw, senderId, requestId));
    this.#queue = result.catch(() => undefined);
    return result.catch((error: unknown) => ({
      requestId,
      ok: false,
      error: error instanceof Error ? error.message : N_("Écriture impossible.")
    }));
  }

  async #handle(raw: unknown, senderId: string, requestId: string): Promise<Reply> {
    const reply = (error?: string): Reply => ({ requestId, ok: !error, error });
    if (!isActiveGM()) return reply(N_("Le MJ actif a changé : réessayez."));
    const sender = game.users?.get(senderId);
    if (!sender?.active) return reply(N_("Émetteur inconnu."));
    const key = `${senderId}:${requestId}`;
    if (this.#seen.includes(key)) return reply(N_("Requête déjà traitée."));
    this.#seen.push(key);
    if (this.#seen.length > DEDUP_MAX) this.#seen.shift();
    let command: Command;
    try {
      command = parseCommand(raw);
    } catch (error) {
      return reply(
        error instanceof ValidationError
          ? `${N_("Requête invalide")} (${error.message}).`
          : N_("Requête invalide.")
      );
    }
    if (command.action === "finalize" && senderId !== game.user?.id)
      return reply(N_("Action réservée à l'autorité."));
    const ctx: Context = {
      userId: senderId,
      isGM: sender.isGM,
      now: serverNow(),
      random: randomUnit,
      newId: () => foundry.utils.randomID(),
      travelMs: travelMs()
    };
    const result = applyCommand(this.store.state, command, ctx);
    if (!result.ok) return reply(result.error);
    await this.store.write(result.state);
    if (result.event?.kind === "refused")
      this.#notify(result.event.requesterId, N_("Le MJ a refusé la demande de voyage."));
    return reply();
  }

  #notify(userId: string, message: string): void {
    if (userId === game.user?.id) ui.notifications?.info(tr(message));
    else game.socket?.emit(CHANNEL, { type: "notice", message }, { recipients: [userId] });
  }

  /** L'autorité seule finalise un voyage, à l'heure prévue (y compris après une reprise). */
  readonly #tick = (): void => {
    const travel = this.store.state.travel;
    if (!travel || !isActiveGM() || !travelDue(travel, serverNow())) return;
    if (this.#finalizing === travel.id) return;
    this.#finalizing = travel.id;
    void this.#enqueue(
      { action: "finalize", travelId: travel.id },
      game.user!.id,
      foundry.utils.randomID()
    ).then((reply) => {
      if (!reply.ok) console.warn(`${MODULE_ID} | Finalisation`, reply.error);
      if (!reply.ok && this.store.state.travel?.id === travel.id) this.#finalizing = null;
    });
  };
}
