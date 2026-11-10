/**
 * «요즘 게임 풍» 시안용 견본 그림을 로컬 ComfyUI(Z-Image-Turbo, LoRA 없음)로 뽑는다. 게임에는 아직 안 쓴다(시안 전용).
 *   node mercenary/tools/modern-pick.mjs            → 없는 것만
 *   node mercenary/tools/modern-pick.mjs kael bg_farm → 그것만 다시(SEED=13 으로 씨앗 바꾸기)
 * 결과: docs/mercenary/art-samples/modern/<이름>.png (병사는 배경을 뺀 투명 PNG, 배경은 1440×810 JPG)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ensureComfy, free, run, wfZImage } from './comfy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = path.join(ROOT, 'mercenary/tools/.cache/modern'); const OUT = path.join(ROOT, 'docs/mercenary/art-samples/modern');
fs.mkdirSync(RAW, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });

/** 병사: 초상(public/art/portraits)과 같은 손그림 풍. 옆모습·오른쪽 보기(아군은 화면에서 뒤집는다) */
const UNIT_STYLE = (who) => `Hand-painted 2D game character art for a modern fantasy tactics RPG: ${who}. Full body, side view facing right, battle-ready stance, heroic slightly stylized proportions about five heads tall, crisp clean silhouette, painterly rendering with soft cel shading, subtle rim light, rich muted medieval colours, high detail. Plain flat solid pure magenta background, single character centered, the entire body visible from head to feet with empty margin around, no ground, no cast shadow, no text, no frame`;
const UNITS = {
  kael: 'a young human knight mercenary captain with short brown hair, a worn blue cloak over a steel breastplate, holding a longsword',
  heavy: 'a heavily armored knight in full steel plate armor with a closed helmet, a tall tower shield and a mace',
  sword: 'a mercenary swordsman in leather armor and chainmail with a round wooden shield and an arming sword',
  crossbow: 'a crossbowman in a dark hooded padded gambeson aiming a wooden crossbow',
  healer: 'a young female field medic in a white and green robe with a satchel of herbs, holding a wooden staff',
  chief: 'a big burly bandit chief with a red bandana, bare muscular arms, fur vest, holding two heavy cleavers',
  bandit: 'a scruffy bandit in a ragged brown hood and patched leather, holding a short curved sword',
  barcher: 'a hooded bandit archer in a dark green cloak drawing a longbow',
};
/** 전장: 위 1/3 은 풍경, 아래 2/3 는 병사가 서는 빈 땅(도트판과 같은 구도) */
const BG_STYLE = (scene) => `Hand-painted 2D game battle background for a modern fantasy tactics RPG, ${scene}. Three-quarter view from above: the horizon line sits at one third from the top, and the entire lower two thirds of the image is an empty, flat, open ground plane with only subtle painted texture and tiny details, nothing standing in it — all scenery stays in the upper third behind the horizon. Soft warm afternoon light, gentle atmospheric haze in the distance, painterly brushwork, rich natural colours, no characters, no monsters, no text, no frame`;
const BGS = {
  bg_farm: 'golden wheat fields; a wooden fence, haystacks and a red farmhouse only far back along the horizon, dry yellow earth ground',
  bg_forest: 'a forest clearing; big dark tree trunks and foliage only in the upper part behind the clearing, mossy grass ground',
};

const args = process.argv.slice(2); const seed = Number(process.env.SEED ?? 7);
const all = [...Object.keys(UNITS), ...Object.keys(BGS)];
const todo = all.filter(k => args.length ? args.includes(k) : !fs.existsSync(path.join(RAW, k + '.png')));
if (todo.length) await ensureComfy();
for (const k of todo) {
  const t0 = Date.now(); const isBg = k in BGS;
  const buf = await run(wfZImage(isBg
    ? { prompt: BG_STYLE(BGS[k]), lora: null, seed: seed + k.length, width: 1440, height: 816, steps: 8 }
    : { prompt: UNIT_STYLE(UNITS[k]), lora: null, seed: seed + k.length, width: 768, height: 960, steps: 8 }));
  fs.writeFileSync(path.join(RAW, k + '.png'), buf); console.log('ok', k, Math.round((Date.now() - t0) / 100) / 10 + 's');
}
if (todo.length) await free();

/**
 * 보랏빛 배경 빼기. 모델은 «자홍 배경» 을 탁한 보라·자주(그림마다 다름, 살짝 번지고 발밑 그림자도 있음)로 칠한다.
 * 그래서 색 거리 대신 «보랏기»(빨강·파랑이 초록보다 센 정도)로 가린다: 살·가죽·쇠·초록·파랑 옷은 보랏기가 없다.
 * 가장자리(반투명)는 배경색을 빼서 원래 색을 되찾는다.
 */
async function cutout(src, dst, outH) {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const { width: w, height: h } = info;
  const at = (x, y) => { const i = (y * w + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  const cs = [at(6, 6), at(w - 7, 6), at(6, h - 7), at(w - 7, h - 7), at(w >> 1, 6)]; const bg = [0, 1, 2].map(c => cs.map(p => p[c]).sort((x, y) => x - y)[2]);
  const P = Math.max(20, Math.min(bg[0], bg[2]) - bg[1]); const t0 = P * 0.3, t1 = P * 0.72;
  for (let i = 0; i < w * h * 4; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]; const p = Math.min(r, b) - g;
    const a = p <= t0 ? 1 : p >= t1 ? 0 : 1 - (p - t0) / (t1 - t0);
    if (a > 0 && a < 1) { for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.round((data[i + c] - (1 - a) * bg[c]) / a))); }
    else if (a === 1 && p > 4) { const k = Math.min(1, p / t0) * 0.8; data[i] = Math.round(r - (r - g) * 0.0 - Math.max(0, p) * k * 0.5); data[i + 2] = Math.round(b - Math.max(0, p) * k * 0.5); } // 몸에 비친 보랏빛 살짝 빼기
    data[i + 3] = Math.round(a * 255);
  }
  // 외톨이 점(배경 얼룩) 지우기: 둘레 8칸 중 불투명이 2칸 이하면 뺀다
  const al = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) al[i] = data[i * 4 + 3] > 128 ? 1 : 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!al[i]) continue; let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += al[i + dy * w + dx]; if (n <= 3) data[i * 4 + 3] = 0; }
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  await sharp(data, { raw: { width: w, height: h, channels: 4 } }).extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }).resize({ height: outH }).png({ compressionLevel: 9 }).toFile(dst);
}
for (const k of Object.keys(UNITS)) if (fs.existsSync(path.join(RAW, k + '.png'))) await cutout(path.join(RAW, k + '.png'), path.join(OUT, k + '.png'), 360);
for (const k of Object.keys(BGS)) if (fs.existsSync(path.join(RAW, k + '.png'))) await sharp(path.join(RAW, k + '.png')).extract({ left: 0, top: 3, width: 1440, height: 810 }).jpeg({ quality: 86 }).toFile(path.join(OUT, k + '.jpg'));
// 한눈에 보는 판
const ks = Object.keys(UNITS).filter(k => fs.existsSync(path.join(OUT, k + '.png')));
const comp = await Promise.all(ks.map(async (k, i) => ({ input: await sharp(path.join(OUT, k + '.png')).resize({ height: 300, width: 230, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer(), left: 10 + i * 240, top: 10 })));
if (ks.length) await sharp({ create: { width: ks.length * 240 + 20, height: 320, channels: 3, background: '#5b6b4a' } }).composite(comp).png().toFile(path.join(OUT, '_units-sheet.png'));
console.log('끝', OUT);
