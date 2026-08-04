import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCanvas, loadImage } from 'canvas';
import createGL from 'gl';
import { PNG } from 'pngjs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { WeaponConfig, WeaponViewConfig } from '../src/assets/3d-models/types.ts';

(globalThis as typeof globalThis & { self: typeof globalThis }).self = globalThis;
if (typeof globalThis.requestAnimationFrame !== 'function') {
  globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0) as unknown as number;
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
}

/** Three.js loaders use fetch(), which cannot read file:// URLs in Node. */
function patchThreeFileLoading(): void {
  const fileLoaderLoad = THREE.FileLoader.prototype.load;
  THREE.FileLoader.prototype.load = function (url, onLoad, onProgress, onError) {
    if (typeof url === 'string' && url.startsWith('file://')) {
      fs.readFile(fileURLToPath(url), (err, buffer) => {
        if (err) {
          onError?.(err);
          return;
        }
        onLoad?.(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
      });
      return this;
    }
    return fileLoaderLoad.call(this, url, onLoad, onProgress, onError);
  };

  const imageLoaderLoad = THREE.ImageLoader.prototype.load;
  THREE.ImageLoader.prototype.load = function (url, onLoad, onProgress, onError) {
    if (typeof url === 'string' && url.startsWith('file://')) {
      loadImage(fileURLToPath(url))
        .then((image) => {
          const canvas = createCanvas(image.width, image.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0);
          onLoad?.(canvas as unknown as HTMLImageElement);
        })
        .catch((err) => onError?.(err as Error));
      return this;
    }
    return imageLoaderLoad.call(this, url, onLoad, onProgress, onError);
  };
}

patchThreeFileLoading();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
/** Weapon JSON configs and GLTF sources. */
const modelsDir = path.join(rootDir, 'src', 'assets', '3d-models');
/** Baked PNG sprites imported by Vite at runtime (see src/assets/3d-models/README.md). */
const outputDir = path.join(rootDir, 'src', 'assets');

interface BakeView {
  name: 'above' | 'side';
  cameraPosition: THREE.Vector3;
  up: THREE.Vector3;
}

const BAKE_VIEWS: BakeView[] = [
  { name: 'above', cameraPosition: new THREE.Vector3(0, 1, 0), up: new THREE.Vector3(0, 0, -1) },
  { name: 'side', cameraPosition: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) },
];

function loadWeaponConfigs(): { config: WeaponConfig; configDir: string }[] {
  const configs: { config: WeaponConfig; configDir: string }[] = [];

  function scan(dir: string): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scan(fullPath);
        continue;
      }
      if (!entry.name.endsWith('.json')) continue;
      const raw = fs.readFileSync(fullPath, 'utf8');
      const config = JSON.parse(raw) as WeaponConfig;
      if (config.model) configs.push({ config, configDir: dir });
    }
  }

  scan(modelsDir);
  return configs;
}

function loadGltf(modelPath: string): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  const fileUrl = pathToFileURL(modelPath).href;
  return new Promise((resolve, reject) => {
    loader.load(
      fileUrl,
      (gltf) => resolve(gltf.scene),
      undefined,
      reject
    );
  });
}

function prepareModel(root: THREE.Object3D, modelRotation = 0): THREE.Box3 {
  root.rotation.set(0, modelRotation, 0);
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  root.position.sub(center);
  root.updateMatrixWorld(true);

  return new THREE.Box3().setFromObject(root);
}

function patchGlContext(glContext: WebGLRenderingContext & Record<string, unknown>): void {
  const stubs = [
    'texImage3D',
    'texStorage3D',
    'compressedTexImage3D',
    'compressedTexSubImage3D',
    'copyTexSubImage3D',
    'framebufferTextureLayer',
  ];
  for (const name of stubs) {
    if (typeof glContext[name] !== 'function') {
      glContext[name] = () => {};
    }
  }
}

function createRenderer(width: number, height: number): {
  renderer: THREE.WebGLRenderer;
  glContext: WebGLRenderingContext;
  dispose: () => void;
} {
  const glContext = createGL(width, height, { preserveDrawingBuffer: true }) as unknown as WebGLRenderingContext &
    Record<string, unknown>;
  patchGlContext(glContext);
  const canvas = {
    width,
    height,
    style: {},
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const renderer = new THREE.WebGLRenderer({
    canvas: canvas as unknown as HTMLCanvasElement,
    context: glContext,
    antialias: true,
    alpha: true,
  });
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 0);
  (renderer as THREE.WebGLRenderer & { outputEncoding: number }).outputEncoding =
    (THREE as typeof THREE & { sRGBEncoding: number }).sRGBEncoding;

  return {
    renderer,
    glContext,
    dispose: () => {
      renderer.forceContextLoss?.();
    },
  };
}

function boxCorners(box: THREE.Box3): THREE.Vector3[] {
  const { min, max } = box;
  return [
    new THREE.Vector3(min.x, min.y, min.z),
    new THREE.Vector3(min.x, min.y, max.z),
    new THREE.Vector3(min.x, max.y, min.z),
    new THREE.Vector3(min.x, max.y, max.z),
    new THREE.Vector3(max.x, min.y, min.z),
    new THREE.Vector3(max.x, min.y, max.z),
    new THREE.Vector3(max.x, max.y, min.z),
    new THREE.Vector3(max.x, max.y, max.z),
  ];
}

/** Visible width/height of an AABB in an orthographic view aligned with the camera. */
function getProjectedBounds(
  box: THREE.Box3,
  cameraPosition: THREE.Vector3,
  cameraUp: THREE.Vector3
): { width: number; height: number } {
  const tempCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  tempCam.position.copy(cameraPosition.clone().normalize());
  tempCam.up.copy(cameraUp);
  tempCam.lookAt(0, 0, 0);
  tempCam.updateMatrixWorld(true);

  const viewMatrix = tempCam.matrixWorldInverse;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const corner of boxCorners(box)) {
    const projected = corner.clone().applyMatrix4(viewMatrix);
    minX = Math.min(minX, projected.x);
    maxX = Math.max(maxX, projected.x);
    minY = Math.min(minY, projected.y);
    maxY = Math.max(maxY, projected.y);
  }

  return { width: maxX - minX, height: maxY - minY };
}

/** Fit projected content into the output canvas aspect, with uniform padding. */
function fitFrustumToContent(
  contentWidth: number,
  contentHeight: number,
  canvasAspect: number,
  padding: number
): { frustumWidth: number; frustumHeight: number } {
  const paddedW = contentWidth * padding;
  const paddedH = contentHeight * padding;
  const contentAspect = paddedW / paddedH;

  if (contentAspect > canvasAspect) {
    return { frustumWidth: paddedW, frustumHeight: paddedW / canvasAspect };
  }
  return { frustumHeight: paddedH, frustumWidth: paddedH * canvasAspect };
}

function renderView(
  root: THREE.Object3D,
  box: THREE.Box3,
  view: BakeView,
  viewConfig: WeaponViewConfig
): Buffer {
  const [width, height] = viewConfig.size;
  const { renderer, glContext, dispose } = createRenderer(width, height);

  const scene = new THREE.Scene();
  scene.add(root.clone(true));

  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  const padding = 1 + viewConfig.padding * 2;
  const aspect = width / height;

  const cameraPosition = viewConfig.cameraPosition
    ? new THREE.Vector3(...viewConfig.cameraPosition)
    : view.cameraPosition;
  const cameraUp = viewConfig.cameraUp
    ? new THREE.Vector3(...viewConfig.cameraUp)
    : view.up;

  const projected = getProjectedBounds(box, cameraPosition, cameraUp);
  const { frustumWidth: baseFrustumWidth, frustumHeight: baseFrustumHeight } = fitFrustumToContent(
    projected.width,
    projected.height,
    aspect,
    padding
  );
  const zoom = viewConfig.zoom ?? 1;
  const frustumWidth = baseFrustumWidth / zoom;
  const frustumHeight = baseFrustumHeight / zoom;

  const camera = new THREE.OrthographicCamera(
    -frustumWidth / 2,
    frustumWidth / 2,
    frustumHeight / 2,
    -frustumHeight / 2,
    0.01,
    maxDim * 20
  );
  camera.position.copy(cameraPosition.clone().normalize().multiplyScalar(maxDim * 2));
  camera.up.copy(cameraUp);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();

  scene.add(new THREE.AmbientLight(0xffffff, 0.65));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
  keyLight.position.set(maxDim, maxDim * 2, maxDim);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xffffff, 0.35);
  fillLight.position.set(-maxDim, maxDim, -maxDim);
  scene.add(fillLight);

  renderer.render(scene, camera);

  const pixels = new Uint8Array(width * height * 4);
  glContext.readPixels(0, 0, width, height, glContext.RGBA, glContext.UNSIGNED_BYTE, pixels);

  const flipX = viewConfig.flipX ?? false;
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const readX = flipX ? width - 1 - x : x;
      const src = ((height - y - 1) * width + readX) * 4;
      const dst = (y * width + x) * 4;
      png.data[dst] = pixels[src];
      png.data[dst + 1] = pixels[src + 1];
      png.data[dst + 2] = pixels[src + 2];
      png.data[dst + 3] = pixels[src + 3];
    }
  }

  dispose();
  return PNG.sync.write(png);
}

async function bakeWeapon(config: WeaponConfig, configDir: string): Promise<void> {
  if (!config.model || !config.views) return;

  const modelPath = path.join(configDir, config.model);
  console.log(`Baking ${config.id} from ${config.model}...`);

  const baseRoot = await loadGltf(modelPath);

  fs.mkdirSync(outputDir, { recursive: true });

  for (const view of BAKE_VIEWS) {
    const viewConfig = config.views[view.name];
    const root = baseRoot.clone(true);
    const rotation = viewConfig.modelRotation ?? config.modelRotation ?? 0;
    const box = prepareModel(root, rotation);
    const pngBuffer = renderView(root, box, view, viewConfig);
    const outPath = path.join(outputDir, `${config.id}_${view.name}.png`);
    fs.writeFileSync(outPath, pngBuffer);
    console.log(`  wrote ${path.relative(rootDir, outPath)}`);
  }
}

async function main(): Promise<void> {
  const configs = loadWeaponConfigs();
  if (configs.length === 0) {
    console.log('No GLTF weapon configs found.');
    return;
  }

  for (const { config, configDir } of configs) {
    await bakeWeapon(config, configDir);
  }

  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
