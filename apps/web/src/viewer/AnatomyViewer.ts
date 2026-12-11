import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { anatomyFragment, anatomyVertex, pickFragment, pickVertex } from './shaders';
import { TISSUES } from '../palette';

THREE.ColorManagement.enabled = false;

export type Side = 'l' | 'r' | 'm';

export type InstanceMeta = {
  sid: number;
  key: string;
  concept: string;
  side: Side;
  name: string;
  system: string;
  materials: string[];
  parts: number;
  srcTris: number;
  bbMin: [number, number, number];
  bbMax: [number, number, number];
  latin?: string;
  ru?: string;
  ta2?: string;
  source?: string;
  reviewed?: boolean;
  parentConcept?: string;
  summary?: string;
  summarySource?: string;
  summaryReviewed?: boolean;
};

export type SystemMeta = {
  id: string;
  file: string;
  tris: number;
  verts: number;
  bytes: number;
  count: number;
};

export type Catalog = {
  systems: SystemMeta[];
  instances: InstanceMeta[];
};

type LoadedSystem = {
  meta: SystemMeta;
  group: THREE.Group;
  meshes: THREE.Mesh[];
  visible: boolean;
  material: THREE.ShaderMaterial;
};

const BG = new THREE.Color('#0d1014');

function sRGBToLinear(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  const f = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return [f(c.r), f(c.g), f(c.b)];
}

function makeTissueTexture(): THREE.DataTexture {
  const count = 64; // power of two, ids up to 32
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const t = TISSUES.find((x) => x.id === i + 1) ?? TISSUES[28];
    const [r, g, b] = sRGBToLinear(t.color);
    data[i * 4 + 0] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 1;
  }
  const tex = new THREE.DataTexture(data, count, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export class AnatomyViewer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

  private systems = new Map<string, LoadedSystem>();
  private catalog: Catalog | null = null;
  private instanceBySid = new Map<number, InstanceMeta>();

  private tissueTex = makeTissueTexture();
  private uniforms: Record<string, THREE.IUniform>;

  private pickRT: THREE.WebGLRenderTarget;
  private pickMaterial: THREE.ShaderMaterial;
  private raycaster = new THREE.Raycaster();

  private selectedSid = -1;
  private hoverSid = -1;
  private isolate = false;
  private xray = false;
  private clipOn = false;
  private clipAxis: 'x' | 'y' | 'z' = 'z';
  private clipT = 0.5;
  private modelBounds = new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.4), new THREE.Vector3(0.5, 1.8, 0.4));

  private camAnim: { target: THREE.Vector3; pos: THREE.Vector3; t: number } | null = null;

  onPick: ((sid: number | null) => void) | null = null;
  onHover: ((sid: number | null, x: number, y: number) => void) | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(BG, 1);
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(32, w / h, 0.01, 200);
    this.camera.position.set(0.9, 1.05, 2.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.95, 0);
    this.controls.minDistance = 0.05;
    this.controls.maxDistance = 12;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.7;

    this.uniforms = {
      uTissueTex: { value: this.tissueTex },
      uTissueCount: { value: 64 },
      uSelSid: { value: -1 },
      uHoverSid: { value: -1 },
      uAccent: { value: new THREE.Color('#5cc8ff') },
      uIsolate: { value: 0 },
      uXray: { value: 0 },
      uOpacity: { value: 1 },
      uBg: { value: new THREE.Color(BG) },
      uKeyDir: { value: new THREE.Vector3(-0.42, 0.66, 0.62).normalize() },
      uFillDir: { value: new THREE.Vector3(0.7, 0.1, 0.7).normalize() },
      uRimDir: { value: new THREE.Vector3(0.2, 0.9, -0.5).normalize() },
      uClipN: { value: new THREE.Vector3(0, 0, 1) },
      uClipD: { value: 100 },
      uClipOn: { value: 0 },
    };

    this.pickRT = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      type: THREE.UnsignedByteType,
    });
    this.pickMaterial = new THREE.ShaderMaterial({
      vertexShader: pickVertex,
      fragmentShader: pickFragment,
      uniforms: {},
    });

    this.bindEvents();
    this.renderer.setAnimationLoop(() => this.tick());

    // the container may not have its final size while React is still laying out
    requestAnimationFrame(() => this.resize());
    setTimeout(() => this.resize(), 120);
    window.addEventListener('resize', () => this.resize());
  }

  private bindEvents() {
    const el = this.renderer.domElement;
    let down = { x: 0, y: 0, t: 0 };

    el.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.camAnim = null;
    });
    el.addEventListener('pointerup', (e) => {
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved > 5 || performance.now() - down.t > 600) return;
      const sid = this.pickAt(e.clientX, e.clientY);
      this.onPick?.(sid);
    });
    let hoverRaf = 0;
    let lastMove = { x: 0, y: 0 };
    el.addEventListener('pointermove', (e) => {
      lastMove = { x: e.clientX, y: e.clientY };
      if (hoverRaf) return;
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = 0;
        const sid = this.pickAt(lastMove.x, lastMove.y);
        if (sid !== this.hoverSid) {
          this.hoverSid = sid ?? -1;
          this.uniforms.uHoverSid.value = this.hoverSid;
          el.style.cursor = sid != null ? 'pointer' : 'default';
        }
        this.onHover?.(sid, lastMove.x, lastMove.y);
      });
    });
    el.addEventListener('dblclick', (e) => {
      const sid = this.pickAt(e.clientX, e.clientY);
      if (sid != null) this.focusInstance(sid);
    });
    el.addEventListener('pointerleave', () => {
      this.hoverSid = -1;
      this.uniforms.uHoverSid.value = -1;
      this.onHover?.(null, 0, 0);
    });

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.container);
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, true);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
  }

  async loadCatalog(onProgress?: (done: number, total: number, label: string) => void) {
    const res = await fetch('/data/catalog.json');
    const catalog = (await res.json()) as Catalog;
    this.catalog = catalog;
    this.instanceBySid = new Map(catalog.instances.map((i) => [i.sid, i]));

    const box = new THREE.Box3();
    for (const inst of catalog.instances) {
      box.expandByPoint(new THREE.Vector3(...inst.bbMin));
      box.expandByPoint(new THREE.Vector3(...inst.bbMax));
    }
    if (!box.isEmpty()) {
      this.modelBounds = box;
      this.frameBox(box, false);
    }
    onProgress?.(catalog.systems.length, catalog.systems.length, 'catalog');
  }

  /** Load a system's glb on demand (idempotent). */
  async ensureSystem(
    id: string,
    onProgress?: (state: 'loading' | 'ready', ratio?: number) => void,
  ): Promise<boolean> {
    if (this.systems.has(id)) return true;
    const meta = this.catalog?.systems.find((s) => s.id === id);
    if (!meta) return false;
    onProgress?.('loading', 0);
    await this.loadSystem(meta, (ratio) => onProgress?.('loading', ratio));
    onProgress?.('ready', 1);
    return true;
  }

  private async loadSystem(sys: SystemMeta, onProgress?: (ratio: number) => void) {
    const url = `/data/models/${sys.file}`;
    const gltf = await new Promise<Awaited<ReturnType<GLTFLoader['loadAsync']>>>((resolve, reject) => {
      this.loader.load(
        url,
        (g) => resolve(g),
        (event) => {
          if (event.total) onProgress?.(event.loaded / event.total);
        },
        (err) => reject(err),
      );
    });
    const group = new THREE.Group();
    group.name = sys.id;

    const material = new THREE.ShaderMaterial({
      vertexShader: anatomyVertex,
      fragmentShader: anatomyFragment,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });

    const found: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry as THREE.BufferGeometry;
      const sidAttr = g.getAttribute('_SID') ?? g.getAttribute('_sid');
      const tisAttr = g.getAttribute('_TIS') ?? g.getAttribute('_tis');
      if (!sidAttr || !tisAttr) {
        console.warn(`[viewer] ${sys.id}: mesh without _sid/_tis, skipped`);
        return;
      }
      // GLTFLoader lowercases custom attribute names; the shaders expect _sid/_tis.
      g.setAttribute('_sid', sidAttr);
      g.setAttribute('_tis', tisAttr);
      m.material = material;
      m.frustumCulled = false;
      found.push(m);
    });

    for (const m of found) group.add(m);

    group.visible = false;
    this.scene.add(group);

    const loaded: LoadedSystem = {
      meta: sys,
      group,
      meshes: found,
      visible: false,
      material,
    };
    this.systems.set(sys.id, loaded);
    return loaded;
  }

  setSystemVisible(id: string, visible: boolean) {
    const s = this.systems.get(id);
    if (!s) return;
    s.visible = visible;
    s.group.visible = visible;
  }

  hasSystem(id: string) {
    return this.systems.has(id);
  }

  isSystemVisible(id: string) {
    return this.systems.get(id)?.visible ?? false;
  }

  setSelected(sid: number | null) {
    this.selectedSid = sid ?? -1;
    this.uniforms.uSelSid.value = this.selectedSid;
    this.uniforms.uIsolate.value = this.isolate && this.selectedSid >= 0 ? 1 : 0;
  }

  setIsolate(v: boolean) {
    this.isolate = v;
    this.uniforms.uIsolate.value = v && this.selectedSid >= 0 ? 1 : 0;
    this.updateMaterialFlags();
  }

  setXray(v: boolean) {
    this.xray = v;
    this.uniforms.uXray.value = v ? 1 : 0;
    this.updateMaterialFlags();
  }

  private updateMaterialFlags() {
    const transparent = this.xray || this.isolate;
    for (const s of this.systems.values()) {
      s.material.transparent = true;
      s.material.depthWrite = !this.xray;
      s.material.needsUpdate = true;
    }
    void transparent;
  }

  setClip(axis: 'x' | 'y' | 'z', t: number) {
    this.clipAxis = axis;
    this.clipT = t;
    const n = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
    this.uniforms.uClipN.value.copy(n);
    const size = this.modelBounds.getSize(new THREE.Vector3());
    const min = this.modelBounds.min;
    const extent = axis === 'x' ? size.x : axis === 'y' ? size.y : size.z;
    const start = axis === 'x' ? min.x : axis === 'y' ? min.y : min.z;
    this.uniforms.uClipD.value = start + extent * t;
    this.uniforms.uClipOn.value = this.clipOn ? 1 : 0;
  }

  setClipEnabled(v: boolean) {
    this.clipOn = v;
    this.uniforms.uClipOn.value = v ? 1 : 0;
    if (v) this.setClip(this.clipAxis, this.clipT);
  }

  getClipAxis() {
    return this.clipAxis;
  }

  private fitDistance(box: THREE.Box3): number {
    const size = box.getSize(new THREE.Vector3());
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    const aspect = Math.max(this.camera.aspect, 0.2);
    const vertical = size.y / 2 / tan;
    const horizontal = Math.max(size.x, size.z) / 2 / (tan * aspect);
    return Math.max(vertical, horizontal) * 1.22;
  }

  private frameBox(box: THREE.Box3, animate: boolean) {
    const center = box.getCenter(new THREE.Vector3());
    const dist = this.fitDistance(box);
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-7) dir.set(0.25, 0.05, 1);
    dir.normalize();
    const pos = center.clone().add(dir.multiplyScalar(dist));
    if (animate) {
      this.camAnim = { target: center, pos, t: 0 };
    } else {
      this.controls.target.copy(center);
      this.camera.position.copy(pos);
      this.controls.update();
    }
  }

  focusInstance(sid: number, immediate = false) {
    const inst = this.instanceBySid.get(sid);
    if (!inst) return;
    const min = new THREE.Vector3(...inst.bbMin);
    const max = new THREE.Vector3(...inst.bbMax);
    const center = min.clone().add(max).multiplyScalar(0.5);
    const radius = Math.max(min.distanceTo(max) * 0.5, 0.008);
    const dist = (radius / Math.tan((this.camera.fov * Math.PI) / 360)) * 1.7;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    const pos = center.clone().add(dir.multiplyScalar(Math.max(dist, 0.06)));
    if (immediate) {
      this.camAnim = null;
      this.controls.target.copy(center);
      this.camera.position.copy(pos);
      this.controls.update();
      return;
    }
    this.camAnim = { target: center, pos, t: 0 };
  }

  resetView() {
    this.frameBox(this.modelBounds, true);
  }

  setView(dir: 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom') {
    const center = this.modelBounds.getCenter(new THREE.Vector3());
    const dist = this.fitDistance(this.modelBounds);
    const map: Record<string, THREE.Vector3> = {
      front: new THREE.Vector3(0, 0, 1),
      back: new THREE.Vector3(0, 0, -1),
      left: new THREE.Vector3(-1, 0, 0),
      right: new THREE.Vector3(1, 0, 0),
      top: new THREE.Vector3(0, 1, 0.001),
      bottom: new THREE.Vector3(0, -1, 0.001),
    };
    this.camAnim = { target: center, pos: center.clone().add(map[dir].clone().multiplyScalar(dist)), t: 0 };
  }

  pickAt(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return null;

    const dpr = this.renderer.getPixelRatio();
    const scale = 0.5;
    const w = Math.max(1, Math.floor(rect.width * dpr * scale));
    const h = Math.max(1, Math.floor(rect.height * dpr * scale));
    if (this.pickRT.width !== w || this.pickRT.height !== h) this.pickRT.setSize(w, h);

    const swap: { mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
    const visibleMeshes: THREE.Mesh[] = [];
    for (const s of this.systems.values()) {
      if (!s.visible) continue;
      for (const m of s.meshes) {
        swap.push({ mesh: m, mat: m.material });
        m.material = this.pickMaterial;
        visibleMeshes.push(m);
      }
    }
    if (!visibleMeshes.length) return null;

    const prevTarget = this.renderer.getRenderTarget();
    const prevClear = new THREE.Color();
    this.renderer.getClearColor(prevClear);
    const prevAlpha = this.renderer.getClearAlpha();

    this.renderer.setRenderTarget(this.pickRT);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear(true, true, false);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.setClearColor(prevClear, prevAlpha);

    const px = Math.min(w - 1, Math.max(0, Math.floor(x * dpr * scale)));
    const py = Math.min(h - 1, Math.max(0, Math.floor((rect.height - y) * dpr * scale)));
    const buf = new Uint8Array(4);
    this.renderer.readRenderTargetPixels(this.pickRT, px, py, 1, 1, buf);

    for (const s of swap) s.mesh.material = s.mat;

    const id = buf[0] + buf[1] * 256 + buf[2] * 65536;
    return id > 0 ? id - 1 : null;
  }

  getInstance(sid: number) {
    return this.instanceBySid.get(sid);
  }

  /** Apply reviewed terminology coming from the corrections API. */
  applyTermOverrides(map: Record<string, { ru?: string; latin?: string }>) {
    for (const inst of this.instanceBySid.values()) {
      const o = map[inst.concept];
      if (!o) continue;
      if (o.ru) inst.ru = o.ru;
      if (o.latin) inst.latin = o.latin;
    }
  }

  getCatalog() {
    return this.catalog;
  }

  private tick() {
    if (this.camAnim) {
      const a = this.camAnim;
      a.t = Math.min(1, a.t + 0.08);
      const e = 1 - Math.pow(1 - a.t, 3);
      this.controls.target.lerp(a.target, e * 0.35);
      this.camera.position.lerp(a.pos, e * 0.35);
      if (a.t >= 1) this.camAnim = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  /** Force a frame (including camera animation) — headless browsers throttle rAF. */
  renderOnce() {
    this.tick();
  }

  /** Canvas-relative screen position of an instance centre (used by tests/tools). */
  screenPosOf(sid: number): [number, number] | null {
    const inst = this.instanceBySid.get(sid);
    if (!inst) return null;
    const center = new THREE.Vector3(
      (inst.bbMin[0] + inst.bbMax[0]) / 2,
      (inst.bbMin[1] + inst.bbMax[1]) / 2,
      (inst.bbMin[2] + inst.bbMax[2]) / 2,
    );
    center.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return [rect.left + ((center.x + 1) / 2) * rect.width, rect.top + ((-center.y + 1) / 2) * rect.height];
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
