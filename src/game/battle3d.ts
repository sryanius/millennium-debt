import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneRigged } from 'three/addons/utils/SkeletonUtils.js';
import { poseRig, type Pose, type RigInfo } from './rigPose';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * 3D 전장(2026-11-29). 병사는 로컬 AI 로 만든 3D 모델(tools/units-3d.mjs → public/art/models/<키>.glb),
 * 싸움터는 바닥 그림 + 먼 풍경 그림 + 안개·빛. 게임 화면(Phaser 캔버스) 바로 뒤에 캔버스를 하나 더 깔고 여기에 그린다.
 * 싸움 계산(core/battle)은 그대로다 — BattleScene 이 병사 자리·공격·맞음·쓰러짐을 알려 주고,
 * 여기서 받은 화면 자리(screenOf)에 체력 막대·숫자·베는 빛을 2D 로 얹는다.
 *
 * 모델은 통짜(뼈대 없음)라 팔다리가 따로 움직이지 않는다 → 몸 전체로 움직인다(걸을 때 까딱, 벨 때 젖혔다 내지르기, 맞으면 움찔, 쓰러지면 뒤로 넘어감).
 * 이 파일은 three.js 를 끌고 오므로 첫 전투 때 따로 불러온다(import('./battle3d')).
 */

const D2R = Math.PI / 180;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const eOut = (t: number) => 1 - (1 - t) * (1 - t), eIn = (t: number) => t * t, eIO = (t: number) => t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);

/** 모델 정보(public/art/models/units3d.json): h = 모델 전체 높이(무기 끝까지, m), top = 머리 꼭대기(m), yaw = 앞을 보게 돌릴 각도(도), r = 몸 둘레 반지름(m) */
export interface KindInfo { h: number; top: number; yaw?: number; r?: number; /** 뼈대가 든 모델이면(팔다리가 따로 움직인다) 그 정보 — tools/rig.mjs 가 units3d.json 에 적는다 */ rig?: RigInfo }
export type Act = 'melee' | 'bow' | 'cast';
export interface UnitSpec { id: string; kind: string; side: 'ally' | 'enemy'; act: Act; leader?: boolean; wall?: boolean }
export interface ScreenPos { x: number; y: number; top: number; h: number; on: boolean }

/** 싸움터 분위기: 바닥 그림(g_*.jpg) · 먼 풍경(bd_*.jpg) · 하늘/지평선/땅 빛 · 해 · 안개 */
interface Env { ground: string; rep: number; sky: number; hor: number; soil: number; sun: number; sunI: number; sunDir: [number, number, number]; hemi: number; fog: number; exp: number; dust: number }
const ENV: Record<string, Env> = {
  plain: { ground: 'grass', rep: 83, sky: 0x8d98a8, hor: 0xa9a48f, soil: 0x4a4a30, sun: 0xffd9a8, sunI: 3.1, sunDir: [-0.7, 0.42, -0.35], hemi: 1.05, fog: 0.014, exp: 1.08, dust: 0xd8c8a0 },
  farm: { ground: 'dirt', rep: 70, sky: 0x9a8f86, hor: 0xb89f7c, soil: 0x5a4630, sun: 0xffb878, sunI: 3.6, sunDir: [-0.78, 0.27, -0.42], hemi: 1.0, fog: 0.014, exp: 1.12, dust: 0xe0c090 },
  forest: { ground: 'forest', rep: 70, sky: 0x5c6a5c, hor: 0x56604c, soil: 0x2e3222, sun: 0xe8f0c8, sunI: 3.2, sunDir: [-0.45, 0.7, -0.3], hemi: 1.5, fog: 0.018, exp: 1.45, dust: 0xa8b890 },
  hills: { ground: 'rock', rep: 64, sky: 0x8a8f9a, hor: 0x9a9484, soil: 0x4c4636, sun: 0xffd0a0, sunI: 3.0, sunDir: [-0.7, 0.36, -0.4], hemi: 1.0, fog: 0.014, exp: 1.08, dust: 0xc8b898 },
  mountain: { ground: 'rock', rep: 64, sky: 0x7c8694, hor: 0x8c9098, soil: 0x44423e, sun: 0xe8e0d8, sunI: 2.7, sunDir: [-0.6, 0.5, -0.4], hemi: 1.05, fog: 0.016, exp: 1.05, dust: 0xb8b8b8 },
  swamp: { ground: 'mud', rep: 64, sky: 0x5e665a, hor: 0x687058, soil: 0x2c2e20, sun: 0xe0e8b8, sunI: 3.0, sunDir: [-0.4, 0.6, -0.4], hemi: 1.5, fog: 0.02, exp: 1.45, dust: 0x98a880 },
  shore: { ground: 'sand', rep: 64, sky: 0x8c9aa8, hor: 0xa8b0b0, soil: 0x6a5c44, sun: 0xffe0b8, sunI: 3.2, sunDir: [-0.7, 0.4, -0.4], hemi: 1.1, fog: 0.012, exp: 1.08, dust: 0xe0d4b0 },
  river: { ground: 'grass', rep: 83, sky: 0x8894a0, hor: 0x9aa094, soil: 0x44452e, sun: 0xffd8a8, sunI: 3.0, sunDir: [-0.7, 0.42, -0.35], hemi: 1.05, fog: 0.014, exp: 1.08, dust: 0xd0c8a0 },
  desert: { ground: 'sand', rep: 64, sky: 0xa89880, hor: 0xc8a878, soil: 0x7a6040, sun: 0xffc080, sunI: 3.8, sunDir: [-0.78, 0.3, -0.4], hemi: 1.05, fog: 0.012, exp: 1.1, dust: 0xe8c890 },
  snow: { ground: 'snow', rep: 64, sky: 0x8a94a4, hor: 0xaab4c4, soil: 0x8a94a4, sun: 0xdfe8ff, sunI: 2.6, sunDir: [-0.6, 0.4, -0.4], hemi: 1.15, fog: 0.018, exp: 1.0, dust: 0xf0f4ff },
  rift: { ground: 'rift', rep: 58, sky: 0x3a2c4a, hor: 0x5a3e6a, soil: 0x1e1626, sun: 0xd8b8ff, sunI: 3.6, sunDir: [-0.5, 0.45, -0.5], hemi: 1.6, fog: 0.016, exp: 1.5, dust: 0xb890e0 },
  siege: { ground: 'dirt', rep: 70, sky: 0x7a7672, hor: 0x8c8070, soil: 0x4a3c2c, sun: 0xffb880, sunI: 3.2, sunDir: [-0.75, 0.3, -0.42], hemi: 1.0, fog: 0.016, exp: 1.08, dust: 0xd0b890 },
};

/** 싸움터 둘레에 놓는 물건(public/art/b3d/p_<키>.glb, tools/units-3d.mjs 의 prop 명령): 키(m) */
const PROP_H: Record<string, number> = { tree_dead: 4.6, boulder: 2.1, cart: 1.5, banner: 3.1, fence: 1.15, tent: 2.5, crystal: 3.6, stakes: 1.35 };
/** 지형마다 [물건, 개수, 크기 배율]. 잎 달린 나무·작은 돌무더기·낟가리는 3D 로 바꾸면 모양이 깨져서 뺐다(먼 풍경 그림이 대신한다) */
const SCATTER: Record<string, [string, number, number?][]> = {
  plain: [['boulder', 4, 0.4], ['fence', 2], ['tree_dead', 1], ['boulder', 1]],
  farm: [['fence', 4], ['cart', 1], ['boulder', 3, 0.35]],
  forest: [['tree_dead', 4], ['boulder', 4, 0.45], ['boulder', 2]],
  hills: [['boulder', 3], ['boulder', 5, 0.45], ['tree_dead', 2]],
  mountain: [['boulder', 5, 1.2], ['boulder', 5, 0.5]],
  swamp: [['tree_dead', 5], ['boulder', 3, 0.4]],
  shore: [['boulder', 2], ['boulder', 4, 0.45], ['stakes', 2]],
  river: [['boulder', 4, 0.4], ['fence', 2], ['tree_dead', 1]],
  desert: [['boulder', 3], ['boulder', 5, 0.45], ['tree_dead', 1]],
  snow: [['boulder', 3], ['boulder', 3, 0.5], ['tree_dead', 2]],
  rift: [['crystal', 5], ['boulder', 2], ['tree_dead', 2]],
  siege: [['stakes', 4], ['tent', 2], ['cart', 1], ['banner', 2]],
};
const PROPS = new Map<string, Promise<THREE.Group | null>>();
function loadProp(key: string): Promise<THREE.Group | null> {
  let p = PROPS.get(key); if (p) return p;
  p = loader.loadAsync('art/b3d/p_' + key + '.glb').then(g => prepModel(g.scene), () => { PROPS.delete(key); return null; }); // 없는 물건은 그냥 뺀다
  PROPS.set(key, p); return p;
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();
/** 읽어 둔 모델(발이 원점, 높이 1, 얼굴이 +z). 최근에 쓴 것 몇 개만 남긴다(폰 그래픽 메모리) */
const MODELS = new Map<string, Promise<THREE.Group | null>>();
const KEEP = 14;

function prepModel(scene: THREE.Object3D): THREE.Group {
  const holder = new THREE.Group(), inner = new THREE.Group(); holder.add(inner); inner.add(scene); scene.updateMatrixWorld(true);
  const rigged = !!scene.getObjectByProperty('isSkinnedMesh', true);
  if (!rigged) { // 뼈대가 든 모델은 도구가 이미 «발 원점 · 높이 1 · 몸 가운데»로 맞춰 놓았다
    const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()); const k = 1 / Math.max(0.001, size.y);
    inner.scale.setScalar(k); inner.position.set(-c.x * k, -box.min.y * k, -c.z * k);
  }
  holder.userData.rigged = rigged;
  scene.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const map = (m.material as THREE.MeshStandardMaterial).map ?? null;
    // 그림은 줄인 판(밉맵)을 안 쓴다 — 조각이 빽빽해서 옆 조각 색이 섞여 얼룩진다
    if (map) { map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 1; map.needsUpdate = true; }
    m.material = new THREE.MeshStandardMaterial({ map, roughness: 0.66, metalness: 0.16, envMapIntensity: 0.9 });
  });
  return holder;
}
function loadModel(kind: string): Promise<THREE.Group | null> {
  let p = MODELS.get(kind);
  if (p) { MODELS.delete(kind); MODELS.set(kind, p); return p; } // 최근에 쓴 것을 뒤로
  p = loader.loadAsync('art/models/' + kind + '.glb').then(g => prepModel(g.scene), e => { console.warn('[3D] 모델을 못 읽음', kind, e); MODELS.delete(kind); return null; });
  MODELS.set(kind, p);
  return p;
}
function disposeModel(g: THREE.Group): void {
  g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const mt = m.material as THREE.MeshStandardMaterial; mt.map?.dispose(); mt.dispose(); });
}

/** 전장 위 병사 하나 */
class Unit3 {
  root = new THREE.Group(); pivot = new THREE.Group();
  mats: THREE.MeshStandardMaterial[] = [];
  x = 0; z = 0; tx = 0; tz = 0; wx = 0; wz = 0; placed = false;
  yaw = 0; aimX = 0; aimZ = 0; aiming = false;
  act: Act | null = null; at = 0; hitT = 9; flashT = 9; deadT = -1; walking = false; walkT = 0; ph = Math.random() * 6.28;
  hidden = false; gone = false;
  readonly dir: number; readonly r: number;
  constructor(readonly spec: UnitSpec, readonly info: KindInfo, model: THREE.Group | null, blobGeo: THREE.BufferGeometry, blobMat: THREE.Material, ringMat: THREE.Material | null) {
    this.dir = spec.side === 'ally' ? -1 : 1; // 아군은 오른쪽에 서서 왼쪽을 본다
    this.r = info.r ?? 0.45;
    this.pivot.rotation.order = 'YXZ'; this.root.add(this.pivot);
    if (model) {
      const rigged = !!model.userData.rigged && !!info.rig;
      const m = rigged ? cloneRigged(model) as THREE.Group : model.clone(true); m.scale.setScalar(info.h); m.rotation.y = (info.yaw ?? 0) * D2R;
      m.traverse(o => {
        if (rigged && (o as THREE.Bone).isBone) this.bones.set(o.name, o as THREE.Bone);
        const me = o as THREE.Mesh; if (!me.isMesh) return; const mt = (me.material as THREE.MeshStandardMaterial).clone(); me.material = mt; this.mats.push(mt); me.castShadow = true;
        if (rigged) me.frustumCulled = false; // 팔다리가 움직이면 처음 상자 밖으로 나간다
      });
      if (rigged) this.rig = info.rig!;
      this.pivot.add(m);
    }
    const blob = new THREE.Mesh(blobGeo, blobMat); blob.scale.setScalar(this.r * 2.6); blob.position.y = 0.02; blob.renderOrder = 1; this.root.add(blob); this.blob = blob;
    if (ringMat) { const ring = new THREE.Mesh(blobGeo, ringMat); ring.scale.setScalar(this.r * 3.6); ring.position.y = 0.03; ring.renderOrder = 2; this.root.add(ring); this.ring = ring; }
    this.yaw = this.restYaw();
  }
  blob: THREE.Mesh; ring: THREE.Mesh | null = null;
  /** 뼈대가 든 모델이면 뼈들과 그 정보(없으면 통짜로 움직인다) */
  bones = new Map<string, THREE.Bone>(); rig: RigInfo | null = null; private pose: Pose = {}; private walkK = 0; private actLen = 1; private actKind: Act | null = null;
  /** 싸우는 쪽(+x 또는 −x)을 보되 카메라 쪽으로 조금 돌려 세운다 */
  restYaw(): number { return this.dir * 66 * D2R; }
  update(t: number, dt: number): void {
    this.at += dt; this.hitT += dt; this.flashT += dt;
    let lunge = 0, lean = 0, twist = 0, bob = 0, roll = 0, fall = 0, sink = 0;
    const dead = this.deadT >= 0;
    if (dead) {
      this.deadT += dt; const k = eOut(clamp(this.deadT / 0.55, 0, 1)); fall = -86 * D2R * k; bob = 0.12 * Math.sin(clamp(this.deadT / 0.55, 0, 1) * Math.PI);
      const fade = clamp((this.deadT - 1.6) / 1.4, 0, 1); sink = -0.25 * fade;
      for (const m of this.mats) { if (fade > 0 && !m.transparent) { m.transparent = true; m.needsUpdate = true; } m.opacity = 1 - fade; }
      this.blob.visible = fade < 0.5; if (this.ring) this.ring.visible = false;
      if (fade >= 1) this.gone = true;
    } else if (this.walking) { this.walkT += dt; const w = this.walkT * 9.5 + this.ph; bob = Math.abs(Math.sin(w)) * 0.06; roll = Math.sin(w) * 0.05; lean = 0.11; if (this.rig) { bob *= 0.55; roll *= 0.35; lean = 0.05; } }
    else { if (!this.rig) this.walkT = 0; lean = Math.sin(t * 1.6 + this.ph) * 0.012; roll = Math.sin(t * 1.1 + this.ph) * 0.008; }
    // 공격 몸짓은 «맞는 순간»에 시작된다(싸움 계산이 피해를 준 바로 그때 알려 온다) → 곧장 내지르고 천천히 돌아온다
    this.actKind = dead ? null : this.act; this.actLen = this.act === 'melee' ? 0.46 : this.act === 'bow' ? 0.5 : 0.7;
    if (!dead && this.act === 'melee') {
      const u = this.at / 0.46;
      if (u < 0.2) { const e = eOut(u / 0.2); lunge = 0.62 * e; lean = 0.34 * e; twist = 0.6 * e; bob += 0.04 * e; }
      else if (u < 1) { const e = eIO((u - 0.2) / 0.8); lunge = lerp(0.62, 0, e); lean = lerp(0.34, 0, e); twist = lerp(0.6, 0, e); }
      else this.act = null;
    } else if (!dead && this.act === 'bow') {
      const u = this.at / 0.5;
      if (u < 1) { const k = u < 0.15 ? eOut(u / 0.15) : 1 - eIO((u - 0.15) / 0.85); lunge = -0.14 * k; lean = -0.12 * k; twist = 0.25 * k; }
      else this.act = null;
    } else if (!dead && this.act === 'cast') {
      const u = this.at / 0.7;
      if (u < 1) { const k = Math.sin(u * Math.PI); bob += 0.1 * k; lean = -0.12 * k; twist = 0.2 * Math.sin(u * Math.PI * 2); }
      else this.act = null;
    }
    if (!dead && this.hitT < 0.32) { const k = 1 - this.hitT / 0.32; lunge -= 0.24 * k * k; lean -= 0.2 * k; roll += 0.06 * k * Math.sin(this.hitT * 60); }
    if (this.rig) {
      // 팔다리가 따로 움직이니 몸 전체를 기울이는 것은 조금만
      if (!dead) { lean *= 0.4; twist *= 0.35; lunge *= 0.6; }
      this.walkK += ((this.walking && !dead ? 1 : 0) - this.walkK) * (1 - Math.exp(-dt * 12));
      const p = poseRig(this.rig, { t, ph: this.ph, walk: this.walkK, walkT: this.walkT * 9.5 + this.ph, act: this.actKind, u: this.actKind ? this.at / this.actLen : 0, hit: !dead && this.hitT < 0.32 ? 1 - this.hitT / 0.32 : 0, dead: dead ? clamp(this.deadT / 0.6, 0, 1) : 0 }, this.pose);
      for (const [name, b] of this.bones) { const v = p[name]; if (v) b.rotation.set(v[0] * D2R, v[1] * D2R, v[2] * D2R); }
    }
    // 맞는 순간 하얗게 번쩍
    const fl = this.flashT < 0.09 ? 1 - this.flashT / 0.09 : 0;
    for (const m of this.mats) m.emissive.setScalar(fl * 0.2);
    // 보는 쪽: 겨눈 상대가 있으면 그쪽으로(카메라 쪽으로 조금 남겨), 없으면 맞은편을 본다
    let want = this.restYaw();
    if (this.aiming && !dead) { const a = Math.atan2(this.aimX - this.x, this.aimZ - this.z); want = Math.abs(a) > 150 * D2R ? Math.sign(a || this.dir) * 150 * D2R : a; want = lerp(want, Math.sign(want || this.dir) * 60 * D2R, 0.25); }
    if (!dead) { let d = want - this.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; this.yaw += d * (1 - Math.exp(-dt * 9)); }
    this.root.position.set(this.x, 0, this.z);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.pivot.position.set(fx * lunge, bob + sink, fz * lunge);
    this.pivot.rotation.set(lean + fall, this.yaw + twist * this.dir, roll);
    this.root.visible = !this.hidden && !this.gone;
  }
}

export class Stage3D {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera: THREE.PerspectiveCamera;
  private units = new Map<string, Unit3>();
  private sun: THREE.DirectionalLight; private hemi: THREE.HemisphereLight; private fill: THREE.DirectionalLight;
  private ground: THREE.Mesh; private groundMat: THREE.MeshStandardMaterial; private backdrop: THREE.Mesh; private backMat: THREE.MeshBasicMaterial;
  private arenaMat: THREE.MeshBasicMaterial; private wall: THREE.Group | null = null; private props = new THREE.Group();
  private blobGeo: THREE.BufferGeometry; private blobMat: THREE.MeshBasicMaterial; private ringMat: THREE.MeshBasicMaterial;
  private dust: THREE.Points; private dustMat: THREE.PointsMaterial; private hazeMat!: THREE.MeshBasicMaterial;
  private t = 0; private shakeT = 9; private shakeMag = 0;
  private cam = { x: 0, z: 0, w: 15 }; private camSnap = true;
  private envKey = ''; private pm: THREE.PMREMGenerator;
  private groundTex = new Map<string, THREE.Texture>(); private backTex: THREE.Texture | null = null; private backKey = '';
  private v = new THREE.Vector3();
  /** 폰: 그림자 판과 그리는 크기를 줄인다 */
  readonly lite: boolean;
  active = false;

  constructor(private parent: HTMLElement, private W: number, private H: number, private K: number) {
    this.lite = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);
    const canvas = this.canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;left:0;top:0;z-index:0;display:none;pointer-events:none;';
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.lite, powerPreference: 'high-performance', alpha: false });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.setPixelRatio(1); const q = this.lite ? 0.75 : 1; r.setSize(Math.round(W * K * q), Math.round(H * K * q), false);
    this.pm = new THREE.PMREMGenerator(r);
    this.camera = new THREE.PerspectiveCamera(30, W / H, 0.5, 400);
    // 빛: 뒤 왼쪽 낮은 해(긴 그림자·테두리 빛) + 하늘빛 + 앞쪽 보조광
    const sun = this.sun = new THREE.DirectionalLight(0xffb070, 3.4); sun.castShadow = true; const sz = this.lite ? 1024 : 2048; sun.shadow.mapSize.set(sz, sz);
    const sc = sun.shadow.camera; sc.left = -13; sc.right = 13; sc.top = 10; sc.bottom = -10; sc.near = 5; sc.far = 90; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
    this.scene.add(sun, sun.target);
    this.hemi = new THREE.HemisphereLight(0x9fb0d4, 0x5a4836, 1.05); this.scene.add(this.hemi);
    this.fill = new THREE.DirectionalLight(0xd2daec, 2.2); this.fill.position.set(4, 6, 14); this.scene.add(this.fill);
    // 땅(넓은 판) + 싸움터 가운데의 밟힌 자국
    const gg = new THREE.PlaneGeometry(360, 360, 1, 1); gg.rotateX(-Math.PI / 2);
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    this.ground = new THREE.Mesh(gg, this.groundMat); this.ground.receiveShadow = true; this.scene.add(this.ground);
    const ag = new THREE.PlaneGeometry(1, 1); ag.rotateX(-Math.PI / 2);
    this.arenaMat = new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,0.42)', 'rgba(0,0,0,0)', 0.25), transparent: true, depthWrite: false, toneMapped: false, color: 0x2a2018 });
    const arena = new THREE.Mesh(ag, this.arenaMat); arena.scale.set(30, 1, 15); arena.position.set(0, 0.012, -0.4); this.scene.add(arena);
    // 먼 풍경: 뒤를 둥글게 두른 벽에 그림 한 장
    // 그림(1792×576)의 가로세로 비에 맞춰 반지름 120 · 높이 60 · 둘레 90°. 그림의 지평선(아래 1/3쯤)이 눈높이에 오게 아래로 내려 단다
    const bg = new THREE.CylinderGeometry(120, 120, 60, 48, 1, true, Math.PI * 0.75, Math.PI * 0.5);
    this.backMat = new THREE.MeshBasicMaterial({ color: 0x808080, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false });
    this.backdrop = new THREE.Mesh(bg, this.backMat); this.backdrop.position.set(0, 60 / 2 - 17.5, 0); this.backdrop.renderOrder = -10; this.scene.add(this.backdrop);
    // 지평선 안개 띠: 땅 끝과 먼 풍경 그림이 만나는 자리를 안개 빛으로 덮어 이음매를 숨긴다(아래는 짙고 위로 갈수록 옅다)
    { const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64; const cx = cv.getContext('2d')!; const g = cx.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.45)'); g.addColorStop(0.8, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,1)'); cx.fillStyle = g; cx.fillRect(0, 0, 4, 64);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
      this.hazeMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false });
      const haze = new THREE.Mesh(new THREE.CylinderGeometry(116, 116, 11, 48, 1, true, Math.PI * 0.7, Math.PI * 0.6), this.hazeMat); haze.position.set(0, 11 / 2 - 4.5, 0); haze.renderOrder = -9; this.scene.add(haze); }
    // 발밑 그림자(둥근 얼룩)·부대장 고리
    this.blobGeo = ag; this.blobMat = new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,0.6)', 'rgba(0,0,0,0)', 0.2), transparent: true, depthWrite: false, toneMapped: false });
    this.ringMat = new THREE.MeshBasicMaterial({ map: ringTex(), transparent: true, depthWrite: false, toneMapped: false, color: 0xf0c75e });
    // 떠다니는 먼지·재
    { const n = 160; const p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 30; p[i * 3 + 1] = 0.3 + Math.random() * 5; p[i * 3 + 2] = (Math.random() - 0.5) * 16; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      this.dustMat = new THREE.PointsMaterial({ map: radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 0.1), size: 0.09, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      this.dust = new THREE.Points(g, this.dustMat); this.dust.frustumCulled = false; this.scene.add(this.dust); }
    this.scene.add(this.props);
    parent.style.position = parent.style.position || 'relative';
    parent.insertBefore(canvas, parent.firstChild);
  }

  /** 게임 캔버스와 같은 자리·크기로 맞춘다(화면 크기가 바뀔 때마다) */
  fit(game: HTMLCanvasElement): void {
    const s = this.canvas.style; s.width = game.style.width; s.height = game.style.height; s.marginLeft = game.style.marginLeft; s.marginTop = game.style.marginTop;
    // 게임 캔버스가 3D 캔버스 위에 오게(자리를 잡은 요소는 그렇지 않은 요소 위에 그려진다)
    if (game.style.position !== 'relative') { game.style.position = 'relative'; game.style.zIndex = '1'; }
  }

  private setEnv(key: string): void {
    const e = ENV[key] ?? ENV.plain; this.envKey = key;
    const hor = new THREE.Color(e.hor), sky = new THREE.Color(e.sky), soil = new THREE.Color(e.soil);
    this.scene.fog = new THREE.FogExp2(hor, e.fog); this.renderer.setClearColor(hor); this.hazeMat.color.copy(hor); this.renderer.toneMappingExposure = e.exp;
    this.sun.color.set(e.sun); this.sun.intensity = e.sunI; this.sun.position.set(e.sunDir[0] * 40, e.sunDir[1] * 40, e.sunDir[2] * 40); this.sun.target.position.set(0, 0, -1);
    this.hemi.color.copy(sky).lerp(new THREE.Color(0xffffff), 0.25); this.hemi.groundColor.copy(soil).lerp(new THREE.Color(0x806850), 0.3); this.hemi.intensity = e.hemi;
    this.dustMat.color.set(e.dust);
    this.backMat.color.copy(hor);
    // 둘레 빛(쇠가 하늘을 비춰 반짝이게): 하늘→지평선→땅 빛으로 칠한 공
    { const es = new THREE.Scene(); const g = new THREE.SphereGeometry(50, 24, 12); const col = new Float32Array(g.attributes.position.count * 3); const c = new THREE.Color();
      for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i) / 50; if (y > 0) c.copy(hor).lerp(sky, Math.min(1, y * 2)).multiplyScalar(1.5); else c.copy(hor).lerp(soil, Math.min(1, -y * 3)); c.toArray(col, i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); es.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
      const old = this.scene.environment; this.scene.environment = this.pm.fromScene(es, 0.04).texture; old?.dispose(); g.dispose(); }
    // 바닥 그림
    const gk = e.ground; this.groundMat.color.set(0xffffff);
    const useG = (t: THREE.Texture) => { if (this.envKey !== key) return; t.repeat.set(e.rep, e.rep); this.groundMat.map = t; this.groundMat.color.set(0xb4aea4).lerp(hor, 0.25); this.groundMat.needsUpdate = true; };
    const have = this.groundTex.get(gk);
    if (have) useG(have);
    else { this.groundMat.map = null; this.groundMat.color.copy(soil).multiplyScalar(1.6); this.groundMat.needsUpdate = true;
      texLoader.load('art/b3d/g_' + gk + '.jpg', t => { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.lite ? 2 : 8; this.groundTex.set(gk, t); useG(t); }, undefined, () => { /* 그림이 없으면 흙빛 그대로 */ }); }
    // 먼 풍경
    if (this.backKey !== key) {
      this.backKey = key; this.backMat.map = null; this.backMat.needsUpdate = true;
      texLoader.load('art/b3d/bd_' + key + '.jpg', t => { if (this.backKey !== key) { t.dispose(); return; } t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.ClampToEdgeWrapping; t.repeat.x = -1; t.offset.x = 1; this.backTex?.dispose(); this.backTex = t; this.backMat.map = t; this.backMat.color.set(0xffffff); this.backMat.needsUpdate = true;
        // 안개·빈 하늘 빛을 그림의 지평선 언저리 색에 맞춘다(땅 끝이 그림과 이어지게)
        try { const cv = document.createElement('canvas'); cv.width = 16; cv.height = 16; const cx = cv.getContext('2d', { willReadFrequently: true })!; cx.drawImage(t.image as CanvasImageSource, 0, 0, 16, 16);
          const d = cx.getImageData(0, 10, 16, 2).data; let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } const n = d.length / 4;
          const c = new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace); (this.scene.fog as THREE.FogExp2).color.copy(c); this.renderer.setClearColor(c); this.hazeMat.color.copy(c); } catch { /* 못 재면 정해 둔 색 그대로 */ } }, undefined, () => { /* 없으면 지평선 빛 */ });
    }
  }

  /** 전투 시작: 분위기를 잡고 병사 모델을 읽어 세운다. 모델이 다 올 때까지 기다린다 */
  async begin(terrain: string, specs: UnitSpec[], info: Record<string, KindInfo>): Promise<void> {
    this.clear(); this.setEnv(terrain); this.camSnap = true; this.active = true; this.canvas.style.display = 'block';
    const kinds = [...new Set(specs.filter(s => !s.wall).map(s => s.kind))];
    const models = new Map<string, THREE.Group | null>();
    await Promise.all([...kinds.map(async k => { models.set(k, await loadModel(k)); }), this.scatter(terrain)]);
    if (!this.active) return;
    for (const s of specs) {
      if (s.wall) { this.buildWall(); continue; }
      const u = new Unit3(s, info[s.kind] ?? { h: 1.9, top: 1.8 }, models.get(s.kind) ?? null, this.blobGeo, this.blobMat, s.leader ? this.ringMat : null);
      this.units.set(s.id, u); this.scene.add(u.root);
    }
    // 오래 안 쓴 모델은 내려놓는다
    while (MODELS.size > KEEP) { const [k, p] = MODELS.entries().next().value as [string, Promise<THREE.Group | null>]; if (kinds.includes(k)) break; MODELS.delete(k); p.then(g => g && disposeModel(g)); }
  }
  /** 싸움터 둘레(뒤쪽·양옆)에 나무·바위 같은 물건을 흩어 놓는다. 자리는 지형 이름으로 정해져 늘 같다 */
  private async scatter(terrain: string): Promise<void> {
    this.props.clear();
    const list = SCATTER[terrain] ?? []; const keys = list.map(e => e[0]);
    // 이번 지형에 안 쓰는 물건은 내려놓는다
    for (const [k, p] of [...PROPS.entries()]) if (!keys.includes(k)) { PROPS.delete(k); void p.then(g => g && disposeModel(g)); }
    const models = await Promise.all(keys.map(k => loadProp(k)));
    if (this.envKey !== terrain) return;
    let seed = 7; for (const ch of terrain) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const spots: [number, number, number][] = [];
    list.forEach(([key, n, mul = 1], i) => {
      const model = models[i]; if (!model) return; const h = (PROP_H[key] ?? 1.5) * mul; const big = h > 1.6;
      for (let j = 0; j < n; j++) {
        let x = 0, z = 0, ok = false;
        for (let t = 0; t < 12 && !ok; t++) {
          const side = rnd() < 0.3; // 열에 셋은 양옆, 나머지는 뒤쪽
          // 큰 것(나무·천막·큰 바위)은 멀찍이 뒤에, 작은 것은 싸움터 가장자리에. 카메라가 낮아서 가까운 큰 물건은 병사를 가린다
          if (side) { x = (rnd() < 0.5 ? -1 : 1) * ((big ? 17 : 13) + rnd() * 10); z = -6 + rnd() * 7; }
          else { x = (rnd() - 0.5) * (big ? 64 : 46); z = -(big ? 13 : 7) - rnd() * (big ? 20 : 9); }
          const rr = Math.max(1.2, h * 0.45); ok = spots.every(([px, pz, pr]) => Math.hypot(px - x, pz - z) > pr + rr); if (ok) spots.push([x, z, rr]);
        }
        if (!ok) continue;
        const m = model.clone(true); const k = h * (0.82 + rnd() * 0.4); m.scale.setScalar(k); m.position.set(x, 0, z); m.rotation.y = rnd() * Math.PI * 2;
        m.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh) { me.castShadow = true; me.receiveShadow = false; } });
        this.props.add(m);
      }
    });
  }
  /** 공성전의 성벽: 적 쪽(왼쪽)을 가로막은 돌담 */
  private wallX = -3;
  private buildWall(): void {
    if (this.wall) return;
    const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: 0x6e675c, roughness: 0.95 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.0, 13), m); body.position.y = 1.5; body.castShadow = true; body.receiveShadow = true; g.add(body);
    for (let i = -6; i <= 6; i += 1.3) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.6, 0.7), m); b.position.set(0, 3.3, i); b.castShadow = true; g.add(b); }
    g.position.set(this.wallX, 0, -0.5); this.wall = g; this.scene.add(g);
  }
  setWall(x: number, alive: boolean): void { if (this.wall) { this.wall.position.x = x; this.wall.visible = alive; } }

  has(id: string): boolean { return this.units.has(id); }
  /** 싸움 계산이 알려 준 자리(전장 m). 처음엔 바로 그 자리에 세운다 */
  place(id: string, x: number, z: number, hidden: boolean): void {
    const u = this.units.get(id); if (!u) return; u.tx = x; u.tz = z; u.hidden = hidden;
    if (!u.placed) { u.placed = true; u.x = u.wx = x; u.z = u.wz = z; }
  }
  aim(id: string, targetId: string | null): void {
    const u = this.units.get(id); if (!u) return; const t = targetId ? this.units.get(targetId) : undefined;
    u.aiming = !!t; if (t) { u.aimX = t.x; u.aimZ = t.z; }
  }
  attack(id: string): void { const u = this.units.get(id); if (u && u.deadT < 0) { u.act = u.spec.act; u.at = 0; } }
  hit(id: string): void { const u = this.units.get(id); if (u) { u.hitT = 0; u.flashT = 0; } }
  die(id: string): void { const u = this.units.get(id); if (u && u.deadT < 0) u.deadT = 0; }
  shake(mag: number): void { this.shakeT = 0; this.shakeMag = mag; }

  /** 화면(설계 좌표) 자리: 발(x,y) · 머리 꼭대기(top) · 키(h, 설계 px) */
  screenOf(id: string, out: ScreenPos): ScreenPos {
    const u = this.units.get(id); if (!u) { out.on = false; return out; }
    const v = this.v.set(u.x, 0, u.z).project(this.camera); out.x = (v.x * 0.5 + 0.5) * this.W; out.y = (1 - (v.y * 0.5 + 0.5)) * this.H;
    v.set(u.x, u.info.top, u.z).project(this.camera); out.top = (1 - (v.y * 0.5 + 0.5)) * this.H; out.h = out.y - out.top; out.on = !u.gone;
    return out;
  }
  wallScreen(out: ScreenPos): ScreenPos {
    if (!this.wall) { out.on = false; return out; }
    const v = this.v.set(this.wall.position.x, 0, 2.5).project(this.camera); out.x = (v.x * 0.5 + 0.5) * this.W; out.y = (1 - (v.y * 0.5 + 0.5)) * this.H;
    v.set(this.wall.position.x, 3.6, 2.5).project(this.camera); out.top = (1 - (v.y * 0.5 + 0.5)) * this.H; out.h = out.y - out.top; out.on = this.wall.visible; return out;
  }

  /** 매 화면: 겹친 병사를 벌리고, 움직임을 입히고, 카메라가 싸우는 무리를 따라가며 그린다 */
  update(dt: number): void {
    if (!this.active) return;
    this.t += dt; const t = this.t; const us = [...this.units.values()];
    // ① 겹침 벌리기: 싸움 계산은 여럿이 한 점에 서게 두지만 화면에서는 어깨가 닿지 않게 민다
    const live = us.filter(u => u.deadT < 0 && !u.hidden);
    for (const u of live) { u.wx = lerp(u.wx, u.tx, 0.5); u.wz = lerp(u.wz, u.tz, 0.5); }
    for (let it = 0; it < 4; it++) for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j]; let dx = b.wx - a.wx, dz = (b.wz - a.wz) * 1.25; let d = Math.hypot(dx, dz); const min = (a.r + b.r) * 1.3;
      if (d >= min) continue;
      if (d < 0.001) { dx = (a.dir || 1) * 0.01; dz = ((i + j) % 2 ? 1 : -1) * 0.02; d = Math.hypot(dx, dz); }
      const f = (min - d) * 0.5 / d; a.wx -= dx * f; a.wz -= dz * f / 1.25; b.wx += dx * f; b.wz += dz * f / 1.25;
    }
    for (const u of us) {
      if (u.deadT < 0 && !u.hidden) {
        u.wz = clamp(u.wz, -4.6, 3.4);
        const k = 1 - Math.exp(-dt * 9); const nx = lerp(u.x, u.wx, k), nz = lerp(u.z, u.wz, k);
        const sp = Math.hypot(nx - u.x, nz - u.z) / Math.max(dt, 0.001); u.walking = sp > 0.35; u.x = nx; u.z = nz;
      }
      u.update(t, dt);
    }
    // ② 카메라: 싸우는 무리 전체가 들어오게 당기고 민다
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, n = 0;
    for (const u of live) { x0 = Math.min(x0, u.x); x1 = Math.max(x1, u.x); z0 = Math.min(z0, u.z); z1 = Math.max(z1, u.z); n++; }
    if (!n) { x0 = -4; x1 = 4; z0 = -1; z1 = 1; }
    const aspect = this.W / this.H; const wantW = clamp(Math.max((x1 - x0) + 4.6, ((z1 - z0) + 5.2) * aspect * 0.62), 11.5, 22);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const ck = this.camSnap ? 1 : 1 - Math.exp(-dt * 1.6); this.camSnap = false;
    this.cam.x = lerp(this.cam.x, cx, ck); this.cam.z = lerp(this.cam.z, cz, ck); this.cam.w = lerp(this.cam.w, wantW, ck);
    const hf = 2 * Math.atan(Math.tan(15 * D2R) * aspect); const dist = this.cam.w / (2 * Math.tan(hf / 2));
    let sx = 0, sy = 0; this.shakeT += dt; if (this.shakeT < 0.22) { const k = (1 - this.shakeT / 0.22) * this.shakeMag; sx = Math.sin(t * 91) * k; sy = Math.cos(t * 77) * k; }
    // 위 판(체력)·아래 판(대원 카드)에 가려지는 만큼 화면 가운데를 위로 옮긴다: 보는 점을 조금 아래로
    const lookY = 1.25 - dist * 0.03;
    this.camera.position.set(this.cam.x * 0.9 + sx, lookY + dist * 0.158 + sy, this.cam.z + dist * 0.987);
    this.camera.lookAt(this.cam.x + sx, lookY + sy, this.cam.z);
    // 그림자 판은 싸우는 무리를 따라간다
    this.sun.target.position.set(this.cam.x, 0, this.cam.z); const e = ENV[this.envKey] ?? ENV.plain; this.sun.position.set(this.cam.x + e.sunDir[0] * 40, e.sunDir[1] * 40, this.cam.z + e.sunDir[2] * 40);
    // 먼지
    { const p = this.dust.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { let x = p.getX(i) - dt * 0.35, y = p.getY(i) + dt * 0.08; if (x < -15) x = 15; if (y > 5.5) y = 0.3; p.setXYZ(i, x, y, p.getZ(i)); } p.needsUpdate = true; this.dust.position.set(this.cam.x, 0, this.cam.z); }
    this.renderer.render(this.scene, this.camera);
  }

  private clear(): void {
    for (const u of this.units.values()) { this.scene.remove(u.root); for (const m of u.mats) m.dispose(); }
    this.units.clear();
    if (this.wall) { this.scene.remove(this.wall); this.wall = null; }
  }
  /** 전투 끝: 병사를 치우고 캔버스를 숨긴다(모델은 다음 전투를 위해 몇 개 남겨 둔다) */
  end(): void { this.active = false; this.clear(); this.canvas.style.display = 'none'; }
}

/** 가운데가 진하고 가장자리로 사라지는 둥근 얼룩 */
function radial(inner: string, outer: string, hold: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const cx = cv.getContext('2d')!;
  const g = cx.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, inner); g.addColorStop(hold, inner); g.addColorStop(1, outer);
  cx.fillStyle = g; cx.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function ringTex(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const cx = cv.getContext('2d')!;
  cx.strokeStyle = 'rgba(255,255,255,0.9)'; cx.lineWidth = 7; cx.beginPath(); cx.arc(64, 64, 52, 0, Math.PI * 2); cx.stroke();
  cx.strokeStyle = 'rgba(255,255,255,0.3)'; cx.lineWidth = 16; cx.beginPath(); cx.arc(64, 64, 50, 0, Math.PI * 2); cx.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
