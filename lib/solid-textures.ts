// Small procedural textures (drawn once on a canvas, no image files) and box-projected UVs, so the B-rep meshes
// (which carry no UVs) can show leather grain, weave, brushing, wood grain and casting sand.
import * as THREE from "three";
import type { SurfaceTexture } from "./solid-appearance";

const cache = new Map<SurfaceTexture, { bump: THREE.Texture; color?: THREE.Texture; scale: number; bumpScale: number }>();

function rand(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

function draw(kind: SurfaceTexture, size = 256): { bump: HTMLCanvasElement; color?: HTMLCanvasElement } {
  const bump = document.createElement("canvas"); bump.width = bump.height = size;
  const g = bump.getContext("2d")!, r = rand(7 + kind.length);
  g.fillStyle = "#808080"; g.fillRect(0, 0, size, size);
  if (kind === "leather" || kind === "cast" || kind === "foam" || kind === "rubber") {
    const cells = kind === "leather" ? 900 : kind === "cast" ? 2500 : kind === "foam" ? 1600 : 3000, rad = kind === "leather" ? 7 : kind === "foam" ? 4 : 2.2;
    for (let i = 0; i < cells; i++) {
      const v = Math.floor(100 + r() * 90); g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath(); g.arc(r() * size, r() * size, rad * (0.5 + r()), 0, Math.PI * 2); g.fill();
    }
  } else if (kind === "fabric") {
    for (let y = 0; y < size; y += 4) for (let x = 0; x < size; x += 4) { const v = ((x + y) / 4) % 2 ? 150 : 100; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 4, 4); }
  } else if (kind === "brushed") {
    for (let y = 0; y < size; y++) { const v = Math.floor(110 + r() * 40); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, size, 1); }
  } else if (kind === "wood") {
    for (let y = 0; y < size; y++) { const v = Math.floor(118 + 22 * Math.sin(y * 0.35 + Math.sin(y * 0.05) * 4) + r() * 8); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, size, 1); }
    const color = document.createElement("canvas"); color.width = color.height = size;
    const c = color.getContext("2d")!;
    for (let y = 0; y < size; y++) { const t = 0.5 + 0.5 * Math.sin(y * 0.35 + Math.sin(y * 0.05) * 4), v = Math.floor(205 + 40 * t); c.fillStyle = `rgb(${v},${Math.floor(v * 0.92)},${Math.floor(v * 0.85)})`; c.fillRect(0, y, size, 1); }
    return { bump, color };
  }
  return { bump };
}

/** Bump (and for wood a colour multiplier) texture for a surface kind; `scale` is millimetres per texture tile. */
export function surfaceTexture(kind: SurfaceTexture) {
  let entry = cache.get(kind);
  if (!entry) {
    const { bump, color } = draw(kind);
    const wrap = (canvas: HTMLCanvasElement, srgb = false) => { const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    entry = {
      bump: wrap(bump), ...(color ? { color: wrap(color, true) } : {}),
      scale: kind === "leather" ? 120 : kind === "fabric" ? 30 : kind === "wood" ? 400 : kind === "brushed" ? 200 : 80,
      bumpScale: kind === "leather" ? 1.2 : kind === "fabric" ? 0.8 : kind === "brushed" ? 0.25 : kind === "cast" ? 0.9 : 0.6
    };
    cache.set(kind, entry);
  }
  return entry;
}

/** Box-projected UVs from positions and normals (each face takes the two axes it does not face), in tiles of `scale` mm. */
export function boxProjectUv(geometry: THREE.BufferGeometry, scale: number) {
  const pos = geometry.getAttribute("position"), nor = geometry.getAttribute("normal");
  if (!pos || !nor) return;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    const [a, b] = nz >= nx && nz >= ny ? [pos.getX(i), pos.getY(i)] : nx >= ny ? [pos.getY(i), pos.getZ(i)] : [pos.getX(i), pos.getZ(i)];
    uv[i * 2] = a / scale; uv[i * 2 + 1] = b / scale;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
