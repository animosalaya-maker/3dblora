// Physically based look for each material, so parts render like the real thing (metal shine, rubber, glass…).
/** Surface detail drawn on top (bump and roughness), so leather, fabric, brushed metal and wood read as themselves. */
export type SurfaceTexture = "leather" | "fabric" | "brushed" | "wood" | "cast" | "rubber" | "foam";
export type Appearance = { color: string; metalness: number; roughness: number; clearcoat?: number; transmission?: number; opacity?: number; texture?: SurfaceTexture };

export const MATERIAL_APPEARANCE: Record<string, Appearance> = {
  "فولاذ": { color: "#8a9099", metalness: 1, roughness: 0.38, texture: "brushed" },
  "فولاذ عدة": { color: "#7d8188", metalness: 1, roughness: 0.3, texture: "brushed" },
  "ستانلس": { color: "#c4c9cf", metalness: 1, roughness: 0.22, texture: "brushed" },
  "كروم": { color: "#e6e9ec", metalness: 1, roughness: 0.06 },
  "حديد صب": { color: "#4a4d52", metalness: 0.85, roughness: 0.7, texture: "cast" },
  "ألمنيوم": { color: "#c8ccd2", metalness: 1, roughness: 0.45, texture: "brushed" },
  "نحاس": { color: "#c47a4b", metalness: 1, roughness: 0.3 },
  "نحاس أصفر": { color: "#d6b25c", metalness: 1, roughness: 0.28 },
  "بلاستيك ABS": { color: "#2b2b2b", metalness: 0, roughness: 0.45, clearcoat: 0.3 },
  "نايلون": { color: "#e8e4da", metalness: 0, roughness: 0.6 },
  "PLA": { color: "#e8e8e8", metalness: 0, roughness: 0.5 },
  "مطاط": { color: "#1c1c1c", metalness: 0, roughness: 0.92, texture: "rubber" },
  "خشب": { color: "#8b5a2b", metalness: 0, roughness: 0.75, texture: "wood" },
  "جلد صناعي": { color: "#1d1f24", metalness: 0, roughness: 0.55, clearcoat: 0.15, texture: "leather" },
  "قماش": { color: "#3a3d44", metalness: 0, roughness: 0.95, texture: "fabric" },
  "إسفنج": { color: "#e8e1c8", metalness: 0, roughness: 0.98, texture: "foam" },
  "بلاستيك PU": { color: "#2a2c30", metalness: 0, roughness: 0.7, texture: "rubber" },
  "عازل حراري": { color: "#e8e1c8", metalness: 0, roughness: 0.95, texture: "fabric" },
  "MDF": { color: "#b89a74", metalness: 0, roughness: 0.85 },
  "زجاج": { color: "#cfe6f2", metalness: 0, roughness: 0.04, transmission: 0.9, opacity: 0.35 },
  "خرسانة": { color: "#9a9a96", metalness: 0, roughness: 0.95 }
};

const DEFAULT: Appearance = { color: "#9fb3c8", metalness: 0.2, roughness: 0.5 };

/**
 * Look of a part. Its own colour on a metal reads as paint (glossy, clear-coated) rather than as coloured chrome;
 * on other materials the colour simply replaces the base colour.
 */
export function appearanceOf(material: string | undefined, color: string | undefined): Appearance {
  const base = (material && MATERIAL_APPEARANCE[material]) || DEFAULT;
  if (!color || color.toLowerCase() === base.color.toLowerCase()) return base;
  // a grey or near-grey colour on a metal is just that metal's tint; a real colour is paint
  if (base.metalness > 0.5) return saturation(color) < 0.18 ? { ...base, color } : { color, metalness: 0.35, roughness: 0.28, clearcoat: 1 };
  return { ...base, color };
}

function saturation(hex: string): number {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}
