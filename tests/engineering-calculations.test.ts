import { test } from "node:test";
import assert from "node:assert/strict";
import { engineeringCalculations, partVolumeMm3 } from "../lib/engineering-calculations";

const find = (list: ReturnType<typeof engineeringCalculations>, label: string) => list.find(item => item.label.startsWith(label));

test("cup: geometric capacity vs requested volume", () => {
  const list = engineeringCalculations("cup", { width: 80, height: 100, depth: 80 }, { cupVolume: 600, wallThickness: 2 });
  assert.equal(find(list, "السعة الهندسية")?.value, "445 ml"); // π × 38² × 98 / 1000
  assert.equal(find(list, "السعة المطلوبة")?.status, "error");
  const fits = engineeringCalculations("cup", { width: 80, height: 100, depth: 80 }, { cupVolume: 300, wallThickness: 2 });
  assert.equal(find(fits, "السعة المطلوبة")?.status, "ok");
});

test("wheelchair, bicycle and microwave geometry checks flag impossible layouts", () => {
  assert.equal(find(engineeringCalculations("wheelchair", { width: 600, height: 900, depth: 1000 }, { seatWidth: 650 }), "المسافة بين المقعد")?.status, "error");
  assert.equal(find(engineeringCalculations("wheelchair", { width: 650, height: 900, depth: 1000 }, { seatWidth: 450, wheelDiameter: 600 }), "محيط العجلة")?.value, "1,885 mm");
  assert.equal(find(engineeringCalculations("bicycle", { width: 600, height: 1000, depth: 1700 }, { wheelDiameter: 700, wheelbase: 650 }), "المسافة بين العجلتين")?.status, "error");
  assert.equal(find(engineeringCalculations("microwave", { width: 450, height: 280, depth: 350 }, { turntableDiameter: 360 }), "خلوص الصحن")?.status, "error");
});

test("electrical and hydraulic values follow their formulas", () => {
  assert.equal(find(engineeringCalculations("electric-heater", { width: 500, height: 400, depth: 200 }, { heaterPower: 2300, heaterLevels: 2 }), "التيار")?.value, "10 A");
  assert.equal(find(engineeringCalculations("scooter", { width: 500, height: 1100, depth: 1100 }, { motorPower: 480 }), "تيار المحرك عند 48")?.value, "10 A");
  const seat = engineeringCalculations("hydraulic-seat", { width: 600, height: 600, depth: 600 }, { platformTravel: 300, hydraulicStroke: 100, loadCapacity: 100 });
  assert.equal(find(seat, "نسبة الحركة")?.value, "3");
  assert.equal(find(seat, "قوة المكبس")?.value, "2,943 N");
  assert.equal(find(engineeringCalculations("electronics", { width: 100, height: 2, depth: 80 }, { pcbLayers: 3 }), "عدد الطبقات")?.status, "warning");
  assert.equal(find(engineeringCalculations("mechanical", { width: 100, height: 40, depth: 100 }, { shaftDiameter: 90, flangeDiameter: 80, boltHoleCount: 6 }), "عرض حلقة")?.status, "error");
});

test("part volumes for box, cylinder and ring", () => {
  assert.equal(partVolumeMm3({ quantity: 1, shape: "box", dimensions: { width: 10, height: 10, depth: 10 } }), 1000);
  assert.ok(Math.abs(partVolumeMm3({ quantity: 1, shape: "cylinder", dimensions: { width: 20, height: 10, depth: 20 } }) - Math.PI * 1000) < 1e-9);
  assert.ok(Math.abs(partVolumeMm3({ quantity: 1, shape: "ring", dimensions: { width: 20, height: 2, depth: 10 } }) - Math.PI * 75 * 2) < 1e-9);
});
