/**
 * Optimistic concurrency for project saves.
 *
 * A client sends the version number it last loaded or saved (`baseVersion`, 0 when the project
 * had no saved versions). If another tab, device or person saved a newer version in between,
 * the save is rejected instead of silently overwriting their work.
 * Clients that omit `baseVersion` keep the previous behaviour (no check).
 */
export function isStaleProjectSave(baseVersion: number | undefined, latestVersion: number | null | undefined): boolean {
  if (baseVersion === undefined) return false;
  return (latestVersion ?? 0) !== baseVersion;
}

export function projectSaveConflictMessage(latestVersion: number): string {
  return "حُفظ هذا المشروع من مكان آخر (النسخة " + latestVersion + "). " +
    "لم يُحفظ تعديلك حتى لا يضيع تعديل غيرك. حمّل أحدث نسخة ثم أعد تعديلك.";
}
