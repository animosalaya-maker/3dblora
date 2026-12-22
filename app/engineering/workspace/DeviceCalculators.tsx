"use client";

import { useState } from "react";
import { DEVICE_CALCULATORS, fanCalc, gearPairCalc, heaterElementCalc, lightingCalc, motorCalc, pumpCalc, springCalc, waterHeaterCalc, type CalcResult } from "@/lib/device-calculations";

type Kind = keyof typeof DEVICE_CALCULATORS;
type Field = { key: string; label: string; min?: number; step?: number; options?: { value: number; label: string }[] };

const FIELDS: Record<Kind, Field[]> = {
  motor: [{ key: "kw", label: "القدرة (kW)" }, { key: "volts", label: "الجهد (V)" }, { key: "phases", label: "الطور", options: [{ value: 1, label: "أحادي" }, { value: 3, label: "ثلاثي" }] }, { key: "rpm", label: "السرعة (rpm)" }, { key: "efficiency", label: "الكفاءة (0–1)", step: 0.01 }, { key: "powerFactor", label: "معامل القدرة", step: 0.01 }],
  pump: [{ key: "flowM3h", label: "كمية المي (m³/h)" }, { key: "liftM", label: "عمق السحب + ارتفاع الضخ (m)" }, { key: "pressureBar", label: "ضغط مطلوب بالنهاية (bar)", min: 0 }, { key: "pipeDiameterMm", label: "قطر الماسورة الداخلي (mm)" }, { key: "pipeLengthM", label: "طول الماسورة (m)" }, { key: "efficiency", label: "كفاءة الطرمبة (0–1)", step: 0.01 }],
  fan: [{ key: "airflowM3h", label: "كمية الهواء (m³/h)" }, { key: "pressurePa", label: "الضغط (Pa)" }, { key: "efficiency", label: "الكفاءة (0–1)", step: 0.01 }],
  waterHeater: [{ key: "litres", label: "سعة الخزان (L)" }, { key: "fromC", label: "من حرارة (°C)", min: -10 }, { key: "toC", label: "إلى حرارة (°C)" }, { key: "kw", label: "قدرة السخان (kW)" }],
  heaterElement: [{ key: "watts", label: "القدرة (W)" }, { key: "volts", label: "الجهد (V)" }],
  lighting: [{ key: "areaM2", label: "مساحة الغرفة (m²)" }, { key: "lux", label: "الشدة المطلوبة (lux)" }, { key: "lampLumens", label: "إضاءة اللمبة (lm)" }, { key: "lampWatts", label: "قدرة اللمبة (W)" }],
  spring: [{ key: "wireMm", label: "قطر السلك (mm)", step: 0.1 }, { key: "coilMm", label: "قطر اللفة (mm)" }, { key: "activeTurns", label: "اللفات الفعالة" }, { key: "deflectionMm", label: "مقدار الانضغاط (mm)", min: 0 }],
  gears: [{ key: "module", label: "الموديول" }, { key: "teeth1", label: "أسنان الترس الصغير" }, { key: "teeth2", label: "أسنان الترس الكبير" }, { key: "rpm1", label: "سرعة الدخل (rpm)" }, { key: "torque1", label: "عزم الدخل (N·m)" }]
};

const DEFAULTS: Record<Kind, Record<string, number>> = {
  motor: { kw: 1.5, volts: 400, phases: 3, rpm: 1450, efficiency: 0.82, powerFactor: 0.8 },
  pump: { flowM3h: 3, liftM: 60, pressureBar: 2, pipeDiameterMm: 32, pipeLengthM: 70, efficiency: 0.5 },
  fan: { airflowM3h: 2000, pressurePa: 400, efficiency: 0.6 },
  waterHeater: { litres: 80, fromC: 15, toC: 60, kw: 2 },
  heaterElement: { watts: 2000, volts: 230 },
  lighting: { areaM2: 12, lux: 300, lampLumens: 1000, lampWatts: 10 },
  spring: { wireMm: 2, coilMm: 20, activeTurns: 8, deflectionMm: 10 },
  gears: { module: 2, teeth1: 20, teeth2: 60, rpm1: 1450, torque1: 10 }
};

function run(kind: Kind, v: Record<string, number>): CalcResult | null {
  const positive = FIELDS[kind].every(field => Number.isFinite(v[field.key]) && v[field.key] >= (field.min ?? 0.0001));
  if (!positive) return null;
  switch (kind) {
    case "motor": return v.efficiency <= 1 && v.powerFactor <= 1 ? motorCalc({ kw: v.kw, volts: v.volts, phases: v.phases === 1 ? 1 : 3, efficiency: v.efficiency, powerFactor: v.powerFactor, rpm: v.rpm }) : null;
    case "pump": return v.efficiency <= 1 ? pumpCalc({ flowM3h: v.flowM3h, liftM: v.liftM, pressureBar: v.pressureBar, pipeDiameterMm: v.pipeDiameterMm, pipeLengthM: v.pipeLengthM, efficiency: v.efficiency }) : null;
    case "fan": return v.efficiency <= 1 ? fanCalc({ airflowM3h: v.airflowM3h, pressurePa: v.pressurePa, efficiency: v.efficiency }) : null;
    case "waterHeater": return v.toC > v.fromC ? waterHeaterCalc({ litres: v.litres, fromC: v.fromC, toC: v.toC, kw: v.kw }) : null;
    case "heaterElement": return heaterElementCalc({ watts: v.watts, volts: v.volts });
    case "lighting": return lightingCalc({ areaM2: v.areaM2, lux: v.lux, lampLumens: v.lampLumens, lampWatts: v.lampWatts });
    case "spring": return v.coilMm > v.wireMm ? springCalc({ wireMm: v.wireMm, coilMm: v.coilMm, activeTurns: v.activeTurns, deflectionMm: v.deflectionMm }) : null;
    case "gears": return gearPairCalc({ module: v.module, teeth1: Math.round(v.teeth1), teeth2: Math.round(v.teeth2), rpm1: v.rpm1, torque1: v.torque1 });
  }
}

/** Quick engineering estimates for the device being designed. */
export function DeviceCalculators() {
  const [kind, setKind] = useState<Kind>("pump");
  const [values, setValues] = useState<Record<Kind, Record<string, number>>>(DEFAULTS);
  const v = values[kind];
  const result = run(kind, v);
  return <details className="solid-standard device-calc">
    <summary>حسابات هندسية</summary>
    <div className="solid-fields">
      <label className="wide">الجهاز<select aria-label="نوع الحساب" value={kind} onChange={e => setKind(e.target.value as Kind)}>{(Object.keys(DEVICE_CALCULATORS) as Kind[]).map(key => <option key={key} value={key}>{DEVICE_CALCULATORS[key]}</option>)}</select></label>
      {FIELDS[kind].map(field => <label key={field.key}>{field.label}{field.options
        ? <select aria-label={field.label} value={v[field.key]} onChange={e => setValues(all => ({ ...all, [kind]: { ...all[kind], [field.key]: Number(e.target.value) } }))}>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
        : <input type="number" aria-label={field.label} step={field.step ?? "any"} value={Number.isFinite(v[field.key]) ? v[field.key] : ""} onChange={e => setValues(all => ({ ...all, [kind]: { ...all[kind], [field.key]: e.target.value === "" ? NaN : Number(e.target.value) } }))}/>}</label>)}
    </div>
    {result ? <table className="device-calc-result" aria-label="نتيجة الحساب"><tbody>{result.lines.map(line => <tr key={line.label}><td>{line.label}</td><td dir="ltr">{line.value.toLocaleString("en-US")} {line.unit}</td></tr>)}</tbody></table> : <p className="solid-hint">أدخل قيماً صحيحة.</p>}
    {result?.notes.map(note => <small key={note} className="solid-hint">• {note}</small>)}
    <small className="solid-hint">حسابات تقريبية بمعادلات قياسية؛ راجعها مع مهندس مختص قبل التصنيع.</small>
  </details>;
}
