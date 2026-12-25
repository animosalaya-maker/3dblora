// The site has two areas: general design (mechanics, electronics, machines, engines) and architecture with
// furniture. A project's area is worked out from what it already holds, so old projects need no change.

export type ProjectArea = "general" | "architecture";
export const AREA_LABELS: Record<ProjectArea, string> = { general: "تصميم عام", architecture: "عمارة وموبيليا" };
export const FURNITURE_CATEGORIES = ["wardrobe", "kitchen", "bedroom", "desk", "cabinet", "table", "chair", "bed", "shelf"];

type ModelHints = { area?: unknown; solids?: Array<{ joinery?: unknown }>; cadDrawing?: { layers?: unknown } };

export function projectArea(category: string, model: unknown): ProjectArea {
  if (FURNITURE_CATEGORIES.includes(category)) return "architecture";
  const m = (model && typeof model === "object" ? model : {}) as ModelHints;
  if (m.area === "architecture" || m.area === "general") return m.area;
  // doors, windows and shopfronts, and building plans (wall, door, room layers or building services)
  if (Array.isArray(m.solids) && m.solids.some(s => s && s.joinery)) return "architecture";
  const layers = Array.isArray(m.cadDrawing?.layers) ? (m.cadDrawing!.layers as unknown[]) : [];
  if (layers.some(l => typeof l === "string" && /^(A-(WALL|DOOR|WIND|ROOM|STRS|COLS)|M-)/.test(l))) return "architecture";
  return "general";
}
