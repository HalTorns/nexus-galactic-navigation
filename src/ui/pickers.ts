import { isSafePath } from "../domain";
import { t } from "../i18n";

/** Sélecteur de fichiers natif Foundry, limité aux images. */
export function pickImage(current?: string | null): Promise<string | null> {
  return new Promise((resolve) => {
    const FP = foundry.applications.apps.FilePicker.implementation;
    const picker = new FP({
      type: "image",
      current: current ?? undefined,
      callback: (path: string) => resolve(isSafePath(path) ? path : null)
    } as never);
    void picker.render({ force: true });
  });
}

/** Dimensions naturelles d'une image (pour conserver son rapport largeur/hauteur). */
export function measureImage(path: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      img.naturalWidth && img.naturalHeight
        ? resolve({ width: img.naturalWidth, height: img.naturalHeight })
        : reject(new Error(t("Image vide.")));
    img.onerror = () => reject(new Error(t("Image illisible.")));
    img.src = path;
  });
}
