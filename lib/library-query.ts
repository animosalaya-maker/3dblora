import { Prisma } from "@prisma/client";
import type { LibraryFilters } from "./library";
export function buildLibraryWhere(filters: LibraryFilters): Prisma.LibraryItemWhereInput {
  const q = filters.q?.trim();
  return {
    active: true,
    ...(q ? { OR: [
      { name: { contains: q, mode: "insensitive" } },
      { code: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } }
    ] } : {}),
    ...(filters.specialty ? { specialty: { is: { code: filters.specialty } } } : {}),
    ...(filters.type ? { type: { is: { code: filters.type } } } : {}),
    ...(filters.material ? { material: { is: { code: filters.material } } } : {}),
    ...(filters.standard ? { standard: { is: { code: filters.standard } } } : {}),
    ...(filters.source ? { source: { is: { code: filters.source } } } : {}),
    ...(filters.size !== undefined ? { measurements: { some: { value: new Prisma.Decimal(filters.size) } } } : {})
  };
}
