"use client";

import { useEffect, useRef, useState } from "react";
import { applyStudioLook } from "@/lib/three-studio";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { X } from "lucide-react";
import { wallAxis } from "@/lib/cad-architecture";
import { decodeRun, MEP_KINDS, MEP_LAYER_COLORS, MEP_LAYERS, mepItems, ROUTE_HEIGHT, type MepShape, type RunInfo } from "@/lib/cad-mep";

const WALL_HEIGHT = 2800;
type Layer = "walls" | "electrical" | "water" | "drain" | "heating" | "appliances";
const LAYER_LABELS: Record<Layer, string> = { walls: "الجدران", electrical: "الكهرباء", water: "المي", drain: "الصرف", heating: "التدفئة", appliances: "الأجهزة" };
const RUN_LAYER: Record<RunInfo["system"], Layer> = { light: "electrical", power: "electrical", cold: "water", hot: "water", drain: "drain", heat: "heating", heatwall: "heating", heatlead: "heating" };
const RUN_HEIGHT: Record<RunInfo["system"], number> = { light: ROUTE_HEIGHT.electrical, power: ROUTE_HEIGHT.electrical, cold: ROUTE_HEIGHT.supply, hot: ROUTE_HEIGHT.supply, drain: ROUTE_HEIGHT.drain + 60, heat: 40, heatwall: 300, heatlead: 40 };
const RUN_RADIUS: Record<RunInfo["system"], number> = { light: 14, power: 18, cold: 16, hot: 16, drain: 32, heat: 9, heatwall: 9, heatlead: 10 };

/** 3D view of the building services: see-through walls with cables and pipes inside, each system switchable. */
export function MepView3D({ shapes, onClose }: { shapes: MepShape[]; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const groups = useRef<Partial<Record<Layer, THREE.Group>>>({});
  const [visible, setVisible] = useState<Record<Layer, boolean>>({ walls: true, electrical: true, water: true, drain: true, heating: true, appliances: true });
  const [wallOpacity, setWallOpacity] = useState(0.25);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#111418");
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });applyStudioLook(renderer,scene);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    element.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(45, 1, 10, 200000);
    const controls = new OrbitControls(camera, renderer.domElement);
    scene.add(new THREE.HemisphereLight("#ffffff", "#334", 1.4));
    const sun = new THREE.DirectionalLight("#ffffff", 1.2); sun.position.set(5000, 9000, 4000); scene.add(sun);

    const layer = (name: Layer) => { const group = new THREE.Group(); group.name = name; scene.add(group); groups.current[name] = group; return group; };
    const walls = layer("walls"), electrical = layer("electrical"), water = layer("water"), drain = layer("drain"), heating = layer("heating"), appliances = layer("appliances");
    const target = { electrical, water, drain, heating };
    const bounds = new THREE.Box3();
    // Drawing y grows downwards on screen; in 3D the plan lies on x/z.
    const v = (x: number, h: number, y: number) => new THREE.Vector3(x, h, y);

    const wallMaterial = new THREE.MeshStandardMaterial({ color: "#d9d4c7", transparent: true, opacity: 0.25, depthWrite: false });
    for (const shape of shapes) {
      const axis = wallAxis(shape);
      if (!axis) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(axis.length, WALL_HEIGHT, axis.thickness), wallMaterial);
      mesh.position.set((axis.a.x + axis.b.x) / 2, WALL_HEIGHT / 2, (axis.a.y + axis.b.y) / 2);
      mesh.rotation.y = -Math.atan2(axis.uy, axis.ux);
      walls.add(mesh); bounds.expandByObject(mesh);
    }
    const floorBox = bounds.isEmpty() ? new THREE.Box3(v(-2000, 0, -2000), v(2000, 0, 2000)) : bounds.clone();

    const tube = (points: THREE.Vector3[], radius: number, color: string) => {
      const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 });
      const group = new THREE.Group();
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const length = a.distanceTo(b);
        if (length < 1) continue;
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), material);
        mesh.position.copy(a.clone().add(b).multiplyScalar(0.5));
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        group.add(mesh);
      }
      return group;
    };

    const heightOf = (kind: keyof typeof MEP_KINDS, system: RunInfo["system"]) => {
      const info = MEP_KINDS[kind];
      if (system === "heat" || system === "heatwall" || system === "heatlead") return kind === "manifold" ? 600 : kind === "boiler" ? 1300 : kind === "towelRail" ? 400 : 40;
      if (system === "light" || system === "power") return kind === "panel" ? 1600 : info.electric?.height ?? 300;
      const p = info.plumbing;
      if (system === "cold") return kind === "inlet" ? 300 : p?.cold ?? 300;
      if (system === "hot") return kind === "heater" ? 1700 : p?.hot ?? 300;
      return kind === "drainOut" ? 0 : p?.drain ?? 0;
    };
    const items = mepItems(shapes);
    const kindAt = (p: { x: number; y: number }) => items.find(item => Math.hypot(item.at.x - p.x, item.at.y - p.y) < 1)?.kind;

    for (const shape of shapes) {
      const info = decodeRun(shape.text);
      if (!info || shape.points.length < 2) continue;
      if (info.system === "heatwall") {
        // Serpentine on the wall face between h0 and h1.
        const [a, b] = [shape.points[0], shape.points[shape.points.length - 1]];
        const h0 = info.h0 ?? 300, h1 = info.h1 ?? 1800, sp = info.sp ?? 150;
        const path: THREE.Vector3[] = [];
        let i = 0;
        for (let h = h0; h <= h1 + 0.5; h += sp, i++) { const [p, q] = i % 2 ? [b, a] : [a, b]; path.push(v(p.x, h, p.y), v(q.x, h, q.y)); }
        heating.add(tube(path, RUN_RADIUS.heatwall, MEP_LAYER_COLORS[shape.layer] ?? "#ffffff"));
        continue;
      }
      const h = RUN_HEIGHT[info.system];
      const first = shape.points[0], last = shape.points[shape.points.length - 1];
      const startKind = kindAt(first), endKind = kindAt(last);
      const path = [
        v(first.x, startKind ? heightOf(startKind, info.system) : h, first.y),
        ...shape.points.map(p => v(p.x, h, p.y)),
        v(last.x, endKind ? heightOf(endKind, info.system) : h, last.y)
      ];
      target[RUN_LAYER[info.system] as "electrical" | "water" | "drain" | "heating"].add(tube(path, RUN_RADIUS[info.system], MEP_LAYER_COLORS[shape.layer] ?? "#ffffff"));
    }

    for (const shape of shapes) {
      const kind = shape.text?.startsWith("mep:") ? shape.text.slice(4) as keyof typeof MEP_KINDS : null;
      if (!kind || !(kind in MEP_KINDS)) continue;
      const [a, b] = shape.points;
      if (MEP_KINDS[kind].appliance && (shape.type === "rect" || shape.type === "poly")) {
        const corners = shape.type === "rect" ? [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }] : shape.points;
        const [p0, p1, , p3] = corners;
        const w = Math.hypot(p1.x - p0.x, p1.y - p0.y), d = Math.hypot(p3.x - p0.x, p3.y - p0.y);
        const cx = corners.reduce((s, p) => s + p.x, 0) / 4, cz = corners.reduce((s, p) => s + p.y, 0) / 4;
        const height = kind === "fridge" ? 1800 : kind === "heater" ? 800 : kind === "shower" ? 50 : kind === "toilet" ? 780 : kind === "boiler" ? 700 : kind === "towelRail" ? 800 : 850;
        const y = kind === "heater" ? 1500 + height / 2 : kind === "boiler" ? 1000 + height / 2 : kind === "towelRail" ? 300 + height / 2 : height / 2;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), new THREE.MeshStandardMaterial({ color: "#b8c4d6", transparent: true, opacity: 0.85 }));
        mesh.position.set(cx, y, cz);
        mesh.rotation.y = -Math.atan2(p1.y - p0.y, p1.x - p0.x);
        appliances.add(mesh); floorBox.expandByObject(mesh);
      } else {
        const h = kind === "panel" ? 1600 : kind === "manifold" ? 600 : MEP_KINDS[kind].electric?.height ?? 300;
        const size = kind === "panel" ? 400 : kind === "light" ? 300 : 90;
        const c = shape.type === "circle" ? a : { x: shape.points.reduce((s, p) => s + p.x, 0) / shape.points.length, y: shape.points.reduce((s, p) => s + p.y, 0) / shape.points.length };
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, kind === "panel" ? 560 : kind === "light" ? 60 : size, kind === "panel" ? 110 : kind === "light" ? 300 : 30), new THREE.MeshStandardMaterial({ color: shape.layer === MEP_LAYERS.fixture ? "#f2d16b" : "#ffffff", emissive: "#f2d16b", emissiveIntensity: kind === "light" ? 0.8 : 0.1 }));
        mesh.position.set(c.x, h, c.y);
        (kind === "manifold" ? heating : MEP_KINDS[kind].electric || kind === "panel" ? electrical : kind === "drainOut" ? drain : water).add(mesh);
      }
    }

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorBox.max.x - floorBox.min.x + 2000, floorBox.max.z - floorBox.min.z + 2000), new THREE.MeshStandardMaterial({ color: "#232830", side: THREE.DoubleSide }));
    floor.rotation.x = -Math.PI / 2; floor.position.set((floorBox.min.x + floorBox.max.x) / 2, -2, (floorBox.min.z + floorBox.max.z) / 2);
    scene.add(floor);
    const center = new THREE.Vector3((floorBox.min.x + floorBox.max.x) / 2, 1000, (floorBox.min.z + floorBox.max.z) / 2);
    const span = Math.max(floorBox.max.x - floorBox.min.x, floorBox.max.z - floorBox.min.z, 3000);
    camera.position.set(center.x + span * 0.8, span * 0.9, center.z + span * 1.1);
    controls.target.copy(center); controls.update();

    let frame = 0;
    const resize = () => { const w = element.clientWidth || 800, h = element.clientHeight || 500; renderer.setSize(w, h, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%"; camera.aspect = w / h; camera.updateProjectionMatrix(); };
    resize();
    const observer = new ResizeObserver(resize); observer.observe(element);
    const loop = () => { frame = requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); };
    loop();
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); controls.dispose();
      scene.traverse(object => { if (object instanceof THREE.Mesh) { object.geometry.dispose(); (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => m.dispose()); } });
      renderer.dispose(); renderer.domElement.remove(); groups.current = {};
    };
  }, [shapes]);

  useEffect(() => { for (const [name, group] of Object.entries(groups.current)) if (group) group.visible = visible[name as Layer]; }, [visible, shapes]);
  useEffect(() => {
    groups.current.walls?.traverse(object => { if (object instanceof THREE.Mesh) (object.material as THREE.MeshStandardMaterial).opacity = wallOpacity; });
  }, [wallOpacity, shapes]);

  return <div className="mep-3d-overlay" role="dialog" aria-label="عرض التمديدات 3D">
    <div className="mep-3d-bar">
      <b>التمديدات 3D</b>
      {(Object.keys(LAYER_LABELS) as Layer[]).map(name => <label key={name}><input type="checkbox" checked={visible[name]} onChange={e => setVisible(v => ({ ...v, [name]: e.target.checked }))}/>{LAYER_LABELS[name]}</label>)}
      <label>شفافية الجدران<input aria-label="شفافية الجدران" type="range" min="0" max="1" step="0.05" value={wallOpacity} onChange={e => setWallOpacity(Number(e.target.value))}/></label>
      <span className="mep-3d-legend"><i style={{ background: "#ffd54a" }}/>إنارة <i style={{ background: "#ff8a3d" }}/>قوى <i style={{ background: "#4aa8ff" }}/>بارد <i style={{ background: "#ff5a5a" }}/>ساخن <i style={{ background: "#9a8f80" }}/>صرف <i style={{ background: "#ff4fa3" }}/>تدفئة</span>
      <button type="button" aria-label="إغلاق العرض 3D" onClick={onClose}><X size={16}/></button>
    </div>
    <div ref={host} className="mep-3d-canvas"/>
  </div>;
}
