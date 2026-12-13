import { z } from "zod";

export const electronicsComponentTypes = ["resistor", "capacitor", "led", "diode", "ic", "connector", "switch", "battery", "regulator"] as const;
export type ElectronicsComponentType = typeof electronicsComponentTypes[number];

export const electronicsPinCounts: Record<ElectronicsComponentType, number> = {
  resistor: 2, capacitor: 2, led: 2, diode: 2, ic: 8, connector: 2, switch: 2, battery: 2, regulator: 3
};

export const electronicsComponentLabels: Record<ElectronicsComponentType, string> = {
  resistor: "مقاومة", capacitor: "مكثف", led: "LED", diode: "دايود", ic: "دائرة متكاملة",
  connector: "موصل", switch: "مفتاح", battery: "بطارية", regulator: "منظم جهد"
};

export const electronicsComponentSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  ref: z.string().regex(/^[A-Z]{1,3}[0-9]{1,3}$/),
  type: z.enum(electronicsComponentTypes),
  value: z.string().trim().max(80),
  x: z.number().finite().min(0).max(10000),
  y: z.number().finite().min(0).max(10000),
  rotation: z.number().int().min(0).max(270).refine(v => v % 90 === 0)
}).strict();

export const electronicsEndpointSchema = z.object({
  componentId: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  pin: z.number().int().min(1).max(8)
}).strict();

export const electronicsWireSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
  from: electronicsEndpointSchema,
  to: electronicsEndpointSchema
}).strict();

export const electronicsDesignSchema = z.object({
  schemaVersion: z.literal(1),
  components: z.array(electronicsComponentSchema).max(200),
  wires: z.array(electronicsWireSchema).max(500)
}).strict();

export type ElectronicsComponent = z.infer<typeof electronicsComponentSchema>;
export type ElectronicsEndpoint = z.infer<typeof electronicsEndpointSchema>;
export type ElectronicsWire = z.infer<typeof electronicsWireSchema>;
export type ElectronicsDesign = z.infer<typeof electronicsDesignSchema>;

export const emptyElectronicsDesign: ElectronicsDesign = { schemaVersion: 1, components: [], wires: [] };

export type ElectronicsIssue = { code: string; message: string; severity: "error" | "warning" };

export function electronicsPinExists(design: ElectronicsDesign, endpoint: ElectronicsEndpoint): boolean {
  const component = design.components.find(item => item.id === endpoint.componentId);
  return !!component && endpoint.pin >= 1 && endpoint.pin <= electronicsPinCounts[component.type];
}

/** Validates board placement and schematic connectivity. This is a design-rule precheck, not ERC/DRC certification. */
export function validateElectronicsDesign(
  design: ElectronicsDesign,
  board: { width: number; depth: number }
): ElectronicsIssue[] {
  const issues: ElectronicsIssue[] = [];
  const ids = new Set<string>();
  const refs = new Set<string>();
  const pinUse = new Map<string, number>();
  const componentById = new Map(design.components.map(item => [item.id, item]));

  for (const component of design.components) {
    if (ids.has(component.id)) issues.push({ code: "duplicate-id", message: "معرّف مكوّن مكرر: " + component.id, severity: "error" });
    ids.add(component.id);
    if (refs.has(component.ref)) issues.push({ code: "duplicate-ref", message: "مرجع مكوّن مكرر: " + component.ref, severity: "error" });
    refs.add(component.ref);
    const halfW = component.type === "ic" ? 10 : 7;
    const halfH = component.type === "ic" ? 8 : component.type === "regulator" ? 7 : 5;
    if (component.x - halfW < 0 || component.x + halfW > board.width || component.y - halfH < 0 || component.y + halfH > board.depth) {
      issues.push({ code: "outside-board", message: component.ref + " خارج حدود اللوحة.", severity: "error" });
    }
  }

  const wireIds = new Set<string>();
  const connections = new Set<string>();
  for (const wire of design.wires) {
    if (wireIds.has(wire.id)) issues.push({ code: "duplicate-wire-id", message: "معرّف سلك مكرر: " + wire.id, severity: "error" });
    wireIds.add(wire.id);
    const from = componentById.get(wire.from.componentId);
    const to = componentById.get(wire.to.componentId);
    if (!from || !to || !electronicsPinExists(design, wire.from) || !electronicsPinExists(design, wire.to)) {
      issues.push({ code: "invalid-pin", message: "سلك " + wire.id + " يشير إلى طرف غير موجود.", severity: "error" });
      continue;
    }
    if (wire.from.componentId === wire.to.componentId && wire.from.pin === wire.to.pin) {
      issues.push({ code: "self-connection", message: "لا يمكن توصيل الطرف بنفسه.", severity: "error" });
    }
    const a = wire.from.componentId + ":" + wire.from.pin;
    const b = wire.to.componentId + ":" + wire.to.pin;
    const key = [a, b].sort().join("|");
    if (connections.has(key)) issues.push({ code: "duplicate-wire", message: "هناك توصيل مكرر بين الطرفين.", severity: "error" });
    connections.add(key);
    pinUse.set(a, (pinUse.get(a) ?? 0) + 1);
    pinUse.set(b, (pinUse.get(b) ?? 0) + 1);
  }

  for (const component of design.components) {
    const connected = Array.from({ length: electronicsPinCounts[component.type] }, (_, index) => pinUse.has(component.id + ":" + (index + 1))).some(Boolean);
    if (!connected) issues.push({ code: "unconnected", message: component.ref + " غير متصل بأي شبكة.", severity: "warning" });
  }
  return issues;
}

function csvCell(value: string): string {
  const safe = /^[\\s]*[=+\\-@]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function electronicsBomCsv(design: ElectronicsDesign): string {
  const rows = [["Reference", "Type", "Value", "Quantity"]];
  for (const item of design.components) rows.push([item.ref, item.type, item.value, "1"]);
  return rows.map(row => row.map(csvCell).join(",")).join("\\r\\n") + "\\r\\n";
}

export function electronicsNetlistCsv(design: ElectronicsDesign): string {
  const parent = new Map<string, string>();
  const find = (value: string): string => {
    const current = parent.get(value);
    if (!current) { parent.set(value, value); return value; }
    if (current === value) return value;
    const root = find(current);
    parent.set(value, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent.set(rootB, rootA);
  };
  for (const wire of design.wires) {
    if (!electronicsPinExists(design, wire.from) || !electronicsPinExists(design, wire.to)) continue;
    union(wire.from.componentId + ":" + wire.from.pin, wire.to.componentId + ":" + wire.to.pin);
  }
  const refs = new Map(design.components.map(item => [item.id, item.ref]));
  const groups = new Map<string, Array<{ ref: string; pin: number }>>();
  for (const key of parent.keys()) {
    const [componentId, pinText] = key.split(":");
    const ref = refs.get(componentId);
    if (!ref) continue;
    const root = find(key);
    const group = groups.get(root) ?? [];
    group.push({ ref, pin: Number(pinText) });
    groups.set(root, group);
  }
  const rows = [["Net", "Reference", "Pin"]];
  let netNumber = 1;
  for (const members of groups.values()) {
    members.sort((a, b) => a.ref.localeCompare(b.ref) || a.pin - b.pin);
    for (const member of members) rows.push(["N" + netNumber, member.ref, String(member.pin)]);
    netNumber++;
  }
  return rows.map(row => row.map(value => '"' + value.replace(/"/g, '""') + '"').join(",")).join("\r\n") + "\r\n";
}
