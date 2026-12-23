// Doors, windows and shopfronts in aluminium and PVC, the way joinery programs work: a profile system with its
// deductions, a front split into columns and cells, then the cut list (lengths and mitres), cutting plan on stock
// bars, glass sizes, hardware, gaskets, steel reinforcement, weights, an elevation drawing and the 3D model.
// System values are typical figures from Turkish market catalogues for each family; a workshop can adjust them to
// its supplier's catalogue (deductions differ a few millimetres between brands).
import { z } from "zod";
import type { Solid, SolidFeature } from "./solid-model";

export type ProfileRole = "frame" | "mullion" | "sash" | "doorSash" | "threshold" | "bead" | "slideSash";
export type JoinerySystem = {
  id: string; label: string; material: "pvc" | "alu"; depth: number; bar: number;
  /** Visible face widths (mm). */
  face: Record<Exclude<ProfileRole, "bead">, number>;
  /** Sash overlap over the clear opening on each side, door bottom rail extra, glass deductions per side. */
  overlap: number; glassFromSash: number; glassFromDoor: number; doorBottomExtra: number; fixedGlassAdd: number; slideInterlock: number;
  /** End allowance on mullion / transom cuts (each end), mitre style of beads. */
  joint: number; beadMitre: boolean; reinforced: boolean; maxGlass: number;
  /** kg per metre of each profile. */
  kgPerM: Record<ProfileRole, number>;
  names: Record<ProfileRole, string>;
};

const PVC_NAMES: Record<ProfileRole, string> = { frame: "حلق (كاسا)", mullion: "قاطع ميدان (T)", sash: "درفة شباك", doorSash: "درفة باب", threshold: "عتبة ألمنيوم", bead: "سنتيرة بلور (çıta)", slideSash: "درفة سحاب" };
const ALU_NAMES: Record<ProfileRole, string> = { frame: "حلق (كاسا)", mullion: "قاطع ميدان (orta kayıt)", sash: "درفة شباك", doorSash: "درفة باب", threshold: "عتبة باب", bead: "سنتيرة بلور (çıta)", slideSash: "درفة سحاب" };

export const SYSTEMS: JoinerySystem[] = [
  {
    id: "pvc70", label: "PVC 70 مم — 5 حجرات مع تسليح فولاذ", material: "pvc", depth: 70, bar: 6500,
    face: { frame: 63, mullion: 82, sash: 77, doorSash: 116, threshold: 20, slideSash: 80 },
    overlap: 8, glassFromSash: 54, glassFromDoor: 92, doorBottomExtra: 0, fixedGlassAdd: 13, slideInterlock: 34, joint: 4, beadMitre: true, reinforced: true, maxGlass: 40,
    kgPerM: { frame: 1.25, mullion: 1.5, sash: 1.35, doorSash: 1.95, threshold: 0.65, bead: 0.22, slideSash: 1.4 }, names: PVC_NAMES
  },
  {
    id: "alu60", label: "ألمنيوم بعزل حراري 60 مم (شبابيك وأبواب)", material: "alu", depth: 60, bar: 6000,
    face: { frame: 52, mullion: 74, sash: 72, doorSash: 92, threshold: 20, slideSash: 70 },
    overlap: 7, glassFromSash: 48, glassFromDoor: 68, doorBottomExtra: 50, fixedGlassAdd: 12, slideInterlock: 30, joint: 0, beadMitre: false, reinforced: false, maxGlass: 32,
    kgPerM: { frame: 1.1, mullion: 1.35, sash: 1.25, doorSash: 1.6, threshold: 0.55, bead: 0.18, slideSash: 1.3 }, names: ALU_NAMES
  },
  {
    id: "alu45", label: "ألمنيوم بدون عزل 45 مم — واجهات دكاكين", material: "alu", depth: 45, bar: 6000,
    face: { frame: 45, mullion: 45, sash: 60, doorSash: 80, threshold: 15, slideSash: 60 },
    overlap: 6, glassFromSash: 40, glassFromDoor: 58, doorBottomExtra: 60, fixedGlassAdd: 10, slideInterlock: 26, joint: 0, beadMitre: false, reinforced: false, maxGlass: 24,
    kgPerM: { frame: 0.85, mullion: 0.95, sash: 0.9, doorSash: 1.35, threshold: 0.45, bead: 0.12, slideSash: 1 }, names: ALU_NAMES
  },
  {
    id: "aluslide", label: "سحاب ألمنيوم — سكتين", material: "alu", depth: 80, bar: 6000,
    face: { frame: 45, mullion: 60, sash: 60, doorSash: 80, threshold: 20, slideSash: 62 },
    overlap: 12, glassFromSash: 36, glassFromDoor: 58, doorBottomExtra: 50, fixedGlassAdd: 10, slideInterlock: 32, joint: 0, beadMitre: false, reinforced: false, maxGlass: 24,
    kgPerM: { frame: 1.3, mullion: 1.2, sash: 1, doorSash: 1.35, threshold: 0.5, bead: 0.12, slideSash: 1.05 }, names: ALU_NAMES
  }
];

/** Glass build-ups: label, total glass thickness for weight (mm), unit thickness. */
export const GLASSES: { id: string; label: string; glassMm: number; unit: number }[] = [
  { id: "dg24", label: "دبل 4+16+4", glassMm: 8, unit: 24 },
  { id: "dg24le", label: "دبل 4+16+4 Low-E (عازل حراري)", glassMm: 8, unit: 24 },
  { id: "dg20", label: "دبل 4+12+4", glassMm: 8, unit: 20 },
  { id: "t6", label: "سيكوريت 6 مم", glassMm: 6, unit: 6 },
  { id: "t8", label: "سيكوريت 8 مم", glassMm: 8, unit: 8 },
  { id: "l55", label: "لامينيت 5+5 (أمان)", glassMm: 10, unit: 10 },
  { id: "s4", label: "مفرد 4 مم", glassMm: 4, unit: 4 }
];

export const CELL_TYPES = { fixed: "ثابت", window: "شباك فتح جانبي", tilt: "شباك قلّاب وفتح", door: "باب درفة", door2: "باب درفتين", slide: "سحاب درفتين", panel: "حشوة مصمتة" } as const;
export type CellType = keyof typeof CELL_TYPES;

const mm = (min: number, max: number) => z.number().finite().min(min).max(max);
export const facadeSchema = z.object({
  system: z.string().max(20),
  width: mm(300, 20000),
  height: mm(300, 6000),
  glass: z.string().max(20),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  columns: z.array(z.object({
    w: mm(150, 10000),
    cells: z.array(z.object({ h: mm(150, 6000), type: z.enum(Object.keys(CELL_TYPES) as [CellType, ...CellType[]]), hinge: z.enum(["left", "right"]).optional() }).strict()).min(1).max(8)
  }).strict()).min(1).max(16),
  prices: z.object({ profilePerKg: mm(0, 1e6).optional(), profilePerM: mm(0, 1e6).optional(), glassPerM2: mm(0, 1e6).optional(), hardwareSet: mm(0, 1e6).optional() }).strict().optional()
}).strict();
export type Facade = z.infer<typeof facadeSchema>;

export const systemById = (id: string) => SYSTEMS.find(s => s.id === id) ?? SYSTEMS[0];
export const glassById = (id: string) => GLASSES.find(g => g.id === id) ?? GLASSES[0];

/** Makes column widths add up to the total width and cell heights to the total height (the last one absorbs the rest). */
export function normalizeFacade(f: Facade): Facade {
  const cols = f.columns.map(c => ({ ...c, cells: c.cells.map(x => ({ ...x })) }));
  const sumW = cols.reduce((s, c) => s + c.w, 0);
  cols[cols.length - 1].w = Math.max(150, cols[cols.length - 1].w + f.width - sumW);
  for (const c of cols) { const sumH = c.cells.reduce((s, x) => s + x.h, 0); c.cells[c.cells.length - 1].h = Math.max(150, c.cells[c.cells.length - 1].h + f.height - sumH); }
  return { ...f, columns: cols };
}

export const FACADE_PRESETS: { id: string; label: string; make: (w: number, h: number) => Pick<Facade, "columns"> }[] = [
  { id: "shop", label: "واجهة دكان: باب درفتين بالنص وثابت عالجنبين", make: (w, h) => { const door = Math.min(1800, w * 0.4), side = (w - door) / 2, top = Math.max(300, h - 2300); return { columns: [{ w: side, cells: [{ h: top, type: "fixed" }, { h: h - top, type: "fixed" }] }, { w: door, cells: [{ h: top, type: "fixed" }, { h: h - top, type: "door2" }] }, { w: side, cells: [{ h: top, type: "fixed" }, { h: h - top, type: "fixed" }] }] }; } },
  { id: "shopdoor", label: "واجهة دكان: باب درفة وثابت", make: (w, h) => { const door = Math.min(1000, w * 0.4), top = Math.max(300, h - 2300); return { columns: [{ w: door, cells: [{ h: top, type: "fixed" }, { h: h - top, type: "door", hinge: "left" }] }, { w: w - door, cells: [{ h, type: "fixed" }] }] }; } },
  { id: "win2", label: "شباك درفتين (وحدة قلّاب)", make: (w, h) => ({ columns: [{ w: w / 2, cells: [{ h, type: "window", hinge: "left" }] }, { w: w / 2, cells: [{ h, type: "tilt", hinge: "right" }] }] }) },
  { id: "win3", label: "شباك 3 أقسام: ثابت بالنص", make: (w, h) => ({ columns: [{ w: w / 3, cells: [{ h, type: "tilt", hinge: "left" }] }, { w: w / 3, cells: [{ h, type: "fixed" }] }, { w: w / 3, cells: [{ h, type: "tilt", hinge: "right" }] }] }) },
  { id: "door", label: "باب مفرد بنص حشوة", make: (w, h) => ({ columns: [{ w, cells: [{ h, type: "door", hinge: "left" }] }] }) },
  { id: "slide", label: "سحاب درفتين", make: (w, h) => ({ columns: [{ w, cells: [{ h, type: "slide" }] }] }) }
];

export function defaultFacade(preset = "shop", width = 3000, height = 2800, system = "alu45"): Facade {
  const p = FACADE_PRESETS.find(x => x.id === preset) ?? FACADE_PRESETS[0];
  return normalizeFacade({ system, width, height, glass: system === "alu45" ? "t8" : "dg24", color: "#2f3338", ...p.make(width, height) });
}

// ---------------------------------------------------------------- calculation
export type Piece = { role: ProfileRole; profile: string; length: number; angles: string; qty: number; where: string };
export type GlassPane = { w: number; h: number; qty: number; where: string; panel?: boolean };
export type Opening = { col: number; cell: number; type: CellType; hinge?: "left" | "right"; x0: number; x1: number; z0: number; z1: number; sash?: { w: number; h: number } };
export type FacadeResult = {
  system: JoinerySystem; pieces: Piece[]; glass: GlassPane[]; hardware: { item: string; qty: number }[]; gaskets: { item: string; m: number }[];
  steel?: { length: number; qty: number }[]; openings: Opening[]; weights: { profiles: number; glass: number; total: number }; warnings: string[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Everything the workshop needs for one front. */
export function computeFacade(input: Facade): FacadeResult {
  const f = normalizeFacade(input), S = systemById(f.system), G = glassById(f.glass), F = S.face;
  const pieces: Piece[] = [], glass: GlassPane[] = [], warnings: string[] = [], openings: Opening[] = [];
  const hw = new Map<string, number>(), add = (item: string, qty: number) => hw.set(item, (hw.get(item) ?? 0) + qty);
  const piece = (role: ProfileRole, length: number, angles: string, qty: number, where: string) => pieces.push({ role, profile: S.names[role], length: r1(length), angles, qty, where });
  let glazingM = 0, sashGasketM = 0;
  if (G.unit > S.maxGlass) warnings.push(`البلور ${G.label} (${G.unit} مم) أسمك من أقصى بلور للنظام (${S.maxGlass} مم).`);

  const colX: number[] = []; let x = 0; for (const c of f.columns) { colX.push(x); x += c.w; }
  const doorCol = f.columns.map(c => ["door", "door2"].includes(c.cells[c.cells.length - 1].type));

  // outer frame: top and sides mitred; bottom split where doors reach the floor
  piece("frame", f.width, "45°/45°", 1, "الحلق — فوق");
  piece("frame", f.height, "45°/45°", 2, "الحلق — الجانبين");
  let run: number[] = [];
  const flush = () => { if (!run.length) return; const a = run[0], b = run[run.length - 1]; const len = colX[b] + f.columns[b].w - colX[a]; piece("frame", len, (a === 0 ? "45°" : "90°") + "/" + (b === f.columns.length - 1 ? "45°" : "90°"), 1, "الحلق — تحت"); run = []; };
  f.columns.forEach((c, i) => { if (doorCol[i]) { flush(); const left = i === 0 ? F.frame : F.mullion / 2, right = i === f.columns.length - 1 ? F.frame : F.mullion / 2; piece("threshold", c.w - left - right, "90°/90°", 1, `عتبة الباب — عمود ${i + 1}`); } else run.push(i); });
  flush();
  // mullions between columns (down to the floor next to a door)
  for (let i = 1; i < f.columns.length; i++) {
    const toFloor = doorCol[i - 1] || doorCol[i];
    piece("mullion", f.height - (toFloor ? F.frame : 2 * F.frame) + 2 * S.joint, "90°/90°", 1, `قاطع عمودي بين ${i} و ${i + 1}`);
  }
  f.columns.forEach((c, ci) => {
    const left = colX[ci] + (ci === 0 ? F.frame : F.mullion / 2), right = colX[ci] + c.w - (ci === f.columns.length - 1 ? F.frame : F.mullion / 2), clearW = right - left;
    let top = f.height;
    c.cells.forEach((cell, k) => {
      const bottom = top - cell.h, last = k === c.cells.length - 1, door = cell.type === "door" || cell.type === "door2";
      if (!last) piece("mullion", clearW + 2 * S.joint, "90°/90°", 1, `قاطع أفقي — عمود ${ci + 1}`);
      const z1 = top - (k === 0 ? F.frame : F.mullion / 2), z0 = bottom + (last ? (door ? F.threshold : F.frame) : F.mullion / 2), clearH = z1 - z0;
      if (door && !last) warnings.push(`الباب بعمود ${ci + 1} لازم يكون بآخر خانة تحت.`);
      const where = `عمود ${ci + 1} / خانة ${k + 1}`;
      const op: Opening = { col: ci, cell: k, type: cell.type, hinge: cell.hinge, x0: left, x1: right, z0, z1 };
      const pane = (w: number, h: number, qty: number, panel = false) => { glass.push({ w: r1(w), h: r1(h), qty, where, panel }); glazingM += 2 * (w + h) / 1000 * qty * (S.material === "pvc" ? 1 : 2); const bead = (S.beadMitre ? "45°/45°" : "90°/90°"); piece("bead", w, bead, 2 * qty, where); piece("bead", h - (S.beadMitre ? 0 : 0), bead, 2 * qty, where); add("تكايات تركيب البلور (takoz)", 4 * qty); };
      if (cell.type === "fixed" || cell.type === "panel") pane(clearW + 2 * S.fixedGlassAdd, clearH + 2 * S.fixedGlassAdd, 1, cell.type === "panel");
      else if (cell.type === "window" || cell.type === "tilt") {
        const sw = clearW + 2 * S.overlap, sh = clearH + 2 * S.overlap;
        op.sash = { w: r1(sw), h: r1(sh) };
        piece("sash", sw, "45°/45°", 2, where); piece("sash", sh, "45°/45°", 2, where);
        pane(sw - 2 * S.glassFromSash, sh - 2 * S.glassFromSash, 1);
        sashGasketM += 2 * (sw + sh) / 1000;
        add(cell.type === "tilt" ? "طقم قلّاب وفتح (Tilt & Turn) + مقبض" : "طقم مفصلات وإسبانيولت + مقبض", 1);
        if (S.material === "alu") add("زوايا تجميع (köşe takozu)", 4);
        if (sw > 1300 || sh > 2200) warnings.push(`درفة ${where} كبيرة (${r1(sw)}×${r1(sh)}) — راجع أقصى مقاس بكتالوج النظام.`);
      } else if (door) {
        const leaves = cell.type === "door2" ? 2 : 1, sw = (clearW + 2 * S.overlap) / leaves + (leaves === 2 ? 4 : 0), sh = clearH + S.overlap;
        op.sash = { w: r1(sw), h: r1(sh) };
        piece("doorSash", sh, "45°/45°", 2 * leaves, where); piece("doorSash", sw, "45°/45°", 2 * leaves, where);
        pane(sw - 2 * S.glassFromDoor, sh - 2 * S.glassFromDoor - S.doorBottomExtra, leaves);
        sashGasketM += 2 * (sw + sh) / 1000 * leaves;
        add("مفصلات باب", (sh > 2100 ? 4 : 3) * leaves); add("كالون باب مع سلندر (كيلون)", 1); add("طقم مسكة باب (داخل/خارج)", leaves); add("فرامل باب (door closer)", leaves);
        if (leaves === 2) add("سكّرة أرضية وعلوية للدرفة الثابتة (sürgü)", 2);
        if (S.material === "alu") add("زوايا تجميع (köşe takozu)", 4 * leaves);
        if (sw > 1200) warnings.push(`درفة الباب ${where} عرضها ${r1(sw)} — عادة الحد الأقصى 1100–1200 مم.`);
      } else if (cell.type === "slide") {
        const sw = (clearW + S.slideInterlock) / 2 + S.overlap, sh = clearH + 2 * S.overlap - 10;
        op.sash = { w: r1(sw), h: r1(sh) };
        piece("slideSash", sw, "90°/90°", 4, where); piece("slideSash", sh, "90°/90°", 4, where);
        pane(sw - 2 * S.glassFromSash, sh - 2 * S.glassFromSash, 2);
        sashGasketM += 4 * (sw + sh) / 1000;
        add("بكرات سحاب (2 لكل درفة)", 4); add("قفل سحاب مع مسكة", 1); add("فرشاة عزل سحاب (m)", Math.round(4 * (sw + sh) / 1000));
      }
      openings.push(op);
      top = bottom;
    });
  });
  // glass sanity
  for (const g of glass) if (g.w < 100 || g.h < 100) warnings.push(`بلور صغير كتير ${g.w}×${g.h} (${g.where}) — كبّر الخانة.`);
  // corners, connectors, fixing
  if (S.material === "alu") add("زوايا تجميع الحلق (köşe takozu)", 4);
  add("وصلات القواطع (T-bağlantı)", pieces.filter(p => p.role === "mullion").reduce((s, p) => s + p.qty * 2, 0));
  add("براغي تثبيت بالحيط (dübel) 10×100", Math.ceil(2 * (f.width + f.height) / 600));
  add("مانع تسرب سيليكون (أنبوب)", Math.ceil(2 * (f.width + f.height) / 6000));
  const steel = S.reinforced ? pieces.filter(p => ["frame", "sash", "mullion", "doorSash"].includes(p.role)).map(p => ({ length: r1(Math.max(100, p.length - 100)), qty: p.qty })) : undefined;
  const profilesKg = pieces.reduce((s, p) => s + S.kgPerM[p.role] * p.length / 1000 * p.qty, 0) + (steel ? steel.reduce((s, x) => s + 1.1 * x.length / 1000 * x.qty, 0) : 0);
  const glassKg = glass.filter(g => !g.panel).reduce((s, g) => s + g.w * g.h / 1e6 * g.qty * G.glassMm * 2.5, 0);
  return {
    system: S, pieces: mergePieces(pieces), glass, openings, warnings,
    hardware: [...hw].map(([item, qty]) => ({ item, qty })),
    gaskets: [{ item: "جوان بلور", m: r1(glazingM) }, { item: "جوان درفات (حول الدرفة)", m: r1(sashGasketM) }],
    steel, weights: { profiles: r1(profilesKg), glass: r1(glassKg), total: r1(profilesKg + glassKg) }
  };
}

function mergePieces(list: Piece[]): Piece[] {
  const out = new Map<string, Piece>();
  for (const p of list) { const key = [p.role, p.length, p.angles].join("|"); const prev = out.get(key); if (prev) { prev.qty += p.qty; if (!prev.where.includes(p.where)) prev.where += " · " + p.where; } else out.set(key, { ...p }); }
  return [...out.values()].sort((a, b) => a.role.localeCompare(b.role) || b.length - a.length);
}

// ---------------------------------------------------------------- cutting plan
export type Bar = { profile: string; cuts: number[]; waste: number };
/** First-fit decreasing on stock bars, with saw kerf and trimmed ends. */
export function cuttingPlan(pieces: Piece[], barLength: number, kerf = 4, trim = 10): { bars: Bar[]; byProfile: { profile: string; bars: number; used: number; waste: number }[] } {
  const bars: Bar[] = [];
  const usable = barLength - 2 * trim;
  const groups = new Map<string, number[]>();
  for (const p of pieces) for (let i = 0; i < p.qty; i++) groups.set(p.profile, [...(groups.get(p.profile) ?? []), p.length]);
  const byProfile: { profile: string; bars: number; used: number; waste: number }[] = [];
  for (const [profile, lengths] of groups) {
    const mine: Bar[] = [];
    for (const len of lengths.sort((a, b) => b - a)) {
      if (len > usable) { mine.push({ profile, cuts: [len], waste: 0 }); continue; } // needs a joint or a longer bar
      const bar = mine.find(b => b.cuts.reduce((s, c) => s + c + kerf, 0) + len <= usable);
      if (bar) bar.cuts.push(len); else mine.push({ profile, cuts: [len], waste: 0 });
    }
    for (const b of mine) b.waste = r1(Math.max(0, barLength - b.cuts.reduce((s, c) => s + c + kerf, 0)));
    const used = lengths.reduce((s, l) => s + l, 0);
    byProfile.push({ profile, bars: mine.length, used: r1(used / 1000), waste: r1(100 * (1 - used / (mine.length * barLength))) });
    bars.push(...mine);
  }
  return { bars, byProfile };
}

// ---------------------------------------------------------------- elevation drawing
/** Front view seen from outside, with opening symbols and dimension chains, as an SVG string. */
export function elevationSvg(input: Facade): string {
  const f = normalizeFacade(input), res = computeFacade(f), S = res.system, W = f.width, H = f.height, fs = Math.round(Math.max(28, Math.max(W, H) / 40)), pad = fs * 4;
  const sx = (v: number) => pad + v, sy = (v: number) => pad + H - v;
  const parts: string[] = [];
  const rect = (x0: number, z0: number, x1: number, z1: number, cls: string) => parts.push(`<rect class="${cls}" x="${sx(x0)}" y="${sy(z1)}" width="${x1 - x0}" height="${z1 - z0}"/>`);
  rect(0, 0, W, H, "frame");
  for (const o of res.openings) {
    const g = o.type === "panel" ? "panel" : "glass";
    rect(o.x0, o.z0, o.x1, o.z1, g);
    const cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
    const line = (a: [number, number], b: [number, number], c: [number, number]) => parts.push(`<polyline class="open" points="${sx(a[0])},${sy(a[1])} ${sx(b[0])},${sy(b[1])} ${sx(c[0])},${sy(c[1])}"/>`);
    if (o.type === "window" || o.type === "tilt" || o.type === "door") {
      // apex on the handle side, lines to the hinge corners (opening symbol as on workshop drawings)
      const hingeX = o.hinge === "right" ? o.x1 : o.x0, handleX = o.hinge === "right" ? o.x0 : o.x1;
      line([hingeX, o.z1], [handleX, cz], [hingeX, o.z0]);
      if (o.type === "tilt") line([o.x0, o.z1], [cx, o.z0], [o.x1, o.z1]);
    }
    if (o.type === "door2") { line([o.x0, o.z1], [cx, cz], [o.x0, o.z0]); line([o.x1, o.z1], [cx, cz], [o.x1, o.z0]); parts.push(`<line class="frameline" x1="${sx(cx)}" y1="${sy(o.z0)}" x2="${sx(cx)}" y2="${sy(o.z1)}"/>`); }
    if (o.type === "slide") { parts.push(`<line class="frameline" x1="${sx(cx)}" y1="${sy(o.z0)}" x2="${sx(cx)}" y2="${sy(o.z1)}"/>`, `<path class="open" d="M${sx(cx - 120)},${sy(cz)} h240 m-30,-20 l30,20 l-30,20"/>`); }
    parts.push(`<text class="cell" x="${sx(cx)}" y="${sy(cz) + (o.type === "fixed" ? 0 : fs * 1.3)}">${CELL_TYPES[o.type]}${o.sash ? ` ${o.sash.w}×${o.sash.h}` : ""}</text>`);
  }
  // dimension chains: columns below, cells of the first column on the right, overall outside
  let x = 0;
  const dimH = (x0: number, x1: number, y: number, t: string) => parts.push(`<line class="dim" x1="${sx(x0)}" y1="${y}" x2="${sx(x1)}" y2="${y}"/><line class="dim" x1="${sx(x0)}" y1="${y - 14}" x2="${sx(x0)}" y2="${y + 14}"/><line class="dim" x1="${sx(x1)}" y1="${y - 14}" x2="${sx(x1)}" y2="${y + 14}"/><text class="dimt" x="${sx((x0 + x1) / 2)}" y="${y - 12}">${t}</text>`);
  const dimV = (z0: number, z1: number, xx: number, t: string) => parts.push(`<line class="dim" x1="${xx}" y1="${sy(z0)}" x2="${xx}" y2="${sy(z1)}"/><line class="dim" x1="${xx - 14}" y1="${sy(z0)}" x2="${xx + 14}" y2="${sy(z0)}"/><line class="dim" x1="${xx - 14}" y1="${sy(z1)}" x2="${xx + 14}" y2="${sy(z1)}"/><text class="dimt" transform="translate(${xx - 14},${sy((z0 + z1) / 2)}) rotate(-90)">${t}</text>`);
  for (const c of f.columns) { dimH(x, x + c.w, pad + H + fs * 1.6, String(r1(c.w))); x += c.w; }
  dimH(0, W, pad + H + fs * 3.2, String(W));
  let z = H; for (const cell of f.columns[f.columns.length - 1].cells) { dimV(z - cell.h, z, pad + W + fs * 1.6, String(r1(cell.h))); z -= cell.h; }
  dimV(0, H, pad + W + fs * 3.2, String(H));
  const title = `${S.label} · ${glassById(f.glass).label} · ${W}×${H} مم — منظر من الخارج`;
  return `<svg xmlns="http://www.w3.org/2000/svg" direction="ltr" viewBox="0 0 ${W + 2 * pad} ${H + 2 * pad + 60}" font-family="sans-serif"><style>text{unicode-bidi:plaintext}.frame{fill:${f.color};stroke:#111;stroke-width:3}.glass{fill:#cfe6f5;stroke:#111;stroke-width:3}.panel{fill:#9aa1aa;stroke:#111;stroke-width:3}.open{fill:none;stroke:#333;stroke-width:3;stroke-dasharray:24 12}.frameline{stroke:#111;stroke-width:6}.cell{font-size:${fs}px;text-anchor:middle;fill:#123}.dim{stroke:#444;stroke-width:2}.dimt{font-size:${fs}px;text-anchor:middle;fill:#222}.title{font-size:${Math.round(fs * 1.1)}px;fill:#111}</style><rect width="100%" height="100%" fill="#fff"/><text class="title" x="${pad}" y="${pad * 0.45}">${title}</text>${parts.join("")}</svg>`;
}

// ---------------------------------------------------------------- 3D model
/** Solids for the front: frame and mullions, each sash/door leaf (hinged, so it opens in the viewer), glass panes. */
export function facadeSolids(input: Facade, prefix: string): Solid[] {
  const f = normalizeFacade(input), res = computeFacade(f), S = res.system, F = S.face, D = S.depth, G = glassById(f.glass);
  const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, mode: "new" | "add" | "cut" = "add"): SolidFeature =>
    ({ op: "box", w: r1(x1 - x0), d: r1(y1 - y0), h: r1(z1 - z0), mode, at: { x: r1((x0 + x1) / 2), y: r1((y0 + y1) / 2), z: r1(z0) } });
  const frameMat = S.material === "pvc" ? "PVC" : "ألمنيوم";
  const material = S.material === "pvc" ? "بلاستيك ABS" : "ألمنيوم";
  const frameId = prefix + "frame";
  const ff: SolidFeature[] = [box(0, 0, f.width, f.height, -D / 2, D / 2, "new"), box(F.frame, F.frame, f.width - F.frame, f.height - F.frame, -D, D, "cut")];
  // doors: open the bottom frame under door columns
  let x = 0;
  f.columns.forEach((c, i) => {
    const doorBottom = ["door", "door2"].includes(c.cells[c.cells.length - 1].type);
    if (doorBottom) ff.push(box(x + (i === 0 ? F.frame : F.mullion / 2), -1, x + c.w - (i === f.columns.length - 1 ? F.frame : F.mullion / 2), F.frame + 1, -D, D, "cut"), box(x, 0, x + c.w, F.threshold, -D / 2, D / 2 - 10));
    if (i > 0) ff.push(box(x - F.mullion / 2, 0, x + F.mullion / 2, f.height, -D / 2, D / 2));
    let top = f.height;
    c.cells.forEach((cell, k) => { const bottom = top - cell.h; if (k < c.cells.length - 1) ff.push(box(x + (i === 0 ? F.frame : F.mullion / 2), bottom - F.mullion / 2, x + c.w - (i === f.columns.length - 1 ? F.frame : F.mullion / 2), bottom + F.mullion / 2, -D / 2, D / 2)); top = bottom; });
    x += c.w;
  });
  const solids: Solid[] = [{ id: frameId, name: `حلق وقواطع ${frameMat} (${S.label})`, material, color: f.color, features: ff.slice(0, 100), joinery: f }];
  const glassSolid = (id: string, x0: number, z0: number, x1: number, z1: number, y: number, parent: string, panel = false): Solid =>
    ({ id, name: panel ? "حشوة" : `بلور ${G.label} ${r1(x1 - x0)}×${r1(z1 - z0)}`, material: panel ? "ألمنيوم" : "زجاج", color: panel ? "#9aa1aa" : "#a9cfe6", parent, features: [box(x0, z0, x1, z1, y - G.unit / 2, y + G.unit / 2, "new")] });
  let n = 0;
  for (const o of res.openings) {
    const id = (s: string) => `${prefix}${s}${n}`;
    n++;
    if (o.type === "fixed" || o.type === "panel") { solids.push(glassSolid(id("g"), o.x0 - 4, o.z0 - 4, o.x1 + 4, o.z1 + 4, 0, frameId, o.type === "panel")); continue; }
    const sashFace = o.type === "slide" ? F.slideSash : o.type.startsWith("door") ? F.doorSash : F.sash;
    const leaves = o.type === "door2" || o.type === "slide" ? 2 : 1;
    for (let l = 0; l < leaves; l++) {
      const w = (o.x1 - o.x0 + 2 * S.overlap) / leaves;
      const x0 = o.x0 - S.overlap + l * w, x1 = x0 + w, z0 = o.type.startsWith("door") ? o.z0 : o.z0 - S.overlap, z1 = o.z1 + S.overlap;
      const y0 = o.type === "slide" ? (l ? -D / 2 + 4 : 2) : -D / 2 - 8, y1 = o.type === "slide" ? (l ? -2 : D / 2 - 4) : D / 2 - 14;
      const bottomRail = o.type.startsWith("door") ? sashFace + S.doorBottomExtra : sashFace;
      const hingeRight = leaves === 2 ? l === 1 : o.hinge === "right";
      const hx = hingeRight ? x1 : x0;
      const sid = id("s" + l);
      const handleX = hingeRight ? x0 + 40 : x1 - 40;
      solids.push({
        id: sid, name: (o.type.startsWith("door") ? "درفة باب " : o.type === "slide" ? "درفة سحاب " : "درفة شباك ") + `${r1(w)}×${r1(z1 - z0)}`, material, color: f.color, parent: frameId,
        features: [box(x0, z0, x1, z1, y0, y1, "new"), box(x0 + sashFace, z0 + bottomRail, x1 - sashFace, z1 - sashFace, y0 - 1, y1 + 1, "cut"),
          box(handleX - 12, (z0 + z1) / 2 - (o.type.startsWith("door") ? 0 : 60), handleX + 12, (z0 + z1) / 2 + (o.type.startsWith("door") ? 0 : 60) + (o.type.startsWith("door") ? 1 : 0), y0 - 40, y0)].filter(ft => (ft as { h: number }).h > 0) as SolidFeature[],
        ...(o.type === "slide" ? (l ? { joint: { type: "slider", axis: "x", min: r1(-w * 0.85), max: 0, speed: 3 } } : {}) : { joint: { type: "revolute", axis: "z", origin: { x: r1(hx), y: r1(y0), z: 0 }, min: hingeRight ? -80 : 0, max: hingeRight ? 0 : 80, speed: 2 } })
      } as Solid);
      if (o.type.startsWith("door")) solids[solids.length - 1].features.push(box(handleX - 15, z0 + 950, handleX + 15, z0 + 1150, y0 - 60, y0));
      solids.push(glassSolid(id("sg" + l), x0 + sashFace - 6, z0 + bottomRail - 6, x1 - sashFace + 6, z1 - sashFace + 6, (y0 + y1) / 2, sid));
    }
  }
  return solids.slice(0, 120);
}

// ---------------------------------------------------------------- installation
export type Installation = {
  opening: { w: number; h: number; gapSide: number; gapTop: number; gapBottom: number };
  anchors: { side: "top" | "bottom" | "left" | "right"; at: number[] }[];
  hinges: { where: string; side: "left" | "right"; fromBottom: number[] }[];
  handles: { where: string; height: number; kind: string }[];
  steps: string[];
};

/** Where the frame goes in the wall, where the fixings, hinges and handles go, and the order of work (RAL installation practice). */
export function installation(input: Facade): Installation {
  const f = normalizeFacade(input), res = computeFacade(f), S = res.system;
  const gap = S.material === "pvc" ? 15 : 12, spacing = S.material === "pvc" ? 700 : 800, corner = 150;
  const hasDoor = res.openings.some(o => o.type === "door" || o.type === "door2");
  // fixings: 150 mm from each corner, at most `spacing` apart, and 150 mm either side of every mullion joint
  const along = (L: number, joints: number[]) => {
    const marks = new Set<number>([corner, L - corner]);
    for (const j of joints) { if (j - corner > corner) marks.add(j - corner); if (j + corner < L - corner) marks.add(j + corner); }
    const sorted = [...marks].sort((a, b) => a - b);
    const out: number[] = [];
    for (let i = 0; i < sorted.length; i++) { out.push(sorted[i]); const next = sorted[i + 1]; if (next !== undefined) { const n = Math.ceil((next - sorted[i]) / spacing); for (let k = 1; k < n; k++) out.push(sorted[i] + (next - sorted[i]) * k / n); } }
    return out.map(v => Math.round(v));
  };
  const colJoints: number[] = []; let x = 0; f.columns.forEach((c, i) => { x += c.w; if (i < f.columns.length - 1) colJoints.push(x); });
  const rowJoints = (col: Facade["columns"][number]) => { const out: number[] = []; let z = f.height; col.cells.forEach((cell, k) => { z -= cell.h; if (k < col.cells.length - 1) out.push(z); }); return out; };
  const anchors: Installation["anchors"] = [
    { side: "top", at: along(f.width, colJoints) },
    { side: "left", at: along(f.height, rowJoints(f.columns[0])) },
    { side: "right", at: along(f.height, rowJoints(f.columns[f.columns.length - 1])) }
  ];
  if (!hasDoor) anchors.push({ side: "bottom", at: along(f.width, colJoints) });
  else {
    // only the frame pieces beside the doors are fixed to the floor; thresholds sit on the finished floor
    let x0 = 0; const marks: number[] = [];
    f.columns.forEach(c => { const door = ["door", "door2"].includes(c.cells[c.cells.length - 1].type); if (!door && c.w > 2 * corner) marks.push(...along(c.w, []).map(v => x0 + v)); x0 += c.w; });
    if (marks.length) anchors.push({ side: "bottom", at: marks });
  }
  const hinges: Installation["hinges"] = [], handles: Installation["handles"] = [];
  for (const o of res.openings) {
    const where = `عمود ${o.col + 1} / خانة ${o.cell + 1}`;
    if (!o.sash) continue;
    const z0 = o.type.startsWith("door") ? o.z0 : o.z0 - S.overlap, h = o.sash.h;
    if (o.type === "window" || o.type === "tilt") {
      hinges.push({ where, side: o.hinge ?? "left", fromBottom: [Math.round(z0 + 100), Math.round(z0 + h - 100)] });
      handles.push({ where, height: Math.round(z0 + h / 2), kind: o.type === "tilt" ? "مسكة قلّاب بنص الدرفة" : "مسكة بنص الدرفة" });
    } else if (o.type === "door" || o.type === "door2") {
      const set = h > 2100 ? [250, h / 3 + 100, (2 * h) / 3, h - 250] : [250, h / 2 + 150, h - 250];
      for (const side of o.type === "door2" ? ["left", "right"] as const : [o.hinge ?? "left"] as const) hinges.push({ where, side, fromBottom: set.map(v => Math.round(z0 + v)) });
      handles.push({ where, height: 1050, kind: "كالون ومسكة على 105 سم من الأرض المشطّبة" });
    } else if (o.type === "slide") handles.push({ where, height: Math.round(z0 + Math.min(1050, h / 2)), kind: "مسكة وقفل سحاب" });
  }
  const steps = [
    `فتحة الحيط: ${f.width + 2 * gap} × ${f.height + gap + (hasDoor ? 0 : gap)} مم (الحلق ${f.width} × ${f.height} مع فراغ ${gap} مم من كل جهة${hasDoor ? "، والعتبة على البلاط المشطّب" : ""}). نظّف الفتحة وتأكد إنها مستوية ومربعة (فرق الأقطار ≤ 5 مم).`,
    "شيل الدرفات والبلور من الحلق قبل التركيب، وركّب الحلق لحاله.",
    "حط الحلق بالفتحة على تكايات تحت الزوايا وتحت كل قاطع، واضبطه بالميزان أفقياً وعمودياً (تفاوت ≤ 1.5 مم بالمتر).",
    `ثقّب وثبّت الحلق بالحيط ببراغي إطار (dübel) 10×100 أو كانات تثبيت، بالأماكن المرسومة: أول برغي على ${corner} مم من الزاوية وبعدين كل ${spacing} مم كحد أقصى، و${corner} مم على جانبي كل قاطع.`,
    "لا تشد البراغي لدرجة تعوّج الحلق — تأكد بالميزان بعد كل برغي.",
    "عبّي الفراغ بين الحلق والحيط بالفوم (مش أكتر من 2/3 الفراغ لأنه بيتمدد)، وبعد ما ينشف قصّ الزيادة.",
    "من جوّا: شريط أو سيليكون عازل للبخار؛ ومن برّا: شريط أو سيليكون مقاوم للمي والشمس (مبدأ: جوّا أسدّ من برّا). ولا تسد فتحات تصريف المي بأسفل الحلق.",
    "ركّب الدرفات على المفصلات واضبطها: الفراغ متساوي من كل الجهات وتسكّر بدون ما تحتك.",
    "ركّب البلور على التكايات (takoz) بالأماكن الصحيحة حتى ما تهبط الدرفة، وبعدين السنتيرة.",
    "ركّب المسكات والكوالين، واضبط ضغط الإغلاق، وجرّب الفتح والقلّاب والقفل.",
    "نظّف، وشيل النايلون الحامي، وسلّم مع ورقة الصيانة (تزييت الإكسسوار مرة بالسنة)."
  ];
  return { opening: { w: f.width + 2 * gap, h: f.height + gap + (hasDoor ? 0 : gap), gapSide: gap, gapTop: gap, gapBottom: hasDoor ? 0 : gap }, anchors, hinges, handles, steps };
}

/** Installation drawing: wall opening, frame, fixings with their positions, hinges and handle heights, and a section through the joint. */
export function installationSvg(input: Facade): string {
  const f = normalizeFacade(input), ins = installation(f), W = f.width, H = f.height, fs = Math.round(Math.max(28, Math.max(W, H) / 40)), pad = fs * 5;
  const g = ins.opening.gapSide;
  const sx = (v: number) => pad + v, sy = (v: number) => pad + H - v;
  const parts: string[] = [];
  parts.push(`<rect x="${sx(-g)}" y="${sy(H + g)}" width="${W + 2 * g}" height="${ins.opening.h}" fill="none" stroke="#7a4b20" stroke-width="4" stroke-dasharray="30 14"/>`);
  parts.push(`<rect x="${sx(0)}" y="${sy(H)}" width="${W}" height="${H}" fill="#f4f6f8" stroke="#111" stroke-width="5"/>`);
  for (const a of ins.anchors) for (const v of a.at) {
    const [cx, cy] = a.side === "top" ? [sx(v), sy(H)] : a.side === "bottom" ? [sx(v), sy(0)] : a.side === "left" ? [sx(0), sy(v)] : [sx(W), sy(v)];
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${fs * 0.35}" fill="#d23c32"/>`);
  }
  // fixing positions along the left side and the top, as dimension chains
  const left = ins.anchors.find(a => a.side === "left")!.at;
  parts.push(...left.map(v => `<text x="${sx(0) - fs * 0.6}" y="${sy(v) + fs * 0.35}" font-size="${fs * 0.8}" text-anchor="end" fill="#d23c32">${v}</text>`));
  const top = ins.anchors.find(a => a.side === "top")!.at;
  parts.push(...top.map(v => `<text x="${sx(v)}" y="${sy(H) - fs * 0.7}" font-size="${fs * 0.8}" text-anchor="middle" fill="#d23c32">${v}</text>`));
  for (const h of ins.hinges) {
    const o = computeFacade(f).openings.find(op => `عمود ${op.col + 1} / خانة ${op.cell + 1}` === h.where)!;
    const xh = h.side === "left" ? o.x0 : o.x1;
    for (const z of h.fromBottom) parts.push(`<rect x="${sx(xh) - fs * 0.25}" y="${sy(z) - fs * 0.6}" width="${fs * 0.5}" height="${fs * 1.2}" fill="#1a4fd0"/><text x="${sx(xh) + (h.side === "left" ? fs * 0.6 : -fs * 0.6)}" y="${sy(z) + fs * 0.3}" font-size="${fs * 0.7}" text-anchor="${h.side === "left" ? "start" : "end"}" fill="#1a4fd0">${z}</text>`);
  }
  for (const hd of ins.handles) {
    const o = computeFacade(f).openings.find(op => `عمود ${op.col + 1} / خانة ${op.cell + 1}` === hd.where)!;
    const hingeLeft = (o.hinge ?? "left") === "left", xh = o.type === "door2" ? (o.x0 + o.x1) / 2 : hingeLeft ? o.x1 - 60 : o.x0 + 60;
    parts.push(`<rect x="${sx(xh) - fs * 0.2}" y="${sy(hd.height) - fs * 0.9}" width="${fs * 0.4}" height="${fs * 1.8}" fill="#2a8a3e"/><text x="${sx(xh)}" y="${sy(hd.height) + fs * 2}" font-size="${fs * 0.7}" text-anchor="middle" fill="#2a8a3e">${hd.height}</text>`);
  }
  // section detail through the side joint
  const dx = W + pad * 0.5 + fs * 6, dy = pad, s = fs / 6;
  parts.push(`<g transform="translate(${pad + dx},${dy})" font-size="${fs * 0.7}">
    <rect x="0" y="0" width="${60 * s}" height="${120 * s}" fill="#c9b79c" stroke="#7a4b20"/><text x="${30 * s}" y="${135 * s}" text-anchor="middle">حيط</text>
    <rect x="${60 * s}" y="${20 * s}" width="${g * s}" height="${80 * s}" fill="#f3d36b"/><text x="${(60 + g / 2) * s}" y="${15 * s}" text-anchor="middle">فوم</text>
    <rect x="${(60 + g) * s}" y="${15 * s}" width="${30 * s}" height="${90 * s}" fill="#e8ebee" stroke="#111"/><text x="${(75 + g) * s}" y="${120 * s}" text-anchor="middle">حلق</text>
    <line x1="${20 * s}" y1="${60 * s}" x2="${(100 + g) * s}" y2="${60 * s}" stroke="#d23c32" stroke-width="${3 * s}"/><text x="${(105 + g) * s}" y="${63 * s}">برغي إطار</text>
    <rect x="${60 * s}" y="${100 * s}" width="${(g + 4) * s}" height="${5 * s}" fill="#333"/><text x="${(65 + g) * s}" y="${114 * s}" font-size="${fs * 0.55}">سيليكون جوّا (بخار)</text>
    <rect x="${60 * s}" y="${15 * s}" width="${(g + 4) * s}" height="${5 * s}" fill="#555"/><text x="${(65 + g) * s}" y="${10 * s}" font-size="${fs * 0.55}">سيليكون برّا (مي)</text>
  </g>`);
  const legend = `<g font-size="${fs * 0.75}"><circle cx="${pad}" cy="${pad + H + fs * 2.2}" r="${fs * 0.35}" fill="#d23c32"/><text x="${pad + fs}" y="${pad + H + fs * 2.5}">برغي تثبيت (المسافة من الزاوية مم)</text><rect x="${pad + fs * 16}" y="${pad + H + fs * 1.6}" width="${fs * 0.5}" height="${fs * 1.2}" fill="#1a4fd0"/><text x="${pad + fs * 17}" y="${pad + H + fs * 2.5}">مفصلة (ارتفاعها من الأرض)</text><rect x="${pad + fs * 31}" y="${pad + H + fs * 1.4}" width="${fs * 0.4}" height="${fs * 1.8}" fill="#2a8a3e"/><text x="${pad + fs * 32}" y="${pad + H + fs * 2.5}">مسكة / كالون</text></g>`;
  const title = `رسمة التركيب — فتحة الحيط ${ins.opening.w} × ${ins.opening.h} مم (الخط المتقطع)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" direction="ltr" viewBox="0 0 ${W + 2 * pad + fs * 30} ${H + 2 * pad + fs * 3}" font-family="sans-serif"><style>text{unicode-bidi:plaintext}</style><rect width="100%" height="100%" fill="#fff"/><text x="${pad}" y="${pad * 0.45}" font-size="${Math.round(fs * 1.1)}">${title}</text>${parts.join("")}${legend}</svg>`;
}
