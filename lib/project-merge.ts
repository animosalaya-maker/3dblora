/**
 * Three-way merge of engineering project models for concurrent editing.
 * base = the version this editor loaded, mine = local unsaved state, theirs = latest saved version.
 * Elements are matched by identity (part code, drawing shape id, parameter/dimension key) so that two
 * members editing different elements both keep their work. When both changed the same element
 * differently, the saved version (theirs) wins and the element is reported as a conflict.
 */
type Json = unknown;
type Keyed = Record<string, Json>;

export type MergeConflict = { kind: "part" | "shape" | "field" | "layer" | "constraint"; key: string };
export type MergeResult<T> = { model: T; conflicts: MergeConflict[]; changedByMe: number };

const same = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);

function mergeValue(key: string, base: Json, mine: Json, theirs: Json, conflicts: MergeConflict[], kind: MergeConflict["kind"]): Json {
  if (same(mine, theirs)) return theirs;
  if (same(base, mine)) return theirs;        // only they changed it
  if (same(base, theirs)) return mine;        // only I changed it
  conflicts.push({ kind, key });              // both changed it differently
  return theirs;
}

function mergeRecord(prefix: string, base: Keyed | undefined, mine: Keyed | undefined, theirs: Keyed | undefined, conflicts: MergeConflict[]): Keyed {
  const out: Keyed = {};
  const keys = new Set([...Object.keys(base ?? {}), ...Object.keys(mine ?? {}), ...Object.keys(theirs ?? {})]);
  for (const key of keys) {
    const value = mergeValue(prefix + key, base?.[key], mine?.[key], theirs?.[key], conflicts, "field");
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** Merges lists of elements identified by `idOf`, keeping theirs' order and appending my additions. */
function mergeList<T>(
  kind: MergeConflict["kind"],
  base: T[], mine: T[], theirs: T[],
  idOf: (item: T) => string,
  conflicts: MergeConflict[]
): { list: T[]; myAdditions: T[] } {
  const baseMap = new Map(base.map(item => [idOf(item), item]));
  const mineMap = new Map(mine.map(item => [idOf(item), item]));
  const theirMap = new Map(theirs.map(item => [idOf(item), item]));
  const list: T[] = [];
  for (const item of theirs) {
    const id = idOf(item);
    const had = baseMap.get(id), mineItem = mineMap.get(id);
    if (had !== undefined && mineItem === undefined) {
      // I deleted it; keep my deletion unless they changed it meanwhile.
      if (same(had, item)) continue;
      conflicts.push({ kind, key: id });
      list.push(item);
      continue;
    }
    if (had === undefined && mineItem !== undefined && !same(mineItem, item)) {
      // Both sides added an element with the same id: keep theirs, mine is re-added below with a new id.
      list.push(item);
      continue;
    }
    list.push(mineItem === undefined ? item : mergeValue(id, had, mineItem, item, conflicts, kind) as T);
  }
  const myAdditions: T[] = [];
  for (const item of mine) {
    const id = idOf(item);
    if (theirMap.has(id)) {
      if (!baseMap.has(id) && !same(theirMap.get(id), item)) myAdditions.push(item);
      continue;
    }
    if (baseMap.has(id)) {
      // They deleted it; keep the deletion unless I changed it meanwhile.
      if (!same(baseMap.get(id), item)) { conflicts.push({ kind, key: id }); }
      continue;
    }
    myAdditions.push(item);
  }
  return { list, myAdditions };
}

type Part = { code: string } & Keyed;
type Shape = { id: number } & Keyed;
type Constraint = { id: string } & Keyed;
type Drawing = { shapes?: Shape[]; layers?: string[]; layerStyles?: Keyed; constraints?: Constraint[] } & Keyed;
type EngineeringModel = {
  dimensions: Keyed; parameters?: Keyed; customParts?: Part[]; cadDrawing?: Drawing; notes?: string;
} & Keyed;

/** Code after the highest PREFIX-### in use (never reuses a number freed by a deletion). */
function freshCode(code: string, used: Set<string>): string {
  const prefix = (code.match(/^[A-Z0-9_]+/)?.[0] ?? "PART").slice(0, 15);
  let highest = 0;
  for (const value of used) {
    const match = value.match(/^([A-Z0-9_]+)-(\d+)$/);
    if (match && match[1] === prefix) highest = Math.max(highest, Number(match[2]));
  }
  for (let index = highest + 1; index < highest + 100000; index++) {
    const candidate = prefix + "-" + String(index).padStart(3, "0");
    if (!used.has(candidate)) return candidate;
  }
  return code;
}

export function mergeEngineeringModels<T extends EngineeringModel>(base: T, mine: T, theirs: T): MergeResult<T> {
  const conflicts: MergeConflict[] = [];
  const changedByMe = !same(base, mine);

  // Top-level scalar fields (kind, units, notes, electronicsDesign...) merge as whole values.
  const merged: Keyed = {};
  const special = new Set(["dimensions", "parameters", "customParts", "cadDrawing"]);
  for (const key of new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)])) {
    if (special.has(key)) continue;
    const value = mergeValue(key, base[key], mine[key], theirs[key], conflicts, "field");
    if (value !== undefined) merged[key] = value;
  }
  merged.dimensions = mergeRecord("dimensions.", base.dimensions, mine.dimensions, theirs.dimensions, conflicts);
  merged.parameters = mergeRecord("parameters.", base.parameters, mine.parameters, theirs.parameters, conflicts);

  // Parts by code; my new parts whose code was taken meanwhile get a fresh code.
  const parts = mergeList("part", base.customParts ?? [], mine.customParts ?? [], theirs.customParts ?? [], part => part.code, conflicts);
  const usedCodes = new Set(parts.list.map(part => part.code));
  for (const part of parts.myAdditions) {
    const code = usedCodes.has(part.code) ? freshCode(part.code, usedCodes) : part.code;
    usedCodes.add(code);
    parts.list.push({ ...part, code });
  }
  merged.customParts = parts.list.slice(0, 100);

  // Drawing shapes by id; my new shapes are renumbered after the highest id in use.
  const baseDrawing = base.cadDrawing ?? {}, mineDrawing = mine.cadDrawing ?? {}, theirDrawing = theirs.cadDrawing ?? {};
  const shapes = mergeList("shape", baseDrawing.shapes ?? [], mineDrawing.shapes ?? [], theirDrawing.shapes ?? [], shape => String(shape.id), conflicts);
  let nextId = Math.max(0, ...shapes.list.map(shape => shape.id), ...shapes.myAdditions.map(shape => shape.id)) + 1;
  const takenIds = new Set(shapes.list.map(shape => shape.id));
  const renumbered = new Map<number, number>();
  for (const shape of shapes.myAdditions) {
    const id = takenIds.has(shape.id) ? nextId++ : shape.id;
    if (id !== shape.id) renumbered.set(shape.id, id);
    takenIds.add(id);
    shapes.list.push({ ...shape, id });
  }
  // Constraints merge by id; mine follow any renumbered shapes, and ones whose shapes are gone are dropped.
  const constraintList = mergeList("constraint", baseDrawing.constraints ?? [], mineDrawing.constraints ?? [], theirDrawing.constraints ?? [], constraint => constraint.id, conflicts);
  const remap = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(remap);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, (k === "id" || k === "line" || k === "circle" || k === "rect") && typeof v === "number" && renumbered.has(v) ? renumbered.get(v) : k === "lines" ? (v as number[]).map(n => renumbered.get(n) ?? n) : remap(v)]));
    return value;
  };
  const constraints = [...constraintList.list, ...constraintList.myAdditions.map(constraint => ({ ...(remap(constraint) as Constraint), id: constraint.id }))]
    .filter(constraint => JSON.stringify(constraint).match(/"(?:id|line|circle|rect)":(\d+)/g)?.every(ref => takenIds.has(Number(ref.split(":")[1]))) ?? true);
  const layers = [...new Set([...(theirDrawing.layers ?? []), ...(mineDrawing.layers ?? []).filter(layer => !(baseDrawing.layers ?? []).includes(layer) || (theirDrawing.layers ?? []).includes(layer))])];
  for (const shape of shapes.list) if (typeof shape.layer === "string" && !layers.includes(shape.layer)) layers.push(shape.layer);
  const layerStyles = mergeRecord("layerStyles.", baseDrawing.layerStyles, mineDrawing.layerStyles, theirDrawing.layerStyles, conflicts);
  if (base.cadDrawing || mine.cadDrawing || theirs.cadDrawing) {
    merged.cadDrawing = { shapes: shapes.list, layers: layers.slice(0, 100), ...(Object.keys(layerStyles).length ? { layerStyles } : {}), ...(constraints.length ? { constraints: constraints.slice(0, 500) } : {}) };
  }
  return { model: merged as T, conflicts, changedByMe: changedByMe ? 1 : 0 };
}
