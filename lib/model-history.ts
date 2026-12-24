// Undo/redo steps as small reversible patches between two versions of a design model.
// Lists whose items carry an `id` are compared item by item, so undoing your step only touches what you changed
// and keeps other people's edits made in the meantime.

export type PathKey = string | number | { id: string | number };
export type HistoryOp =
  | { path: PathKey[]; before?: unknown; after?: unknown; index?: number }
  | { path: PathKey[]; order: { before: (string | number)[]; after: (string | number)[] } };
export type HistoryPatch = HistoryOp[];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const idOf = (v: unknown) => isObj(v) && (typeof v.id === "string" || typeof v.id === "number") ? v.id : undefined;
const keyed = (a: unknown[]) => {
  const ids = a.map(idOf);
  return ids.every(id => id !== undefined) && new Set(ids).size === ids.length ? ids as (string | number)[] : null;
};

export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
    return ka.length === kb.length && ka.every(k => sameValue(a[k], b[k]));
  }
  return false;
}

function walk(a: unknown, b: unknown, path: PathKey[], ops: HistoryOp[]) {
  if (sameValue(a, b)) return;
  if (isObj(a) && isObj(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], [...path, k], ops);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && (a.length || b.length)) {
    const ia = keyed(a), ib = keyed(b);
    if (ia && ib) {
      const inB = new Set(ib), posA = new Map(ia.map((id, i) => [id, i]));
      a.forEach((item, i) => { if (!inB.has(ia[i])) ops.push({ path: [...path, { id: ia[i] }], before: item, index: i }); });
      b.forEach((item, i) => {
        const at = posA.get(ib[i]);
        if (at === undefined) ops.push({ path: [...path, { id: ib[i] }], after: item, index: i });
        else walk(a[at], item, [...path, { id: ib[i] }], ops);
      });
      const ka = ia.filter(id => inB.has(id)), kb = ib.filter(id => posA.has(id));
      if (ka.some((id, i) => id !== kb[i])) ops.push({ path, order: { before: ia, after: ib } });
      return;
    }
  }
  ops.push({ path, before: a, after: b });
}

/** The steps that turn `before` into `after`. */
export function diffModels(before: unknown, after: unknown): HistoryPatch {
  const ops: HistoryOp[] = [];
  walk(before, after, [], ops);
  return ops;
}

/** id → index of keyed arrays, so applying a patch of n steps to an array of n objects stays linear. */
const idIndex = new WeakMap<unknown[], Map<unknown, number>>();
function indexById(arr: unknown[], id: unknown): number {
  let map = idIndex.get(arr);
  if (!map) { map = new Map(); arr.forEach((v, i) => { const k = idOf(v); if (k !== undefined && !map!.has(k)) map!.set(k, i); }); idIndex.set(arr, map); }
  const at = map.get(id);
  if (at !== undefined && idOf(arr[at]) === id) return at;
  // stale cache (the array changed outside): rebuild once
  idIndex.delete(arr);
  return arr.findIndex(v => idOf(v) === id);
}

const clone = <T>(v: T): T => v === undefined ? v : JSON.parse(JSON.stringify(v));

function setAt(root: Obj, path: PathKey[], value: unknown, index?: number) {
  if (!path.length) return;
  let node: unknown = root;
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i];
    let next: unknown;
    if (typeof key === "object") next = Array.isArray(node) ? node[indexById(node, key.id)] : undefined;
    else next = (node as Obj)[key as string];
    if (next === undefined || next === null) {
      if (value === undefined || typeof key === "object") return; // the parent was removed since: nothing to change
      next = typeof path[i + 1] === "object" ? [] : {};
      (node as Obj)[key as string] = next;
    }
    node = next;
  }
  const last = path[path.length - 1];
  if (typeof last === "object") {
    if (!Array.isArray(node)) return;
    const at = indexById(node, last.id);
    if (value === undefined) { if (at >= 0) { node.splice(at, 1); idIndex.delete(node); } }
    else if (at >= 0) node[at] = clone(value);
    else { node.splice(Math.min(index ?? node.length, node.length), 0, clone(value)); idIndex.delete(node); }
  } else if (Array.isArray(node) && typeof last === "number") {
    node[last] = clone(value);
  } else if (isObj(node)) {
    if (value === undefined) delete node[last as string];
    else node[last as string] = clone(value);
  }
}

function getAt(root: unknown, path: PathKey[]): unknown {
  let node = root;
  for (const key of path) {
    if (node === undefined || node === null) return undefined;
    node = typeof key === "object" ? (Array.isArray(node) ? node[indexById(node, key.id)] : undefined) : (node as Obj)[key as string];
  }
  return node;
}

/** Applies a patch forwards (redo) or backwards (undo) to a copy of `model`. */
export function applyPatch<T>(model: T, patch: HistoryPatch, direction: "undo" | "redo"): T {
  const out = clone(model) as unknown as Obj;
  const ops = direction === "undo" ? [...patch].reverse() : patch;
  for (const op of ops) {
    if ("order" in op) {
      const list = getAt(out, op.path);
      if (!Array.isArray(list)) continue;
      const want = direction === "undo" ? op.order.before : op.order.after;
      const rank = new Map(want.map((id, i) => [id, i]));
      list.sort((x, y) => (rank.get(idOf(x)!) ?? Infinity) - (rank.get(idOf(y)!) ?? Infinity));
      continue;
    }
    const value = direction === "undo" ? op.before : op.after;
    if (!op.path.length) return clone(value) as T;
    setAt(out, op.path, value, op.index);
  }
  return out as unknown as T;
}

/** Whether undoing this step would also undo someone else's later change to the same thing. */
export function patchConflicts(current: unknown, patch: HistoryPatch): boolean {
  return patch.some(op => !("order" in op) && !sameValue(getAt(current, op.path), op.after));
}

const SECTION_LABELS: Record<string, string> = {
  dimensions: "تغيير الأبعاد", parameters: "تغيير المقاييس", customParts: "تعديل القطع", notes: "تعديل الملاحظات",
  cadDrawing: "تعديل الرسم 2D", electronicsDesign: "تعديل الإلكترونيات", kind: "تغيير نوع التصميم", productName: "تغيير الاسم"
};

/** A short Arabic description of a step, from what it changed and the names of the parts it touched. */
export function describePatch(patch: HistoryPatch, before: unknown, after: unknown): string {
  if (!patch.length) return "بدون تغيير";
  const name = (id: string | number) => {
    const find = (m: unknown) => (getAt(m, ["solids", { id }]) ?? getAt(m, ["customParts", { id }])) as Obj | undefined;
    const item = find(after) ?? find(before);
    return typeof item?.name === "string" ? item.name : String(id);
  };
  const touched = new Map<string, { id: string | number; kind: "add" | "remove" | "edit" }>();
  const other = new Set<string>();
  for (const op of patch) {
    const [root, item] = op.path;
    if ((root === "solids" || root === "customParts") && item && typeof item === "object") {
      const kind = "order" in op ? "edit" : op.path.length === 2 && op.before === undefined ? "add" : op.path.length === 2 && op.after === undefined ? "remove" : "edit";
      const key = root + ":" + item.id;
      if (!touched.has(key) || kind !== "edit") touched.set(key, { id: item.id, kind });
    } else other.add(typeof root === "string" ? root : "solids");
  }
  const parts = [...touched.values()];
  const texts: string[] = [];
  if (parts.length === 1) {
    const p = parts[0], n = "«" + name(p.id).slice(0, 60) + "»";
    texts.push(p.kind === "add" ? "إضافة " + n : p.kind === "remove" ? "حذف " + n : "تعديل " + n);
  } else if (parts.length > 1) {
    const adds = parts.filter(p => p.kind === "add").length, removes = parts.filter(p => p.kind === "remove").length;
    texts.push(adds === parts.length ? "إضافة " + adds + " قطع" : removes === parts.length ? "حذف " + removes + " قطع" : "تعديل " + parts.length + " قطع");
  }
  for (const key of other) texts.push(SECTION_LABELS[key] ?? (key === "solids" ? "ترتيب القطع" : "تعديل التصميم"));
  return texts.join(" + ").slice(0, 160);
}
