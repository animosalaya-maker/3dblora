import { cadTextCorners, cadTextFrame } from "./cad-text";
export type CadExportShape = {
  id: number;
  type: "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly" | "text";
  text?: string;
  points: { x: number; y: number }[];
  layer: string;
};

/** DXF R2000 strings are code-page text; non-ASCII characters (Arabic, Ø, °) are written as \U+XXXX escapes. */
const dxfString = (value: string) => value.replace(/[^\x20-\x7e]/g, (char) => "\\U+" + char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0"));
const xmlText = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const sanitizeCadLayerName = (layer: string): string => {
  const cleaned = layer.replace(/[\r\n\u0000-\u001f\u007f]+/g, " ").replace(/[<>\/\\":;?*|=,]/g, "_").trim();
  return cleaned.slice(0, 255) || "0";
};

const validPoints = (shape: CadExportShape) =>
  shape.points.length >= 2 && shape.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));

export function buildCadDrawingDxf(shapes: CadExportShape[]): string {
  const layerNames = [...new Set(["0", ...shapes.filter(validPoints).map((shape) => sanitizeCadLayerName(shape.layer))])];
  const out = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1015", "9", "$INSUNITS", "70", "4", "0", "ENDSEC",
    "0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", "70", String(layerNames.length)];
  for (const name of layerNames) out.push("0", "LAYER", "2", name, "70", "0", "62", "7", "6", "CONTINUOUS");
  out.push("0", "ENDTAB", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES");
  for (const shape of shapes) {
    if (!validPoints(shape)) continue;
    const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]];
    if (shape.type === "text") {
      const text = shape.text ?? "";
      if (!text) continue;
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
      continue;
    }
    if (shape.type === "line" || shape.type === "dimension") {
      out.push("0", "LINE", "8", sanitizeCadLayerName(shape.layer), "10", String(a.x), "20", String(-a.y), "30", "0", "11", String(b.x), "21", String(-b.y), "31", "0");
      if (shape.type === "dimension") {
        out.push("0", "TEXT", "8", sanitizeCadLayerName(shape.layer), "10", String((a.x + b.x) / 2), "20", String(-((a.y + b.y) / 2)), "30", "0", "40", "12", "1", Math.hypot(b.x - a.x, b.y - a.y).toFixed(1) + " mm");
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
  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\r\n") + "\r\n";
}

export function buildCadDrawingSvg(shapes: CadExportShape[]): string {
  const elements = shapes.filter(validPoints).map((shape) => {
    const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]];
    if (shape.type === "text") {
      const { anchor, height, rotation } = cadTextFrame(shape.points);
      const lines = (shape.text ?? "").split("\n");
      const spans = lines.map((line, index) => '<tspan x="' + anchor.x + '" dy="' + (index ? height * 1.4 : 0) + '">' + xmlText(line) + "</tspan>").join("");
      return '<text x="' + anchor.x + '" y="' + anchor.y + '" font-size="' + height + '" fill="black" transform="rotate(' + (-rotation) + " " + anchor.x + " " + anchor.y + ')">' + spans + "</text>";
    }
    if (shape.type === "line" || shape.type === "dimension") {
      const line = '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="black"/>';
      if (shape.type !== "dimension") return line;
      const label = Math.hypot(b.x - a.x, b.y - a.y).toFixed(1) + " mm";
      return line + '<text x="' + ((a.x + b.x) / 2) + '" y="' + ((a.y + b.y) / 2 - 8) + '" font-size="12" fill="black">' + label + '</text>';
    }
    if (shape.type === "rect") return '<rect x="' + Math.min(a.x, b.x) + '" y="' + Math.min(a.y, b.y) + '" width="' + Math.abs(b.x - a.x) + '" height="' + Math.abs(b.y - a.y) + '" fill="none" stroke="black"/>';
    if (shape.type === "circle") return '<circle cx="' + a.x + '" cy="' + a.y + '" r="' + Math.hypot(b.x - a.x, b.y - a.y) + '" fill="none" stroke="black"/>';
    const points = shape.points.map((point) => point.x + "," + point.y).join(" ");
    return shape.type === "poly"
      ? '<polygon points="' + points + '" fill="none" stroke="black"/>'
      : '<polyline points="' + points + '" fill="none" stroke="black"/>';
  }).join("");
  const points = shapes.filter(validPoints).flatMap(shape => shape.type === "text" ? cadTextCorners(shape.points, shape.text ?? "") : shape.points);
  if (!points.length) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 620">' + elements + "</svg>";
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y));
  const maxY = Math.max(...points.map(point => point.y));
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const padding = Math.max(10, Math.max(width, height) * 0.05);
  const viewBox = [minX - padding, minY - padding, width + padding * 2, height + padding * 2].join(" ");
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + viewBox + '">' + elements + "</svg>";
}
