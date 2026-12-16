import type { CadPoint } from "./cad-drawing-geometry";

/**
 * BELORA Draft command line (AutoCAD-style typed input).
 *
 * Points:   `x,y` absolute · `@dx,dy` relative to the last point · `@length<angle` polar relative · `length<angle` polar from 0,0
 * Numbers:  a bare number is a radius (circle), a length along the cursor direction (line/dimension) or the offset distance
 * Commands: L/LINE, REC/RECTANGLE, C/CIRCLE, A/ARC, PL/POLY, DIM, T/DT/TEXT/MT, O/OFFSET, TR/TRIM, MI/MIRROR, CO/CP/COPY, E/ERASE/DEL,
 *           U/UNDO, REDO, Z/ZE/FIT, RO <degrees>, S/SELECT. An empty entry finishes the current command (Enter).
 * Angles are in degrees, counter-clockwise from the positive X axis as seen on screen (0° right, 90° up).
 * The drawing's Y axis grows downwards, so "up" on screen is negative Y.
 */

export type CadCommandTool = "select" | "line" | "rect" | "circle" | "arc" | "poly" | "dimension" | "text" | "offset" | "trim";

export type CadCommandAction =
  | { kind: "tool"; tool: CadCommandTool }
  | { kind: "point"; point: CadPoint }
  | { kind: "number"; value: number }
  | { kind: "rotate"; degrees: number }
  | { kind: "action"; name: "undo" | "redo" | "delete" | "fit" | "duplicate" | "mirror" | "finish" }
  | { kind: "error"; message: string };

const NUMBER = "[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)";
const MAX = 10000000;

const COMMANDS: Record<string, CadCommandAction> = {
  L: { kind: "tool", tool: "line" }, LINE: { kind: "tool", tool: "line" },
  REC: { kind: "tool", tool: "rect" }, RECT: { kind: "tool", tool: "rect" }, RECTANGLE: { kind: "tool", tool: "rect" },
  C: { kind: "tool", tool: "circle" }, CIRCLE: { kind: "tool", tool: "circle" },
  A: { kind: "tool", tool: "arc" }, ARC: { kind: "tool", tool: "arc" },
  PL: { kind: "tool", tool: "poly" }, POL: { kind: "tool", tool: "poly" }, POLY: { kind: "tool", tool: "poly" }, POLYGON: { kind: "tool", tool: "poly" },
  DIM: { kind: "tool", tool: "dimension" }, DIMLINEAR: { kind: "tool", tool: "dimension" },
  T: { kind: "tool", tool: "text" }, TEXT: { kind: "tool", tool: "text" }, DT: { kind: "tool", tool: "text" }, MT: { kind: "tool", tool: "text" }, MTEXT: { kind: "tool", tool: "text" },
  O: { kind: "tool", tool: "offset" }, OFFSET: { kind: "tool", tool: "offset" },
  TR: { kind: "tool", tool: "trim" }, TRIM: { kind: "tool", tool: "trim" },
  S: { kind: "tool", tool: "select" }, SELECT: { kind: "tool", tool: "select" },
  MI: { kind: "action", name: "mirror" }, MIRROR: { kind: "action", name: "mirror" },
  CO: { kind: "action", name: "duplicate" }, CP: { kind: "action", name: "duplicate" }, COPY: { kind: "action", name: "duplicate" },
  E: { kind: "action", name: "delete" }, ERASE: { kind: "action", name: "delete" }, DEL: { kind: "action", name: "delete" },
  U: { kind: "action", name: "undo" }, UNDO: { kind: "action", name: "undo" }, REDO: { kind: "action", name: "redo" },
  Z: { kind: "action", name: "fit" }, ZE: { kind: "action", name: "fit" }, FIT: { kind: "action", name: "fit" }
};

function checked(point: CadPoint): CadCommandAction {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || Math.abs(point.x) > MAX || Math.abs(point.y) > MAX) {
    return { kind: "error", message: "الإحداثيات خارج الحدود المسموحة (±10000000 mm)." };
  }
  return { kind: "point", point: { x: round(point.x), y: round(point.y) } };
}

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6 || 0;
}

function polar(origin: CadPoint, length: number, angleDegrees: number): CadPoint {
  const radians = angleDegrees * Math.PI / 180;
  return { x: origin.x + length * Math.cos(radians), y: origin.y - length * Math.sin(radians) };
}

/** Parses one command-line entry. `lastPoint` is the previous point of the current command (for @ input). */
export function parseCadCommand(input: string, lastPoint: CadPoint | null): CadCommandAction {
  const text = input.trim().replace(/[،٫]/g, ",").replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (!text) return { kind: "action", name: "finish" };

  const command = COMMANDS[text.toUpperCase()];
  if (command) return command;

  const rotate = text.match(new RegExp(`^(?:RO|ROTATE)\\s+(${NUMBER})$`, "i"));
  if (rotate) return { kind: "rotate", degrees: Number(rotate[1]) };

  const relative = text.startsWith("@");
  const body = relative ? text.slice(1).trim() : text;

  const cartesian = body.match(new RegExp(`^(${NUMBER})\\s*,\\s*(${NUMBER})$`));
  if (cartesian) {
    const x = Number(cartesian[1]), y = Number(cartesian[2]);
    if (!relative) return checked({ x, y });
    if (!lastPoint) return { kind: "error", message: "حدد نقطة البداية أولاً قبل الإدخال النسبي @." };
    return checked({ x: lastPoint.x + x, y: lastPoint.y + y });
  }

  const polarMatch = body.match(new RegExp(`^(${NUMBER})\\s*<\\s*(${NUMBER})$`));
  if (polarMatch) {
    const length = Number(polarMatch[1]), angle = Number(polarMatch[2]);
    if (relative && !lastPoint) return { kind: "error", message: "حدد نقطة البداية أولاً قبل الإدخال القطبي @الطول<الزاوية." };
    return checked(polar(relative && lastPoint ? lastPoint : { x: 0, y: 0 }, length, angle));
  }

  if (!relative && new RegExp(`^${NUMBER}$`).test(body)) {
    const value = Number(body);
    if (!Number.isFinite(value) || Math.abs(value) > MAX) return { kind: "error", message: "الرقم خارج الحدود المسموحة." };
    return { kind: "number", value };
  }

  return { kind: "error", message: "أمر غير معروف: «" + input.trim() + "». أمثلة: L ، 100,50 ، @200,0 ، @500<90 ، C ثم 50." };
}

/** A point `length` mm from `origin` towards `toward` (direct distance entry). */
export function pointTowards(origin: CadPoint, toward: CadPoint, length: number): CadPoint | null {
  const dx = toward.x - origin.x, dy = toward.y - origin.y, distance = Math.hypot(dx, dy);
  if (distance < 1e-9 || !Number.isFinite(length) || length <= 0) return null;
  return { x: round(origin.x + dx / distance * length), y: round(origin.y + dy / distance * length) };
}
