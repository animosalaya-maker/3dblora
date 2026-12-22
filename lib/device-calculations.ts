// Engineering estimates for common devices. Standard textbook formulas; results are approximate and
// must be checked by a qualified engineer before anything is built or sold.

const G = 9.81;
const WATER_DENSITY = 1000; // kg/m³
const AIR_DENSITY = 1.2;
const WATER_CP = 4186; // J/(kg·K)

/** IEC standard motor ratings (kW). */
export const STANDARD_MOTOR_KW = [0.12, 0.18, 0.25, 0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110];
const nextMotor = (kw: number) => STANDARD_MOTOR_KW.find(size => size >= kw) ?? Math.ceil(kw);

const r = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

export type CalcLine = { label: string; value: number; unit: string };
export type CalcResult = { lines: CalcLine[]; notes: string[] };

/** Electric motor: current, torque, input power. */
export function motorCalc(input: { kw: number; volts: number; phases: 1 | 3; efficiency: number; powerFactor: number; rpm: number }): CalcResult {
  const { kw, volts, phases, efficiency, powerFactor, rpm } = input;
  const inputW = kw * 1000 / efficiency;
  const current = phases === 3 ? inputW / (Math.sqrt(3) * volts * powerFactor) : inputW / (volts * powerFactor);
  const torque = 9550 * kw / rpm;
  const notes: string[] = [];
  if (phases === 1 && kw > 3) notes.push("المواتير فوق 3 kW تكون عادة ثلاثية الطور.");
  notes.push("تيار الإقلاع المباشر يصل إلى 6–8 أضعاف التيار الاسمي.");
  return { lines: [
    { label: "القدرة الداخلة", value: r(inputW / 1000, 3), unit: "kW" },
    { label: "التيار الاسمي", value: r(current), unit: "A" },
    { label: "العزم الاسمي", value: r(torque), unit: "N·m" }
  ], notes };
}

/** Friction head loss in a straight pipe (Darcy–Weisbach with the Swamee–Jain friction factor). */
export function pipeHeadLoss(flowM3h: number, diameterMm: number, lengthM: number, roughnessMm = 0.0015): { velocity: number; loss: number; reynolds: number } {
  const q = flowM3h / 3600, d = diameterMm / 1000;
  const area = Math.PI * d * d / 4, velocity = q / area;
  const reynolds = velocity * d / 1.0e-6;
  const f = reynolds < 2300 ? 64 / reynolds : 0.25 / Math.log10(roughnessMm / 1000 / (3.7 * d) + 5.74 / reynolds ** 0.9) ** 2;
  return { velocity, reynolds, loss: f * (lengthM / d) * velocity * velocity / (2 * G) };
}

/** Water pump (centrifugal or submersible): total head, hydraulic and shaft power, motor size. */
export function pumpCalc(input: { flowM3h: number; liftM: number; pressureBar: number; pipeDiameterMm: number; pipeLengthM: number; efficiency: number; fittingsFactor?: number }): CalcResult {
  const { flowM3h, liftM, pressureBar, pipeDiameterMm, pipeLengthM, efficiency } = input;
  const pipe = pipeHeadLoss(flowM3h, pipeDiameterMm, pipeLengthM);
  const friction = pipe.loss * (1 + (input.fittingsFactor ?? 0.2));
  const pressureHead = pressureBar * 1e5 / (WATER_DENSITY * G);
  const head = liftM + friction + pressureHead;
  const hydraulicW = WATER_DENSITY * G * (flowM3h / 3600) * head;
  const shaftKw = hydraulicW / efficiency / 1000;
  const motor = nextMotor(shaftKw * 1.15);
  const notes: string[] = [];
  if (pipe.velocity > 2.5) notes.push("سرعة المي في الماسورة عالية (فوق 2.5 m/s): كبّر قطر الماسورة لتقليل الضياع والضجيج.");
  if (pipe.velocity < 0.5) notes.push("سرعة المي منخفضة: يمكن تصغير قطر الماسورة.");
  notes.push("الموتور المقترح يشمل احتياط 15%.");
  return { lines: [
    { label: "سرعة المي بالماسورة", value: r(pipe.velocity), unit: "m/s" },
    { label: "ضياع الاحتكاك (مع القطع)", value: r(friction), unit: "m" },
    { label: "الرفع الكلي", value: r(head), unit: "m" },
    { label: "القدرة الهيدروليكية", value: r(hydraulicW / 1000, 3), unit: "kW" },
    { label: "قدرة العمود", value: r(shaftKw, 3), unit: "kW" },
    { label: "موتور مقترح", value: motor, unit: "kW" }
  ], notes };
}

/** Fan / centrifugal blower: air power, shaft power, motor size. */
export function fanCalc(input: { airflowM3h: number; pressurePa: number; efficiency: number }): CalcResult {
  const airW = input.airflowM3h / 3600 * input.pressurePa;
  const shaftKw = airW / input.efficiency / 1000;
  return { lines: [
    { label: "قدرة الهواء", value: r(airW, 1), unit: "W" },
    { label: "قدرة العمود", value: r(shaftKw, 3), unit: "kW" },
    { label: "موتور مقترح", value: nextMotor(shaftKw * 1.15), unit: "kW" },
    { label: "سرعة الهواء بمجرى 1 م²", value: r(input.airflowM3h / 3600, 2), unit: "m/s" }
  ], notes: [`كثافة الهواء المفترضة ${AIR_DENSITY} kg/m³.`] };
}

/** Electric water heater: power needed for a heat-up time, or time for a given power. */
export function waterHeaterCalc(input: { litres: number; fromC: number; toC: number; hours?: number; kw?: number; efficiency?: number }): CalcResult {
  const energyJ = input.litres * WATER_DENSITY / 1000 * WATER_CP * (input.toC - input.fromC);
  const eff = input.efficiency ?? 0.95;
  const kwh = energyJ / 3.6e6 / eff;
  const lines: CalcLine[] = [{ label: "الطاقة اللازمة", value: r(kwh, 2), unit: "kWh" }];
  if (input.hours) lines.push({ label: "القدرة اللازمة", value: r(kwh / input.hours, 2), unit: "kW" });
  if (input.kw) lines.push({ label: "زمن التسخين", value: r(kwh / input.kw * 60, 0), unit: "min" });
  return { lines, notes: ["يفترض عزلاً جيداً للخزان؛ الضياع الحراري يزيد الزمن."] };
}

/** Resistive heater element: current and resistance. */
export function heaterElementCalc(input: { watts: number; volts: number }): CalcResult {
  const current = input.watts / input.volts, resistance = input.volts * input.volts / input.watts;
  return { lines: [{ label: "التيار", value: r(current), unit: "A" }, { label: "المقاومة", value: r(resistance), unit: "Ω" }], notes: current > 16 ? ["التيار فوق 16 A: يحتاج خطاً وقاطعاً خاصين."] : [] };
}

/** Lighting: lamps needed for a room (lumen method). */
export function lightingCalc(input: { areaM2: number; lux: number; lampLumens: number; lampWatts: number; maintenance?: number; utilisation?: number }): CalcResult {
  const needed = input.areaM2 * input.lux / ((input.maintenance ?? 0.8) * (input.utilisation ?? 0.6));
  const lamps = Math.ceil(needed / input.lampLumens);
  return { lines: [
    { label: "الإضاءة المطلوبة", value: Math.round(needed), unit: "lm" },
    { label: "عدد اللمبات", value: lamps, unit: "" },
    { label: "القدرة الكلية", value: r(lamps * input.lampWatts, 1), unit: "W" }
  ], notes: ["مثال الشدة: غرف 150 lux، مطبخ 300، مكتب 500، ورشة 750."] };
}

/** Helical compression spring rate. */
export function springCalc(input: { wireMm: number; coilMm: number; activeTurns: number; shearModulusMpa?: number; deflectionMm?: number }): CalcResult {
  const g = input.shearModulusMpa ?? 79300;
  const k = g * input.wireMm ** 4 / (8 * input.coilMm ** 3 * input.activeTurns);
  const lines: CalcLine[] = [{ label: "ثابت النابض", value: r(k, 3), unit: "N/mm" }];
  if (input.deflectionMm) lines.push({ label: "القوة عند الانضغاط", value: r(k * input.deflectionMm, 1), unit: "N" });
  const index = input.coilMm / input.wireMm;
  return { lines, notes: index < 4 || index > 12 ? ["مؤشر النابض D/d خارج المجال المريح (4–12)."] : [] };
}

/** Spur gear pair: ratio, centre distance, output speed and torque. */
export function gearPairCalc(input: { module: number; teeth1: number; teeth2: number; rpm1: number; torque1: number; efficiency?: number }): CalcResult {
  const ratio = input.teeth2 / input.teeth1;
  return { lines: [
    { label: "نسبة التخفيض", value: r(ratio, 3), unit: ":1" },
    { label: "المسافة بين المحورين", value: r(input.module * (input.teeth1 + input.teeth2) / 2), unit: "mm" },
    { label: "سرعة الخرج", value: r(input.rpm1 / ratio, 1), unit: "rpm" },
    { label: "عزم الخرج", value: r(input.torque1 * ratio * (input.efficiency ?? 0.98)), unit: "N·m" }
  ], notes: input.teeth1 < 17 ? ["أقل من 17 سناً للترس الصغير قد يسبب تقويضاً (undercut) بزاوية 20°."] : [] };
}

export const DEVICE_CALCULATORS = {
  motor: "موتور كهربائي", pump: "طرمبة مي (سنترفيج أو غاطسة)", fan: "مروحة / سنترفيج هواء", waterHeater: "سخان مي",
  heaterElement: "صوبة / سخان مقاومة", lighting: "إنارة غرفة", spring: "نابض", gears: "زوج تروس"
} as const;
