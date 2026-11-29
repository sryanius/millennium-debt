/**
 * 병사 3D 모델 견본을 로컬 AI 로 만든다(그림 → 3D). 고르기용 — 게임에는 아직 안 들어간다.
 * 방식은 베르단 쟁탈전의 verdan/tools/fig.mjs 와 같다(Z-Image-Turbo 로 기준 그림 → TRELLIS.2 로 색 입힌 3D 모델).
 * 다른 점: 2등신 인형이 아니라 사람 비율, 어둡고 묵직한 갑옷 분위기(사용자 2026-11-11).
 *   node mercenary/tools/units-3d.mjs ref [키…]   기준 그림(1024×1024, 흰 배경, 앞모습)
 *   node mercenary/tools/units-3d.mjs 3d  [키…]   기준 그림 → GLB + 앞·옆·뒤 확인 그림
 *   node mercenary/tools/units-3d.mjs pack        시안에 담기: docs/mercenary/art-samples/3d/models/<키>.glb (그림 webp, meshopt 압축)
 * 원본은 tools/.cache/u3d/{ref,glb,view}. SEED=7 로 씨앗 바꾸기, FACES=60000 REMESH=768 로 더 촘촘하게.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureComfy, free, run, wfZImage, putInput, HOST } from './comfy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = path.join(ROOT, 'mercenary/tools/.cache/u3d'); const REF = path.join(DIR, 'ref'), GLB = path.join(DIR, 'glb'), VIEW = path.join(DIR, 'view');
for (const d of [REF, GLB, VIEW]) fs.mkdirSync(d, { recursive: true });
const BASE = 'http://' + HOST; const seed = Number(process.env.SEED ?? 5);

/** 견본 셋. 무기는 몸 가까이 든 모습으로(멀리 뻗으면 3D 로 바꿀 때 끊긴다) */
export const UNITS = {
  knight: 'a grim veteran knight in heavy dark weathered steel plate armor with engraved pauldrons, a closed great helm with a narrow visor slit, a tattered dark blue cloak over the shoulders, holding a longsword upright in the right hand and a battered kite shield with a faded gold crest on the left arm',
  archer: 'a lean hooded mercenary archer in a dark green hooded cloak over a brown studded leather cuirass, leather bracers and tall worn boots, a quiver of arrows on the back, a stern scarred face in the shadow of the hood, holding a tall wooden longbow upright in the left hand',
  // 전장을 한 가지 품질로 채워 보려고 도적 졸개 둘을 더했다
  bandit: 'a wiry ragged bandit raider, a brown leather hood and a dark cloth mask covering the lower face, a patched dirty tunic with a single rusty iron shoulder plate, a dark red sash at the waist, leather bracers, worn boots, holding a curved rusty scimitar in the right hand pointing down beside the leg',
  barcher: 'a sly bandit archer in a faded dark red hooded short cloak, a dark cloth mask covering the lower face, a patched brown leather jerkin, a quiver of arrows on the back, leather bracers and worn boots, holding a short recurve bow upright in the left hand',
  boss: 'a huge brutal bandit chieftain, shaved head, thick black beard, a scar across one eye, a dark red bandana around the neck, a heavy wolf fur mantle over rusted blackened chainmail and mismatched iron plates, thick leather belts, holding a massive notched two-handed cleaver sword resting point-down in front of him with both hands',
};
const STYLE = (who) => `Full body character concept render of ${who}. Dark gritty medieval fantasy, realistic adult human proportions about 7.5 heads tall, highly detailed sculpted 3D game character model, worn metal, scratched leather and heavy cloth with rich surface detail, muted desaturated colors. Standing straight in a calm ready stance facing the viewer, front view, feet on the ground, the whole figure from head to toes and the whole weapon inside the frame with empty margin around. Soft even neutral studio lighting, no cast shadow, plain pure white background. No text, no base, no stand, no frame.`;

async function req(p, body) {
  const r = await fetch(BASE + p, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('ComfyUI ' + r.status + ' ' + (await r.text()).slice(0, 1500));
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
async function runAll(wf) {
  const { prompt_id } = await req('/prompt', { prompt: wf, client_id: 'merc-u3d' });
  for (;;) {
    await new Promise(r => setTimeout(r, 500));
    const h = await req('/history/' + prompt_id); const e = h?.[prompt_id]; if (!e) continue;
    if (e.status?.status_str === 'error') throw new Error(JSON.stringify(e.status.messages).slice(0, 2500));
    if (e.status?.completed) return e.outputs;
  }
}
const fetchFile = async (f) => Buffer.from(await (await fetch(BASE + '/view?' + new URLSearchParams({ filename: f.filename, subfolder: f.subfolder ?? '', type: f.type ?? 'output' }))).arrayBuffer());

/** TRELLIS.2: 그림 한 장 → 색 입힌 모델(verdan/tools/fig.mjs 의 wfTrellis 와 같다) */
function wfTrellis({ image, seed = 1, faces = 60000, tex = 1024, prefix = 'merc/u3d', remesh = 512, upres = 1024, seg = 'pec' }) {
  const N = (class_type, inputs) => ({ class_type, inputs });
  return {
    img: N('LoadImage', { image }),
    bgm: N('LoadBackgroundRemovalModel', { bg_removal_name: 'birefnet.safetensors' }),
    mask: N('RemoveBackground', { bg_removal_model: ['bgm', 0], image: ['img', 0] }),
    crop: N('ImageCropToMask', { images: ['img', 0], masks: ['mask', 0], width: 1024, height: 1024, pad_factor: 1.1, grow_mask: 0, background: '#000000' }),
    cv: N('CLIPVisionLoader', { clip_name: 'dino_v3_L_naf_fp32.safetensors' }),
    unet: N('UNETLoader', { unet_name: 'trellis_2_int8_convrot.safetensors', weight_dtype: 'default' }),
    vaeS: N('VAELoader', { vae_name: 'trellis_2_shape_vae_bf16.safetensors' }),
    vaeT: N('VAELoader', { vae_name: 'trellis_2_texture_vae_bf16.safetensors' }),
    cond: N('Trellis2Conditioning', { clip_vision_model: ['cv', 0], image: ['crop', 0] }),
    m1a: N('CFGOverride', { model: ['unet', 0], cfg: 1, start_percent: 0.667, end_percent: 1 }),
    m1b: N('RescaleCFG', { model: ['m1a', 0], multiplier: 0.7 }),
    m1: N('ModelSamplingSD3', { model: ['m1b', 0], shift: 5 }),
    l0: N('EmptyTrellis2LatentStructure', { batch_size: 1 }),
    k1: N('KSampler', { model: ['m1', 0], seed, steps: 12, cfg: 7.5, sampler_name: 'euler', scheduler: 'normal', positive: ['cond', 0], negative: ['cond', 1], latent_image: ['l0', 0], denoise: 1 }),
    vox: N('VaeDecodeStructureTrellis2', { samples: ['k1', 0], vae: ['vaeS', 0], resolution: '32' }),
    m2a: N('CFGOverride', { model: ['unet', 0], cfg: 1, start_percent: 0.769, end_percent: 1 }),
    m2: N('RescaleCFG', { model: ['m2a', 0], multiplier: 0.5 }),
    s2: N('Trellis2ShapeStage', { positive: ['cond', 0], negative: ['cond', 1], voxel: ['vox', 0] }),
    k2: N('KSampler', { model: ['m2', 0], seed, steps: 20, cfg: 7.5, sampler_name: 'euler', scheduler: 'normal', positive: ['s2', 0], negative: ['s2', 1], latent_image: ['s2', 2], denoise: 1 }),
    s3: N('Trellis2UpsampleStage', { positive: ['s2', 0], negative: ['s2', 1], shape_latent: ['k2', 0], vae: ['vaeS', 0], target_resolution: upres }),
    k3: N('KSampler', { model: ['m2', 0], seed, steps: 12, cfg: 7.5, sampler_name: 'euler', scheduler: 'simple', positive: ['s3', 0], negative: ['s3', 1], latent_image: ['s3', 2], denoise: 1 }),
    shape: N('VaeDecodeShapeTrellis', { samples: ['k3', 0], vae: ['vaeS', 0] }),
    s4: N('Trellis2TextureStage', { positive: ['s3', 0], negative: ['s3', 1], shape_latent: ['k3', 0] }),
    k4: N('KSampler', { model: ['unet', 0], seed: seed + 1, steps: 12, cfg: 1, sampler_name: 'euler', scheduler: 'normal', positive: ['s4', 0], negative: ['s4', 1], latent_image: ['s4', 2], denoise: 1 }),
    color: N('VaeDecodeTextureTrellis', { samples: ['k4', 0], vae: ['vaeT', 0], shape_subdivides: ['shape', 1] }),
    remesh: N('RemeshMesh', { mesh: ['shape', 0], resolution: remesh, sign_mode: 'udf', 'sign_mode.qef': false, 'sign_mode.drop_inverted_components': true, 'sign_mode.drop_enclosed_components': true, band: 1, project_back: 0, fix_poles: false, smooth_iters: 20, drop_small_components: 0.01, precluster_max_verts: 20000000 }),
    deci: N('DecimateMesh', { mesh: ['remesh', 0], target_face_count: faces, placement_mode: 'midpoint' }),
    smooth: N('MeshSmoothNormals', { mesh: ['deci', 0], crease_angle: 180 }),
    uv: N('UnwrapMesh', { mesh: ['smooth', 0], segmenter: seg, resolution: tex, padding: 2, weld_distance: 0.0002 }),
    bake: N('BakeTextureFromVoxel', { mesh: ['uv', 0], voxel_colors: ['color', 0], texture_size: tex, reference_mesh: ['shape', 0] }),
    apply: N('ApplyTextureToMesh', { mesh: ['uv', 0], base_color: ['bake', 0] }),
    out: N('MeshSmoothNormals', { mesh: ['apply', 0], crease_angle: 180 }),
    save: N('SaveGLB', { mesh: ['out', 0], filename_prefix: prefix }),
    v0: N('RenderMesh', { mesh: ['out', 0], mode: 'texture', width: 512, height: 512, background: '#dfefff' }),
    r1: N('RotateMesh', { mesh: ['out', 0], mode: 'euler_xyz', 'mode.angle_x': 0, 'mode.angle_y': 90, 'mode.angle_z': 0 }),
    v1: N('RenderMesh', { mesh: ['r1', 0], mode: 'texture', width: 512, height: 512, background: '#dfefff' }),
    r2: N('RotateMesh', { mesh: ['out', 0], mode: 'euler_xyz', 'mode.angle_x': 0, 'mode.angle_y': 180, 'mode.angle_z': 0 }),
    v2: N('RenderMesh', { mesh: ['r2', 0], mode: 'texture', width: 512, height: 512, background: '#dfefff' }),
    p0: N('SaveImage', { images: ['v0', 0], filename_prefix: prefix + '_v0' }), p1: N('SaveImage', { images: ['v1', 0], filename_prefix: prefix + '_v1' }), p2: N('SaveImage', { images: ['v2', 0], filename_prefix: prefix + '_v2' }),
    pc: N('SaveImage', { images: ['crop', 0], filename_prefix: prefix + '_in' }),
  };
}

const [cmd, ...rest] = process.argv.slice(2); const ids = rest.filter(x => !x.startsWith('--'));
const keys = ids.length ? Object.keys(UNITS).filter(k => ids.includes(k)) : Object.keys(UNITS);
const hash = (s) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0);
if (cmd === 'ref') {
  const todo = ids.length ? keys : keys.filter(k => !fs.existsSync(path.join(REF, k + '.png')));
  if (todo.length) await ensureComfy();
  for (const k of todo) {
    const t0 = Date.now();
    const buf = await run(wfZImage({ prompt: STYLE(UNITS[k]), lora: null, seed: seed + hash(k), width: 1024, height: 1024, steps: 8 }));
    fs.writeFileSync(path.join(REF, k + '.png'), buf); console.log('ok', k, Math.round((Date.now() - t0) / 100) / 10 + 's');
  }
  if (process.argv.includes('--free')) await free();
} else if (cmd === '3d') {
  const sharp = (await import('sharp')).default;
  const todo = (ids.length ? keys : keys.filter(k => !fs.existsSync(path.join(GLB, k + '.glb')))).filter(k => fs.existsSync(path.join(REF, k + '.png')));
  if (todo.length) await ensureComfy();
  const faces = Number(process.env.FACES ?? 60000), tex = Number(process.env.TEX ?? 1024), remesh = Number(process.env.REMESH ?? 512), upres = Number(process.env.UPRES ?? 1024);
  let n = 0;
  for (const k of todo) {
    const t0 = Date.now();
    putInput(`merc_u3d_${k}.png`, fs.readFileSync(path.join(REF, k + '.png')));
    const outs = await runAll(wfTrellis({ image: `merc_u3d_${k}.png`, seed: seed + n++, faces, tex, remesh, upres, prefix: 'merc/' + k }));
    const files = Object.values(outs).flatMap(o => Object.values(o).flat()).filter(f => f && f.filename);
    const glb = files.find(f => /\.glb$/i.test(f.filename)); if (!glb) throw new Error('GLB 가 안 나옴: ' + JSON.stringify(outs).slice(0, 600));
    fs.writeFileSync(path.join(GLB, k + '.glb'), await fetchFile(glb));
    const views = []; for (const s of ['_in', '_v0', '_v1', '_v2']) { const f = files.find(x => x.filename.includes(k + s)); if (f) views.push(await sharp(await fetchFile(f)).resize(384, 384).toBuffer()); }
    if (views.length) await sharp({ create: { width: 384 * views.length, height: 384, channels: 3, background: '#fff' } }).composite(views.map((b, i) => ({ input: b, left: i * 384, top: 0 }))).jpeg({ quality: 84 }).toFile(path.join(VIEW, k + '.jpg'));
    console.log('ok', k, Math.round((Date.now() - t0) / 1000) + 's', Math.round(fs.statSync(path.join(GLB, k + '.glb')).size / 1024) + 'KB');
  }
  if (process.argv.includes('--free')) await free();
} else if (cmd === 'pack') {
  // 면은 줄이지 않는다(줄이면 그림 조각 경계가 어긋나 얼룩진다 — 베르단에서 겪음). 그림만 webp 로, 좌표는 meshopt 로 압축
  const req2 = (await import('node:module')).createRequire(path.join(ROOT, 'verdan/package.json'));   // 묶는 도구는 베르단 쪽에 깔린 것을 빌려 쓴다
  const imp = (n) => import('file:///' + req2.resolve(n).replace(/\\/g, '/'));
  const sharp = (await import('sharp')).default;
  const { NodeIO } = await imp('@gltf-transform/core'); const { ALL_EXTENSIONS, EXTTextureWebP } = await imp('@gltf-transform/extensions');
  const { dedup, prune, weld, meshopt } = await imp('@gltf-transform/functions'); const { MeshoptEncoder } = await imp('meshoptimizer');
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const OUT = path.join(ROOT, 'docs/mercenary/art-samples/3d/models'); fs.mkdirSync(OUT, { recursive: true });
  for (const k of keys) {
    const src = path.join(GLB, k + '.glb'); if (!fs.existsSync(src)) continue;
    const doc = await io.read(src); await doc.transform(dedup(), weld(), prune());
    doc.createExtension(EXTTextureWebP).setRequired(true);
    for (const t of doc.getRoot().listTextures()) t.setImage(await sharp(Buffer.from(t.getImage())).webp({ quality: 88 }).toBuffer()).setMimeType('image/webp');
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(path.join(OUT, k + '.glb'), doc); console.log(k, Math.round(fs.statSync(path.join(OUT, k + '.glb')).size / 1024) + 'KB');
  }
} else console.log('ref [키…] | 3d [키…] | pack');
