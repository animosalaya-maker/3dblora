import test from "node:test";
import assert from "node:assert/strict";
import { columnAt, insertOpening, roomFromCorners, stairFromCorners, wallAt, wallAxis, wallFromAxis } from "../lib/cad-architecture";

const ids = () => { let n = 0; return () => ++n; };

test("wall round-trips its axis and thickness", () => {
  const wall = wallFromAxis({ x: 0, y: 0 }, { x: 4000, y: 0 }, 200, ids());
  const axis = wallAxis(wall)!;
  assert.equal(axis.length, 4000);
  assert.equal(axis.thickness, 200);
  assert.deepEqual(axis.a, { x: 0, y: 0 });
  assert.ok(wallAt([wall], { x: 1000, y: 60 }));
  assert.equal(wallAt([wall], { x: 1000, y: 400 }), null);
});

test("door splits the wall and adds leaf and swing", () => {
  const next = ids();
  const wall = wallFromAxis({ x: 0, y: 0 }, { x: 4000, y: 0 }, 200, next);
  const { remove, add } = insertOpening(wall, 2000, 900, "door", next);
  assert.equal(remove, wall.id);
  const walls = add.filter(shape => wallAxis(shape));
  assert.equal(walls.length, 2);
  assert.equal(Math.round(wallAxis(walls[0])!.length), 1550);
  assert.equal(Math.round(wallAxis(walls[1])!.length), 1550);
  assert.equal(add.filter(shape => shape.type === "arc").length, 1);
});

test("window adds glass lines and keeps both wall pieces", () => {
  const next = ids();
  const wall = wallFromAxis({ x: 0, y: 0 }, { x: 0, y: 3000 }, 250, next);
  const { add } = insertOpening(wall, 1500, 1200, "window", next);
  assert.equal(add.filter(shape => wallAxis(shape)).length, 2);
  assert.equal(add.filter(shape => shape.layer === "A-WIND").length, 6);
  assert.throws(() => insertOpening(wall, 1500, 5000, "window", next));
});

test("room makes four walls and an area label", () => {
  const shapes = roomFromCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }, 200, "Bedroom", ids());
  assert.equal(shapes.filter(shape => wallAxis(shape)).length, 4);
  assert.ok(shapes.some(shape => shape.text === "Bedroom\n12.00 m²"));
});

test("column and stair", () => {
  assert.equal(columnAt({ x: 0, y: 0 }, 300, ids()).length, 3);
  const { steps, shapes } = stairFromCorners({ x: 0, y: 0 }, { x: 2800, y: 1000 }, 280, ids());
  assert.equal(steps, 10);
  assert.equal(shapes.filter(shape => shape.type === "line").length, 10);
});
import { archScheduleCsv, archSummary } from "../lib/cad-architecture";

test("architecture summary counts rooms, walls and openings", () => {
  const next = ids();
  const room = roomFromCorners({ x: 0, y: 0 }, { x: 4000, y: 3000 }, 200, "Salon", next);
  const bottom = room.find(shape => (wallAxis(shape)?.a.y ?? 0) > 3000)!;
  const door = insertOpening(bottom, 2000, 900, "door", next);
  const shapes = [...room.filter(shape => shape.id !== door.remove), ...door.add, ...columnAt({ x: 0, y: 0 }, 300, next)];
  const summary = archSummary(shapes);
  assert.deepEqual(summary.rooms, [{ name: "Salon", area: 12 }]);
  assert.equal(summary.totalArea, 12);
  assert.equal(summary.wallCount, 5);
  assert.equal(summary.doors, 1);
  assert.equal(summary.columns, 1);
  assert.equal(summary.wallLength, 4400 + 3000 + 4400 + 3000 - 900);
  assert.match(archScheduleCsv(summary), /Salon,12\.00\r\nTotal,12\.00/);
});
