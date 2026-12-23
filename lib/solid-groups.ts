// Groups of parts for hiding/showing together: standard parts, bought parts, glass, and each material.
import type { Solid } from "./solid-model";

export type SolidGroup = { key: string; label: string; ids: string[] };

export function solidGroups(solids: Solid[]): SolidGroup[] {
  const groups: SolidGroup[] = [];
  const push = (key: string, label: string, ids: string[]) => { if (ids.length) groups.push({ key, label, ids }); };
  push("standard", "القطع القياسية (براغي، صواميل، رولمانات، حديد…)", solids.filter(s => s.standard).map(s => s.id));
  push("bought", "القطع الجاهزة للشراء", solids.filter(s => /\(جاهز\)$/.test(s.name) || s.features.every(f => f.op === "library" || f.op === "import" || !("mode" in f))).map(s => s.id));
  push("glass", "البلور", solids.filter(s => s.material === "زجاج").map(s => s.id));
  const byMaterial = new Map<string, string[]>();
  for (const s of solids) if (s.material) byMaterial.set(s.material, [...(byMaterial.get(s.material) ?? []), s.id]);
  for (const [material, ids] of byMaterial) push("m:" + material, "كل: " + material, ids);
  return groups;
}

/** Applies hide / show / isolate to a list of solids. */
export function setVisibility(solids: Solid[], action: { hide?: string[]; show?: string[]; isolate?: string[]; showAll?: boolean }): Solid[] {
  const keep = action.isolate ? new Set(action.isolate) : null;
  return solids.map(s => {
    let hidden = s.hidden ?? false;
    if (action.showAll) hidden = false;
    if (keep) hidden = !keep.has(s.id);
    if (action.hide?.includes(s.id)) hidden = true;
    if (action.show?.includes(s.id)) hidden = false;
    return hidden === (s.hidden ?? false) ? s : { ...s, hidden };
  });
}
