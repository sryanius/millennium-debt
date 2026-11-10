/**
 * 손그림 풍 병사 35종을 로컬 ComfyUI(Z-Image-Turbo, LoRA 없음)로 뽑아 한 장(7×5 칸)으로 묶는다. 도트판(tools/sprites-ai.mjs)을 대신한다.
 *   node mercenary/tools/units-paint.mjs              → 없는 것만 뽑고 묶기
 *   node mercenary/tools/units-paint.mjs kael golem   → 그것만 다시(SEED=13 으로 씨앗 바꾸기)
 * 결과: public/art/units.webp (칸 288×256, 발이 칸 아래 가운데), public/art/units.json (칸마다 얼굴 자리), 미리보기 docs/mercenary/art-samples/units-paint.jpg
 * 순서 = 프레임 번호(src/game/theme.ts UNIT_FRAME 과 같아야 한다).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ensureComfy, free, run, wfZImage } from './comfy.mjs';
import { cutout } from './cutout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = path.join(ROOT, 'mercenary/tools/.cache/units-paint'); const PUB = path.join(ROOT, 'mercenary/public/art'); const DOC = path.join(ROOT, 'docs/mercenary/art-samples');
fs.mkdirSync(RAW, { recursive: true });
export const FW = 288, FH = 256, COLS = 7;
/** 발바닥이 놓이는 줄(칸 위에서부터) */
const FOOT_Y = FH - 6;

/** 배경색: m = 자홍(보통), g = 초록(옷·빛이 보랏빛인 인물) */
const BG = { m: 'pure magenta', g: 'pure bright green' };
const STYLE = (who, bg) => `Hand-painted 2D game character art for a modern fantasy tactics RPG: ${who}. Full body, side view facing right, battle-ready stance, heroic slightly stylized proportions about five heads tall, crisp clean silhouette, painterly rendering with soft cel shading, subtle rim light, rich muted medieval colours, high detail. Plain flat solid ${BG[bg]} background, single character centered, the entire body visible from head to feet with empty margin around, no ground, no cast shadow, no text, no frame`;
/** [키, 설명, 몸 키(칸 px, 머리~발 — 무기는 빼고 잰다), 배경] */
export const UNITS = [
  // 부대장 6
  ['kael', 'a young human knight mercenary captain with short brown hair, a worn blue cloak over a steel breastplate, holding a longsword', 205],
  ['brok', 'a big green-skinned orc warrior with tusks, leather armor and fur, holding a great axe', 225],
  ['phoebe', 'a small halfling merchant woman with curly brown hair, a yellow vest over a white blouse, holding a ledger book', 170],
  ['ella', 'a half-elf archer woman with auburn hair and pointed ears, a green hooded cloak, holding a longbow', 200],
  ['liesel', 'a bard woman with a blonde braid in a red dress, holding a lute', 198],
  ['durin', 'a dwarf engineer with a long red beard, a leather apron and an iron helmet, holding a big hammer', 172],
  // 직업 19
  ['sword', 'a mercenary swordsman in leather armor and chainmail with a round wooden shield and an arming sword', 202],
  ['heavy', 'a heavily armored knight in full steel plate armor with a closed helmet, a tall tower shield and a mace', 208],
  ['ironclad', 'a stout dwarf soldier in thick iron plate armor with a horned helmet, a battle axe and an iron shield', 176],
  ['crossbow', 'a crossbowman in a dark hooded padded gambeson aiming a wooden crossbow', 200],
  ['longbow', 'a longbowman in a green tunic and hood, drawing a tall longbow', 202],
  ['mage', 'a battle mage in a blue robe and pointed hat, holding a wooden staff with a glowing blue crystal', 204],
  ['merchant', 'a plump merchant in a purple coat with a coin purse and a ledger', 196, 'g'],
  ['bard', 'a bard in a colorful orange and teal tunic and a feathered cap, playing a lute', 198],
  ['mason', 'a stonemason craftsman in a plain cloth cap and a dusty grey work apron over a brown tunic, no armor, holding a mallet and a chisel', 198],
  ['spear', 'a spearman in leather armor and a kettle helmet with a long spear and a small shield', 202],
  ['axe', 'a green-skinned orc axeman, bare chest with leather straps, holding two hand axes', 214],
  ['cavalry', 'an armored knight riding a brown horse, holding a lance and a shield, the whole horse visible', 236],
  ['horsearcher', 'a desert nomad horse archer in white robes riding a tan horse, drawing a short bow, the whole horse visible', 236],
  ['slinger', 'a poor peasant slinger in a ragged tunic swinging a sling', 196],
  ['ranger', 'an elf ranger with long silver hair in a dark green hooded cloak, holding an elven longbow', 204],
  ['healer', 'a young female field medic in a white and green robe with a satchel of herbs, holding a wooden staff', 196],
  ['dancer', 'a desert dancer woman in red and gold veils with small bells, dancing pose', 198],
  ['carpenter', 'a carpenter in a brown tunic and a tool belt, holding a saw and a wooden plank', 198],
  ['scribe', 'a thin scribe with round glasses in an ink-stained grey robe, holding a quill and a scroll', 198],
  // 적 10
  ['bandit', 'a scruffy bandit in a ragged brown hood and patched leather, holding a short curved sword', 200],
  ['banditArcher', 'a scruffy bandit archer in a ragged dark red hood and patched brown leather drawing a short bow', 200],
  ['banditBoss', 'a big burly bandit chief with a red bandana, bare muscular arms, a fur vest, holding two heavy cleavers', 228],
  ['rebel', 'a grey hooded cultist soldier with an ash-grey robe over armor, holding a spear', 202],
  ['rebelCrossbow', 'a grey hooded cultist crossbowman in an ash-grey robe, aiming a crossbow', 200],
  ['rebelCaptain', 'a grey cultist captain in dark steel armor and a tattered grey cape, holding a sword and a skull banner', 216],
  ['priest', 'a sinister grey priest in an ash-grey robe holding a skull staff that glows purple', 204, 'g'],
  ['escort', 'a debt collector guard mercenary in a dark blue tabard and a steel helmet, holding a halberd', 206],
  ['golem', 'a stone golem with glowing blue runes and a heavy rocky body', 240],
  ['spearman', 'a black-armored spearman with a black spear and a black cape', 204],
];

const args = process.argv.slice(2); const seed = Number(process.env.SEED ?? 7);
const todo = UNITS.filter(([k]) => args.length ? args.includes(k) : !fs.existsSync(path.join(RAW, k + '.png')));
if (todo.length) await ensureComfy();
for (const [k, who, , bg = 'm'] of todo) {
  const t0 = Date.now();
  const buf = await run(wfZImage({ prompt: STYLE(who, bg), lora: null, seed: seed + k.length, width: 768, height: 960, steps: 8 }));
  fs.writeFileSync(path.join(RAW, k + '.png'), buf); console.log('ok', k, Math.round((Date.now() - t0) / 100) / 10 + 's');
}
if (todo.length) await free();

/** 줄마다 불투명 폭을 재서 몸(무기 끝 같은 가는 부분 제외)의 윗줄과, 발·머리의 가로 가운데를 찾는다 */
function measure({ px, w, h }) {
  const rowW = new Array(h).fill(0), rowC = new Array(h).fill(0);
  for (let y = 0; y < h; y++) { let n = 0, sx = 0; for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 128) { n++; sx += x; } rowW[y] = n; rowC[y] = n ? sx / n : w / 2; }
  const maxW = Math.max(...rowW); let top = 0; while (top < h - 1 && rowW[top] < maxW * 0.22) top++;
  const avg = (a, b) => { let s = 0, n = 0; for (let y = Math.max(0, a); y < Math.min(h, b); y++) { s += rowC[y] * rowW[y]; n += rowW[y]; } return n ? s / n : w / 2; };
  const bodyH = h - top;
  // 머리: 가슴 높이(몸의 24~46%) 불투명 점들의 가로 가운데값 = 몸통 축. 그 축 둘레(±몸 키의 11%)에서 처음 점이 충분히 나오는 줄이 정수리.
  const xs = []; for (let y = top + Math.round(bodyH * 0.24); y < top + Math.round(bodyH * 0.46); y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 128) xs.push(x);
  xs.sort((a, b) => a - b); const axis = xs.length ? xs[xs.length >> 1] : w / 2; const span = Math.round(bodyH * 0.11);
  const near = (y) => { let n = 0, sx = 0; for (let x = Math.max(0, axis - span); x <= Math.min(w - 1, axis + span); x++) if (px[(y * w + x) * 4 + 3] > 128) { n++; sx += x; } return [n, sx]; };
  let headTop = 0; while (headTop < h - 1 && near(headTop)[0] < bodyH * 0.05) headTop++;
  let hn = 0, hs = 0; for (let y = headTop; y < Math.min(h, headTop + Math.round(bodyH * 0.2)); y++) { const [n, sx] = near(y); hn += n; hs += sx; }
  return { top, bodyH, headTop, footX: avg(h - Math.round(bodyH * 0.08), h), headX: hn ? hs / hn : axis };
}

const meta = {}; const comp = [];
for (let i = 0; i < UNITS.length; i++) {
  const [k, , bodyTarget, bg = 'm'] = UNITS[i]; const src = path.join(RAW, k + '.png'); if (!fs.existsSync(src)) { console.log('없음', k); continue; }
  const cut = await cutout(src, bg); const m = measure(cut);
  // 몸 키를 맞추되, 무기까지 칸 안에 들어가게 줄인다
  let s = bodyTarget / m.bodyH; s = Math.min(s, (FOOT_Y - 2) / cut.h, (FW - 4) / cut.w);
  const nw = Math.max(1, Math.round(cut.w * s)), nh = Math.max(1, Math.round(cut.h * s));
  const img = await sharp(cut.px, { raw: { width: cut.w, height: cut.h, channels: 4 } }).resize(nw, nh).png().toBuffer();
  // 발 가운데를 칸 가운데에. 넘치면 안쪽으로 민다
  let left = Math.round(FW / 2 - m.footX * s); left = Math.max(2, Math.min(FW - nw - 2, left)); const top = FOOT_Y - nh;
  const fx = (i % COLS) * FW, fy = Math.floor(i / COLS) * FH;
  comp.push({ input: img, left: fx + left, top: fy + top });
  // 얼굴 동그라미: 몸 윗부분 가운데(칸 좌표), 반지름은 몸 키의 1/7
  const headTopY = top + m.headTop * s; const r = Math.round(m.bodyH * s / 7);
  meta[k] = { f: i, hx: Math.round(left + m.headX * s), hy: Math.round(headTopY + r * 0.95), hr: r, h: Math.round(m.bodyH * s) };
}
const rows = Math.ceil(UNITS.length / COLS);
await sharp({ create: { width: COLS * FW, height: rows * FH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comp).webp({ quality: 90, alphaQuality: 95, effort: 6 }).toFile(path.join(PUB, 'units.webp'));
fs.writeFileSync(path.join(PUB, 'units.json'), JSON.stringify({ fw: FW, fh: FH, cols: COLS, units: meta }));
await sharp({ create: { width: COLS * FW, height: rows * FH, channels: 3, background: '#8a7a52' } }).composite([{ input: await sharp(path.join(PUB, 'units.webp')).png().toBuffer(), left: 0, top: 0 }]).jpeg({ quality: 86 }).toFile(path.join(DOC, 'units-paint.jpg'));
{ // 얼굴 네모 모음(확인용): 게임의 unitAvatar 와 같은 식으로 자른다
  const faces = []; let n = 0; for (const m of Object.values(meta)) { const r = Math.round(m.hr * 1.15); const fx = (m.f % COLS) * FW, fy = Math.floor(m.f / COLS) * FH; const cx = Math.max(0, Math.min(FW - r * 2, m.hx - r)), cy = Math.max(0, Math.min(FH - r * 2, m.hy - r));
    faces.push({ input: await sharp(path.join(PUB, 'units.webp')).extract({ left: fx + cx, top: fy + cy, width: r * 2, height: r * 2 }).resize(64, 64).png().toBuffer(), left: (n % 12) * 68 + 2, top: Math.floor(n / 12) * 68 + 2 }); n++; }
  await sharp({ create: { width: 12 * 68, height: Math.ceil(n / 12) * 68, channels: 3, background: '#3a3125' } }).composite(faces).jpeg({ quality: 86 }).toFile(path.join(DOC, 'units-paint-faces.jpg'));
}
console.log(Object.keys(meta).length + '종', path.join(PUB, 'units.webp'), Math.round(fs.statSync(path.join(PUB, 'units.webp')).size / 1024) + 'KB');
