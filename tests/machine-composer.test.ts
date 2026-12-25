import test from "node:test";
import assert from "node:assert/strict";
import { buildDeviceTemplate, rebuildTemplate, templateChecks } from "../lib/device-templates";
import { COMPOSED_MACHINE_ID, outlineArea, partOutline } from "../lib/machine-generator";
import { applyAssistantSolidCommands } from "../lib/assistant-solids";
import { solidsSchema, type Solid } from "../lib/solid-model";

const brakePress = { shape: 2, partL: 130, partW: 50, partT: 12, cavities: 4, backing: 1, backingT: 5, pressure: 25, heatTop: 1, heatBottom: 1, table: 1, clamp: 1 };
const geometry = (s: Solid) => JSON.stringify({ ...s, template: undefined });

test("outlines: rectangle and circle areas, brake pad smaller than its bounding box", () => {
  assert.ok(Math.abs(outlineArea(partOutline(0, 100, 50)) - 5000) < 5000 * 0.03);
  assert.ok(Math.abs(outlineArea(partOutline(1, 100, 100)) - Math.PI * 2500) < 2500 * 0.1);
  const pad = outlineArea(partOutline(2, 130, 50));
  assert.ok(pad > 130 * 50 * 0.6 && pad < 130 * 50, String(pad));
});

test("brake-pad heat press: full machine with moving table and slide, heaters, mould, backing plates, checks", () => {
  const made = buildDeviceTemplate(COMPOSED_MACHINE_ID, brakePress, "bp");
  assert.ok(solidsSchema.safeParse(made).success);
  const names = made.map(s => s.name).join(" | ");
  for (const part of ["المنزلقة", "الطاولة المنزلقة", "لوح تسخين سفلي", "لوح تسخين علوي", "سخان خرطوشة", "حساس حرارة", "القالب السفلي", "القالب الأوسط", "القالب العلوي", "الصفيحة المعدنية", "مثبّت قالب منزلق هيدروليكي", "سكة خطية HIWIN HGR25R", "عربة سكة HIWIN HGH25CA", "خزانة الكهرباء"]) assert.ok(names.includes(part), part);
  assert.equal(made.filter(s => s.name.startsWith("الصفيحة المعدنية")).length, 4);
  const table = made.find(s => s.name.startsWith("الطاولة المنزلقة"))!, slide = made.find(s => s.name.startsWith("المنزلقة"))!;
  assert.equal(table.joint?.type, "slider"); assert.equal(table.joint?.axis, "y");
  assert.equal(slide.joint?.type, "slider"); assert.equal(slide.joint?.axis, "z");
  // the lower tooling rides on the table, the upper tooling on the slide
  assert.equal(made.find(s => s.name.startsWith("القالب السفلي"))!.parent, table.id);
  assert.equal(made.find(s => s.name.startsWith("القالب العلوي"))!.parent, slide.id);
  const params = made[0].template!.params;
  assert.ok(params.tons > 0 && params.bed > 0, "press sized from the force");
  const check = templateChecks(made[0])!;
  assert.ok(check.lines.some(l => l.includes("القوة المطلوبة")));
  assert.deepEqual(check.warnings, []);
});

test("changing the part changes the mould only; the press keeps its size and warns when it is not enough", () => {
  const made = buildDeviceTemplate(COMPOSED_MACHINE_ID, brakePress, "bp");
  const bigger = rebuildTemplate(made, made[0].id, { partL: 150, partW: 60 });
  const changed = bigger.filter(s => geometry(s) !== geometry(made.find(m => m.id === s.id)!)).map(s => s.name);
  assert.ok(changed.length > 0);
  for (const name of changed) assert.ok(/القالب|الصفيحة|مثبّت/.test(name), "only tooling changes: " + name);
  assert.equal(bigger[0].template!.params.tons, made[0].template!.params.tons);
  const tooMuch = rebuildTemplate(made, made[0].id, { cavities: 12, partL: 200, partW: 90 });
  const warn = templateChecks(tooMuch[0])!.warnings.join(" ");
  assert.ok(warn.includes("أكبر من قدرة المكبس"), warn);
  assert.ok(warn.includes("أكبر من لوح التسخين"), warn);
});

test("a different machine from the same engine: heat-sealing station over a conveyor", () => {
  const made = buildDeviceTemplate(COMPOSED_MACHINE_ID, { kind: 1, shape: 0, partL: 120, partW: 90, partT: 2, cavities: 2, pressure: 0.3, stroke: 120, heatTop: 1, length: 3000, width: 600 }, "hs");
  assert.ok(solidsSchema.safeParse(made).success);
  const names = made.map(s => s.name).join(" | ");
  for (const part of ["سير PVC", "بكرة القيادة", "أسطوانة هوائية ISO 15552", "رأس الختم", "لوح تسخين للختم", "قالب الختم"]) assert.ok(names.includes(part), part);
  assert.ok(!names.includes("أعمدة"), "no press columns");
  const head = made.find(s => s.name.startsWith("رأس الختم"))!;
  assert.equal(head.joint?.axis, "z");
  assert.ok(templateChecks(made[0])!.lines.some(l => l.includes("أسطوانة هوائية")));
});

test("assistant: add the machine, then change the pad through update_template; checks come back as notes", () => {
  const first = applyAssistantSolidCommands([], [{ type: "add_template", template: COMPOSED_MACHINE_ID, params: brakePress, replace: true }], "s1");
  assert.ok(first.notes.some(n => n.includes("القوة المطلوبة")));
  assert.ok(first.notes.some(n => n.includes("مراجعة مهندس")));
  const root = first.solids.find(s => s.template?.id === COMPOSED_MACHINE_ID)!;
  const second = applyAssistantSolidCommands(first.solids, [{ type: "update_template", solid: root.id, params: { partL: 160, partW: 65 } }], "s2");
  assert.equal(second.solids.find(s => s.id === root.id)!.template!.params.partL, 160);
  assert.equal(second.solids.length, first.solids.length);
  assert.throws(() => applyAssistantSolidCommands(first.solids, [{ type: "update_template", solid: first.solids.find(s => !s.template)!.id, params: {} }], "s3"));
});

test("catalogue parts: ISO 15552 cylinder pick, cartridge heaters clear of the T-slots, clamp size by slot", async () => {
  const { pickAirCylinder, ISO15552, cartridgeHeater, DIN650 } = await import("../lib/real-components");
  const { platenHeaters } = await import("../lib/machine-generator");
  // Ø63 at 6 bar: π/4·63²·0.6·0.85 ≈ 1590 N
  assert.equal(pickAirCylinder(1500), 63);
  assert.equal(pickAirCylinder(1700), 80);
  assert.equal(pickAirCylinder(200000), null);
  assert.deepEqual([ISO15552[32].MM, ISO15552[100].T, ISO15552[200].S], [12, 89, 220]);
  const h = cartridgeHeater(60, 600);
  assert.equal(h.d, 20);
  assert.ok(h.watts / (Math.PI * 2 * 60) <= 8.01, "at most 8 W/cm²");
  const ph = platenHeaters(640, 480), slot = DIN650[22];
  for (const y of ph.ys) assert.ok(Math.abs(Math.abs(y) - 120) > slot.b / 2 + ph.d, "heater at y=" + y + " clear of the T-slot");
  const made = buildDeviceTemplate(COMPOSED_MACHINE_ID, brakePress, "cp");
  const clamp = made.find(s => s.name.startsWith("مثبّت قالب منزلق"))!;
  assert.ok(clamp.name.includes("50 kN") && clamp.name.includes("T22"), clamp.name);
  const lines = templateChecks(made[0])!.lines.join(" ");
  assert.ok(lines.includes("سخانات خرطوشة Ø20") && lines.includes("kW"), lines);
});

test("gaming chair: standard base, casters and Class 4 gas lift; height follows the stroke; joints move", () => {
  const made = buildDeviceTemplate("gamingChair", {}, "gc");
  assert.ok(solidsSchema.safeParse(made).success);
  const names = made.map(s => s.name).join(" | ");
  for (const part of ["قاعدة خماسية ألمنيوم Ø711", "عجلة Ø60 بساق 11×22", "مكبس غاز Class 4", "آلية إمالة", "المقعد", "الظهر", "مسند يد 4D", "مخدة راس"]) assert.ok(names.includes(part), part);
  assert.ok(names.includes("طول 268/388"), "120 mm stroke gas lift is 268/388");
  assert.equal(made.find(s => s.name.startsWith("عجلة"))!.quantity, 5);
  assert.equal(made.find(s => s.name.startsWith("ذراع مكبس"))!.joint?.type, "slider");
  assert.equal(made.find(s => s.name.startsWith("الظهر"))!.joint?.axis, "x");
  const short = templateChecks(buildDeviceTemplate("gamingChair", { stroke: 80 }, "g2")[0])!, long = templateChecks(made[0])!;
  assert.ok(short.lines[0] !== long.lines[0]);
  assert.ok(long.lines[0].includes("شوط 120"));
  const noArms = buildDeviceTemplate("gamingChair", { arms: 0 }, "g3");
  assert.ok(!noArms.some(s => s.name.startsWith("مسند يد")));
  const viaAssistant = applyAssistantSolidCommands([], [{ type: "add_template", template: "gamingChair", params: { backHeight: 900 }, replace: true }], "a1");
  assert.ok(viaAssistant.notes.some(n => n.includes("ارتفاع المقعد")));
});
