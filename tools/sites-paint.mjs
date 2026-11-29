/**
 * 지도 위 거점 그림 9종(성 대·중·소, 관문, 항구, 광산, 성소, 교역소, 균열)을 손그림 풍으로 뽑는다. 도트판(art/sites.png)을 대신한다.
 *   node mercenary/tools/sites-paint.mjs            → 없는 것만 뽑고 묶기
 *   node mercenary/tools/sites-paint.mjs gate port  → 그것만 다시(SEED=13 으로 씨앗 바꾸기)
 * 결과: public/art/sites.webp (칸 144×144 = 설계 48×48 의 3배, 바닥이 칸 아래 가운데). 순서 = src/game/theme.ts ICON 의 0~8.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ensureComfy, free, run, wfZImage } from './comfy.mjs';
import { cutout } from './cutout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = path.join(ROOT, 'mercenary/tools/.cache/sites-paint'); const PUB = path.join(ROOT, 'mercenary/public/art'); const DOC = path.join(ROOT, 'docs/mercenary/art-samples');
fs.mkdirSync(RAW, { recursive: true });
const F = 144;
const BG = { m: 'pure magenta', g: 'pure bright green' };
const STYLE = (what, bg) => `Dark gritty medieval fantasy world-map building miniature for a strategy RPG: ${what}. A single small building model seen from a three-quarter view from above, compact, crisp clean silhouette, semi-realistic detailed painterly rendering, weathered stone and old timber, muted desaturated earthy colours, soft overcast light. Plain flat solid ${BG[bg]} background, the single object centered with empty margin around, no ground plane, no cast shadow, no text, no frame`;
/** [키, 설명, 칸 안 크기(px), 배경] */
const SITES = [
  ['castleL', 'a grand walled royal castle city with weathered grey stone walls, many dark slate-roofed towers and a big keep', 140],
  ['castleM', 'a grey stone castle with four round towers with dark slate cone roofs and a gatehouse', 128],
  ['castleS', 'a small grey stone keep with two towers with dark red tile roofs and a wooden gate', 116],
  ['gate', 'a fortified stone mountain gate: a thick wall with an arched gateway and two squat guard towers', 112],
  ['port', 'a small harbor: a wooden dock with a crane, a warehouse and a moored sailing ship', 116],
  ['mine', 'a mine entrance in a rocky mound with wooden support beams, a minecart on rails and a pile of ore', 108],
  ['shrine', 'an old pale stone shrine with a tarnished bronze dome and small columns', 108],
  ['trade', 'a trading post: a weathered brown canvas market tent with crates, barrels and a wagon', 108],
  ['rift', 'a cluster of tall jagged glowing violet crystal spires rising from a small mound of cracked black rock', 108, 'g'],
];
const args = process.argv.slice(2); const seed = Number(process.env.SEED ?? 7);
const todo = SITES.filter(([k]) => args.length ? args.includes(k) : !fs.existsSync(path.join(RAW, k + '.png')));
if (todo.length) await ensureComfy();
for (const [k, what, , bg = 'm'] of todo) {
  const t0 = Date.now();
  const buf = await run(wfZImage({ prompt: STYLE(what, bg), lora: null, seed: seed + k.length, width: 768, height: 768, steps: 8 }));
  fs.writeFileSync(path.join(RAW, k + '.png'), buf); console.log('ok', k, Math.round((Date.now() - t0) / 100) / 10 + 's');
}
if (todo.length) await free();
const comp = [];
for (let i = 0; i < SITES.length; i++) {
  const [k, , size, bg = 'm'] = SITES[i]; const src = path.join(RAW, k + '.png'); if (!fs.existsSync(src)) { console.log('없음', k); continue; }
  const cut = await cutout(src, bg); const s = Math.min(size / cut.w, size / cut.h);
  const nw = Math.max(1, Math.round(cut.w * s)), nh = Math.max(1, Math.round(cut.h * s));
  comp.push({ input: await sharp(cut.px, { raw: { width: cut.w, height: cut.h, channels: 4 } }).resize(nw, nh).png().toBuffer(), left: i * F + Math.round((F - nw) / 2), top: F - 2 - nh });
}
await sharp({ create: { width: SITES.length * F, height: F, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comp).webp({ quality: 92, alphaQuality: 95 }).toFile(path.join(PUB, 'sites.webp'));
await sharp({ create: { width: SITES.length * F, height: F, channels: 3, background: '#8a9a5a' } }).composite([{ input: await sharp(path.join(PUB, 'sites.webp')).png().toBuffer(), left: 0, top: 0 }]).jpeg({ quality: 88 }).toFile(path.join(DOC, 'sites-paint.jpg'));
console.log(comp.length + '종', path.join(PUB, 'sites.webp'));
