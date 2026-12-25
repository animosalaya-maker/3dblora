// Assistant commands for the solid designer: validated, bounded, applied on the server before preview.
import { z } from "zod";
import { pumpCalc } from "./device-calculations";
import { ALL_TEMPLATES as DEVICE_TEMPLATES, buildDeviceTemplate, rebuildTemplate, templateChecks } from "./device-templates";
import { COMPOSED_MACHINE_ID } from "./machine-generator";
import { ENGINE_PRESETS } from "./engine-generator";
import { solidFeatureSchema, solidSchema, solidsSchema, type Solid } from "./solid-model";
import { BEARINGS, IEC_FRAMES, METRIC_SIZES, standardPartSolid, type StandardPart } from "./standard-parts";
import { STANDARDS, standardSolid } from "./standard-catalog";
import { setVisibility, solidGroups } from "./solid-groups";
import { FACADE_PRESETS, SYSTEMS, GLASSES, defaultFacade, facadeSchema, facadeSolids } from "./joinery";

const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const templateIds = DEVICE_TEMPLATES.map(template => template.id) as [string, ...string[]];
const sizes = Object.keys(METRIC_SIZES) as [keyof typeof METRIC_SIZES, ...(keyof typeof METRIC_SIZES)[]];
const bearings = Object.keys(BEARINGS) as [keyof typeof BEARINGS, ...(keyof typeof BEARINGS)[]];
const frames = Object.keys(IEC_FRAMES) as [keyof typeof IEC_FRAMES, ...(keyof typeof IEC_FRAMES)[]];

const standardPartSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bolt"), size: z.enum(sizes), length: z.number().finite().min(4).max(300) }).strict(),
  z.object({ type: z.literal("nut"), size: z.enum(sizes) }).strict(),
  z.object({ type: z.literal("washer"), size: z.enum(sizes) }).strict(),
  z.object({ type: z.literal("bearing"), code: z.enum(bearings) }).strict(),
  z.object({ type: z.literal("gear"), module: z.number().finite().min(0.5).max(20), teeth: z.number().int().min(8).max(150), width: z.number().finite().min(1).max(500), bore: z.number().finite().min(0).max(500) }).strict(),
  z.object({ type: z.literal("shaft"), steps: z.array(z.object({ d: z.number().finite().min(1).max(1000), l: z.number().finite().min(1).max(5000) }).strict()).min(1).max(20) }).strict(),
  z.object({ type: z.literal("spring"), wire: z.number().finite().min(0.1).max(100), coil: z.number().finite().min(1).max(2000), pitch: z.number().finite().min(0.1).max(1000), turns: z.number().finite().min(0.5).max(200) }).strict(),
  z.object({ type: z.literal("motor"), frame: z.enum(frames) }).strict(),
  z.object({ type: z.literal("pinHeader"), rows: z.union([z.literal(1), z.literal(2)]), pins: z.number().int().min(1).max(50), pitch: z.union([z.literal(2.54), z.literal(2), z.literal(1.27)]), female: z.boolean().optional() }).strict()
]);

const placementSchema = z.object({ x: z.number().finite().min(-20000).max(20000), y: z.number().finite().min(-20000).max(20000), z: z.number().finite().min(-20000).max(20000) }).strict();

export const assistantSolidCommandSchema = z.discriminatedUnion("type", [
  /** Start from a device template (replace: start over; otherwise add). */
  z.object({ type: z.literal("add_template"), template: z.enum(templateIds), params: z.record(z.string(), z.number().finite()).optional(), replace: z.boolean().optional() }).strict(),
  /** Change the numbers of a generated design (its first part carries the template); it is rebuilt in place. */
  z.object({ type: z.literal("update_template"), solid: idSchema, params: z.record(z.string(), z.number().finite()) }).strict(),
  z.object({ type: z.literal("add_standard_part"), part: standardPartSchema, at: placementSchema.optional(), parent: idSchema.optional() }).strict(),
  /** A door / window / shopfront: preset layout or explicit columns, in a profile system. */
  z.object({ type: z.literal("add_facade"), system: z.enum(SYSTEMS.map(x => x.id) as [string, ...string[]]), preset: z.enum(FACADE_PRESETS.map(x => x.id) as [string, ...string[]]).optional(), width: z.number().finite().min(300).max(20000), height: z.number().finite().min(300).max(6000), glass: z.enum(GLASSES.map(g => g.id) as [string, ...string[]]).optional(), columns: facadeSchema.shape.columns.optional() }).strict(),
  /** Show only these parts / show everything / hide or show a group (standard, bought, glass, or "m:<material>"). */
  z.object({ type: z.literal("isolate"), solids: z.array(idSchema).min(1).max(120) }).strict(),
  z.object({ type: z.literal("show_all") }).strict(),
  z.object({ type: z.literal("group_visibility"), group: z.string().max(90), visible: z.boolean() }).strict(),
  /** A part from the standards tables (ISO/DIN/EN) by standard id and its size/length fields. */
  z.object({ type: z.literal("add_standard"), standard: z.enum(STANDARDS.map(s => s.id) as [string, ...string[]]), params: z.record(z.string(), z.union([z.number().finite(), z.string().max(30)])).optional(), quantity: z.number().int().min(1).max(100000).optional(), at: placementSchema.optional(), parent: idSchema.optional() }).strict(),
  /** A new solid from explicit features. */
  z.object({ type: z.literal("add_solid"), name: z.string().trim().min(1).max(100), material: z.string().trim().max(80).optional(), features: z.array(solidFeatureSchema).min(1).max(40), parent: idSchema.optional() }).strict(),
  /** Change named numbers of one feature of an existing solid (by id and step index). */
  z.object({ type: z.literal("update_feature"), solid: idSchema, index: z.number().int().min(0).max(99), set: z.record(z.string(), z.unknown()) }).strict(),
  z.object({ type: z.literal("add_feature"), solid: idSchema, feature: solidFeatureSchema }).strict(),
  z.object({ type: z.literal("set_solid"), solid: idSchema, name: z.string().trim().min(1).max(100).optional(), material: z.string().trim().max(80).optional(), quantity: z.number().int().min(1).max(100000).optional(), hidden: z.boolean().optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).strict(),
  z.object({ type: z.literal("move_solid"), solid: idSchema, by: placementSchema }).strict(),
  z.object({ type: z.literal("remove_solid"), solid: idSchema }).strict(),
  /** Size a well pump from the duty (the server does the hydraulics) and build it. */
  z.object({ type: z.literal("size_well_pump"), flowM3h: z.number().finite().min(0.1).max(200), liftM: z.number().finite().min(1).max(500), pressureBar: z.number().finite().min(0).max(10).optional(), pipeDiameterMm: z.number().finite().min(10).max(300).optional(), pipeLengthM: z.number().finite().min(1).max(2000).optional(), replace: z.boolean().optional() }).strict()
]);

export type AssistantSolidCommand = z.infer<typeof assistantSolidCommandSchema>;
export const MAX_ASSISTANT_SOLID_COMMANDS = 20;

export class SolidCommandError extends Error {}

/** Applies commands to the solids list; throws SolidCommandError with a short Arabic reason when one is invalid. Returns notes for the reply. */
export function applyAssistantSolidCommands(current: Solid[] | undefined, commands: AssistantSolidCommand[], seed = Date.now().toString(36)): { solids: Solid[]; notes: string[]; labels: string[] } {
  if (commands.length > MAX_ASSISTANT_SOLID_COMMANDS) throw new SolidCommandError("أوامر كثيرة.");
  let solids: Solid[] = (current ?? []).map(solid => structuredClone(solid));
  const notes: string[] = [], labels: string[] = [];
  let n = 0;
  const newId = (base: string) => (base.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20) || "S") + "-" + seed + "-" + (n++);
  const find = (id: string) => { const solid = solids.find(item => item.id === id); if (!solid) throw new SolidCommandError("القطعة " + id + " غير موجودة."); return solid; };
  // engineering checks of a generated machine (force, press capacity, fit) go into the reply
  const pushChecks = (root: Solid | undefined) => { const check = templateChecks(root); if (check) notes.push(...check.lines, ...check.warnings.map(w => "⚠ " + w), ...(check.warnings.length || check.lines.length ? ["ملفات التصنيع مبدئية وبدها مراجعة مهندس قبل التنفيذ."] : [])); };
  for (const command of commands) {
    switch (command.type) {
      case "add_template": {
        const made = buildDeviceTemplate(command.template, command.params ?? {}, newId(command.template));
        solids = command.replace ? made : [...solids, ...made];
        labels.push("قالب: " + DEVICE_TEMPLATES.find(t => t.id === command.template)!.label);
        pushChecks(made[0]);
        break;
      }
      case "update_template": {
        const root = find(command.solid);
        if (!root.template) throw new SolidCommandError("القطعة " + command.solid + " مش تصميم من قالب.");
        solids = rebuildTemplate(solids, root.id, command.params);
        const rebuilt = solids.find(s => s.id === root.id);
        labels.push("تعديل مقاسات: " + (DEVICE_TEMPLATES.find(t => t.id === root.template!.id)?.label ?? root.name));
        pushChecks(rebuilt);
        break;
      }
      case "isolate": { for (const id of command.solids) find(id); solids = setVisibility(solids, { isolate: command.solids }); labels.push("عرض قطع محددة لحالها"); break; }
      case "show_all": { solids = setVisibility(solids, { showAll: true }); labels.push("إظهار كل القطع"); break; }
      case "group_visibility": {
        const group = solidGroups(solids).find(g => g.key === command.group || g.label === command.group);
        if (!group) { notes.push("ما لقيت مجموعة بهالاسم: " + command.group); break; }
        solids = setVisibility(solids, command.visible ? { show: group.ids } : { hide: group.ids });
        labels.push((command.visible ? "إظهار " : "إخفاء ") + group.label);
        break;
      }
      case "add_facade": {
        const base = defaultFacade(command.preset ?? "shop", command.width, command.height, command.system);
        const spec = facadeSchema.parse({ ...base, ...(command.glass ? { glass: command.glass } : {}), ...(command.columns ? { columns: command.columns } : {}) });
        solids.push(...facadeSolids(spec, "J" + seed + (n++) + "-"));
        labels.push("واجهة: " + command.width + "×" + command.height);
        break;
      }
      case "add_standard": {
        const solid = standardSolid(newId(command.standard), command.standard, command.params ?? {});
        if (command.quantity) solid.quantity = command.quantity;
        if (command.at) solid.features.push({ op: "move", by: command.at });
        if (command.parent) { find(command.parent); solid.parent = command.parent; }
        solids.push(solid);
        labels.push("قطعة قياسية: " + solid.name);
        break;
      }
      case "add_standard_part": {
        const solid = standardPartSolid(command.part as StandardPart, newId(command.part.type));
        if (command.at) solid.features.push({ op: "move", by: command.at });
        if (command.parent) { find(command.parent); solid.parent = command.parent; }
        solids.push(solid);
        labels.push("قطعة قياسية: " + solid.name);
        break;
      }
      case "add_solid": {
        if (command.parent) find(command.parent);
        solids.push(solidSchema.parse({ id: newId("part"), name: command.name, ...(command.material ? { material: command.material } : {}), ...(command.parent ? { parent: command.parent } : {}), features: command.features }));
        labels.push("مجسم: " + command.name);
        break;
      }
      case "update_feature": {
        const solid = find(command.solid);
        const feature = solid.features[command.index];
        if (!feature) throw new SolidCommandError("الخطوة غير موجودة.");
        if ("op" in command.set && command.set.op !== feature.op) throw new SolidCommandError("لا يمكن تغيير نوع الخطوة.");
        const next = solidFeatureSchema.safeParse({ ...feature, ...command.set });
        if (!next.success) throw new SolidCommandError("قيمة غير صالحة للخطوة.");
        solid.features[command.index] = next.data;
        labels.push("تعديل: " + solid.name + " / خطوة " + (command.index + 1));
        break;
      }
      case "add_feature": {
        const solid = find(command.solid);
        if (solid.features.length >= 100) throw new SolidCommandError("خطوات كثيرة.");
        solid.features.push(command.feature);
        labels.push("إضافة خطوة: " + solid.name);
        break;
      }
      case "set_solid": {
        const solid = find(command.solid);
        Object.assign(solid, Object.fromEntries(Object.entries({ name: command.name, material: command.material, quantity: command.quantity, hidden: command.hidden, color: command.color }).filter(([, v]) => v !== undefined)));
        labels.push("تعديل: " + solid.name);
        break;
      }
      case "move_solid": {
        const solid = find(command.solid);
        solid.features.push({ op: "move", by: command.by });
        labels.push("تحريك: " + solid.name);
        break;
      }
      case "remove_solid": {
        const solid = find(command.solid);
        solids = solids.filter(item => item.id !== solid.id).map(item => item.parent === solid.id ? { ...item, parent: solid.parent } : item);
        labels.push("حذف: " + solid.name);
        break;
      }
      case "size_well_pump": {
        const calc = pumpCalc({ flowM3h: command.flowM3h, liftM: command.liftM, pressureBar: command.pressureBar ?? 2, pipeDiameterMm: command.pipeDiameterMm ?? 32, pipeLengthM: command.pipeLengthM ?? command.liftM + 10, efficiency: 0.5 });
        const head = calc.lines.find(line => line.label === "الرفع الكلي")!.value;
        const motorKw = calc.lines.find(line => line.label === "موتور مقترح")!.value;
        // typical 4" multistage pumps give roughly 5–6 m of head per stage at their duty point
        const stages = Math.min(40, Math.max(2, Math.ceil(head / 5.5)));
        const motorLength = Math.min(1200, Math.round(380 + motorKw * 120));
        const made = buildDeviceTemplate("wellPump", { stages, diameter: 98, motorLength }, newId("well"));
        solids = command.replace === false ? [...solids, ...made] : made;
        notes.push(`الرفع الكلي ${head} m، موتور ${motorKw} kW، ${stages} مرحلة (تقديري، راجعه مع منحنى المصنّع).`);
        labels.push("طرمبة بير: " + stages + " مرحلة، " + motorKw + " kW");
        break;
      }
    }
  }
  const parsed = solidsSchema.safeParse(solids);
  if (!parsed.success) throw new SolidCommandError("النتيجة تتجاوز حدود المجسمات (50 مجسماً كحد أقصى).");
  return { solids: parsed.data, notes, labels };
}

/** Compact description of the current solids for the model prompt (ids, names, steps). */
export function describeSolidsForPrompt(solids: Solid[] | undefined): string {
  return JSON.stringify((solids ?? []).slice(0, 50).map(solid => ({ id: solid.id, name: solid.name, material: solid.material, parent: solid.parent, ...(solid.template ? { template: { id: solid.template.id, params: solid.template.params } } : {}), steps: solid.template || solid.id.includes("-") && solids!.some(r => r.template && solid.id.startsWith(r.template.prefix + "-")) ? "(generated)" : solid.features.map((feature, index) => ({ index, ...feature })) })));
}

export const SOLID_COMMANDS_PROMPT = [
  "Solid design (real 3D parts) uses changes.solids, an array of commands; units mm, Z is up.",
  "Commands: add_template {template, params?, replace?} with template one of " + DEVICE_TEMPLATES.map(t => t.id + " (" + t.fields.map(f => f.key).join(", ") + ")").join("; ") + ".",
  "Machines from a description: build them with add_template " + COMPOSED_MACHINE_ID + " — never draw a machine part by part. kind 0 = 4-column hydraulic press (heat press, moulding, forming, brake pads…), kind 1 = a pressing/heat-sealing station over a conveyor (sealing cups/trays/bags, stamping on a line). Fill the numbers from the user's words: the product part (shape 0 rectangle, 1 round, 2 brake pad / arc; partL, partW in mm — convert cm to mm; partT thickness; cavities = parts per cycle; backing 1 when the part has a metal backing plate, backingT its thickness), pressure in MPa (typical: brake pads/friction hot pressing 20–40, rubber 10–20, thermoset/SMC 7–15, heat sealing 0.2–0.5), heatTop/heatBottom (1/0) and tempC for heated tooling, table 1 for a sliding table that runs out for loading, clamp 1 for quick mould change (the user says the mould is changeable/بيتبدل). Leave tons and bed at 0 so the site sizes the press from the force. For kind 1 also length, width, height of the conveyor and stroke. If the user later changes the part (size, count, shape) use update_template {solid: the id of the part that has template " + COMPOSED_MACHINE_ID + ", params: only the changed numbers}; the press stays the same and the site warns if it is no longer enough. Do not compute forces yourself: the site does it and reports them.",
  "Chairs: a gaming, office or desk chair (كرسي كيمنك، كرسي مكتب، كرسي دوّار، بمكبس غاز/هيدروليك) is add_template gamingChair (seatWidth, seatDepth, backHeight, stroke of the gas lift, recline, arms); a barber chair is barberChair.",
  "update_template {solid, params} changes the numbers of any generated design (a part listed with a template) and rebuilds it.",
  "Engine presets for add_template engine (params.preset): " + ENGINE_PRESETS.map(p => p.value + " = " + p.spec.name + " (" + p.spec.cylinders + " cyl, bore " + p.spec.bore + ", stroke " + p.spec.stroke + (p.spec.diesel ? ", diesel" : "") + ")").join("; ") + ". For any other engine use preset 0 with cylinders, layout (0 inline, 1 V), bore, stroke, vAngle, diesel (0/1), dohc (0/1).",
  "add_standard_part {part, at?, parent?}: part.type bolt {size M3–M20, length}, nut {size}, washer {size}, bearing {code e.g. 6204}, gear {module, teeth, width, bore}, shaft {steps:[{d,l}]}, spring {wire, coil, pitch, turns}, motor {frame 63|71|80|90|100|112}.",
  "add_standard {standard, params, quantity?, at?, parent?} inserts an exact part from the ISO/DIN/EN tables; prefer it for screws, nuts, washers, pins, keys, bearings, steel sections and aluminium profiles. Standards: " + STANDARDS.map(s => s.id + " " + s.standard + " (" + s.fields.map(f => f.key + (f.kind === "size" ? "∈" + f.options.slice(0, 14).join("|") + (f.options.length > 14 ? "…" : "") : "")).join(", ") + ")").join("; ") + ".",
  "Visibility: set_solid {solid, hidden} hides one part; isolate {solids:[ids]} shows only those; show_all {}; group_visibility {group, visible} where group is standard (screws, bearings, sections), bought, glass or m:<material name>.",
  "add_facade {system, preset?, width, height, glass?, columns?} draws a door, window or shopfront with its cut list: systems " + SYSTEMS.map(x => x.id + " = " + x.label).join("; ") + "; presets " + FACADE_PRESETS.map(x => x.id + " = " + x.label).join("; ") + "; glass " + GLASSES.map(g => g.id).join("|") + "; columns [{w, cells:[{h, type: fixed|window|tilt|door|door2|slide|panel, hinge?: left|right}]}] listed left to right, cells top to bottom.",
  "add_solid {name, material?, features}: features are steps applied in order — bodies box {w,d,h}, cylinder {r,h}, tube {ro,ri,h}, sphere {r}, cone {r1,r2,h}, extrude {profile:{kind:rect w h r?|circle r|ring ro ri|polygon sides r|points points}, h}, revolve {points:[{x:radius,y:height}]}, spring {d,D,pitch,turns}; each body has mode new|add|cut|intersect, at {x,y,z}, rotate {x,y,z degrees}; modifiers hole {x,y,r,depth?}, holeCircle {count,pitchR,r}, fillet {r}, chamfer {d}, shell {t}, mirror {plane YZ|XZ|XY, keep}, move {by}, rotate {axis, angle}.",
  "update_feature {solid, index, set} changes numbers of an existing step (use exact ids and indexes from current_solids); add_feature {solid, feature}; set_solid {solid, name?, material?, quantity?, hidden?, color?}; move_solid {solid, by}; remove_solid {solid}.",
  "size_well_pump {flowM3h, liftM, pressureBar?, pipeDiameterMm?, pipeLengthM?} when the user asks for a well/borehole pump for a depth and flow: the server computes the head and motor and builds the pump; do not do the hydraulics yourself.",
  "Materials: فولاذ، ستانلس، حديد صب، ألمنيوم، نحاس، نحاس أصفر، بلاستيك ABS، نايلون، PLA، مطاط، خشب، MDF، زجاج، خرسانة. Use at most " + MAX_ASSISTANT_SOLID_COMMANDS + " solid commands. Prefer templates and standard parts over raw features; only touch the solids the user asked about."
].join(" ");
