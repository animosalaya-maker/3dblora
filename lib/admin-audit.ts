import type { Prisma } from "@prisma/client";

/** Build a bounded, case-insensitive audit-event search across event and actor fields. */
export function buildAdminAuditWhere(query: string): Prisma.AuditEventWhereInput {
  const term = query.trim();
  if (!term) return {};
  return {
    OR: [
      { action: { contains: term, mode: "insensitive" } },
      { targetType: { contains: term, mode: "insensitive" } },
      { targetId: { contains: term, mode: "insensitive" } },
      { actor: { is: { email: { contains: term, mode: "insensitive" } } } }
    ]
  };
}
