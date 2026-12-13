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
