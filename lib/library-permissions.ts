export type LibraryActor = { id: string; role: string } | null;
export function canReadLibrary(actor: LibraryActor): boolean { return actor !== null; }
export function canManageLibrary(actor: LibraryActor): boolean { return actor?.role === "ADMIN"; }
