// Two-view CAD drawing (top and front) generated from a library item's published dimensions.
import type { CadExportShape } from "./cad-drawing-export";
import type { StudioPart } from "./library";

const GAP = 30;
const fmt = (value: number) => (Math.round(value * 100) / 100).toString();

function circle(id: number, cx: number, cy: number, r: number, layer: string): CadExportShape {
  return { id, type: "circle", points: [{ x: cx, y: cy }, { x: cx + r, y: cy }], layer };
}
function rect(id: number, x: number, y: number, w: number, h: number, layer: string): CadExportShape {
  return { id, type: "rect", points: [{ x, y }, { x: x + w, y: y + h }], layer };
}
function line(id: number, x1: number, y1: number, x2: number, y2: number, layer: string): CadExportShape {
  return { id, type: "line", points: [{ x: x1, y: y1 }, { x: x2, y: y2 }], layer };
}
function text(id: number, x: number, y: number, value: string, height: number, layer = "Text"): CadExportShape {
  return { id, type: "text", text: value, points: [{ x, y }, { x, y: y - height }], layer };
}
function dimension(id: number, x1: number, y1: number, x2: number, y2: number): CadExportShape {
  return { id, type: "dimension", points: [{ x: x1, y: y1 }, { x: x2, y: y2 }], layer: "Dimensions" };
}

/**
 * Top view above, front view below, with overall dimensions and a title. Units are millimetres.
 * Only the item's published dimensions are drawn; nothing is invented.
 */
export function libraryPartDrawing(part: StudioPart): CadExportShape[] {
  const { width, height, depth } = part.dimensions;
  const shapes: CadExportShape[] = [];
  let id = 1;
  const next = () => id++;
  const textHeight = Math.max(2.5, Math.min(12, width / 12));
  const frontY = (part.shape === "box" ? depth : width) + GAP + textHeight * 2;
  shapes.push(text(next(), 0, -textHeight * 3, part.code + " · " + part.name, textHeight * 1.2));
  shapes.push(text(next(), 0, -textHeight * 1.4, "TOP / منظر علوي", textHeight * 0.8));
  shapes.push(text(next(), 0, frontY - textHeight * 1.4, "FRONT / منظر أمامي", textHeight * 0.8));
  if (part.shape === "box") {
    shapes.push(rect(next(), 0, 0, width, depth, "Outline"));
    shapes.push(dimension(next(), 0, depth + textHeight, width, depth + textHeight));
    shapes.push(dimension(next(), width + textHeight, 0, width + textHeight, depth));
    shapes.push(rect(next(), 0, frontY, width, height, "Outline"));
    shapes.push(dimension(next(), width + textHeight, frontY, width + textHeight, frontY + height));
  } else {
    const r = width / 2;
    shapes.push(circle(next(), r, r, r, "Outline"));
    shapes.push(line(next(), r - r * 1.15, r, r + r * 1.15, r, "Center"));
    shapes.push(line(next(), r, r - r * 1.15, r, r + r * 1.15, "Center"));
    if (part.shape === "ring") shapes.push(circle(next(), r, r, depth / 2, "Outline"));
    shapes.push(dimension(next(), 0, width + textHeight, width, width + textHeight));
    shapes.push(text(next(), width + textHeight, r, "Ø" + fmt(width) + (part.shape === "ring" ? " / Ø" + fmt(depth) : ""), textHeight));
    shapes.push(rect(next(), 0, frontY, width, height, "Outline"));
    if (part.shape === "ring") {
      const inner = (width - depth) / 2;
      shapes.push(line(next(), inner, frontY, inner, frontY + height, "Hidden"));
      shapes.push(line(next(), width - inner, frontY, width - inner, frontY + height, "Hidden"));
    }
    shapes.push(line(next(), r, frontY - textHeight, r, frontY + height + textHeight, "Center"));
    shapes.push(dimension(next(), width + textHeight, frontY, width + textHeight, frontY + height));
  }
  shapes.push(text(next(), 0, frontY + height + textHeight * 3, "mm · " + part.specification.slice(0, 120), textHeight * 0.7));
  return shapes;
}

/** Safe download name from a library code. */
export function libraryCadFileName(code: string, extension: "dxf" | "svg"): string {
  return (code.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "library-item") + "." + extension;
}
