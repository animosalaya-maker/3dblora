import { maxOf, minOf } from "./array-bounds";
import { cadTextCorners, cadTextFrame } from "./cad-text";
import { DEFAULT_DIM_STYLE, effectiveStyle, formatDimension, linetypeDef, type CadDimStyle, type CadLayerStyle, type CadLinetype, type CadLinetypeDef } from "./cad-styles";
export type CadExportShape = {
  id: number;
  type: "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly" | "text";
  text?: string;
  points: { x: number; y: number }[];
  layer: string;
  linetype?: CadLinetype;
  lineweight?: number;
  color?: string;
  group?: number;
};
export type CadExportStyles = { layerStyles?: Record<string, CadLayerStyle>; dimStyle?: CadDimStyle; linetypes?: CadLinetypeDef[] };

/** DXF R2000 strings are code-page text; non-ASCII characters (Arabic, Ø, °) are written as \U+XXXX escapes. */
const dxfString = (value: string) => value.replace(/[^\x20-\x7e]/g, (char) => "\\U+" + char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0"));
const xmlText = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const sanitizeCadLayerName = (layer: string): string => {
  const cleaned = layer.replace(/[\r\n\u0000-\u001f\u007f]+/g, " ").replace(/[<>\/\\":;?*|=,]/g, "_").trim();
  return cleaned.slice(0, 255) || "0";
};

const validPoints = (shape: CadExportShape) =>
  shape.points.length >= 2 && shape.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));

/** 24-bit true colour for DXF group 420. */
const trueColor = (hex: string) => String(parseInt(hex.slice(1), 16));

export function buildCadDrawingDxf(shapes: CadExportShape[], styles: CadExportStyles = {}): string {
  const layerStyles = styles.layerStyles ?? {}, dimStyle = styles.dimStyle ?? DEFAULT_DIM_STYLE;
  const layerNames = [...new Set(["0", ...shapes.filter(validPoints).map((shape) => sanitizeCadLayerName(shape.layer))])];
  const styleOfLayer = (name: string) => Object.entries(layerStyles).find(([key]) => sanitizeCadLayerName(key) === name)?.[1] ?? {};
  // line types: CONTINUOUS plus every one used by a layer or an object
  const usedTypes = new Set<CadLinetype>(["continuous", ...shapes.flatMap(s => s.linetype ? [s.linetype] : []), ...Object.values(layerStyles).flatMap(l => l.linetype ? [l.linetype] : [])]);
  const out = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1015", "9", "$INSUNITS", "70", "4", "9", "$LWDISPLAY", "290", "1", "0", "ENDSEC",
    "0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LTYPE", "70", String(usedTypes.size)];
  const custom = styles.linetypes ?? [];
  const defs = [...new Map([...usedTypes].map(t => linetypeDef(t, custom)).map(d => [d.name, d])).values()];
  out.splice(out.indexOf("LTYPE") + 2, 1, String(defs.length));
  for (const def of defs) {
    const total = def.pattern.reduce((sum, v) => sum + Math.abs(v), 0);
    out.push("0", "LTYPE", "2", dxfString(def.name), "70", "0", "3", dxfString(def.text), "72", "65", "73", String(def.pattern.length), "40", String(total));
    for (const v of def.pattern) out.push("49", String(v), "74", "0");
  }
  out.push("0", "ENDTAB", "0", "TABLE", "2", "LAYER", "70", String(layerNames.length));
  for (const name of layerNames) {
    const ls = styleOfLayer(name);
    out.push("0", "LAYER", "2", name, "70", "0", "62", "7", "6", linetypeDef(ls.linetype, custom).name);
    if (ls.lineweight) out.push("370", String(Math.round(ls.lineweight * 100)));
    if (ls.color) out.push("420", trueColor(ls.color));
  }
  out.push("0", "ENDTAB", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES");
  for (const shape of shapes) {
    if (!validPoints(shape)) continue;
    const startIndex = out.length;
    emitShape(shape);
    // the object's own line type / weight / colour after each entity's layer (group 8); none means ByLayer
    const extra = [...(shape.linetype ? ["6", linetypeDef(shape.linetype, custom).name] : []), ...(shape.lineweight ? ["370", String(Math.round(shape.lineweight * 100))] : []), ...(shape.color ? ["420", trueColor(shape.color)] : [])];
    if (extra.length) for (let i = out.length - 2; i >= startIndex; i -= 2) if (out[i] === "8" && out[i - 2] === "0") out.splice(i + 2, 0, ...extra);
  }
  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\r\n") + "\r\n";

  function emitShape(shape: CadExportShape) {
    const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]];
    if (shape.type === "text") {
      const text = shape.text ?? "";
      if (!text) return;
      const { anchor, height, rotation } = cadTextFrame(shape.points);
      const layer = sanitizeCadLayerName(shape.layer);
      if (text.includes("\n")) {
        // MTEXT: attachment 1 = top-left, so insert at the top of the first line; direction via 11/21.
        const angle = rotation * Math.PI / 180;
        const topX = anchor.x - Math.sin(angle) * height, topY = -anchor.y + Math.cos(angle) * height;
        out.push("0", "MTEXT", "8", layer, "10", String(topX), "20", String(topY), "30", "0", "40", String(height), "71", "1", "11", String(Math.cos(angle)), "21", String(Math.sin(angle)), "31", "0", "1", dxfString(text.replace(/\\/g, "\\\\").replace(/\n/g, "\\P")));
      } else {
        out.push("0", "TEXT", "8", layer, "10", String(anchor.x), "20", String(-anchor.y), "30", "0", "40", String(height), "50", String(rotation), "1", dxfString(text));
      }
      return;
    }
    if (shape.type === "line" || shape.type === "dimension") {
      out.push("0", "LINE", "8", sanitizeCadLayerName(shape.layer), "10", String(a.x), "20", String(-a.y), "30", "0", "11", String(b.x), "21", String(-b.y), "31", "0");
      if (shape.type === "dimension") {
        out.push("0", "TEXT", "8", sanitizeCadLayerName(shape.layer), "10", String((a.x + b.x) / 2), "20", String(-((a.y + b.y) / 2)), "30", "0", "40", "12", "1", formatDimension(Math.hypot(b.x - a.x, b.y - a.y), dimStyle));
      }
    } else if (shape.type === "rect") {
      const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
      out.push("0", "LWPOLYLINE", "8", sanitizeCadLayerName(shape.layer), "90", "4", "70", "1", "10", String(x1), "20", String(-y1), "10", String(x2), "20", String(-y1), "10", String(x2), "20", String(-y2), "10", String(x1), "20", String(-y2));
    } else if (shape.type === "circle") {
      const radius = Math.hypot(b.x - a.x, b.y - a.y);
      if (radius > 0) out.push("0", "CIRCLE", "8", sanitizeCadLayerName(shape.layer), "10", String(a.x), "20", String(-a.y), "30", "0", "40", String(radius));
    } else {
      out.push("0", "LWPOLYLINE", "8", sanitizeCadLayerName(shape.layer), "90", String(shape.points.length), "70", shape.type === "poly" ? "1" : "0");
      for (const point of shape.points) out.push("10", String(point.x), "20", String(-point.y));
    }
  }
}

export function buildCadDrawingSvg(shapes: CadExportShape[], styles: CadExportStyles = {}): string {
  const dimStyle = styles.dimStyle ?? DEFAULT_DIM_STYLE;
  const elements = shapes.filter(validPoints).map((shape) => {
    const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]];
    const st = effectiveStyle(shape, styles.layerStyles?.[shape.layer], "#000000", styles.linetypes);
    const stroke = '" stroke="' + (shape.color ?? styles.layerStyles?.[shape.layer]?.color ?? "black") + '"' + (st.lineweight ? ' stroke-width="' + st.lineweight + '"' : "") + (st.dash && shape.type !== "dimension" ? ' stroke-dasharray="' + st.dash + '"' : "") + '/>';
    if (shape.type === "text") {
      const { anchor, height, rotation } = cadTextFrame(shape.points);
      const lines = (shape.text ?? "").split("\n");
      const spans = lines.map((line, index) => '<tspan x="' + anchor.x + '" dy="' + (index ? height * 1.4 : 0) + '">' + xmlText(line) + "</tspan>").join("");
      return '<text x="' + anchor.x + '" y="' + anchor.y + '" font-size="' + height + '" fill="black" transform="rotate(' + (-rotation) + " " + anchor.x + " " + anchor.y + ')">' + spans + "</text>";
    }
    if (shape.type === "line" || shape.type === "dimension") {
      const line = '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + stroke;
      if (shape.type !== "dimension") return line;
      const label = formatDimension(Math.hypot(b.x - a.x, b.y - a.y), dimStyle);
      return line + '<text x="' + ((a.x + b.x) / 2) + '" y="' + ((a.y + b.y) / 2 - 8) + '" font-size="12" fill="black">' + label + '</text>';
    }
    if (shape.type === "rect") return '<rect x="' + Math.min(a.x, b.x) + '" y="' + Math.min(a.y, b.y) + '" width="' + Math.abs(b.x - a.x) + '" height="' + Math.abs(b.y - a.y) + '" fill="none' + stroke;
    if (shape.type === "circle") return '<circle cx="' + a.x + '" cy="' + a.y + '" r="' + Math.hypot(b.x - a.x, b.y - a.y) + '" fill="none' + stroke;
    const points = shape.points.map((point) => point.x + "," + point.y).join(" ");
    return shape.type === "poly"
      ? '<polygon points="' + points + '" fill="none' + stroke
      : '<polyline points="' + points + '" fill="none' + stroke;
  }).join("");
  const points = shapes.filter(validPoints).flatMap(shape => shape.type === "text" ? cadTextCorners(shape.points, shape.text ?? "") : shape.points);
  if (!points.length) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 620">' + elements + "</svg>";
  const minX = minOf(points.map(point => point.x));
  const maxX = maxOf(points.map(point => point.x));
  const minY = minOf(points.map(point => point.y));
  const maxY = maxOf(points.map(point => point.y));
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const padding = Math.max(10, Math.max(width, height) * 0.05);
  const viewBox = [minX - padding, minY - padding, width + padding * 2, height + padding * 2].join(" ");
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + viewBox + '">' + elements + "</svg>";
}
