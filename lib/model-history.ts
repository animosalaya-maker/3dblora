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

// Ids and positions of keyed arrays. Models are immutable between steps (the "after" of one step is the
// "before" of the next), so each array is indexed once and reused.
const keyedCache = new WeakMap<unknown[], { ids: (string | number)[]; pos: Map<string | number, number> } | null>();
function keyedIndex(a: unknown[]) {
  let entry = keyedCache.get(a);
  if (entry === undefined) {
    const ids = keyed(a);
    entry = ids ? { ids, pos: new Map(ids.map((id, i) => [id, i])) } : null;
    keyedCache.set(a, entry);
  }
  return entry;
}

function walk(a: unknown, b: unknown, path: PathKey[], ops: HistoryOp[]) {
  if (a === b) return;
  if (isObj(a) && isObj(b)) {
    for (const k in a) walk(a[k], b[k], [...path, k], ops);
    for (const k in b) if (!(k in a)) walk(undefined, b[k], [...path, k], ops);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length === b.length && a.every((v, i) => v === b[i])) return;
    if (a.length || b.length) {
      const ka = keyedIndex(a);
      // same items in the same order (the usual edit): compare them pairwise, without indexing the new list
      if (ka && a.length === b.length && ka.ids.every((id, i) => id === idOf(b[i]))) {
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) walk(a[i], b[i], [...path, { id: ka.ids[i] }], ops);
        return;
      }
      const kb = ka ? keyedIndex(b) : null;
      if (ka && kb) {
        a.forEach((item, i) => { if (!kb.pos.has(ka.ids[i])) ops.push({ path: [...path, { id: ka.ids[i] }], before: item, index: i }); });
        b.forEach((item, i) => {
          const at = ka.pos.get(kb.ids[i]);
          if (at === undefined) ops.push({ path: [...path, { id: kb.ids[i] }], after: item, index: i });
          else if (a[at] !== item) walk(a[at], item, [...path, { id: kb.ids[i] }], ops);
        });
        const inA = ka.ids.filter(id => kb.pos.has(id)), inB = kb.ids.filter(id => ka.pos.has(id));
        if (inA.some((id, i) => id !== inB[i])) ops.push({ path, order: { before: ka.ids, after: kb.ids } });
        return;
      }
    }
  }
  if (sameValue(a, b)) return;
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

/**
 * Copy-on-write: containers along a changed path are copied (once per patch), everything else is shared with
 * the input model, so undoing one change in a 100,000-object drawing does not copy the whole drawing.
 */
type Fresh = WeakSet<object>;
function own(container: unknown, fresh: Fresh): unknown {
  if (Array.isArray(container)) {
    if (fresh.has(container)) return container;
    const copy = container.slice();
    const index = idIndex.get(container);
    if (index) idIndex.set(copy, index);
    fresh.add(copy); return copy;
  }
  if (isObj(container)) {
    if (fresh.has(container)) return container;
    const copy = { ...container }; fresh.add(copy); return copy;
  }
  return container;
}

/** Walks to the parent of the path's last key, copying containers on the way. Returns null if it is gone. */
function parentFor(root: Obj, path: PathKey[], create: boolean, fresh: Fresh): unknown {
  let node: unknown = root;
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i];
    let at: string | number;
    if (typeof key === "object") {
      if (!Array.isArray(node)) return null;
      at = indexById(node, key.id);
      if (at < 0) return null;
    } else {
      if (!isObj(node) && !Array.isArray(node)) return null;
      at = key;
    }
    let next = (node as Obj)[at as string];
    if (next === undefined || next === null) {
      if (!create || typeof key === "object") return null; // the parent was removed since: nothing to change
      next = typeof path[i + 1] === "object" ? [] : {};
      fresh.add(next as object);
    } else next = own(next, fresh);
    (node as Obj)[at as string] = next;
    node = next;
  }
  return node;
}

function setAt(root: Obj, path: PathKey[], value: unknown, index: number | undefined, fresh: Fresh) {
  if (!path.length) return;
  const node = parentFor(root, path, value !== undefined, fresh);
  if (node === null) return;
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

/** Applies a patch forwards (redo) or backwards (undo); the input model is not changed. */
export function applyPatch<T>(model: T, patch: HistoryPatch, direction: "undo" | "redo"): T {
  const fresh: Fresh = new WeakSet();
  const out = (isObj(model) ? own(model, fresh) : clone(model)) as unknown as Obj;
  const ops = direction === "undo" ? [...patch].reverse() : patch;
  for (const op of ops) {
    if ("order" in op) {
      const parent = op.path.length ? parentFor(out, op.path, false, fresh) : null;
      const last = op.path[op.path.length - 1];
      if (!parent || last === undefined) continue;
      const key = typeof last === "object" ? (Array.isArray(parent) ? indexById(parent, last.id) : -1) : last;
      if (key === -1) continue;
      const list = (parent as Obj)[key as string];
      if (!Array.isArray(list)) continue;
      const sorted = own(list, fresh) as unknown[];
      (parent as Obj)[key as string] = sorted;
      const want = direction === "undo" ? op.order.before : op.order.after;
      const rank = new Map(want.map((id, i) => [id, i]));
      sorted.sort((x, y) => (rank.get(idOf(x)!) ?? Infinity) - (rank.get(idOf(y)!) ?? Infinity));
      idIndex.delete(sorted);
      continue;
    }
    const value = direction === "undo" ? op.before : op.after;
    if (!op.path.length) return clone(value) as T;
    setAt(out, op.path, value, op.index, fresh);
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
