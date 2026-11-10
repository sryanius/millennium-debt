/**
 * 상품 23종·장비 21종의 작은 그림(아이콘)을 손그림 풍으로 뽑아 한 장으로 묶는다(로컬 ComfyUI, Z-Image-Turbo, LoRA 없음).
 *   node mercenary/tools/items-paint.mjs            → 없는 것만 뽑고 묶기
 *   node mercenary/tools/items-paint.mjs wine w3    → 그것만 다시(SEED=13 으로 씨앗 바꾸기)
 * 결과: public/art/items.webp (칸 96×96, 8칸씩), public/art/items.json ({ id: 칸 번호 }) — id 는 core/goods.ts · core/equipment.ts 의 id
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ensureComfy, free, run, wfZImage } from './comfy.mjs';
import { cutout } from './cutout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = path.join(ROOT, 'mercenary/tools/.cache/items-paint'); const PUB = path.join(ROOT, 'mercenary/public/art'); const DOC = path.join(ROOT, 'docs/mercenary/art-samples');
fs.mkdirSync(RAW, { recursive: true });
const F = 96, COLS = 8;
const STYLE = (what) => `Hand-painted 2D game item icon for a modern fantasy RPG: ${what}. A single object seen from a three-quarter view, chunky clean silhouette, painterly rendering with soft cel shading, warm light, rich colours. Plain flat solid pure magenta background, the single object centered with empty margin around, no ground, no cast shadow, no text, no frame`;
const ITEMS = [
  // 상품(core/goods.ts)
  ['wine', 'a green glass wine bottle with a cork next to a small wooden cask'], ['wheat', 'a tied sheaf of golden wheat'], ['limestone', 'a neat stack of cut pale limestone blocks'],
  ['grain', 'an open burlap sack full of grain'], ['books', 'a stack of three leather-bound books'], ['craft', 'an ornate golden imperial vase with red enamel'],
  ['iron', 'a stack of dark iron ingots'], ['mithril', 'a stack of shining silvery-blue metal ingots'], ['powder', 'a small wooden gunpowder keg with a rope fuse'],
  ['timber', 'a bundle of cut timber logs tied with rope'], ['herbs', 'a bundle of green medicinal herbs tied with string'], ['mana', 'a glowing blue magic crystal on a small stone base'],
  ['salt', 'a small open sack of white salt with a wooden scoop'], ['spice', 'three small bowls of red, orange and yellow spices'], ['horse', 'the head of a brown horse with a leather bridle'],
  ['glass', 'a clear blue glass goblet and a glass bottle'], ['wool', 'a fluffy bale of white wool tied with cord'], ['silver', 'a stack of shiny silver bars'],
  ['pearl', 'an open oyster shell holding a white pearl'], ['sulfur', 'a pile of bright yellow sulfur crystals'], ['fur', 'a rolled brown fur pelt'],
  ['fish', 'two fresh silver fish hanging on a string'], ['paper', 'a stack of cream paper sheets tied with a ribbon and a rolled scroll'],
  // 장비(core/equipment.ts)
  ['w1', 'a plain iron sword'], ['w2', 'a fine steel sword with a blue leather grip'], ['w3', 'a sword with glowing blue runes on the blade'], ['w4', 'an elegant silvery-blue elven-forged sword'],
  ['r1', 'a simple wooden hunting bow'], ['r2', 'a composite recurve bow with horn tips'], ['r3', 'a tall elven longbow with leaf ornaments'], ['r4', 'a crossbow with a glowing blue crystal mounted on it'],
  ['a1', 'a brown leather armor cuirass'], ['a2', 'a chainmail shirt'], ['a3', 'a polished steel plate cuirass'],
  ['p1', 'a small clay jar of green herbal juice'], ['p2', 'a round glass bottle of red healing potion'], ['p3', 'a large ornate bottle of bright red healing potion with gold trim'], ['p4', 'an ornate crystal bottle of glowing golden elixir'],
  ['t1', 'a thick ledger book with brass corners and a quill'], ['t2', 'a brass balance scale'], ['m1', 'a wooden lute'], ['m2', 'a folded red and gold dancer dress with small bells'],
  ['b1', 'a heavy mason hammer'], ['b2', 'an iron pickaxe with a wooden handle'],
];
const args = process.argv.slice(2); const seed = Number(process.env.SEED ?? 7);
const todo = ITEMS.filter(([k]) => args.length ? args.includes(k) : !fs.existsSync(path.join(RAW, k + '.png')));
if (todo.length) await ensureComfy();
for (const [k, what] of todo) {
  const t0 = Date.now();
  fs.writeFileSync(path.join(RAW, k + '.png'), await run(wfZImage({ prompt: STYLE(what), lora: null, seed: seed + k.length + k.charCodeAt(0), width: 512, height: 512, steps: 8 })));
  console.log('ok', k, Math.round((Date.now() - t0) / 100) / 10 + 's');
}
if (todo.length) await free();
const comp = [], index = {};
for (let i = 0; i < ITEMS.length; i++) {
  const [k] = ITEMS[i]; const src = path.join(RAW, k + '.png'); if (!fs.existsSync(src)) { console.log('없음', k); continue; }
  const cut = await cutout(src, 'm'); const s = Math.min((F - 6) / cut.w, (F - 6) / cut.h);
  const nw = Math.max(1, Math.round(cut.w * s)), nh = Math.max(1, Math.round(cut.h * s));
  comp.push({ input: await sharp(cut.px, { raw: { width: cut.w, height: cut.h, channels: 4 } }).resize(nw, nh).png().toBuffer(), left: (i % COLS) * F + Math.round((F - nw) / 2), top: Math.floor(i / COLS) * F + Math.round((F - nh) / 2) });
  index[k] = i;
}
const rows = Math.ceil(ITEMS.length / COLS);
await sharp({ create: { width: COLS * F, height: rows * F, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comp).webp({ quality: 90, alphaQuality: 95 }).toFile(path.join(PUB, 'items.webp'));
fs.writeFileSync(path.join(PUB, 'items.json'), JSON.stringify(index));
await sharp({ create: { width: COLS * F, height: rows * F, channels: 3, background: '#3a3125' } }).composite([{ input: await sharp(path.join(PUB, 'items.webp')).png().toBuffer(), left: 0, top: 0 }]).jpeg({ quality: 88 }).toFile(path.join(DOC, 'items-paint.jpg'));
console.log(comp.length + '종', path.join(PUB, 'items.webp'), Math.round(fs.statSync(path.join(PUB, 'items.webp')).size / 1024) + 'KB');
