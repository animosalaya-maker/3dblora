/**
 * Deterministic engineering checks per discipline. Every line states its formula and assumption.
 * These are concept-stage calculations only: no strength, safety, compliance or certification claims.
 */
type Kind = "electronics" | "wheelchair" | "mechanical" | "hydraulic-seat" | "bicycle" | "scooter" | "cup" | "bus-model" | "caravan" | "electric-heater" | "microwave" | "custom-product";
type Dimensions = { width: number; height: number; depth: number };
type Parameters = Partial<Record<string, number>>;
type Part = { quantity: number; shape: "box" | "cylinder" | "ring"; dimensions: Dimensions };

export type EngineeringCalculation = {
  label: string;
  value: string;
  formula: string;
  status: "ok" | "warning" | "error" | "info";
  note?: string;
};

const G = 9.81;
const fmt = (value: number, digits = 1) => Number.isFinite(value) ? value.toLocaleString("en-US", { maximumFractionDigits: digits }) : "—";

/** Envelope volume of one part instance in mm³ (ring: torus-like annulus of thickness = height). */
export function partVolumeMm3(part: Part): number {
  const { width, height, depth } = part.dimensions;
  if (part.shape === "box") return width * height * depth;
  if (part.shape === "cylinder") return Math.PI * (width / 2) * (depth / 2) * height;
  const outer = width / 2, inner = Math.min(depth, width) / 2;
  return Math.PI * (outer * outer - inner * inner) * height;
}

export function engineeringCalculations(kind: Kind, dimensions: Dimensions, parameters: Parameters, parts: Part[] = []): EngineeringCalculation[] {
  const out: EngineeringCalculation[] = [];
  const p = (key: string) => {
    const value = parameters[key];
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  };
  const circumference = (diameter: number) => out.push({ label: "محيط العجلة", value: fmt(Math.PI * diameter) + " mm", formula: "π × " + fmt(diameter) + " mm", status: "info", note: "المسافة المقطوعة في دورة كاملة." });

  if (kind === "wheelchair") {
    const wheel = p("wheelDiameter"), seat = p("seatWidth"), caster = p("casterDiameter");
    if (wheel) circumference(wheel);
    if (seat !== undefined) {
      const margin = dimensions.width - seat;
      out.push({ label: "المسافة بين المقعد والعرض الكلي", value: fmt(margin) + " mm", formula: fmt(dimensions.width) + " − " + fmt(seat),
        status: margin <= 0 ? "error" : margin < 100 ? "warning" : "ok",
        note: margin <= 0 ? "عرض المقعد يساوي أو يتجاوز العرض الكلي؛ لا مكان للعجلات والإطار." : margin < 100 ? "هامش صغير للعجلات والإطار ومقابض الدفع (أقل من 100 mm)." : undefined });
    }
    if (wheel && caster) out.push({ label: "نسبة العجلة الأمامية إلى الخلفية", value: fmt(caster / wheel, 2), formula: fmt(caster) + " ÷ " + fmt(wheel), status: caster >= wheel ? "warning" : "info",
      note: caster >= wheel ? "العجلة الأمامية أكبر من الخلفية أو تساويها؛ تحقق من التصميم." : undefined });
  } else if (kind === "electronics") {
    out.push({ label: "مساحة اللوحة", value: fmt(dimensions.width * dimensions.depth / 100) + " cm²", formula: fmt(dimensions.width) + " × " + fmt(dimensions.depth) + " ÷ 100", status: "info" });
    const layers = p("pcbLayers");
    if (layers !== undefined) out.push({ label: "عدد الطبقات", value: String(layers), formula: "زوجي للوحات متعددة الطبقات", status: layers > 2 && layers % 2 === 1 ? "warning" : "ok",
      note: layers > 2 && layers % 2 === 1 ? "معظم المصانع تصنّع اللوحات متعددة الطبقات بعدد زوجي؛ راجع المصنع." : undefined });
  } else if (kind === "mechanical") {
    const shaft = p("shaftDiameter"), flange = p("flangeDiameter"), holes = p("boltHoleCount");
    if (shaft && flange) {
      const ring = (flange - shaft) / 2;
      out.push({ label: "عرض حلقة الفلنجة", value: fmt(ring) + " mm", formula: "(" + fmt(flange) + " − " + fmt(shaft) + ") ÷ 2", status: ring <= 0 ? "error" : ring < 10 ? "warning" : "ok",
        note: ring <= 0 ? "قطر الفلنجة لا يتجاوز قطر العمود." : ring < 10 ? "حلقة ضيقة على ثقوب البراغي." : undefined });
    }
    if (holes) out.push({ label: "الزاوية بين ثقوب البراغي", value: fmt(360 / holes) + "°", formula: "360° ÷ " + holes, status: "info" });
  } else if (kind === "hydraulic-seat") {
    const travel = p("platformTravel"), stroke = p("hydraulicStroke"), load = p("loadCapacity");
    if (travel && stroke) {
      const ratio = travel / stroke;
      out.push({ label: "نسبة الحركة (المنصة ÷ المكبس)", value: fmt(ratio, 2), formula: fmt(travel) + " ÷ " + fmt(stroke), status: "info" });
      if (load) {
        const force = load * G * ratio;
        out.push({ label: "قوة المكبس التقريبية", value: fmt(force, 0) + " N", formula: fmt(load) + " kg × 9.81 × " + fmt(ratio, 2), status: "info",
          note: "بفرض رافعة مثالية بلا احتكاك ولا وزن للمنصة؛ ليست قيمة تصميم آمنة." });
      }
    }
  } else if (kind === "bicycle" || kind === "scooter") {
    const wheel = p("wheelDiameter"), base = p("wheelbase");
    if (wheel) circumference(wheel);
    if (wheel && base !== undefined) {
      const gap = base - wheel;
      out.push({ label: "المسافة بين العجلتين", value: fmt(gap) + " mm", formula: fmt(base) + " − " + fmt(wheel), status: gap <= 0 ? "error" : gap < 50 ? "warning" : "ok",
        note: gap <= 0 ? "قاعدة العجلات أقصر من قطر العجلة؛ العجلتان تتداخلان." : gap < 50 ? "مسافة صغيرة بين العجلتين." : undefined });
    }
    const power = p("motorPower");
    if (kind === "scooter" && power) {
      for (const volts of [36, 48]) out.push({ label: "تيار المحرك عند " + volts + " V", value: fmt(power / volts) + " A", formula: fmt(power) + " W ÷ " + volts + " V", status: "info", note: "تيار تقريبي عند القدرة الاسمية دون حساب الكفاءة." });
    }
  } else if (kind === "cup") {
    const wall = p("wallThickness") ?? 0, declared = p("cupVolume");
    const innerRadius = Math.min(dimensions.width, dimensions.depth) / 2 - wall;
    const innerHeight = dimensions.height - wall;
    const capacity = innerRadius > 0 && innerHeight > 0 ? Math.PI * innerRadius * innerRadius * innerHeight / 1000 : 0;
    out.push({ label: "السعة الهندسية الداخلية", value: fmt(capacity, 0) + " ml", formula: "π × " + fmt(innerRadius) + "² × " + fmt(innerHeight) + " ÷ 1000", status: capacity <= 0 ? "error" : "info",
      note: "بفرض كوب أسطواني بقاعدة بسماكة الجدار." });
    if (declared !== undefined && capacity > 0) out.push({ label: "السعة المطلوبة مقابل الممكنة", value: fmt(declared, 0) + " / " + fmt(capacity, 0) + " ml", formula: "السعة المطلوبة ≤ السعة الهندسية",
      status: declared > capacity ? "error" : "ok", note: declared > capacity ? "السعة المطلوبة أكبر مما تسمح به الأبعاد." : undefined });
  } else if (kind === "bus-model") {
    const capacity = p("passengerCapacity"), seats = p("seatCount");
    if (capacity !== undefined && seats !== undefined) out.push({ label: "ركاب وقوف", value: fmt(capacity - seats, 0), formula: capacity + " − " + seats, status: seats > capacity ? "warning" : "info",
      note: seats > capacity ? "عدد المقاعد أكبر من سعة الركاب." : undefined });
  } else if (kind === "caravan") {
    const water = p("waterTankCapacity"), beds = p("bedCount"), sleeping = p("sleepingCapacity");
    if (water !== undefined) out.push({ label: "وزن الماء عند الامتلاء", value: fmt(water, 0) + " kg", formula: water + " L × 1 kg/L", status: "info", note: "يضاف إلى الحمولة؛ راجع حد وزن المحاور." });
    if (beds !== undefined && sleeping !== undefined) out.push({ label: "أماكن النوم مقابل الأسرّة", value: sleeping + " / " + beds, formula: "سرير مزدوج لشخصين كحد أقصى", status: beds * 2 < sleeping ? "warning" : "ok",
      note: beds * 2 < sleeping ? "عدد الأسرّة لا يكفي عدد أماكن النوم حتى بأسرّة مزدوجة." : undefined });
  } else if (kind === "electric-heater") {
    const power = p("heaterPower"), levels = p("heaterLevels");
    if (power) out.push({ label: "التيار عند 230 V", value: fmt(power / 230) + " A", formula: power + " W ÷ 230 V", status: "info", note: "حمل مقاوم؛ اختيار القاطع والكابل يحتاج مختصاً وفق الكود المحلي." });
    if (power && levels) out.push({ label: "القدرة لكل مستوى", value: fmt(power / levels, 0) + " W", formula: power + " ÷ " + levels, status: "info", note: "بفرض مستويات متساوية." });
  } else if (kind === "microwave") {
    const plate = p("turntableDiameter");
    if (plate !== undefined) {
      const room = Math.min(dimensions.width, dimensions.depth) - plate;
      out.push({ label: "خلوص الصحن الدوّار", value: fmt(room) + " mm", formula: "min(" + fmt(dimensions.width) + ", " + fmt(dimensions.depth) + ") − " + fmt(plate), status: room <= 0 ? "error" : room < 40 ? "warning" : "ok",
        note: room <= 0 ? "الصحن أكبر من الجهاز." : room < 40 ? "الأبعاد الخارجية تترك هامشاً صغيراً للتجويف والجدران." : undefined });
    }
  }

  if (parts.length) {
    const units = parts.reduce((sum, part) => sum + part.quantity, 0);
    const volume = parts.reduce((sum, part) => sum + partVolumeMm3(part) * part.quantity, 0);
    out.push({ label: "المكوّنات الإضافية", value: units + " قطعة · " + fmt(volume / 1e6, 3) + " L", formula: "Σ الكمية × حجم الغلاف", status: "info", note: "حجم الأشكال المبسطة، وليس حجم المادة الفعلي." });
  }
  return out;
}
