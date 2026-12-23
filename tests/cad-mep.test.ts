import { test } from "node:test";
import assert from "node:assert/strict";
import { roomFromCorners } from "../lib/cad-architecture";
import { decodeRun, mepBoqCsv, mepItems, mepPoint, mepSummary, routeElectrical, routePlumbing, type MepShape } from "../lib/cad-mep";

function kitchen() {
  let id = 1; const next = () => id++;
  const shapes: MepShape[] = roomFromCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }, 200, "مطبخ", next);
  const place = (kind: Parameters<typeof mepPoint>[0], x: number, y: number) => shapes.push(...mepPoint(kind, { x, y }, next, shapes));
  place("panel", 100, 1500); place("light", 2000, 1500); place("switch", 100, 2500);
  place("socket", 1000, 100); place("socket", 3000, 100);
  place("inlet", 3900, 2900); place("drainOut", 3900, 100); place("heater", 3600, 2600);
  place("sink", 2000, 400); place("washer", 3000, 2600); place("fridge", 500, 2600); place("oven", 1200, 400);
  return { shapes, next };
}

test("points and appliances are tagged and read back", () => {
  const { shapes } = kitchen();
  const kinds = mepItems(shapes).map(item => item.kind).sort();
  assert.deepEqual(kinds, ["drainOut", "fridge", "heater", "inlet", "light", "oven", "panel", "sink", "socket", "socket", "switch", "washer"].sort());
});

test("electrical routing stays on the walls and makes the expected circuits", () => {
  const { shapes, next } = kitchen();
  const result = routeElectrical(shapes, next);
  // L1 (light + switch), S1 (sockets + fridge), D1 heater, D2 washer, D3 oven
  assert.equal(result.circuits, 5);
  assert.equal(result.warnings.length, 0, result.warnings.join(" "));
  for (const run of result.add) {
    const info = decodeRun(run.text)!;
    assert.equal(info.free, false);
    // Every interior bend lies on a wall axis (inside the 200 mm walls around the 4000×3000 room).
    for (const p of run.points.slice(1, -1)) {
      const onWall = Math.abs(p.y + 100) < 1 || Math.abs(p.y - 3100) < 1 || Math.abs(p.x + 100) < 1 || Math.abs(p.x - 4100) < 1;
      assert.ok(onWall, JSON.stringify(p));
    }
  }
  const oven = result.add.map(run => decodeRun(run.text)!).find(info => info.amps === 32);
  assert.equal(oven?.size, 6);
});

test("plumbing: cold from the inlet, hot from the heater, drains to the outlet", () => {
  const { shapes, next } = kitchen();
  const result = routePlumbing(shapes, next);
  const systems = result.add.map(run => decodeRun(run.text)!.system);
  assert.equal(systems.filter(s => s === "cold").length, 3); // heater, sink, washer
  assert.equal(systems.filter(s => s === "hot").length, 1);  // sink
  assert.equal(systems.filter(s => s === "drain").length, 2); // sink, washer
  assert.deepEqual(result.warnings, []);
});

test("re-routing replaces the old runs and the bill of quantities adds up", () => {
  const { shapes, next } = kitchen();
  const first = routeElectrical(shapes, next);
  const drawn = [...shapes, ...first.add, ...routePlumbing(shapes, next).add];
  const again = routeElectrical(drawn, next);
  assert.equal(again.removeIds.length, first.add.length);
  const summary = mepSummary(drawn);
  const line = (key: string) => summary.lines.find(item => item.key === key);
  assert.ok(line("cable-1.5")!.quantity > 0);
  assert.ok(line("cable-2.5")!.quantity > 0);
  assert.ok(line("cable-6")!.quantity > 0);
  assert.equal(line("breaker-32")!.quantity, 1);
  assert.equal(line("breaker-16")!.quantity, 3);
  assert.equal(line("pt-socket")!.quantity, 2);
  assert.ok(line("ppr-20")!.quantity > 0 && line("drain-50")!.quantity > 0);
  const cable = summary.circuits.filter(c => c.system === "light" || c.system === "power").reduce((sum, c) => sum + c.length, 0);
  const listed = ["cable-1.5", "cable-2.5", "cable-6"].reduce((sum, key) => sum + (line(key)?.quantity ?? 0), 0);
  assert.ok(Math.abs(cable - listed) < 0.5);
  const csv = mepBoqCsv(summary, { "cable-2.5": 10 });
  assert.match(csv, /كابل 3×2.5 mm²,m,[\d.]+,10,/);
});

test("without walls runs fall back to direct runs and say so", () => {
  let id = 1; const next = () => id++;
  const shapes: MepShape[] = [...mepPoint("panel", { x: 0, y: 0 }, next), ...mepPoint("socket", { x: 9000, y: 9000 }, next)];
  const result = routeElectrical(shapes, next);
  assert.equal(result.add.length, 1);
  assert.equal(decodeRun(result.add[0].text)!.free, true);
  assert.equal(result.warnings.length, 1);
  assert.deepEqual(routeElectrical([], next).warnings, ["ضع «لوحة كهرباء» أولاً."]);
});

test("tagged points, appliances and runs pass project validation; other text on shapes does not", async () => {
  const { engineeringProjectModelSchema } = await import("../lib/engineering");
  const { shapes, next } = kitchen();
  const drawn = [...shapes, ...routeElectrical(shapes, next).add, ...routePlumbing(shapes, next).add];
  const model = (list: MepShape[]) => ({ schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", dimensions: { width: 600, height: 900, depth: 400 }, parameters: {}, customParts: [], notes: "", cadDrawing: { shapes: list, layers: [...new Set(["0", ...list.map(shape => shape.layer)])] } });
  const ok = engineeringProjectModelSchema.safeParse(model(drawn));
  assert.equal(ok.success, true, ok.success ? "" : JSON.stringify(ok.error.issues[0]));
  const bad = engineeringProjectModelSchema.safeParse(model([{ id: 1, type: "circle", layer: "0", text: "hello", points: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }]));
  assert.equal(bad.success, false);
});

test("appliances sit against the wall at their real size and never overlap", () => {
  let id = 1; const next = () => id++;
  const shapes: MepShape[] = roomFromCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }, 200, "مطبخ", next);
  const footprint = (list: MepShape[]) => list.find(shape => shape.text?.startsWith("mep:"))!.points;
  const oven = mepPoint("oven", { x: 1200, y: 500 }, next, shapes);
  shapes.push(...oven);
  const o = footprint(oven);
  // back edge on the inner wall face (y = 0), 600 × 600
  assert.ok(o.slice(0, 2).every(p => Math.abs(p.y) < 0.5), JSON.stringify(o));
  assert.equal(Math.round(Math.hypot(o[1].x - o[0].x, o[1].y - o[0].y)), 600);
  assert.equal(Math.round(Math.hypot(o[3].x - o[0].x, o[3].y - o[0].y)), 600);
  // a dishwasher dropped on top of the oven slides along the wall next to it
  const dish = footprint(mepPoint("dishwasher", { x: 1250, y: 400 }, next, shapes));
  const xs = dish.map(p => p.x), ox = o.map(p => p.x);
  assert.ok(Math.min(...xs) >= Math.max(...ox) - 0.5 || Math.max(...xs) <= Math.min(...ox) + 0.5, JSON.stringify(dish));
  // a socket on the left wall turns to face the room
  const socket = mepPoint("socket", { x: 120, y: 1500 }, next, shapes).find(shape => shape.text === "mep:socket")!;
  assert.ok(socket.points.every(p => Math.abs(p.x) < 0.5));
});

test("cables cross over a door; pipes go round it unless crossing under it is much shorter", async () => {
  const { insertOpening, wallAxis } = await import("../lib/cad-architecture");
  let id = 1; const next = () => id++;
  let shapes: MepShape[] = roomFromCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }, 200, "مطبخ", next);
  const top = shapes[0];
  const axis = wallAxis(top)!;
  const doorCenter = 2200 - axis.a.x; // door centred at x = 2000 on the top wall
  const opening = insertOpening(top, doorCenter - 200, 900, "door", next);
  shapes = [...shapes.filter(shape => shape.id !== opening.remove), ...opening.add as MepShape[]];
  const put = (kind: Parameters<typeof mepPoint>[0], x: number, y: number) => { shapes.push(...mepPoint(kind, { x, y }, next, shapes)); };
  put("inlet", 3600, 120); put("sink", 900, 400); put("drainOut", 3300, 120);
  put("panel", 3000, 120); put("socket", 1000, 120);
  const crossesDoor = (points: { x: number; y: number }[]) => points.some((p, i) => i > 0 && Math.abs(p.y + 100) < 1 && Math.abs(points[i - 1].y + 100) < 1
    && Math.min(p.x, points[i - 1].x) < 1600 && Math.max(p.x, points[i - 1].x) > 2400);
  const water = routePlumbing(shapes, next).add;
  assert.ok(water.length >= 2);
  // Going round this room is ~10 m longer than the 0.9 m door, so the pipe goes under the door in the floor.
  assert.ok(water.some(run => crossesDoor(run.points)));
  const power = routeElectrical(shapes, next).add;
  assert.ok(power.some(run => crossesDoor(run.points)), "cable should take the short way over the door");
});

test("floor and wall heating: serpentine loops, leads from the manifold, quantities", async () => {
  const { floorHeatingAt, wallHeatingAt, routeHeating } = await import("../lib/cad-mep");
  let id = 1; const next = () => id++;
  const shapes: MepShape[] = roomFromCorners({ x: 0, y: 0 }, { x: 5000, y: 4000 }, 200, "صالة", next);
  shapes.push(...mepPoint("manifold", { x: 100, y: 2000 }, next, shapes), ...mepPoint("boiler", { x: 300, y: 3800 }, next, shapes));
  const floor = floorHeatingAt(shapes, { x: 2500, y: 2000 }, next, 150);
  assert.equal(floor.loops, 2); // 4.8 m × 3.8 m at 150 mm ≈ 125 m → two loops under 100 m
  for (const loop of floor.add) {
    const first = loop.points[0], last = loop.points[loop.points.length - 1];
    // both ends on the manifold side (x = 100 margin from the inner face at x = 0)
    assert.ok(Math.abs(first.x - 100) < 1 && Math.abs(last.x - 100) < 1, JSON.stringify([first, last]));
    assert.ok(loop.points.every(p => p.x >= 99 && p.x <= 4901 && p.y >= 99 && p.y <= 3901));
  }
  assert.ok(Math.abs(floor.length - 125000) < 6000, String(floor.length));
  shapes.push(...floor.add, ...wallHeatingAt(shapes, { x: 4900, y: 2000 }, next, 300, 1800, 150));
  const leads = routeHeating(shapes, next);
  assert.deepEqual(leads.warnings, []);
  assert.equal(leads.circuits, 3); // F1, F2, W1
  const summary = mepSummary([...shapes, ...leads.add]);
  const line = (key: string) => summary.lines.find(item => item.key === key);
  assert.ok(line("pex-16")!.quantity > 125);
  assert.ok(line("pex-20")!.quantity > 0);
  assert.match(line("manifold-outlets")!.item, /3/);
  assert.equal(line("heat-board")!.quantity, 22); // 20 m² + 10 %
  assert.equal(line("heat-watts")!.quantity, Math.round(20 * 80 + 3.7 * 1.5 * 100));
});

test("floor heating stays out from under a run of kitchen units", async () => {
  const { floorHeatingAt } = await import("../lib/cad-mep");
  let id = 1; const next = () => id++;
  const shapes: MepShape[] = roomFromCorners({ x: 0, y: 0 }, { x: 3000, y: 3000 }, 200, "مطبخ", next);
  for (const [kind, x] of [["oven", 400], ["sink", 1200], ["dishwasher", 1900], ["fridge", 2600]] as const) shapes.push(...mepPoint(kind, { x, y: 300 }, next, shapes));
  const loops = floorHeatingAt(shapes, { x: 1500, y: 2000 }, next).add;
  const minY = Math.min(...loops.flatMap(loop => loop.points.map(p => p.y)));
  assert.ok(minY >= 700 + 100 - 1, String(minY)); // 700 deep fridge + 100 margin
});


test("installation guide: chase zones, cable specs, breakers, drains, steps and the saving of the routing", async () => {
  const { installationGuide, installationGuideHtml, savingNote } = await import("../lib/mep-install");
  const { shapes, next } = kitchen();
  const all = [...shapes, ...routeElectrical(shapes, next).add, ...routePlumbing(shapes, next).add];
  const g = installationGuide(all);
  const oven = g.electrical.find(c => c.size === 6)!;
  assert.equal(oven.conduit, 25);
  assert.equal(oven.breaker, "قاطع B32 A");
  assert.ok(oven.rcd);
  const sockets = g.electrical.find(c => c.circuit === "S1")!;
  assert.ok(sockets.cable.includes("3×2.5"));
  assert.ok(sockets.savingPct >= 0 && sockets.cableM <= sockets.starM);
  const drain = g.plumbing.find(c => c.system === "drain")!;
  assert.equal(drain.slopePct, 2);
  assert.ok(g.steps.some(s => s.title.includes("فحص الضغط")));
  assert.ok(installationGuideHtml(all).includes("DIN 18015-3"));
  assert.ok(savingNote(all).startsWith("الاختصار"));
});
