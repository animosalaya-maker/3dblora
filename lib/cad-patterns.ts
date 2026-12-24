import { maxOf, minOf } from "./array-bounds";
import type { CadPoint } from "./cad-text";

/**
 * AutoCAD linetype (.lin) and hatch pattern (.pat) definitions.
 * Values are kept in millimetres. acad.lin / acad.pat are written in inches and are converted (×25.4);
 * acadiso.lin / acadiso.pat are already in millimetres. Complex linetypes (embedded text or shapes)
 * keep their dashes and gaps and drop the embedded text/shapes.
 */
export type CadCustomLinetype = { name: string; description: string; pattern: number[] };
export type CadHatchFamily = { angle: number; x: number; y: number; dx: number; dy: number; dashes: number[] };
export type CadHatchPattern = { name: string; description: string; families: CadHatchFamily[] };
export const MAX_CUSTOM_LINETYPES = 100, MAX_HATCH_PATTERNS = 100, MAX_PATTERN_FILE = 512_000;
export const PATTERN_NAME = /^[A-Za-z0-9_\-. $]{1,40}$/;

const num = (v: string) => { const n = Number(v.trim()); return Number.isFinite(n) ? n : NaN; };
const lines = (text: string) => text.replace(/\r\n?/g, "\n").split("\n").map(l => l.replace(/;.*$/, "").trim()).filter(Boolean);
const cleanName = (raw: string) => raw.trim().replace(/[^A-Za-z0-9_\-. $]/g, "_").slice(0, 40);
const round = (n: number) => Math.round(n * 10000) / 10000;

/** Inch files (acad.*) use small numbers; ISO files (acadiso.*) use millimetres. */
const unitFactor = (values: number[], inchBelow: number) => {
  const v = values.map(Math.abs).filter(x => x > 0).sort((a, b) => a - b);
  if (!v.length) return 1;
  return v[Math.floor(v.length / 2)] < inchBelow ? 25.4 : 1;
};

/** Parses a .lin file. */
export function parseLin(text: string, units: "auto" | "mm" | "inch" = "auto"): CadCustomLinetype[] {
  if (text.length > MAX_PATTERN_FILE) throw new Error("الملف كبير كتير.");
  const out: CadCustomLinetype[] = [];
  let current: { name: string; description: string } | null = null;
  for (const line of lines(text)) {
    if (line.startsWith("*")) { const [name, ...desc] = line.slice(1).split(","); current = { name: cleanName(name), description: desc.join(",").trim().slice(0, 120) }; continue; }
    if (!current || !/^A\s*,/i.test(line)) continue;
    // drop complex elements: [ "TEXT", STYLE, S=..., ... ] or [ SHAPE, file.shx, ... ]
    const simple = line.replace(/^A\s*,/i, "").replace(/\[[^\]]*\]\s*,?/g, "");
    const pattern = simple.split(",").map(num).filter(n => !Number.isNaN(n)).slice(0, 24);
    if (current.name && pattern.length) out.push({ ...current, pattern });
    current = null;
    if (out.length >= MAX_CUSTOM_LINETYPES) break;
  }
  if (!out.length) throw new Error("ما لقيت أنواع خطوط بهالملف. لازم يكون ملف .lin تبع أوتوكاد.");
  const k = units === "mm" ? 1 : units === "inch" ? 25.4 : unitFactor(out.flatMap(l => l.pattern), 2);
  return out.map(l => ({ ...l, pattern: l.pattern.map(v => round(v * k)) }));
}

/** Parses a .pat file. */
export function parsePat(text: string, units: "auto" | "mm" | "inch" = "auto"): CadHatchPattern[] {
  if (text.length > MAX_PATTERN_FILE) throw new Error("الملف كبير كتير.");
  const out: CadHatchPattern[] = [];
  let current: CadHatchPattern | null = null;
  for (const line of lines(text)) {
    if (line.startsWith("*")) {
      if (current?.families.length) out.push(current);
      if (out.length >= MAX_HATCH_PATTERNS) { current = null; break; }
      const [name, ...desc] = line.slice(1).split(",");
      current = { name: cleanName(name), description: desc.join(",").trim().slice(0, 120), families: [] };
      continue;
    }
    if (!current || current.families.length >= 40) continue;
    const v = line.split(",").map(num);
    if (v.length < 5 || v.slice(0, 5).some(Number.isNaN)) continue;
    current.families.push({ angle: v[0], x: v[1], y: v[2], dx: v[3], dy: v[4], dashes: v.slice(5).filter(n => !Number.isNaN(n)).slice(0, 24) });
  }
  if (current?.families.length && out.length < MAX_HATCH_PATTERNS) out.push(current);
  if (!out.length) throw new Error("ما لقيت أنماط تظليل بهالملف. لازم يكون ملف .pat تبع أوتوكاد.");
  const k = units === "mm" ? 1 : units === "inch" ? 25.4 : unitFactor(out.flatMap(p => p.families.map(f => f.dy)), 1.5);
  return out.map(p => ({ ...p, families: p.families.map(f => ({ angle: f.angle, x: round(f.x * k), y: round(f.y * k), dx: round(f.dx * k), dy: round(f.dy * k), dashes: f.dashes.map(d => round(d * k)) })) }));
}

/** A few standard ISO patterns (mm) that are always available. */
export const BUILTIN_HATCHES: CadHatchPattern[] = [
  { name: "ANSI31", description: "حديد، طوب، حجر (خطوط 45°)", families: [{ angle: 45, x: 0, y: 0, dx: 0, dy: 3.175, dashes: [] }] },
  { name: "ANSI32", description: "فولاذ", families: [{ angle: 45, x: 0, y: 0, dx: 0, dy: 9.525, dashes: [] }, { angle: 45, x: 4.49, y: 0, dx: 0, dy: 9.525, dashes: [] }] },
  { name: "ANSI37", description: "رصاص، زنك، مغنيسيوم (شبك 45°)", families: [{ angle: 45, x: 0, y: 0, dx: 0, dy: 3.175, dashes: [] }, { angle: 135, x: 0, y: 0, dx: 0, dy: 3.175, dashes: [] }] },
  { name: "NET", description: "شبك أفقي وعمودي", families: [{ angle: 0, x: 0, y: 0, dx: 0, dy: 3.175, dashes: [] }, { angle: 90, x: 0, y: 0, dx: 0, dy: 3.175, dashes: [] }] },
  { name: "BRICK", description: "طوب", families: [{ angle: 0, x: 0, y: 0, dx: 0, dy: 6.35, dashes: [] }, { angle: 90, x: 0, y: 0, dx: 6.35, dy: 6.35, dashes: [6.35, -6.35] }, { angle: 90, x: 6.35, y: 0, dx: 6.35, dy: 6.35, dashes: [-6.35, 6.35] }] },
  { name: "DOTS", description: "نقاط", families: [{ angle: 0, x: 0, y: 0, dx: 0.794, dy: 1.588, dashes: [0, -1.588] }] },
  { name: "DASH", description: "خطوط متقطعة", families: [{ angle: 0, x: 0, y: 0, dx: 3.175, dy: 3.175, dashes: [3.175, -3.175] }] }
];

const rot = (p: CadPoint, a: number) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });

/**
 * Pattern hatch clipped to a closed outline (points in drawing mm, screen y down; pattern angles are
 * counter-clockwise as seen on screen). Returns line segments; dots become 0.3 mm dashes.
 */
export function patternHatchLines(outline: CadPoint[], pattern: CadHatchPattern, scale = 1, angleDeg = 0, maxSegments = 20000): Array<[CadPoint, CadPoint]> {
  if (outline.length < 3) return [];
  if (!(scale > 0)) throw new Error("مقياس النمط لازم يكون أكبر من صفر.");
  // work in a y-up frame so pattern angles match AutoCAD, then flip back
  const poly = outline.map(p => ({ x: p.x, y: -p.y }));
  const out: Array<[CadPoint, CadPoint]> = [];
  for (const fam of pattern.families) {
    const a = (fam.angle + angleDeg) * Math.PI / 180, extra = angleDeg * Math.PI / 180;
    const origin = rot({ x: fam.x * scale, y: fam.y * scale }, extra);
    const step = rot({ x: fam.dx * scale, y: fam.dy * scale }, a); // offset between successive lines, in world
    const dir = { x: Math.cos(a), y: Math.sin(a) }, nrm = { x: -dir.y, y: dir.x };
    const perp = step.x * nrm.x + step.y * nrm.y;
    if (Math.abs(perp) < 1e-6) continue;
    const along = step.x * dir.x + step.y * dir.y;
    // line k passes through origin + k*step; its offset along the normal is o0 + k*perp
    const o0 = origin.x * nrm.x + origin.y * nrm.y, s0 = origin.x * dir.x + origin.y * dir.y;
    const offs = poly.map(p => p.x * nrm.x + p.y * nrm.y);
    let k0 = Math.ceil((minOf(offs) - o0) / perp), k1 = Math.floor((maxOf(offs) - o0) / perp);
    if (k0 > k1) [k0, k1] = [k1, k0];
    if (k1 - k0 > 4000) throw new Error("النمط ناعم كتير لهالشكل. كبّر المقياس.");
    const dashes = fam.dashes.map(d => d * scale), period = dashes.reduce((s, d) => s + Math.abs(d), 0);
    for (let k = k0; k <= k1; k++) {
      const off = o0 + k * perp, start = s0 + k * along; // dash phase starts at this line's origin
      // intersections of the line with polygon edges, as parameters t along dir
      const ts: number[] = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        const dp = p.x * nrm.x + p.y * nrm.y - off, dq = q.x * nrm.x + q.y * nrm.y - off;
        if ((dp > 0) !== (dq > 0)) { const u = dp / (dp - dq); ts.push((p.x + (q.x - p.x) * u) * dir.x + (p.y + (q.y - p.y) * u) * dir.y); }
      }
      ts.sort((m, n) => m - n);
      const at = (t: number) => ({ x: Math.round((nrm.x * off + dir.x * t) * 1000) / 1000, y: Math.round(-(nrm.y * off + dir.y * t) * 1000) / 1000 });
      for (let i = 0; i + 1 < ts.length; i += 2) {
        const [t0, t1] = [ts[i], ts[i + 1]];
        if (!dashes.length || period < 1e-9) { out.push([at(t0), at(t1)]); }
        else {
          let t = start + Math.floor((t0 - start) / period) * period;
          while (t < t1) {
            for (const d of dashes) {
              const len = Math.abs(d), seg0 = t, seg1 = t + (d === 0 ? 0.3 : len);
              if (d >= 0 && seg1 > t0 && seg0 < t1) out.push([at(Math.max(seg0, t0)), at(Math.min(seg1, t1))]);
              t += len;
              if (out.length > maxSegments) throw new Error("التظليل فيه خطوط كتير. كبّر المقياس.");
            }
          }
        }
        if (out.length > maxSegments) throw new Error("التظليل فيه خطوط كتير. كبّر المقياس.");
      }
    }
  }
  return out.filter(([p, q]) => Math.hypot(p.x - q.x, p.y - q.y) > 1e-6);
}
