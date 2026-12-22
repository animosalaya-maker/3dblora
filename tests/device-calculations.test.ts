import { test } from "node:test";
import assert from "node:assert/strict";
import { fanCalc, gearPairCalc, heaterElementCalc, lightingCalc, motorCalc, pipeHeadLoss, pumpCalc, springCalc, waterHeaterCalc } from "../lib/device-calculations";

const value = (result: { lines: { label: string; value: number }[] }, label: string) => result.lines.find(line => line.label === label)!.value;

test("motor: 4 kW, 400 V three-phase, 1450 rpm", () => {
  const m = motorCalc({ kw: 4, volts: 400, phases: 3, efficiency: 0.87, powerFactor: 0.82, rpm: 1450 });
  assert.equal(value(m, "العزم الاسمي"), 26.34);
  assert.ok(Math.abs(value(m, "التيار الاسمي") - 8.09) < 0.02);
});

test("pump: 60 m well, 3 m³/h, 1¼\" pipe", () => {
  const pipe = pipeHeadLoss(3, 32, 70);
  assert.ok(pipe.velocity > 1 && pipe.velocity < 1.1);
  const p = pumpCalc({ flowM3h: 3, liftM: 60, pressureBar: 2, pipeDiameterMm: 32, pipeLengthM: 70, efficiency: 0.5 });
  const head = value(p, "الرفع الكلي");
  assert.ok(head > 80 && head < 90, String(head)); // 60 m + 20.4 m (2 bar) + friction
  assert.ok(Math.abs(value(p, "القدرة الهيدروليكية") - 1000 * 9.81 * 3 / 3600 * head / 1000) < 0.002);
  assert.equal(value(p, "موتور مقترح"), 2.2);
});

test("fan, heater, lighting, spring, gears", () => {
  assert.equal(value(fanCalc({ airflowM3h: 3600, pressurePa: 500, efficiency: 0.6 }), "قدرة الهواء"), 500);
  const h = waterHeaterCalc({ litres: 80, fromC: 15, toC: 60, kw: 2, efficiency: 1 });
  assert.equal(value(h, "الطاقة اللازمة"), 4.19);
  assert.equal(value(h, "زمن التسخين"), 126);
  assert.equal(value(heaterElementCalc({ watts: 2000, volts: 230 }), "المقاومة"), 26.45);
  assert.equal(value(lightingCalc({ areaM2: 12, lux: 300, lampLumens: 1000, lampWatts: 10 }), "عدد اللمبات"), 8);
  assert.equal(value(springCalc({ wireMm: 2, coilMm: 20, activeTurns: 8 }), "ثابت النابض"), 2.478);
  const g = gearPairCalc({ module: 2, teeth1: 20, teeth2: 60, rpm1: 1450, torque1: 26 });
  assert.equal(value(g, "المسافة بين المحورين"), 80);
  assert.equal(value(g, "سرعة الخرج"), 483.3);
});
