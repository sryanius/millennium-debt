/**
 * 병사 35종의 3D 모델을 로컬 AI 로 만든다(그림 → 3D).
 * 방식은 베르단 쟁탈전의 verdan/tools/fig.mjs 와 같다(Z-Image-Turbo 로 기준 그림 → TRELLIS.2 로 색 입힌 3D 모델).
 * 다른 점: 2등신 인형이 아니라 사람 비율, 어둡고 묵직한 갑옷 분위기(사용자 2026-11-11).
 *   node mercenary/tools/units-3d.mjs ref [키…]   기준 그림(1024×1024, 흰 배경, 앞모습)
 *   node mercenary/tools/units-3d.mjs 3d  [키…]   기준 그림 → GLB + 앞·옆·뒤 확인 그림
 *   node mercenary/tools/units-3d.mjs pack [키…]  게임에 담기: public/art/models/<키>.glb (그림 768 webp, meshopt 압축)
 *   node mercenary/tools/units-3d.mjs cut  [키…]  기준 그림에서 배경을 뺀다(BiRefNet) → .cache/u3d/cut/<키>.png
 *   node mercenary/tools/units-3d.mjs prop [키…]  싸움터 둘레 물건(나무·바위·수레…): 그림 → 3D → public/art/b3d/p_<키>.glb
 *   node mercenary/tools/units-3d.mjs sheet       오린 그림으로 2D 그림판 public/art/units.webp + units.json(얼굴 자리), 모델 정보 public/art/models/units3d.json
 * 원본은 tools/.cache/u3d/{ref,glb,view}. SEED=7 로 씨앗 바꾸기, FACES=60000 REMESH=768 로 더 촘촘하게.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureComfy, free, run, wfZImage, putInput, HOST } from './comfy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = path.join(ROOT, 'mercenary/tools/.cache/u3d'); const REF = path.join(DIR, 'ref'), GLB = path.join(DIR, 'glb'), VIEW = path.join(DIR, 'view');
const CUT = path.join(DIR, 'cut'); const PUB = path.join(ROOT, 'mercenary/public/art');
for (const d of [REF, GLB, VIEW, CUT]) fs.mkdirSync(d, { recursive: true });
const BASE = 'http://' + HOST; const seed = Number(process.env.SEED ?? 5);

/**
 * 병사 35종. 키와 순서는 src/game/theme.ts 의 UNIT_FRAME 과 같다. 무기는 몸 가까이 든 모습으로(멀리 뻗으면 3D 로 바꿀 때 끊긴다).
 * 부대장 여섯은 초상(public/art/portraits)과 같은 사람으로 보이게 머리·옷을 맞췄다.
 * [설명, 몸(BODY 키), 보는 방향(POSE 키)]
 */
const BODY = {
  human: 'realistic adult human proportions about 7.5 heads tall',
  orc: 'a towering broad-shouldered orc build with realistic anatomy, a head taller than a man',
  halfling: 'a small halfling, a short slender adult about 5 heads tall with realistic adult features',
  dwarf: 'a stocky broad-chested dwarf about 5 heads tall with realistic features',
  mount: 'realistic proportions of a rider on a horse',
  golem: 'a massive hulking stone construct twice the height of a man',
};
const POSE = {
  front: 'Standing straight in a calm ready stance facing the viewer, front view, feet on the ground, the whole figure from head to toes and the whole weapon inside the frame with empty margin around',
  mount: 'The horse standing still on four legs, seen from a three-quarter front view turned slightly to the right, the whole horse from ears to hooves and tail and the whole rider and weapon inside the frame with empty margin around',
};
export const UNITS = {
  // 부대장 6
  kael: ['a young mercenary captain, short dark brown hair and light stubble, a tired determined face, a worn steel breastplate over chainmail, a tattered slate blue cloak and scarf around the shoulders, leather gloves, holding a longsword point-down in the right hand close to the leg'],
  brok: ['a green-skinned orc scholar-warrior with small tusks, slicked back black hair and small round spectacles, a long dark leather coat over a blackened steel cuirass, heavy boots, holding a great two-handed battle axe upright with the axe head beside his shoulder', 'orc'],
  phoebe: ['a halfling merchant woman with curly auburn hair and freckles, a mustard yellow embroidered vest over a cream blouse, a brown travelling skirt, a leather satchel, holding a thick ledger book against her chest', 'halfling'],
  ella: ['a half-elf archer woman with long silver braided hair and pointed ears, a dark green hooded cloak over a brown leather cuirass, leather bracers, a quiver on the back, holding a tall elven longbow upright in the left hand'],
  liesel: ['a travelling bard woman with long black curly hair and a red headband, tan skin, a dark crimson dress with gold embroidery and a leather corset belt, holding a lute against her body with both hands'],
  durin: ['a dwarf engineer with a long braided red-brown beard, a leather cap with brass goggles on the forehead, a heavy brown leather coat with pockets and tool loops, thick gloves, holding a big iron sledgehammer with the head resting on the ground in front of him', 'dwarf'],
  // 직업 19
  sword: ['a mercenary swordsman in a worn chainmail shirt under a brown leather jerkin, an open-faced steel helmet, a round wooden shield with iron rim on the left arm, holding an arming sword point-down in the right hand'],
  heavy: ['a grim veteran knight in heavy dark weathered steel plate armor with engraved pauldrons, a closed great helm with a narrow visor slit, a tattered dark blue cloak, holding a flanged mace in the right hand and a tall battered tower shield with a faded gold crest on the left arm'],
  ironclad: ['a dwarf heavy infantryman in thick blackened iron plate armor, a horned iron helmet with a long grey braided beard below it, an iron round shield on the left arm, holding a bearded battle axe in the right hand close to the body', 'dwarf'],
  crossbow: ['a crossbowman in a dark hooded padded gambeson and a kettle helmet, a bolt quiver at the hip, leather gloves, holding a heavy wooden crossbow across the chest with both hands'],
  longbow: ['a lean hooded mercenary archer in a dark green hooded cloak over a brown studded leather cuirass, leather bracers and tall worn boots, a quiver of arrows on the back, a stern scarred face in the shadow of the hood, holding a tall wooden longbow upright in the left hand'],
  mage: ['a battle mage, an older man with a short grey beard in a heavy midnight blue hooded robe with silver embroidery and a leather belt of pouches, holding a tall gnarled wooden staff topped with a pale blue crystal upright in the right hand'],
  merchant: ['a plump caravan merchant with a trimmed moustache in a dark plum quilted coat with fur trim, a wide belt with a coin purse and keys, a felt cap, holding a ledger under the left arm'],
  bard: ['a wandering minstrel man in a faded teal and rust orange patchwork doublet, a feathered dark cap, worn travelling boots, holding a lute against his body with both hands'],
  mason: ['a stonemason in a dusty linen cap and a heavy grey leather work apron over a rolled-sleeve brown tunic, strong forearms, holding a wooden mallet in the right hand and an iron chisel in the left hand, both close to the body'],
  spear: ['a spearman in a brown brigandine and a kettle helmet, a small round shield on the left arm, holding a long ash spear upright in the right hand with the butt on the ground'],
  axe: ['a green-skinned orc berserker with tusks and a shaved head with a black topknot, a bare scarred chest with crossed leather straps and a wolf pelt on the shoulders, iron bracers, holding two hand axes hanging down beside the legs', 'orc'],
  cavalry: ['an armored knight in dark steel plate and a closed helm with a faded red plume, riding a heavy dark brown war horse with a leather and mail caparison, holding a lance upright in the right hand and a kite shield on the left arm', 'mount', 'mount'],
  horsearcher: ['a desert nomad horse archer in layered sand-coloured robes and a wrapped headscarf covering the face, riding a lean tan horse with tasselled tack, a quiver at the saddle, holding a short recurve bow upright in the left hand', 'mount', 'mount'],
  slinger: ['a poor peasant skirmisher in a ragged undyed tunic and a straw hat, bare forearms, a bulging cloth bag of stones at the belt, rope sandals, empty left hand, a long thin leather sling cord with a small pouch dangling down from the right hand'],
  ranger: ['an elf ranger man with long pale silver hair and pointed ears, a moss green hooded cloak over dark leaf-patterned leather armor, tall soft boots, a quiver on the back, holding a slender elven longbow upright in the left hand'],
  healer: ['a young female field medic in an undyed linen robe with a dark green hooded mantle, a white headscarf, a big leather satchel of herbs and bandages across the body, holding a plain wooden staff upright in the right hand'],
  dancer: ['a desert dancer woman in dark red and gold layered veils and a long skirt with small brass bells, gold arm rings, a thin veil over the hair, standing gracefully with both hands holding a folded silk scarf in front of her'],
  carpenter: ['a carpenter in a rolled-sleeve brown tunic and a leather tool belt with a hammer and nails, a short beard, holding a hand saw in the right hand hanging down and a short wooden plank under the left arm'],
  scribe: ['a thin scribe with round spectacles and a receding hairline in an ink-stained dark grey scholar robe, a leather document case at the belt, holding a rolled parchment scroll in the left hand and a quill in the right hand close to the chest'],
  // 적 10
  bandit: ['a wiry ragged bandit raider, a brown leather hood and a dark cloth mask covering the lower face, a patched dirty tunic with a single rusty iron shoulder plate, a dark red sash at the waist, leather bracers, worn boots, holding a curved rusty scimitar in the right hand pointing down beside the leg'],
  banditArcher: ['a sly bandit archer in a faded dark red hooded short cloak, a dark cloth mask covering the lower face, a patched brown leather jerkin, a quiver of arrows on the back, leather bracers and worn boots, holding an unstrung short wooden bow stave upright in the left hand with its lower tip on the ground'],
  banditBoss: ['a huge brutal bandit chieftain with a shaved head, a thick black beard and a scar across one eye, a clearly detailed scowling weathered face, a dark red bandana around the neck, a heavy wolf fur mantle over rusted blackened chainmail and mismatched iron plates, thick leather belts, holding a massive notched two-handed cleaver sword resting point-down in front of him with both hands'],
  rebel: ['a cultist foot soldier in a long ash grey hooded robe over dull iron scale armor, the face hidden in the shadow of the hood, grey cloth wrappings on the arms, holding a long iron spear upright in the right hand with the butt on the ground'],
  rebelCrossbow: ['a cultist marksman in a long ash grey hooded robe with a dull iron breastplate, the face hidden by a grey cloth mask, a bolt case at the hip, holding a dark wooden crossbow across the chest with both hands'],
  rebelCaptain: ['a cult war captain in dark blackened steel plate armor with a tattered ash grey cape and a closed helm shaped like a blank face, a small skull emblem on the breastplate, holding a long sword point-down in the right hand and a short pole with a tattered grey skull banner in the left hand with the butt on the ground'],
  priest: ['a sinister cult priest, a gaunt pale old man in layered ash grey and bone white hooded robes with ritual cords and small bone charms, hollow eyes, holding a tall dark staff topped with a human skull upright in the right hand'],
  escort: ['a bank enforcer guard wearing a long dark navy blue cloth tabard with a large gold coin emblem on the chest over a chainmail hauberk, an open-faced bright polished steel sallet helmet showing a stern clean-shaven face, a short navy blue cape, leather gloves, holding a halberd with a broad axe blade and a hook upright in the right hand with the butt on the ground'],
  golem: ['an ancient stone golem made of cracked grey granite blocks with faint glowing blue runes carved into the chest and arms, a small featureless head, huge fists hanging down beside the body, moss in the cracks', 'golem'],
  spearman: ['an elite mercenary of the Black Spear company in matte black lacquered plate and mail, a closed black helm with a short black horsehair crest, a long black cape, holding a long black spear upright in the right hand with the butt on the ground'],
};
const STYLE = ([who, body = 'human', view = 'front']) => `Full body character concept render of ${who}. Dark gritty medieval fantasy, ${BODY[body]}, highly detailed sculpted 3D game character model, worn metal, scratched leather and heavy cloth with rich surface detail, muted desaturated colors. ${POSE[view]}. Soft even neutral studio lighting, no cast shadow, plain pure white background. No text, no base, no stand, no frame.`;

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
  const OUT = path.join(PUB, 'models'); fs.mkdirSync(OUT, { recursive: true }); const TEXPX = Number(process.env.PACKTEX ?? 768);
  for (const k of keys) {
    const src = path.join(GLB, k + '.glb'); if (!fs.existsSync(src)) continue;
    const doc = await io.read(src); await doc.transform(dedup(), weld(), prune());
    doc.createExtension(EXTTextureWebP).setRequired(true);
    for (const t of doc.getRoot().listTextures()) t.setImage(await sharp(Buffer.from(t.getImage())).resize(TEXPX, TEXPX, { kernel: 'lanczos3' }).webp({ quality: 86 }).toBuffer()).setMimeType('image/webp');
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(path.join(OUT, k + '.glb'), doc); console.log(k, Math.round(fs.statSync(path.join(OUT, k + '.glb')).size / 1024) + 'KB');
  }
} else if (cmd === 'cut') {
  // 배경 빼기: TRELLIS 가 쓰는 것과 같은 BiRefNet 으로 가림판(마스크)을 얻어 알파로 쓴다
  const sharp = (await import('sharp')).default;
  const todo = (ids.length ? keys : keys.filter(k => !fs.existsSync(path.join(CUT, k + '.png')))).filter(k => fs.existsSync(path.join(REF, k + '.png')));
  if (todo.length) await ensureComfy();
  const N = (class_type, inputs) => ({ class_type, inputs });
  for (const k of todo) {
    putInput(`merc_u3d_${k}.png`, fs.readFileSync(path.join(REF, k + '.png')));
    const outs = await runAll({
      img: N('LoadImage', { image: `merc_u3d_${k}.png` }),
      bgm: N('LoadBackgroundRemovalModel', { bg_removal_name: 'birefnet.safetensors' }),
      mask: N('RemoveBackground', { bg_removal_model: ['bgm', 0], image: ['img', 0] }),
      m2i: N('MaskToImage', { mask: ['mask', 0] }),
      save: N('SaveImage', { images: ['m2i', 0], filename_prefix: 'merc/cut_' + k }),
    });
    const file = Object.values(outs).flatMap(o => Object.values(o).flat()).find(x => x && x.filename);
    const ref = sharp(path.join(REF, k + '.png')); const { width, height } = await ref.metadata();
    const alpha = await sharp(await fetchFile(file)).resize(width, height).greyscale().raw().toBuffer();
    const rgb = await ref.removeAlpha().raw().toBuffer();
    const out = Buffer.alloc(width * height * 4);
    for (let i = 0; i < width * height; i++) { out[i * 4] = rgb[i * 3]; out[i * 4 + 1] = rgb[i * 3 + 1]; out[i * 4 + 2] = rgb[i * 3 + 2]; out[i * 4 + 3] = alpha[i] < 24 ? 0 : alpha[i]; }
    await sharp(out, { raw: { width, height, channels: 4 } }).png().toFile(path.join(CUT, k + '.png')); console.log('ok', k);
  }
  if (process.argv.includes('--free')) await free();
} else if (cmd === 'sheet') {
  // 2D 그림판(지도 표식·얼굴·도감용): 칸 288×256, 7×5, 발이 칸 아래 가운데. 3D 모델과 같은 기준 그림에서 오려 낸 것이라 생김새가 같다
  const sharp = (await import('sharp')).default;
  const FW = 288, FH = 256, COLS = 7, FOOT = 250;
  /** 몸 종류마다: 칸에서 몸 키(px, 머리~발) · 실제 키(m) · 몇 등신 · 몸 둘레(m) */
  const SIZE = { human: [200, 1.8, 7.5, 0.42], orc: [222, 2.12, 7, 0.58], halfling: [146, 1.28, 5.2, 0.36], dwarf: [158, 1.42, 5, 0.46], mount: [232, 2.45, 9.5, 1.0], golem: [238, 2.9, 6, 1.0] };
  const OVER = { banditBoss: [224, 2.06, 7, 0.56], heavy: [206, 1.88, 7.5, 0.46], rebelCaptain: [208, 1.9, 7.5, 0.46], spearman: [204, 1.86, 7.5, 0.44] };
  /** 말 탄 병사는 비스듬히 그려졌다 → 3D 모델을 이만큼 돌려 앞을 보게 한다(도) */
  const YAW = { cavalry: Number(process.env.YAW_CAV ?? 0), horsearcher: Number(process.env.YAW_HA ?? 0) };
  const names = Object.keys(UNITS); const rows = Math.ceil(names.length / COLS);
  const comps = []; const meta = {}; const m3 = {};
  for (const [f, k] of names.entries()) {
    const src = path.join(CUT, k + '.png'); if (!fs.existsSync(src)) { console.log('!! 오린 그림 없음', k); continue; }
    const body = UNITS[k][1] ?? 'human'; const [bodyPx, bodyM, heads, rad] = OVER[k] ?? SIZE[body];
    const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const w = info.width, h = info.height;
    // 줄마다 불투명 폭 → 전체 위·아래, 몸(굵은 줄)의 윗줄
    const rowW = new Array(h).fill(0), rowC = new Array(h).fill(0); let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let y = 0; y < h; y++) { let n = 0, sx = 0; for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 128) { n++; sx += x; if (x < x0) x0 = x; if (x > x1) x1 = x; } rowW[y] = n; rowC[y] = n ? sx / n : w / 2; if (n) { if (y < y0) y0 = y; y1 = y; } }
    const fullH = y1 - y0 + 1; const thick = Math.max(10, fullH * 0.075);
    // 몸통 가운데: 키의 35~55% 높이 줄들에서 가장 굵은 덩이의 가운데(옆에 든 창·활·방패 끝은 뺀다)
    const widest = (y) => { let best = 0, bs = 0, run = 0, rs = 0; for (let x = x0; x <= x1 + 1; x++) { const on = x <= x1 && data[(y * w + x) * 4 + 3] > 128; if (on) { if (!run) rs = x; run++; } else { if (run > best) { best = run; bs = rs; } run = 0; } } return [bs, best]; };
    let tcs = 0, tn = 0; for (let y = Math.round(y0 + fullH * 0.35); y < y0 + fullH * 0.55; y++) { const [bs, bw] = widest(y); if (bw) { tcs += bs + bw / 2; tn++; } }
    const torsoX = tn ? tcs / tn : (x0 + x1) / 2;
    let top = y0;
    if (body === 'mount') {
      // 말 탄 병사: 굵은 줄이 연달아 나오기 시작하는 곳(창끝은 건너뛴다) = 탄 사람의 머리
      for (let y = y0; y < y1; y++) { let ok = true; for (let d = 0; d < Math.round(fullH * 0.03); d++) if (rowW[y + d] < thick) { ok = false; break; } if (ok) { top = y; break; } }
    } else if (body !== 'golem') {
      // 몸 윗줄(머리 꼭대기): 몸통 가운데 위쪽 좁은 띠에서 처음 불투명한 줄(옆의 도끼날·깃발·지팡이 머리는 띠 밖이라 안 걸린다)
      const band = fullH * 0.045;
      outer: for (let y = y0; y < y1; y++) for (let x = Math.round(torsoX - band); x <= torsoX + band; x++) if (x >= 0 && x < w && data[(y * w + x) * 4 + 3] > 128) { top = y; break outer; }
    }
    const bodyH = y1 - top + 1; const headH = bodyH / heads;
    // 머리 가운데: 머리 높이만큼의 줄들에서, 몸통 가운데에 가장 가까운 덩이의 가운데
    let hxs = 0, hn = 0;
    for (let y = Math.round(top + headH * 0.2); y < top + headH * 0.9; y++) {
      let bestD = 1e9, bc = 0, run = 0, rs = 0; const ref = body === 'mount' ? null : torsoX; let wide = 0, wc = 0;
      for (let x = x0; x <= x1 + 1; x++) { const on = x <= x1 && data[(y * w + x) * 4 + 3] > 128; if (on) { if (!run) rs = x; run++; } else if (run) { const c = rs + run / 2; if (run > wide) { wide = run; wc = c; } if (ref !== null && run > 4) { const d = Math.max(0, Math.abs(c - ref) - run / 2); if (d < bestD) { bestD = d; bc = c; } } run = 0; } }
      if (ref !== null && bestD < 1e9) { hxs += Math.abs(bc - ref) < headH ? bc : ref; hn++; } else if (wide) { hxs += wc; hn++; }
    }
    const headX = hn ? hxs / hn : torsoX;
    // 발 가운데: 아래 12% 줄들의 가로 가운데
    let fs_ = 0, fn = 0; for (let y = Math.round(y1 - bodyH * 0.12); y <= y1; y++) if (rowW[y]) { fs_ += rowC[y]; fn++; } const footX = fn ? fs_ / fn : (x0 + x1) / 2;
    const sc = Math.min(bodyPx / bodyH, (FOOT - 4) / fullH, (FW - 6) / Math.max(1, 2 * Math.max(footX - x0, x1 - footX)));
    const cw = x1 - x0 + 1, nw = Math.max(1, Math.round(cw * sc)), nh = Math.max(1, Math.round(fullH * sc));
    const img = await sharp(src).extract({ left: x0, top: y0, width: cw, height: fullH }).resize(nw, nh, { kernel: 'lanczos3' }).png().toBuffer();
    const cx = (f % COLS) * FW, cy = Math.floor(f / COLS) * FH; const left = Math.round(FW / 2 - (footX - x0) * sc), topPx = FOOT - nh;
    comps.push({ input: img, left: cx + Math.max(0, Math.min(FW - nw, left)), top: cy + Math.max(0, topPx) });
    const lx = Math.max(0, Math.min(FW - nw, left));
    meta[k] = { f, hx: Math.round(lx + (headX - x0) * sc), hy: Math.round(topPx + (top - y0 + headH * 0.52) * sc), hr: Math.round(headH * sc * 0.62), h: Math.round(bodyH * sc) };
    m3[k] = { h: Math.round(bodyM * fullH / bodyH * 100) / 100, top: bodyM, r: rad, ...(YAW[k] ? { yaw: YAW[k] } : {}) };
  }
  await sharp({ create: { width: FW * COLS, height: FH * rows, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).webp({ quality: 90, alphaQuality: 92 }).toFile(path.join(PUB, 'units.webp'));
  fs.writeFileSync(path.join(PUB, 'units.json'), JSON.stringify({ fw: FW, fh: FH, cols: COLS, units: meta }));
  fs.mkdirSync(path.join(PUB, 'models'), { recursive: true }); fs.writeFileSync(path.join(PUB, 'models/units3d.json'), JSON.stringify(m3));
  // 확인용: 머리 자리(빨간 동그라미)를 그려 넣은 미리보기
  const marks = Object.values(meta).map(m => `<circle cx="${(m.f % COLS) * FW + m.hx}" cy="${Math.floor(m.f / COLS) * FH + m.hy}" r="${m.hr}" fill="none" stroke="red" stroke-width="2"/><line x1="${(m.f % COLS) * FW + 40}" x2="${(m.f % COLS) * FW + FW - 40}" y1="${Math.floor(m.f / COLS) * FH + FOOT - m.h}" y2="${Math.floor(m.f / COLS) * FH + FOOT - m.h}" stroke="lime" stroke-width="1"/>`).join('');
  await sharp({ create: { width: FW * COLS, height: FH * rows, channels: 3, background: '#5a5a5a' } }).composite([{ input: path.join(PUB, 'units.webp') }, { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${FW * COLS}" height="${FH * rows}">${marks}</svg>`) }]).jpeg({ quality: 84 }).toFile(path.join(DIR, 'sheet-check.jpg'));
  console.log('units.webp', Math.round(fs.statSync(path.join(PUB, 'units.webp')).size / 1024) + 'KB', Object.keys(meta).length + '칸');
} else if (cmd === 'prop') {
  // 싸움터 둘레 물건. 키는 src/game/battle3d.ts 의 PROP_H·SCATTER 와 같다
  const PROPS = {
    oak: 'old gnarled oak tree with a thick trunk and a dense dark green leafy crown',
    tree_dead: 'dead leafless twisted tree with bare branches',
    pine: 'tall dark pine tree with a little snow on the branches',
    rock: 'small cluster of grey mossy field stones',
    boulder: 'large jagged grey boulder with cracks and patches of moss',
    cart: 'broken wooden two-wheeled cart with a cracked wheel and a few sacks',
    banner: 'tall wooden war banner pole with a tattered dark red cloth banner',
    fence: 'short section of an old weathered wooden rail fence',
    tent: 'weathered canvas army tent with wooden poles and ropes',
    crystal: 'cluster of tall jagged glowing violet crystals growing from dark rock',
    haystack: 'round haystack of golden straw',
    stakes: 'row of sharpened wooden defensive stakes pointing outward, a cheval de frise barricade',
    reeds: 'clump of tall dry swamp reeds and cattails',
    boat: 'small old wooden rowing boat lying on its side',
  };
  const P_STYLE = (what) => `A single ${what}, isolated game environment prop, dark gritty medieval fantasy, realistic weathered detail, muted desaturated colors, seen from a slightly raised three-quarter view, the whole object inside the frame with empty margin around. Soft even neutral studio lighting, no cast shadow, plain pure white background. No text, no people, no ground plane.`;
  const sharp = (await import('sharp')).default;
  const PD = path.join(DIR, 'prop'); const OUT = path.join(PUB, 'b3d'); for (const d of [PD, OUT]) fs.mkdirSync(d, { recursive: true });
  const pk = ids.length ? Object.keys(PROPS).filter(k => ids.includes(k)) : Object.keys(PROPS).filter(k => !fs.existsSync(path.join(OUT, 'p_' + k + '.glb')));
  if (pk.length) await ensureComfy();
  const req2 = (await import('node:module')).createRequire(path.join(ROOT, 'verdan/package.json'));
  const imp = (n) => import('file:///' + req2.resolve(n).replace(/\\/g, '/'));
  const { NodeIO } = await imp('@gltf-transform/core'); const { ALL_EXTENSIONS, EXTTextureWebP } = await imp('@gltf-transform/extensions');
  const { dedup, prune, weld, meshopt } = await imp('@gltf-transform/functions'); const { MeshoptEncoder } = await imp('meshoptimizer');
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  // 그림을 먼저 다 뽑고(그림 모델 → 3D 모델을 번갈아 올리지 않게) 그다음 3D
  for (const k of pk) { const r = path.join(PD, k + '.png'); if (fs.existsSync(r) && !ids.length) continue; fs.writeFileSync(r, await run(wfZImage({ prompt: P_STYLE(PROPS[k]), lora: null, seed: seed + hash(k), width: 1024, height: 1024, steps: 8 }))); console.log('그림', k); }
  let n = 0;
  for (const k of pk) {
    const t0 = Date.now(); const raw = path.join(PD, k + '.glb');
    putInput(`merc_prop_${k}.png`, fs.readFileSync(path.join(PD, k + '.png')));
    const outs = await runAll(wfTrellis({ image: `merc_prop_${k}.png`, seed: seed + n++, faces: Number(process.env.FACES ?? 12000), tex: 1024, remesh: 512, upres: 1024, prefix: 'merc/prop_' + k }));
    const files = Object.values(outs).flatMap(o => Object.values(o).flat()).filter(x => x && x.filename);
    const glb = files.find(x => /\.glb$/i.test(x.filename)); if (!glb) throw new Error('GLB 가 안 나옴 ' + k);
    fs.writeFileSync(raw, await fetchFile(glb));
    const v = files.find(x => x.filename.includes('prop_' + k + '_v0')); if (v) fs.writeFileSync(path.join(PD, k + '_view.png'), await fetchFile(v));
    const doc = await io.read(raw); await doc.transform(dedup(), weld(), prune());
    doc.createExtension(EXTTextureWebP).setRequired(true);
    for (const t of doc.getRoot().listTextures()) t.setImage(await sharp(Buffer.from(t.getImage())).resize(512, 512, { kernel: 'lanczos3' }).webp({ quality: 84 }).toBuffer()).setMimeType('image/webp');
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await io.write(path.join(OUT, 'p_' + k + '.glb'), doc);
    console.log('ok', k, Math.round((Date.now() - t0) / 1000) + 's', Math.round(fs.statSync(path.join(OUT, 'p_' + k + '.glb')).size / 1024) + 'KB');
  }
  // 확인용 모음(그림 | 3D 로 본 모습)
  const have = Object.keys(PROPS).filter(k => fs.existsSync(path.join(PD, k + '_view.png')));
  if (have.length) { const T = 200; const comp = []; for (const [i, k] of have.entries()) { comp.push({ input: await sharp(path.join(PD, k + '.png')).resize(T, T).toBuffer(), left: (i % 4) * T * 2, top: Math.floor(i / 4) * T }, { input: await sharp(path.join(PD, k + '_view.png')).resize(T, T).toBuffer(), left: (i % 4) * T * 2 + T, top: Math.floor(i / 4) * T }); }
    await sharp({ create: { width: T * 8, height: T * Math.ceil(have.length / 4), channels: 3, background: '#fff' } }).composite(comp).jpeg({ quality: 84 }).toFile(path.join(DIR, 'props-check.jpg')); }
  if (process.argv.includes('--free')) await free();
} else console.log('ref [키…] | 3d [키…] | pack [키…] | cut [키…] | sheet | prop [키…]');
