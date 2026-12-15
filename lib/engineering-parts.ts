import type { EngineeringProjectModel } from "./engineering";

export type EngineeringPart = {
  code: string;
  name: string;
  quantity: number | "غير محدد";
  specification: string;
  status: "concept-only";
  shape?: "box" | "cylinder" | "ring";
  dimensions?: { width: number; height: number; depth: number };
  position?: { x: number; y: number; z: number };
};

export function buildEngineeringPartsList(model: EngineeringProjectModel): EngineeringPart[] {
  const { kind, dimensions, parameters } = model;
  let standardParts: EngineeringPart[];
  if (kind === "wheelchair") standardParts = [
    { code: "WC-FRAME", name: "هيكل رئيسي", quantity: 1, specification: `غلاف أبعاد المشروع ${dimensions.width}×${dimensions.height}×${dimensions.depth} mm`, status: "concept-only" },
    { code: "WC-REAR-WHEEL", name: "عجلة خلفية", quantity: 2, specification: `قطر اسمي مدخل ${parameters.wheelDiameter ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "WC-SEAT", name: "قاعدة المقعد", quantity: 1, specification: `عرض مدخل ${parameters.seatWidth ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "WC-CASTER", name: "عجلة أمامية دوارة", quantity: 2, specification: `قطر مدخل ${parameters.casterDiameter ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "WC-FOOTREST", name: "مسند قدم", quantity: 2, specification: "الأبعاد والتحميل بحاجة إلى تحقق هندسي", status: "concept-only" },
    { code: "WC-BRAKE", name: "مجموعة فرامل", quantity: 2, specification: "اختيار الآلية والتحقق من الأداء غير منفذ", status: "concept-only" }
  ];
  else if (kind === "hydraulic-seat") standardParts = [
    { code: "HS-PLATFORM", name: "منصة المقعد", quantity: 1, specification: `منصة ${dimensions.width}×${dimensions.depth} mm`, status: "concept-only" },
    { code: "HS-RAIL", name: "سكك انزلاق جانبية", quantity: 2, specification: "قضبان مع أقفال تثبيت ميكانيكية", status: "concept-only" },
    { code: "HS-CYLINDER", name: "أسطوانة هيدروليكية", quantity: 1, specification: `مشوار ${parameters.hydraulicStroke ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "HS-PUMP", name: "مضخة هيدروليكية", quantity: 1, specification: "ضغط وتدفق يحددان بعد حساب الحمولة", status: "concept-only" },
    { code: "HS-CONTROL", name: "صمامات ووحدة تحكم", quantity: 1, specification: "رفع وخفض وإيقاف طوارئ", status: "concept-only" },
    { code: "HS-LOCK", name: "أقفال أمان", quantity: 2, specification: "منع الهبوط غير المقصود", status: "concept-only" }
  ];
  else if (kind === "bicycle") standardParts = [
    { code: "BI-FRAME", name: "هيكل الدراجة", quantity: 1, specification: `قاعدة عجلات ${parameters.wheelbase ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "BI-WHEEL", name: "عجلة", quantity: 2, specification: `قطر ${parameters.wheelDiameter ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "BI-FORK", name: "شوكة أمامية", quantity: 1, specification: "محور وتثبيت العجلة الأمامية", status: "concept-only" },
    { code: "BI-CRANK", name: "كرنك ودواسات", quantity: 1, specification: "مجموعة نقل الحركة", status: "concept-only" },
    { code: "BI-CHAIN", name: "سلسلة وتروس", quantity: 1, specification: "عدد الأسنان ونسب النقل بحاجة إلى اختيار", status: "concept-only" },
    { code: "BI-BRAKE", name: "فرامل", quantity: 2, specification: "اختيار نوع الفرامل والتحقق من الأداء", status: "concept-only" }
  ];
  else if (kind === "scooter") standardParts = [
    { code: "SC-FRAME", name: "هيكل السكوتر", quantity: 1, specification: `قاعدة عجلات ${parameters.wheelbase ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "SC-WHEEL", name: "عجلة", quantity: 2, specification: `قطر ${parameters.wheelDiameter ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "SC-MOTOR", name: "محرك كهربائي", quantity: 1, specification: `قدرة ${parameters.motorPower ?? "غير محدد"} W`, status: "concept-only" },
    { code: "SC-BATTERY", name: "بطارية", quantity: 1, specification: "الجهد والسعة ونظام الحماية غير محدد", status: "concept-only" },
    { code: "SC-BRAKE", name: "فرامل", quantity: 2, specification: "تحتاج تحقق حراري وميكانيكي", status: "concept-only" }
  ];
  else if (kind === "bus-model") standardParts = [
    { code: "BUS-BODY", name: "الهيكل الخارجي للباص", quantity: 1, specification: `${dimensions.depth}×${dimensions.width}×${dimensions.height} mm · نموذج تصوري`, status: "concept-only" },
    { code: "BUS-CHASSIS", name: "الشاسيه / القاعدة", quantity: 1, specification: "يلزم تحليل أحمال وصلابة واعتماد هندسي قبل التصنيع", status: "concept-only" },
    { code: "BUS-AXLE", name: "محور العجلات", quantity: 2, specification: "مواضع أولية؛ يلزم توزيع الوزن وحمولة المحاور", status: "concept-only" },
    { code: "BUS-WHEEL", name: "عجلة", quantity: 4, specification: "عجلتان على كل محور في النموذج التصوري الحالي", status: "concept-only" },
    { code: "BUS-DOOR", name: "باب ركاب", quantity: parameters.doorCount ?? "غير محدد", specification: "الآلية والخلوص ومخارج الطوارئ تحتاج تصميم تفصيلي", status: "concept-only" },
    { code: "BUS-SEAT", name: "مقعد ركاب", quantity: parameters.seatCount ?? "غير محدد", specification: `السعة المستهدفة ${parameters.passengerCapacity ?? "غير محدد"} راكب؛ توزيع المقاعد أولي`, status: "concept-only" },
    { code: "BUS-WINDOW", name: "نافذة جانبية", quantity: parameters.windowCount ?? "غير محدد", specification: "الأبعاد ومخارج الطوارئ حسب نوع الباص والأنظمة المعتمدة", status: "concept-only" }
  ];
  else if (kind === "caravan") standardParts = [
    { code: "RV-BODY", name: "هيكل الكرفان", quantity: 1, specification: `${dimensions.depth}×${dimensions.width}×${dimensions.height} mm · نموذج تصوري`, status: "concept-only" },
    { code: "RV-CHASSIS", name: "الشاسيه السفلي", quantity: 1, specification: "يلزم حساب الوزن المقطور ومقاومة الالتواء ونقاط الربط", status: "concept-only" },
    { code: "RV-AXLE", name: "محور", quantity: parameters.axleCount ?? 2, specification: "عدد المحاور مدخل من إعدادات المشروع؛ يلزم حساب توزيع الحمولة", status: "concept-only" },
    { code: "RV-WHEEL", name: "عجلة", quantity: (parameters.axleCount ?? 2) * 2, specification: "عجلتان لكل محور في النموذج التصوري", status: "concept-only" },
    { code: "RV-DOOR", name: "باب دخول", quantity: parameters.doorCount ?? 1, specification: "المفصلات والأقفال ومخارج الطوارئ تحتاج تحديداً تفصيلياً", status: "concept-only" },
    { code: "RV-WINDOW", name: "نافذة", quantity: parameters.windowCount ?? 4, specification: "الأبعاد ومواقع الفتح والتهوية حسب المخطط", status: "concept-only" },
    { code: "RV-BED", name: "سرير / وحدة نوم", quantity: parameters.bedCount ?? 2, specification: `أماكن النوم المستهدفة: ${parameters.sleepingCapacity ?? 4}`, status: "concept-only" },
    { code: "RV-KITCHEN", name: "وحدة مطبخ", quantity: 1, specification: "حوض وموقد وثلاجة وتوصيلات الماء والكهرباء حسب التجهيز", status: "concept-only" },
    { code: "RV-BATH", name: "وحدة حمام", quantity: 1, specification: "مساحة دش ومرحاض وتهوية وتصريف حسب المخطط", status: "concept-only" },
    { code: "RV-SOLAR", name: "لوح طاقة شمسية", quantity: parameters.solarPanelCount ?? 2, specification: "القدرة والبطاريات ومنظم الشحن غير محددة بعد", status: "concept-only" },
    { code: "RV-TANK", name: "خزان مياه", quantity: 1, specification: `سعة مدخلة ${parameters.waterTankCapacity ?? 100} لتر`, status: "concept-only" }
  ];
  else if (kind === "electric-heater") standardParts = [
    { code: "HT-BODY", name: "غلاف الصوبة", quantity: 1, specification: `أبعاد خارجية ${dimensions.width}×${dimensions.height}×${dimensions.depth} mm`, status: "concept-only" },
    { code: "HT-ELEMENT", name: "عنصر تسخين تصوري", quantity: parameters.heaterLevels ?? 3, specification: `قدرة اسمية مدخلة ${parameters.heaterPower ?? 2000} W؛ لا تمثل حساباً حرارياً أو كهربائياً`, status: "concept-only" },
    { code: "HT-GUARD", name: "شبكة حماية أمامية", quantity: 1, specification: "فتحات ومسافات الحماية تحتاج تحققاً حرارياً وميكانيكياً", status: "concept-only" },
    { code: "HT-CONTROL", name: "مفاتيح ومستويات التحكم", quantity: 1, specification: `عدد مستويات التسخين ${parameters.heaterLevels ?? 3}`, status: "concept-only" },
    { code: "HT-BASE", name: "قاعدة وأرجل", quantity: 1, specification: "الثبات ومقاومة الانقلاب غير مختبرين", status: "concept-only" }
  ];
  else if (kind === "microwave") standardParts = [
    { code: "MW-CABINET", name: "الغلاف الخارجي", quantity: 1, specification: `أبعاد ${dimensions.width}×${dimensions.height}×${dimensions.depth} mm`, status: "concept-only" },
    { code: "MW-CAVITY", name: "حجرة التسخين الداخلية", quantity: 1, specification: `سعة مستهدفة ${parameters.microwaveCapacity ?? 25} لتر؛ الأبعاد الداخلية تحتاج تحديداً`, status: "concept-only" },
    { code: "MW-DOOR", name: "باب ونافذة مراقبة", quantity: 1, specification: "التشابك وموانع التسرب والحماية الإشعاعية غير مصممة أو مختبرة", status: "concept-only" },
    { code: "MW-TURNTABLE", name: "صحن دوار", quantity: 1, specification: `قطر مدخل ${parameters.turntableDiameter ?? 270} mm`, status: "concept-only" },
    { code: "MW-MAGNETRON", name: "وحدة توليد الموجات", quantity: 1, specification: `قدرة اسمية مستهدفة ${parameters.microwavePower ?? 900} W؛ لا توجد دائرة أو منظومة جهد عالٍ مصممة`, status: "concept-only" },
    { code: "MW-CONTROL", name: "لوحة التحكم", quantity: 1, specification: "واجهة ومفاتيح تصورية فقط", status: "concept-only" }
  ];
  else if (kind === "custom-product") standardParts = [];
  else if (kind === "cup") standardParts = [
    { code: "CUP-BODY", name: "جسم الكاسة", quantity: 1, specification: `حجم ${parameters.cupVolume ?? "غير محدد"} ml · سماكة ${parameters.wallThickness ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "CUP-BASE", name: "قاعدة الكاسة", quantity: 1, specification: "قاعدة دائرية مع نصف قطر حافة", status: "concept-only" },
    { code: "CUP-HANDLE", name: "مقبض الكاسة", quantity: 1, specification: "اختياري حسب الشكل النهائي", status: "concept-only" }
  ];
  else if (kind === "electronics") standardParts = [
    { code: "PCB-BASE", name: "لوحة الدارة المطبوعة", quantity: 1, specification: `${dimensions.width}×${dimensions.depth} mm · سماكة ${parameters.boardThickness ?? "غير محدد"} mm · ${parameters.pcbLayers ?? "غير محدد"} طبقات`, status: "concept-only" },
    { code: "PCB-MCU", name: "متحكم رئيسي", quantity: 1, specification: "اختيار القطعة ورقمها غير محدد", status: "concept-only" },
    { code: "PCB-PASSIVE", name: "مكونات سلبية", quantity: 1, specification: "القيم والكميات الفعلية تحتاج مخطط دائرة", status: "concept-only" },
    { code: "PCB-CONN", name: "موصلات", quantity: parameters.connectorCount ?? "غير محدد", specification: "العدد مأخوذ من إعداد المشروع؛ النوع والبصمة غير محددين", status: "concept-only" }
  ];
  else standardParts = [
    { code: "MECH-SHAFT", name: "محور", quantity: 1, specification: `قطر مدخل ${parameters.shaftDiameter ?? "غير محدد"} mm`, status: "concept-only" },
    { code: "MECH-FLANGE", name: "قاعدة تثبيت دائرية", quantity: 1, specification: `قطر مدخل ${parameters.flangeDiameter ?? "غير محدد"} mm · ثقوب التثبيت: ${parameters.boltHoleCount ?? "غير محدد"}`, status: "concept-only" },
    { code: "MECH-HOLE", name: "ثقوب تثبيت في القاعدة", quantity: parameters.boltHoleCount ?? "غير محدد", specification: "عدد الثقوب مأخوذ من إعداد المشروع؛ القطر والتباعد يحتاجان إلى تصميم تفصيلي", status: "concept-only" },
    { code: "MECH-FASTENER", name: "عناصر تثبيت", quantity: "غير محدد", specification: `عدد ثقوب القاعدة: ${parameters.boltHoleCount ?? "غير محدد"} · لا يعني ذلك عدد أو مواصفات البراغي المطلوبة`, status: "concept-only" }
  ];
  const customParts: EngineeringPart[] = (model.customParts ?? []).map(part => ({ ...part, status: "concept-only" }));
  return [...standardParts, ...customParts];
}

function csvCell(value: string | number): string {
  const text = String(value);
  // Numeric negatives are data, not spreadsheet formulas; keep them numeric.
  const safe = typeof value === "number" ? text : /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function engineeringPartsCsv(parts: EngineeringPart[]): string {
  const quote = csvCell;
  const rows = [["Code", "Part", "Quantity", "Specification", "Status", "Shape", "Width (mm)", "Height (mm)", "Depth (mm)", "Position X (mm)", "Position Y (mm)", "Position Z (mm)"], ...parts.map(p => [p.code, p.name, p.quantity, p.specification, p.status, p.shape ?? "", p.dimensions?.width ?? "", p.dimensions?.height ?? "", p.dimensions?.depth ?? "", p.position?.x ?? "", p.position?.y ?? "", p.position?.z ?? ""])];
  return "\uFEFF" + rows.map(row => row.map(quote).join(",")).join("\r\n");
}


export type EngineeringAssemblySummary = {
  code: string;
  name: string;
  discipline: EngineeringProjectModel["kind"];
  componentTypes: number;
  knownUnitCount: number;
  unspecifiedComponentTypes: number;
  customPartUnits: number;
  customPartVolumeMm3: number;
  status: "concept-only";
};

/** A lightweight bill-of-components summary, not a verified physical assembly. */
export function buildEngineeringAssemblySummary(model: EngineeringProjectModel): EngineeringAssemblySummary {
  const parts = buildEngineeringPartsList(model);
  return {
    code: model.kind === "electronics" ? "ASM-PCB-001" : model.kind === "wheelchair" ? "ASM-WC-001" : model.kind === "hydraulic-seat" ? "ASM-HS-001" : model.kind === "bicycle" ? "ASM-BI-001" : model.kind === "scooter" ? "ASM-SC-001" : model.kind === "cup" ? "ASM-CUP-001" : model.kind === "bus-model" ? "ASM-BUS-001" : model.kind === "caravan" ? "ASM-RV-001" : model.kind === "electric-heater" ? "ASM-HT-001" : model.kind === "microwave" ? "ASM-MW-001" : model.kind === "custom-product" ? "ASM-CUSTOM-001" : "ASM-MECH-001",
    name: model.kind === "electronics" ? "تجميعة اللوحة الإلكترونية" : model.kind === "wheelchair" ? "تجميعة الكرسي المتحرك اليدوي" : model.kind === "hydraulic-seat" ? "تجميعة مقعد الرفع الهيدروليكي" : model.kind === "bicycle" ? "تجميعة الدراجة الهوائية" : model.kind === "scooter" ? "تجميعة السكوتر" : model.kind === "cup" ? "تجميعة الكاسة" : model.kind === "bus-model" ? "تجميعة الباص" : model.kind === "caravan" ? "تجميعة الكرفان" : model.kind === "electric-heater" ? "تجميعة الصوبة الكهربائية" : model.kind === "microwave" ? "تجميعة الميكروويف" : model.kind === "custom-product" ? "تجميعة المنتج المخصص" : "التجميعة الميكانيكية",
    discipline: model.kind,
    componentTypes: parts.length,
    knownUnitCount: parts.reduce((sum, part) => sum + (typeof part.quantity === "number" ? part.quantity : 0), 0),
    unspecifiedComponentTypes: parts.filter(part => part.quantity === "غير محدد").length,
    customPartUnits: (model.customParts ?? []).reduce((sum, part) => sum + part.quantity, 0),
    customPartVolumeMm3: (model.customParts ?? []).reduce((sum, part) => {
      const { width, height, depth } = part.dimensions;
      const volume = part.shape === "cylinder"
        ? Math.PI * (width / 2) * (depth / 2) * height
        : part.shape === "ring"
          ? Math.PI * ((width / 2) ** 2 - (depth / 2) ** 2) * height
          : width * height * depth;
      return sum + volume * part.quantity;
    }, 0),
    status: "concept-only"
  };
}

/** Export the conceptual assembly summary separately from its component rows. */
export function engineeringAssemblyCsv(summary: EngineeringAssemblySummary): string {
  const quote = csvCell;
  const rows = [
    ["Code", "Assembly", "Discipline", "Component types", "Known units", "Unspecified component types", "Custom part units", "Estimated custom volume (mm3)", "Status"],
    [summary.code, summary.name, summary.discipline, summary.componentTypes, summary.knownUnitCount, summary.unspecifiedComponentTypes, summary.customPartUnits, Math.round(summary.customPartVolumeMm3 * 100) / 100, summary.status]
  ];
  return "\uFEFF" + rows.map(row => row.map(quote).join(",")).join("\r\n");
}

/** Export an assembly-linked bill of components with one row per part type. */
export function engineeringAssemblyPartsCsv(model: EngineeringProjectModel): string {
  const quote = csvCell;
  const summary = buildEngineeringAssemblySummary(model);
  const parts = buildEngineeringPartsList(model);
  const rows = [
    ["Assembly code", "Assembly", "Discipline", "Part code", "Part", "Quantity", "Specification", "Shape", "Width (mm)", "Height (mm)", "Depth (mm)", "Position X (mm)", "Position Y (mm)", "Position Z (mm)", "Status"],
    ...parts.map(part => [summary.code, summary.name, summary.discipline, part.code, part.name, part.quantity, part.specification, part.shape ?? "", part.dimensions?.width ?? "", part.dimensions?.height ?? "", part.dimensions?.depth ?? "", part.position?.x ?? "", part.position?.y ?? "", part.position?.z ?? "", part.status])
  ];
  return "\uFEFF" + rows.map(row => row.map(quote).join(",")).join("\r\n");
}
