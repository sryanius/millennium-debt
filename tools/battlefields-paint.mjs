/**
 * 손그림 풍 전장 배경(지형별 12장)을 로컬 ComfyUI(Z-Image-Turbo, LoRA 없음)로 뽑는다. 도트판(tools/battlefields-ai.mjs)을 대신한다.
 * 전투 화면 전체(설계 480×270 = 1440×810)를 덮는다. 위 1/4 은 하늘·풍경, 그 아래는 병사가 서는 빈 땅(맨 아래는 대원 카드가 덮는다).
 *   node mercenary/tools/battlefields-paint.mjs            → 없는 것만
 *   node mercenary/tools/battlefields-paint.mjs plain snow → 그것만 다시(SEED=13 으로 씨앗 바꾸기)
 * 결과: public/art/battle/<지형>.jpg, 미리보기 docs/mercenary/art-samples/battlefields-paint.jpg
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ensureComfy, free, run, wfZImage } from './comfy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = path.join(ROOT, 'mercenary/tools/.cache/battle-paint'); const PUB = path.join(ROOT, 'mercenary/public/art/battle'); const DOC = path.join(ROOT, 'docs/mercenary/art-samples');
fs.mkdirSync(RAW, { recursive: true }); fs.mkdirSync(PUB, { recursive: true });
const W = 1440, H = 810;

const SCENES = {
  plain: 'a wide grassy plain; distant low hills, a few trees and small clouds only far back along the horizon, short green grass ground',
  farm: 'golden wheat fields; a wooden fence, haystacks and a red farmhouse only far back along the horizon, dry yellow earth ground',
  forest: 'a forest clearing; big dark tree trunks and foliage only in the upper part behind the clearing, mossy grass ground',
  hills: 'rolling brown-green hills with rocky outcrops only far back along the horizon, grassy ground',
  mountain: 'a mountain pass; grey cliffs and snow-capped peaks only in the upper part, bare rocky dirt ground',
  swamp: 'a misty swamp; dead trees, reeds and dark water only far back along the horizon, muddy ground with small puddles',
  shore: 'a beach; the sea with gentle waves and a few distant ships only along the horizon in the upper part, wet sand ground',
  river: 'a riverside; the river and a wooden bridge only along the horizon in the upper part, stony riverbank ground',
  desert: 'a desert; sand dunes and distant rock mesas only along the horizon, flat sand ground',
  snow: 'a snow field; frosted pine trees and icy mountains only along the horizon, flat snow ground',
  rift: 'a cursed wasteland; glowing violet crystals and a rift of light only along the horizon, cracked dark purple ground',
  siege: 'outside a medieval castle; the stone wall with a tall gate, battlements and banners standing along the horizon in the upper part, trampled dirt ground in front',
};
const STYLE = (scene) => `Hand-painted 2D game battle background for a modern fantasy tactics RPG, ${scene}. Three-quarter view from above: the horizon line sits at one quarter from the top, and the entire lower three quarters of the image is an empty, flat, open ground plane with only subtle painted texture and tiny details, nothing standing in it — all scenery stays in the upper quarter behind the horizon. Soft warm afternoon light, gentle atmospheric haze in the distance, painterly brushwork, rich natural colours, no characters, no monsters, no text, no frame`;

const args = process.argv.slice(2); const seed = Number(process.env.SEED ?? 7);
const todo = Object.keys(SCENES).filter(k => args.length ? args.includes(k) : !fs.existsSync(path.join(RAW, k + '.png')));
if (todo.length) await ensureComfy();
for (const k of todo) {
  const t0 = Date.now();
  const buf = await run(wfZImage({ prompt: STYLE(SCENES[k]), lora: null, seed: seed + k.length, width: W, height: 816, steps: 8 }));
  fs.writeFileSync(path.join(RAW, k + '.png'), buf); console.log('ok', k, Math.round((Date.now() - t0) / 100) / 10 + 's');
}
if (todo.length) await free();
const keys = Object.keys(SCENES).filter(k => fs.existsSync(path.join(RAW, k + '.png')));
for (const k of keys) await sharp(path.join(RAW, k + '.png')).extract({ left: 0, top: 3, width: W, height: H }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(PUB, k + '.jpg'));
const tw = 480, th = 270, cols = 3; const rows = Math.ceil(keys.length / cols);
const comp = await Promise.all(keys.map(async (k, i) => ({ input: await sharp(path.join(PUB, k + '.jpg')).resize(tw, th).toBuffer(), left: (i % cols) * (tw + 8), top: Math.floor(i / cols) * (th + 8) })));
await sharp({ create: { width: cols * (tw + 8), height: rows * (th + 8), channels: 3, background: '#1a1c2c' } }).composite(comp).jpeg({ quality: 85 }).toFile(path.join(DOC, 'battlefields-paint.jpg'));
console.log(keys.length + '장', path.join(DOC, 'battlefields-paint.jpg'));
