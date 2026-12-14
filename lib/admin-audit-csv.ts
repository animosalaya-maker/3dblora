export type AdminAuditCsvRow = {
  action: string;
  targetType: string | null;
  targetId: string | null;
  actorEmail: string | null;
  createdAt: string;
};

function csvCell(value: string): string {
  const safe = /^[\\s]*[=+\\-@]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

/** Export only the rows currently loaded in the admin audit view. */
export function buildAdminAuditCsv(rows: AdminAuditCsvRow[]): string {
  const header = ["Action", "Target type", "Target ID", "Actor email", "Created at"];
  const records = rows.map((row) => [
    row.action,
    row.targetType ?? "",
    row.targetId ?? "",
    row.actorEmail ?? "",
    row.createdAt
  ]);
  return [header, ...records].map((record) => record.map(csvCell).join(",")).join("\\r\\n") + "\\r\\n";
}
