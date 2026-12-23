// "How it is made" animation for one part, in the viewer: mould halves close, the material fills and cools,
// the mould opens and the part comes out; sheet parts are pressed between a punch and a die; machined parts
// are cut out of a stock block; printed parts grow layer by layer. Pure three.js, CAD coordinates (Z up).
import * as THREE from "three";
import type { SolidMesh } from "@/lib/solid-model";
import type { MoldKind, Process } from "@/lib/production-package";

export type MoldMeshes = { kind: MoldKind; label: string; pullAxis: "x" | "y" | "z"; wall: number; lower: SolidMesh; upper: SolidMesh; notes: string[] };
export type MakeScene = { root: THREE.Group; duration: number; update: (t: number) => string; dispose: () => void };

const smooth = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

function geometryOf(mesh: SolidMesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(mesh.vertices, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(mesh.normals, 3));
  g.setIndex(new THREE.BufferAttribute(mesh.triangles, 1));
  return g;
}

const MOLD_STAGES: Partial<Record<MoldKind, [string, string, string]>> = {
  injection: ["حقن البلاستيك المصهور في القالب", "تبريد البلاستيك داخل القالب", "فتح القالب وقذف القطعة"],
  diecast: ["حقن المعدن المنصهر تحت الضغط", "تبريد وتجمّد المعدن", "فتح القالب وإخراج القطعة"],
  casting: ["صب المعدن المنصهر في القالب الرملي", "تبريد وتجمّد المعدن", "فتح القالب وتكسير الرمل وإخراج القطعة"],
  compression: ["كبس المطاط مع التسخين (فلكنة)", "تبريد القالب", "فتح القالب وإخراج القطعة"],
  concrete: ["صب الخرسانة في القالب", "جفاف الخرسانة", "فك القالب وإخراج القطعة"]
};

/** Builds the scene for one part. `partMesh` is in CAD coordinates; `bbox` is [minX, minY, minZ, maxX, maxY, maxZ]. */
export function makeScene(opts: { partMesh: SolidMesh; bbox: [number, number, number, number, number, number]; color: string; process: Process; mold?: MoldMeshes | null; clip: THREE.Plane }): MakeScene {
  const { partMesh, bbox, process, mold, clip } = opts;
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const add = <T extends THREE.Object3D>(o: T) => { root.add(o); return o; };
  const min = new THREE.Vector3(bbox[0], bbox[1], bbox[2]), max = new THREE.Vector3(bbox[3], bbox[4], bbox[5]);
  const size = max.clone().sub(min), centre = min.clone().add(max).multiplyScalar(0.5), span = Math.max(size.x, size.y, size.z, 1);

  const partGeometry = geometryOf(partMesh);
  const base = new THREE.Color(opts.color);
  const partMaterial = new THREE.MeshPhysicalMaterial({ color: base, metalness: 0.3, roughness: 0.45, transparent: true, side: THREE.DoubleSide });
  const part = add(new THREE.Mesh(partGeometry, partMaterial));
  part.castShadow = true;
  disposables.push(partGeometry, partMaterial);

  const hot = new THREE.Color("#ff5a12");
  const material = (color: string, opacity: number) => { const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.5, roughness: 0.4, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: opacity > 0.9 }); disposables.push(m); return m; };
  const box = (w: number, d: number, h: number, color: string, opacity: number) => { const g = new THREE.BoxGeometry(w, d, h); disposables.push(g); return new THREE.Mesh(g, material(color, opacity)); };

  // ---- moulds: close, fill, cool, open, eject ----
  if (mold && MOLD_STAGES[mold.kind]) {
    const stages = MOLD_STAGES[mold.kind]!;
    const lowerG = geometryOf(mold.lower), upperG = geometryOf(mold.upper);
    disposables.push(lowerG, upperG);
    const lower = add(new THREE.Mesh(lowerG, material("#8a6d3b", 0.42)));
    const upper = add(new THREE.Mesh(upperG, material("#b08d57", 0.42)));
    const axis = AXES[mold.pullAxis], d = mold.wall * 2 + span * 0.6;
    const nozzle = add(box(span * 0.06, span * 0.06, span * 0.25, "#ffb347", 1));
    return {
      root, duration: 10,
      update: t => {
        const close = smooth(0, 1.6, t), open = smooth(6.4, 7.8, t), eject = smooth(7.8, 9.2, t);
        lower.position.copy(axis).multiplyScalar(-d * (1 - close));
        upper.position.copy(axis).multiplyScalar(d * (1 - close) + d * open);
        const fill = smooth(1.8, 4.2, t), cool = smooth(4.2, 6.2, t);
        part.visible = t > 1.8;
        partMaterial.opacity = 0.25 + 0.75 * fill;
        partMaterial.color.copy(hot).lerp(base, cool);
        partMaterial.emissive.copy(hot).multiplyScalar(0.8 * (1 - cool) * fill);
        part.position.copy(axis).multiplyScalar(d * 0.55 * eject);
        nozzle.visible = t > 1.4 && t < 4.4;
        nozzle.position.copy(centre).addScaledVector(axis, size.getComponent("xyz".indexOf(mold.pullAxis)) / 2 + mold.wall + span * 0.14 + d * (1 - close));
        nozzle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
        return t < 1.8 ? "إغلاق القالب (" + mold.label + ")" : t < 4.2 ? stages[0] : t < 6.4 ? stages[1] : t < 9.2 ? stages[2] : "القطعة جاهزة";
      },
      dispose: () => disposables.forEach(x => x.dispose())
    };
  }

  // ---- sheet metal: punch presses a flat blank into the die ----
  if (mold?.kind === "stamping") {
    const lowerG = geometryOf(mold.lower), upperG = geometryOf(mold.upper);
    disposables.push(lowerG, upperG);
    add(new THREE.Mesh(lowerG, material("#6f7680", 0.55)));
    const punch = add(new THREE.Mesh(upperG, material("#9aa1aa", 0.55)));
    const axis = AXES[mold.pullAxis], k = "xyz".indexOf(mold.pullAxis), d = mold.wall * 2 + span * 0.5;
    const dims = [size.x * 1.15, size.y * 1.15, size.z * 1.15]; dims[k] = Math.max(0.5, size.getComponent(k));
    const blank = add(box(dims[0], dims[1], dims[2], "#c3c9cf", 1));
    blank.position.copy(centre).addScaledVector(axis, size.getComponent(k) * 1.5);
    return {
      root, duration: 8,
      update: t => {
        const down = smooth(1.2, 2.6, t), up = smooth(3.4, 4.6, t), lift = smooth(5, 6.4, t);
        punch.position.copy(axis).multiplyScalar(d * (1 - down) + d * up);
        blank.visible = t < 2.4;
        blank.position.copy(centre).addScaledVector(axis, size.getComponent(k) * 1.5 * (1 - down));
        part.visible = t >= 2.4; partMaterial.opacity = 1;
        part.position.copy(axis).multiplyScalar(d * 0.4 * lift);
        return t < 1.2 ? "لوح صاج مسطح فوق الأنثى" : t < 2.6 ? "نزول الذكر وكبس الصاج" : t < 4.6 ? "رجوع الذكر" : "إخراج القطعة المكبوسة";
      },
      dispose: () => disposables.forEach(x => x.dispose())
    };
  }

  // ---- 3D printing / spring winding: the part grows from the bottom up ----
  if (process === "print" || process === "spring") {
    partMaterial.clippingPlanes = [clip];
    const nozzle = add(new THREE.Mesh(new THREE.ConeGeometry(span * 0.03, span * 0.08, 16), material("#c98f3b", 1)));
    nozzle.rotation.x = -Math.PI / 2;
    disposables.push(nozzle.geometry);
    return {
      root, duration: 9,
      update: t => {
        const grow = smooth(0.5, 7.5, t);
        const z = min.z + (size.z + 0.01) * grow;
        clip.constant = z; part.visible = true; partMaterial.opacity = 1;
        const sweep = Math.sin(t * 9);
        nozzle.position.set(centre.x + sweep * size.x * 0.45, centre.y + Math.cos(t * 5) * size.y * 0.4, z + span * 0.04);
        nozzle.visible = t < 7.6;
        return process === "spring" ? (t < 7.6 ? "لف سلك النابض لفة لفة" : "النابض جاهز") : t < 7.6 ? "طباعة طبقة فوق طبقة" : "إزالة الدعامات — القطعة جاهزة";
      },
      dispose: () => { partMaterial.clippingPlanes = []; disposables.forEach(x => x.dispose()); }
    };
  }

  // ---- bought parts ----
  if (process === "bought") {
    return { root, duration: 4, update: t => { partMaterial.opacity = 1; root.rotation.z = t * 0.6; return "قطعة جاهزة: تُشترى من المورّد بالمواصفة"; }, dispose: () => disposables.forEach(x => x.dispose()) };
  }

  // ---- machining: a stock block is cut down to the part ----
  const margin = span * 0.06;
  const stock = add(box(size.x + 2 * margin, size.y + 2 * margin, size.z + 2 * margin, "#9aa1aa", 0.7));
  stock.position.copy(centre);
  const toolR = Math.max(1, span * 0.025);
  const tool = add(new THREE.Mesh(new THREE.CylinderGeometry(toolR, toolR, span * 0.35, 20), material("#e8d4a4", 1)));
  tool.rotation.x = Math.PI / 2;
  disposables.push(tool.geometry);
  const turning = process === "turn";
  const label = turning ? "خراطة على المخرطة" : process === "router" ? "تفريز بالراوتر CNC" : process === "glass" ? "قص وتشطيب" : "تفريز CNC";
  return {
    root, duration: 9,
    update: t => {
      const cut = smooth(1, 7.5, t);
      stock.visible = t < 7.6;
      (stock.material as THREE.MeshPhysicalMaterial).opacity = 0.7 * (1 - cut) + 0.05;
      stock.scale.setScalar(1 - 0.05 * cut);
      part.visible = true; partMaterial.opacity = 0.2 + 0.8 * cut;
      if (turning) { part.rotation.z = t * 6; stock.rotation.z = t * 6; } else { part.rotation.z = 0; stock.rotation.z = 0; }
      const row = Math.floor(cut * 8), along = (cut * 8) % 1;
      tool.visible = t > 0.8 && t < 7.6;
      tool.position.set(min.x - margin + (row % 2 ? 1 - along : along) * (size.x + 2 * margin), min.y - margin + (row / 8) * (size.y + 2 * margin), max.z + margin + span * 0.17);
      return t < 1 ? "قطعة خام (بلوك " + (size.x + 2 * margin).toFixed(0) + "×" + (size.y + 2 * margin).toFixed(0) + "×" + (size.z + 2 * margin).toFixed(0) + " mm)" : t < 7.6 ? label + " وإزالة الزيادة" : "تنظيف الحواف — القطعة جاهزة";
    },
    dispose: () => disposables.forEach(x => x.dispose())
  };
}
