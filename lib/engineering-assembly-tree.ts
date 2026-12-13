import type { EngineeringProjectModel } from "./engineering";
import type { EngineeringPart } from "./engineering-parts";

export type EngineeringAssemblyGroup = {
  id: string;
  name: string;
  parts: EngineeringPart[];
  componentTypes: number;
  knownUnitCount: number;
  unspecifiedComponentTypes: number;
};

const groupNames: Partial<Record<EngineeringProjectModel["kind"], Record<string, string>>> = {
  electronics: {
    "PCB-BASE": "اللوحة الأساسية",
    "PCB-MCU": "المتحكمات",
    "PCB-PASSIVE": "المكونات السلبية",
    "PCB-CONN": "الموصلات"
  },
  mechanical: {
    "MECH-SHAFT": "المحاور والأعمدة",
    "MECH-FLANGE": "قواعد التثبيت",
    "MECH-HOLE": "ثقوب التثبيت",
    "MECH-FASTENER": "عناصر الربط"
  },
  wheelchair: {
    "WC-FRAME": "الهيكل",
    "WC-REAR-WHEEL": "العجلات",
    "WC-CASTER": "العجلات الدوارة",
    "WC-SEAT": "المقعد",
    "WC-FOOTREST": "مساند القدم",
    "WC-BRAKE": "أنظمة الكبح"
  },
  "hydraulic-seat": {
    "HS-PLATFORM": "منصة المقعد",
    "HS-RAIL": "التوجيه والحركة",
    "HS-CYLINDER": "النظام الهيدروليكي",
    "HS-PUMP": "النظام الهيدروليكي",
    "HS-CONTROL": "التحكم",
    "HS-LOCK": "أقفال التثبيت"
  },
  bicycle: {
    "BI-FRAME": "الهيكل",
    "BI-WHEEL": "العجلات",
    "BI-FORK": "التوجيه",
    "BI-CRANK": "نقل الحركة",
    "BI-CHAIN": "نقل الحركة",
    "BI-BRAKE": "أنظمة الكبح"
  },
  scooter: {
    "SC-FRAME": "الهيكل",
    "SC-WHEEL": "العجلات",
    "SC-MOTOR": "الدفع الكهربائي",
    "SC-BATTERY": "الطاقة",
    "SC-BRAKE": "أنظمة الكبح"
  },
  cup: {
    "CUP-BODY": "جسم الوعاء",
    "CUP-BASE": "القاعدة",
    "CUP-HANDLE": "المقبض"
  },
  "bus-model": {
    "BUS-BODY": "الهيكل الخارجي",
    "BUS-CHASSIS": "الشاسيه والقاعدة",
    "BUS-AXLE": "المحاور والعجلات",
    "BUS-WHEEL": "المحاور والعجلات",
    "BUS-DOOR": "الأبواب والنوافذ",
    "BUS-WINDOW": "الأبواب والنوافذ",
    "BUS-SEAT": "المقصورة والمقاعد"
  },
  caravan: {
    "RV-BODY": "الهيكل الخارجي",
    "RV-CHASSIS": "الشاسيه والمحاور",
    "RV-AXLE": "الشاسيه والمحاور",
    "RV-WHEEL": "الشاسيه والمحاور",
    "RV-DOOR": "الأبواب والنوافذ",
    "RV-WINDOW": "الأبواب والنوافذ",
    "RV-BED": "المعيشة الداخلية",
    "RV-KITCHEN": "المعيشة الداخلية",
    "RV-BATH": "المعيشة الداخلية",
    "RV-SOLAR": "الطاقة والخدمات",
    "RV-TANK": "الطاقة والخدمات"
  },
  "electric-heater": {
    "HT-BODY": "الغلاف والهيكل",
    "HT-ELEMENT": "منظومة التسخين",
    "HT-GUARD": "الحماية",
    "HT-CONTROL": "التحكم",
    "HT-BASE": "القاعدة والثبات"
  },
  microwave: {
    "MW-CABINET": "الغلاف الخارجي",
    "MW-CAVITY": "حجرة الجهاز",
    "MW-DOOR": "الباب والحماية",
    "MW-TURNTABLE": "منظومة الدوران",
    "MW-MAGNETRON": "منظومة التسخين",
    "MW-CONTROL": "التحكم"
  },
  "custom-product": {}
};

/** Groups a discipline's bill of components into a readable, derived assembly tree. */
export function buildEngineeringAssemblyGroups(
  kind: EngineeringProjectModel["kind"],
  parts: EngineeringPart[]
): EngineeringAssemblyGroup[] {
  const names = groupNames[kind] ?? {};
  const groups = new Map<string, EngineeringPart[]>();

  for (const part of parts) {
    const groupName = names[part.code] ??
      (part.code.startsWith("USER-") ? "مكونات مخصصة" : "مكونات أخرى");
    const group = groups.get(groupName) ?? [];
    group.push(part);
    groups.set(groupName, group);
  }

  return Array.from(groups, ([name, groupedParts]) => ({
    id: name,
    name,
    parts: groupedParts,
    componentTypes: groupedParts.length,
    knownUnitCount: groupedParts.reduce(
      (sum, part) => sum + (typeof part.quantity === "number" ? part.quantity : 0),
      0
    ),
    unspecifiedComponentTypes: groupedParts.filter(
      part => part.quantity === "غير محدد"
    ).length
  }));
}


export type EngineeringAssemblyNode = {
  id: string;
  parentId: string | null;
  nodeType: "assembly" | "subassembly" | "component";
  name: string;
  code?: string;
  quantity?: number | "غير محدد";
  specification?: string;
};

/** Builds explicit parent-child relationships for the derived bill of components. */
export function buildEngineeringAssemblyTree(
  kind: EngineeringProjectModel["kind"],
  parts: EngineeringPart[]
): EngineeringAssemblyNode[] {
  const groups = buildEngineeringAssemblyGroups(kind, parts);
  const rootId = `assembly:${kind}`;
  const nodes: EngineeringAssemblyNode[] = [{
    id: rootId,
    parentId: null,
    nodeType: "assembly",
    name: "التجميعة الرئيسية"
  }];

  groups.forEach((group, groupIndex) => {
    const groupId = `${rootId}:subassembly:${groupIndex + 1}`;
    nodes.push({
      id: groupId,
      parentId: rootId,
      nodeType: "subassembly",
      name: group.name
    });
    group.parts.forEach((part, partIndex) => {
      nodes.push({
        id: `${groupId}:component:${partIndex + 1}`,
        parentId: groupId,
        nodeType: "component",
        name: part.name,
        code: part.code,
        quantity: part.quantity,
        specification: part.specification
      });
    });
  });

  return nodes;
}

/** Checks structural relationships only; it does not certify physical fit or safety. */
export function validateEngineeringAssemblyTree(nodes: EngineeringAssemblyNode[]): string[] {
  const issues: string[] = [];
  const byId = new Map<string, EngineeringAssemblyNode>();

  for (const node of nodes) {
    if (byId.has(node.id)) issues.push(`duplicate-id:${node.id}`);
    else byId.set(node.id, node);
  }

  const roots = nodes.filter(node => node.parentId === null);
  if (roots.length !== 1 || roots[0]?.nodeType !== "assembly") {
    issues.push("invalid-root");
  }

  for (const node of nodes) {
    if (node.nodeType === "assembly" && node.parentId !== null) {
      issues.push(`assembly-has-parent:${node.id}`);
    }
    if (node.parentId === null) continue;
    const parent = byId.get(node.parentId);
    if (!parent) {
      issues.push(`missing-parent:${node.id}`);
      continue;
    }
    if (node.nodeType === "subassembly" && parent.nodeType !== "assembly") {
      issues.push(`invalid-subassembly-parent:${node.id}`);
    }
    if (node.nodeType === "component" && parent.nodeType !== "subassembly") {
      issues.push(`invalid-component-parent:${node.id}`);
    }
  }

  for (const node of nodes) {
    const visited = new Set<string>([node.id]);
    let parentId = node.parentId;
    while (parentId) {
      if (visited.has(parentId)) {
        issues.push(`cycle:${node.id}`);
        break;
      }
      visited.add(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }
  }

  return [...new Set(issues)];
}
