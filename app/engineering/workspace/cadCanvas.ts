import { cadTextFrame } from "@/lib/cad-text";
import { effectiveStyle, formatDimension, type CadDimStyle, type CadLayerStyle, type CadLinetypeDef, type CadStyledShape } from "@/lib/cad-styles";

type Shape = CadStyledShape & { text?: string };
export type CadCanvasOptions = {
  /** device px per drawing unit */
  scale: number;
  layerStyles: Record<string, CadLayerStyle>;
  linetypes: CadLinetypeDef[];
  dimStyle: CadDimStyle;
  defaultStroke: string;
  /** drawing-space boxes, for level of detail */
  boxes?: Map<Shape, { minX: number; minY: number; maxX: number; maxY: number }>;
  highlight?: Set<number>;
  alpha?: number;
};

/**
 * Draws drawing objects on a 2D canvas whose transform already maps drawing units to device pixels.
 * Matches the SVG rendering (non-scaling stroke widths and dashes in screen pixels). Consecutive objects
 * with the same stroke are batched into one path; objects smaller than a pixel are skipped.
 */
export function drawCadShapes(ctx: CanvasRenderingContext2D, shapes: Shape[], o: CadCanvasOptions) {
  const k = 1 / o.scale; // one screen px in drawing units
  let key = "", open = false;
  const flush = () => { if (open) { ctx.stroke(); open = false; } };
  const begin = (stroke: string, widthPx: number, dash: string | undefined) => {
    const next = stroke + "|" + widthPx + "|" + (dash ?? "");
    if (next === key && open) return;
    flush(); key = next;
    ctx.strokeStyle = stroke; ctx.lineWidth = widthPx * k;
    ctx.setLineDash(dash ? dash.split(/[ ,]+/).map(v => Number(v) * k) : []);
    ctx.beginPath(); open = true;
  };
  ctx.globalAlpha = o.alpha ?? 1;
  ctx.lineCap = "butt"; ctx.lineJoin = "miter";
  const labels: Array<() => void> = [];
  for (const s of shapes) {
    const pts = s.points; if (pts.length < 2) continue;
    const box = o.boxes?.get(s);
    if (box && (box.maxX - box.minX) * o.scale < 0.6 && (box.maxY - box.minY) * o.scale < 0.6) continue;
    const [a, b] = [pts[0], pts[pts.length - 1]];
    const hi = o.highlight?.has(s.id);
    if (s.type === "text") {
      const fill = hi ? "#ffd34d" : s.color ?? o.layerStyles[s.layer]?.color ?? o.defaultStroke;
      labels.push(() => {
        const f = cadTextFrame(pts); if (f.height * o.scale < 2) return;
        ctx.save(); ctx.translate(a.x, a.y); if (f.rotation) ctx.rotate(-f.rotation * Math.PI / 180);
        ctx.fillStyle = fill; ctx.font = f.height + "px system-ui, 'Noto Sans Arabic', sans-serif"; ctx.direction = "ltr"; ctx.textBaseline = "alphabetic";
        (s.text ?? "").split("\n").forEach((line, i) => ctx.fillText(line, 0, i * f.height * 1.4));
        ctx.restore();
      });
      continue;
    }
    const st = effectiveStyle(s, o.layerStyles[s.layer], o.defaultStroke, o.linetypes);
    const stroke = hi ? "#ffd34d" : s.type === "dimension" && !s.color ? "#c69d55" : st.color;
    begin(stroke, hi ? Math.max(st.width, 2) : st.width, s.type === "dimension" ? undefined : st.dash);
    if (s.type === "line" || s.type === "dimension") {
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      if (s.type === "dimension") {
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / l, uy = (b.y - a.y) / l, t = Math.min(6, l / 6);
        if (o.dimStyle.ticks) for (const q of [a, b]) { ctx.moveTo(q.x - (ux + uy) * t / 1.4, q.y - (uy - ux) * t / 1.4); ctx.lineTo(q.x + (ux + uy) * t / 1.4, q.y + (uy - ux) * t / 1.4); }
        const dim = o.dimStyle;
        labels.push(() => { if (dim.textHeight * o.scale < 2) return; ctx.fillStyle = "#d9b66e"; ctx.font = dim.textHeight + "px system-ui, sans-serif"; ctx.direction = "ltr"; ctx.fillText(formatDimension(l, dim), (a.x + b.x) / 2, (a.y + b.y) / 2 - 9); });
      }
    } else if (s.type === "rect") {
      ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    } else if (s.type === "circle") {
      const r = Math.hypot(b.x - a.x, b.y - a.y); ctx.moveTo(a.x + r, a.y); ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
    } else {
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      if (s.type === "poly") ctx.closePath();
    }
  }
  flush();
  ctx.setLineDash([]);
  for (const draw of labels) draw();
  ctx.globalAlpha = 1;
}
