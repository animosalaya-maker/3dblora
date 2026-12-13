import test from "node:test";
import assert from "node:assert/strict";
import { buildEngineeringAssemblyGroups, buildEngineeringAssemblyTree, validateEngineeringAssemblyTree } from "../lib/engineering-assembly-tree";
import type { EngineeringPart } from "../lib/engineering-parts";

const part = (code: string, quantity: number | "غير محدد" = 1): EngineeringPart => ({
  code,
  name: code,
  quantity,
  specification: "Concept component",
  status: "concept-only"
});

test("electronics assembly groups remain within the electronics discipline", () => {
  const groups = buildEngineeringAssemblyGroups("electronics", [
    part("PCB-BASE"),
    part("PCB-MCU"),
    part("PCB-PASSIVE", 4),
    part("PCB-CONN", "غير محدد"),
    part("USER-001", 2)
  ]);

  assert.deepEqual(groups.map(group => group.name), [
    "اللوحة الأساسية",
    "المتحكمات",
    "المكونات السلبية",
    "الموصلات",
    "مكونات مخصصة"
  ]);
  assert.equal(groups[2].knownUnitCount, 4);
  assert.equal(groups[3].unspecifiedComponentTypes, 1);
  assert.equal(groups[4].knownUnitCount, 2);
});

test("mechanical assembly groups do not inherit electronics subsystem names", () => {
  const groups = buildEngineeringAssemblyGroups("mechanical", [
    part("MECH-SHAFT"),
    part("MECH-FLANGE"),
    part("PCB-MCU")
  ]);

  assert.deepEqual(groups.map(group => group.name), [
    "المحاور والأعمدة",
    "قواعد التثبيت",
    "مكونات أخرى"
  ]);
});

test("same subsystem components are combined and quantities are summarized", () => {
  const groups = buildEngineeringAssemblyGroups("bicycle", [
    part("BI-CRANK", 1),
    part("BI-CHAIN", 1),
    part("BI-WHEEL", 2),
    part("BI-BRAKE", "غير محدد")
  ]);

  const drivetrain = groups.find(group => group.name === "نقل الحركة");
  assert.ok(drivetrain);
  assert.equal(drivetrain.componentTypes, 2);
  assert.equal(drivetrain.knownUnitCount, 2);
  assert.equal(drivetrain.unspecifiedComponentTypes, 0);
  assert.equal(groups.find(group => group.name === "العجلات")?.knownUnitCount, 2);
});

test("custom product parts are collected without inventing discipline subsystems", () => {
  const groups = buildEngineeringAssemblyGroups("custom-product", [
    part("USER-001", 3),
    part("USER-002", 1)
  ]);

  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, "مكونات مخصصة");
  assert.equal(groups[0].componentTypes, 2);
  assert.equal(groups[0].knownUnitCount, 4);
});


test("assembly tree exposes one root with nested subsystem and component relationships", () => {
  const nodes = buildEngineeringAssemblyTree("bicycle", [
    part("BI-FRAME"),
    part("BI-WHEEL", 2),
    part("BI-CRANK"),
    part("BI-CHAIN")
  ]);

  assert.equal(nodes[0].nodeType, "assembly");
  assert.equal(nodes[0].parentId, null);
  assert.equal(nodes.filter(node => node.nodeType === "assembly").length, 1);
  assert.equal(nodes.filter(node => node.nodeType === "subassembly").length, 3);
  assert.equal(nodes.filter(node => node.nodeType === "component").length, 4);
  assert.deepEqual(validateEngineeringAssemblyTree(nodes), []);

  const wheel = nodes.find(node => node.code === "BI-WHEEL");
  assert.ok(wheel);
  assert.equal(wheel.quantity, 2);
  assert.equal(nodes.find(node => node.id === wheel.parentId)?.nodeType, "subassembly");
});

test("assembly tree validator detects missing parents and invalid component relationships", () => {
  const issues = validateEngineeringAssemblyTree([
    { id: "root", parentId: null, nodeType: "assembly", name: "Root" },
    { id: "part", parentId: "missing", nodeType: "component", name: "Part" }
  ]);

  assert.ok(issues.includes("missing-parent:part"));
});

test("assembly tree validator detects duplicate identifiers and cycles", () => {
  const issues = validateEngineeringAssemblyTree([
    { id: "root", parentId: null, nodeType: "assembly", name: "Root" },
    { id: "group", parentId: "component", nodeType: "subassembly", name: "Group" },
    { id: "component", parentId: "group", nodeType: "component", name: "Part" },
    { id: "component", parentId: "group", nodeType: "component", name: "Duplicate" }
  ]);

  assert.ok(issues.includes("duplicate-id:component"));
  assert.ok(issues.some(issue => issue.startsWith("cycle:")));
});
