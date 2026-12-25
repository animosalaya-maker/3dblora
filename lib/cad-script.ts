import { cadTextPoints, sanitizeCadText, type CadPoint } from "./cad-text";
import { regularPolygon } from "./cad-osnap";

/**
 * AutoCAD script files (.scr): the same keystrokes you would type at the command line, run in one go.
 * As in AutoCAD a space or a line break is Enter, and an empty line ends a command; ";" starts a comment line.
 * Coordinates follow AutoCAD (Y up) and are turned into the board's Y-down space, like DXF import.
 *
 * Supported: LINE/L, PLINE/PL, RECTANG/REC, CIRCLE/C (centre + radius, D diameter, or a point on it),
 * ARC/A (3 points), POLYGON/POL (sides, centre, I/C, radius), TEXT/DTEXT/DT (point, height, rotation, text),
 * POINT/PO, DIMLINEAR/DLI/DIMALIGNED/DAL (2 points, then the dimension-line point), -LAYER/LA (M/S name),
 * and ignores display-only commands (ZOOM, REGEN, REDRAW, OSNAP, GRID, SNAP, ORTHO, FILEDIA, CMDECHO, _QSAVE…).
 */
export type ScriptShape = { type: "line" | "pen" | "rect" | "circle" | "arc" | "poly" | "text" | "dimension"; points: CadPoint[]; layer: string; text?: string };
export type ScriptResult = { shapes: ScriptShape[]; layers: string[]; errors: string[]; commands: number };
export const MAX_SCRIPT_BYTES = 2_000_000, MAX_SCRIPT_SHAPES = 50_000;

const NUM = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/;
const IGNORED = new Set(["ZOOM", "Z", "REGEN", "RE", "REDRAW", "R", "OSNAP", "OS", "GRID", "SNAP", "ORTHO", "FILEDIA", "CMDECHO", "QSAVE", "SAVE", "DELAY", "RESUME", "REGENALL", "UCS", "PLAN", "-OSNAP", "OSMODE", "BLIPMODE", "ATTDIA", "ATTREQ", "EXPERT"]);

/** Splits a script into Enter-separated entries (space = Enter, as in AutoCAD; quoted text keeps its spaces). */
export type ScriptToken = { v: string; line: number; rest: string };
export function scriptTokens(text: string): ScriptToken[] {
  const out: ScriptToken[] = [];
  text.replace(/\r\n?/g, "\n").split("\n").forEach((raw, n) => {
    const line = raw.replace(/\t/g, " ");
    if (line.trimStart().startsWith(";")) return;
    if (!line.trim()) { out.push({ v: "", line: n, rest: "" }); return; }
    const re = /"([^"]*)"|(\S+)/g; let m: RegExpExecArray | null;
    while ((m = re.exec(line))) out.push({ v: m[1] !== undefined ? m[1] : m[2], line: n, rest: line.slice(m.index).trimEnd() });
    if (/ $/.test(line)) out.push({ v: "", line: n, rest: "" });
  });
  return out;
}

export function runCadScript(text: string, startLayer = "0"): ScriptResult {
  if (text.length > MAX_SCRIPT_BYTES) return { shapes: [], layers: [], errors: ["الملف أكبر من 2MB."], commands: 0 };
  const tokens = scriptTokens(text);
  const shapes: ScriptShape[] = [], errors: string[] = [], layers = new Set<string>([startLayer]);
  let layer = startLayer, last: CadPoint | null = null, at = 0, commands = 0;
  const peek = () => tokens[at]?.v, take = () => tokens[at++]?.v;
  /** TEXT takes the rest of its line, spaces included (as AutoCAD's text prompt does). */
  const takeRestOfLine = () => { const t = tokens[at]; if (!t) return undefined; const line = t.line; at++; while (at < tokens.length && tokens[at].line === line && tokens[at].v !== "") at++; return t.rest.replace(/^"(.*)"$/, "$1"); };
  const done = () => at >= tokens.length;
  // AutoCAD point (Y up) → board point (Y down)
  const toBoard = (p: CadPoint) => ({ x: Math.round(p.x * 1000) / 1000 + 0, y: Math.round(-p.y * 1000) / 1000 + 0 });
  const parsePoint = (t: string | undefined): CadPoint | null => {
    if (!t) return null;
    let s = t.trim(), rel = false;
    if (s.startsWith("@")) { rel = true; s = s.slice(1); }
    const polar = s.match(/^([^<]+)<([^<]+)$/);
    let p: CadPoint | null = null;
    if (polar && NUM.test(polar[1]) && NUM.test(polar[2])) { const d = Number(polar[1]), a = Number(polar[2]) * Math.PI / 180; p = { x: d * Math.cos(a), y: d * Math.sin(a) }; if (!rel) rel = false; }
    else { const xy = s.split(","); if (xy.length >= 2 && NUM.test(xy[0]) && NUM.test(xy[1])) p = { x: Number(xy[0]), y: Number(xy[1]) }; }
    if (!p || Math.abs(p.x) > 1e7 || Math.abs(p.y) > 1e7) return null;
    if (rel) { const base = last ?? { x: 0, y: 0 }; p = { x: base.x + p.x, y: base.y + p.y }; }
    last = p; return p;
  };
  const point = (what: string) => { const t = take(); const p = parsePoint(t); if (!p) throw new Error(what + ": «" + (t ?? "") + "» مش نقطة."); return p; };
  const number = (what: string) => { const t = take(); if (!t || !NUM.test(t)) throw new Error(what + ": «" + (t ?? "") + "» مش رقم."); return Number(t); };
  const add = (s: ScriptShape) => { if (shapes.length >= MAX_SCRIPT_SHAPES) throw new Error("وصل السكربت لحد " + MAX_SCRIPT_SHAPES + " عنصر."); shapes.push({ ...s, points: s.points.map(toBoard), layer }); };
  const pointList = () => { const pts: CadPoint[] = []; while (!done() && peek() !== "") { const t = peek()!.toUpperCase(); if (t === "C" || t === "CLOSE") { take(); if (pts.length > 2) pts.push(pts[0]); return pts; } if (t === "U" || t === "UNDO") { take(); pts.pop(); continue; } pts.push(point("نقطة")); } if (!done()) take(); return pts; };

  while (!done()) {
    const cmdLine = tokens[at].line, raw = take()!;
    if (raw === "") continue;
    const skipLine = () => { while (!done() && tokens[at].line === cmdLine && peek() !== "") take(); };
    const cmd = raw.replace(/^[_.\-']+/, "").toUpperCase();
    commands++;
    try {
      // display-only commands: their options are on their own line
      if (IGNORED.has(cmd)) { skipLine(); continue; }
      switch (cmd) {
        case "LINE": case "L": { const pts = pointList(); for (let i = 1; i < pts.length; i++) add({ type: "line", points: [pts[i - 1], pts[i]], layer }); if (pts.length < 2) throw new Error("الخط بدو نقطتين."); break; }
        case "PLINE": case "PL": { const pts = pointList(); if (pts.length < 2) throw new Error("الخط المتصل بدو نقطتين."); const closed = pts.length > 3 && pts[0] === pts[pts.length - 1]; add({ type: closed ? "poly" : "pen", points: closed ? pts.slice(0, -1) : pts, layer }); break; }
        case "RECTANG": case "REC": case "RECTANGLE": { const a = point("زاوية"), b = point("الزاوية المقابلة"); add({ type: "rect", points: [a, b], layer }); break; }
        case "CIRCLE": case "C": {
          const c = point("المركز"); const t = (peek() ?? "").toUpperCase();
          let r: number;
          if (t === "D" || t === "DIAMETER") { take(); r = number("القطر") / 2; }
          else if (NUM.test(t)) r = number("نصف القطر");
          else { const save: CadPoint | null = last; const q = point("نقطة على الدائرة"); r = Math.hypot(q.x - c.x, q.y - c.y); last = save; }
          if (!(r > 0)) throw new Error("نصف القطر لازم يكون أكبر من صفر.");
          add({ type: "circle", points: [c, { x: c.x + r, y: c.y }], layer }); break;
        }
        case "ARC": case "A": {
          const p1 = point("بداية القوس"), p2 = point("نقطة على القوس"), p3 = point("نهاية القوس");
          const d = 2 * (p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y));
          if (Math.abs(d) < 1e-12) { add({ type: "line", points: [p1, p3], layer }); break; }
          const ux = ((p1.x ** 2 + p1.y ** 2) * (p2.y - p3.y) + (p2.x ** 2 + p2.y ** 2) * (p3.y - p1.y) + (p3.x ** 2 + p3.y ** 2) * (p1.y - p2.y)) / d;
          const uy = ((p1.x ** 2 + p1.y ** 2) * (p3.x - p2.x) + (p2.x ** 2 + p2.y ** 2) * (p1.x - p3.x) + (p3.x ** 2 + p3.y ** 2) * (p2.x - p1.x)) / d;
          const r = Math.hypot(p1.x - ux, p1.y - uy), a1 = Math.atan2(p1.y - uy, p1.x - ux), a2 = Math.atan2(p2.y - uy, p2.x - ux), a3 = Math.atan2(p3.y - uy, p3.x - ux);
          const norm = (v: number) => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
          const ccw = norm(a2 - a1) < norm(a3 - a1), sweep = ccw ? norm(a3 - a1) : -norm(a1 - a3);
          add({ type: "arc", points: Array.from({ length: 33 }, (_, i) => ({ x: ux + r * Math.cos(a1 + sweep * i / 32), y: uy + r * Math.sin(a1 + sweep * i / 32) })), layer }); break;
        }
        case "POLYGON": case "POL": {
          const n = number("عدد الأضلاع"); const c = point("المركز"); const mode = (take() ?? "I").toUpperCase(); const r = number("نصف القطر");
          const pts = regularPolygon({ x: c.x, y: -c.y }, { x: c.x + r, y: -c.y }, n, mode.startsWith("C") ? "circumscribed" : "inscribed").map(p => ({ x: p.x, y: -p.y }));
          add({ type: "poly", points: pts, layer }); break;
        }
        case "TEXT": case "DTEXT": case "DT": case "-TEXT": {
          let t = take() ?? ""; if (/^(J|S|STYLE|JUSTIFY)$/i.test(t)) { take(); t = take() ?? ""; }
          const p = parsePoint(t); if (!p) throw new Error("نقطة النص مش صحيحة.");
          const h = number("ارتفاع النص"), rot = number("زاوية النص"), value = sanitizeCadText(takeRestOfLine());
          if (!value) throw new Error("النص فاضي.");
          if (shapes.length >= MAX_SCRIPT_SHAPES) throw new Error("حد العناصر.");
          shapes.push({ type: "text", points: cadTextPoints(toBoard(p), h, rot), layer, text: value }); break;
        }
        case "POINT": case "PO": { const p = point("النقطة"); add({ type: "circle", points: [p, { x: p.x + 0.5, y: p.y }], layer }); break; }
        case "DIMLINEAR": case "DLI": case "DIMALIGNED": case "DAL": { const a = point("بداية البُعد"), b = point("نهاية البُعد"); if (!done() && peek() !== "") point("مكان خط البُعد"); add({ type: "dimension", points: [a, b], layer }); break; }
        case "LAYER": case "LA": {
          while (!done() && peek() !== "") {
            const op = take()!.toUpperCase();
            if (op === "M" || op === "MAKE" || op === "S" || op === "SET" || op === "N" || op === "NEW") {
              const name = (take() ?? "").trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 255);
              if (!name) throw new Error("اسم الطبقة فاضي.");
              for (const one of name.split(",")) { layers.add(one); if (op !== "N" && op !== "NEW") layer = one; }
            } else { while (!done() && peek() !== "" ) { const t = peek()!.toUpperCase(); if (["M", "MAKE", "S", "SET", "N", "NEW"].includes(t)) break; take(); } }
          }
          if (!done()) take(); break;
        }
        default: throw new Error("الأمر «" + raw + "» مش مدعوم بالسكربت.");
      }
    } catch (error) {
      errors.push("الأمر " + commands + " (" + raw + "): " + (error instanceof Error ? error.message : "خطأ"));
      skipLine();
      if (errors.length >= 50) { errors.push("وقف السكربت بعد 50 خطأ."); break; }
    }
  }
  return { shapes, layers: [...layers], errors, commands };
}
