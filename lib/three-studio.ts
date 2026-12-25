// The same studio look for every 3D view on the site: filmic tone mapping and soft image-based reflections,
// so metal, glass, wood and leather read as real materials instead of flat colour.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export function applyStudioLook(renderer: THREE.WebGLRenderer, scene: THREE.Scene, { exposure = 1.05, environment = 0.6 }: { exposure?: number; environment?: number } = {}) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = environment;
    pmrem.dispose();
  } catch { /* no WebGL extension for it: lights only */ }
}
