/**
 * 3D 전장에 쓰는 그림과, 어두운 그림체로 맞춘 나머지 그림을 로컬 ComfyUI(Z-Image-Turbo, LoRA 없음)로 뽑는다.
 *   node mercenary/tools/b3d-paint.mjs ground   [키…]  바닥 그림 8종 → public/art/b3d/g_<키>.jpg (768², 거울 반복으로 깐다)
 *   node mercenary/tools/b3d-paint.mjs backdrop [키…]  먼 풍경 12종 → public/art/b3d/bd_<키>.jpg (1792×576, 전장 뒤를 두른 벽에 붙인다)
 *   node mercenary/tools/b3d-paint.mjs result   [키…]  전투 결과 그림 3장 → public/art/scenes/res_<키>.jpg
 *   node mercenary/tools/b3d-paint.mjs portrait [키…]  새 초상 → public/art/portraits/<키>.png (256×320)
 *   node mercenary/tools/b3d-paint.mjs all             전부(없는 것만)
 * 원본은 tools/.cache/b3d/. SEED=9 로 씨앗 바꾸기. 끝에 --free 를 붙이면 그래픽 메모리를 비운다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ensureComfy, free, run, wfZImage } from './comfy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = path.join(ROOT, 'mercenary/tools/.cache/b3d'); const PUB = path.join(ROOT, 'mercenary/public/art');
for (const d of [RAW, path.join(PUB, 'b3d')]) fs.mkdirSync(d, { recursive: true });
const seed = Number(process.env.SEED ?? 7); const hash = (s) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0);

const GROUND = {
  grass: 'short trampled dry meadow grass with small patches of bare dark earth',
  dirt: 'dry trampled bare brown earth with scattered bits of straw, small pebbles and faint footprints, no lines, no furrows, no rows',
  forest: 'dark forest floor covered with fallen brown leaves, moss, twigs and small roots',
  rock: 'grey gravel and scree with small stones and sparse tufts of dry grass',
  mud: 'wet dark swamp mud with shallow puddles, moss and bits of dead reeds',
  sand: 'pale windblown sand with fine ripples and a few small pebbles',
  snow: 'trampled snow with footprints and a few patches of frozen dark earth',
  rift: 'cracked black volcanic obsidian ground with thin faint purple glowing veins',
};
const G_STYLE = (what) => `Top-down orthographic photograph texture of ${what}, viewed straight down from directly above, perfectly flat even diffuse lighting, no cast shadows, no objects, no horizon, no perspective, a uniform seamless tileable ground surface filling the whole frame edge to edge, muted natural colors, sharp fine detail`;

const BACKDROP = {
  plain: 'a vast windswept grassland with a few lone trees and distant low hills',
  farm: 'harvested wheat fields with haystacks, a distant burned farmstead with thin smoke and a windmill silhouette, low evening sun behind clouds',
  forest: 'the edge of a dark ancient forest, tall gnarled trees and thick undergrowth, dim shafts of light between the trunks',
  hills: 'rolling barren hills with rocky outcrops and a ruined watchtower far away',
  mountain: 'jagged snow-capped mountains and a narrow rocky pass, cold grey light',
  swamp: 'a foggy swamp with dead trees, reeds and still black water',
  shore: 'a grey sea shore with breaking waves, a rocky headland and distant sailing ships under a stormy sky',
  river: 'a wide slow river with a stone bridge, willows on the banks and distant fields',
  desert: 'endless sand dunes and distant mesas under a hazy amber sky at dusk',
  snow: 'a snow-covered valley with a dark pine forest and distant white peaks, light snowfall',
  rift: 'a blighted wasteland with huge violet crystal spires and a glowing purple tear in the dark sky',
  siege: 'the high stone walls, gatehouse and towers of a besieged castle with tattered banners, smoke rising behind the walls',
};
const B_STYLE = (what) => `Very wide panoramic matte painting, dark gritty medieval fantasy landscape: ${what}. Seen from ground level looking at the far horizon, the horizon line in the lower third of the picture, the lowest part of the picture is flat empty ground fading into pale mist, heavy overcast moody sky filling the upper half, muted desaturated colors, atmospheric haze, semi-realistic painterly detail, no people, no animals, no text, no frame`;

const S_STYLE = (scene) => `Semi-realistic digital oil painting, dark gritty medieval fantasy story illustration, vertical composition: ${scene}. Detailed painterly brushwork, realistic proportions and faces, dramatic low-key lighting with deep shadows, muted desaturated earthy colours, moody atmosphere, high detail, no text, no frame, no border`;
const RESULT = {
  win: 'a battered mercenary company standing victorious on a misty battlefield at dawn, a tattered blue banner raised high on a spear, weary soldiers in dark armor, broken weapons and shields on the ground',
  lose: 'a lost battlefield at dusk in the rain, a broken blue banner and fallen shields in the mud, crows circling, a lone wounded soldier in dark armor kneeling with his head down',
  retreat: 'weary mercenaries in dark armor retreating along a muddy road at dusk, two of them carrying a wounded comrade, looking back over their shoulders, smoke on the horizon',
};

const P_STYLE = (who) => `Semi-realistic digital painting, fantasy RPG character portrait, waist-up, of ${who}. Dark medieval interior background lit by warm candlelight, detailed painterly brushwork, realistic face looking at the viewer, muted earthy colors, moody low-key lighting, no text, no frame`;
const PORTRAIT = {
  recruiter: 'a grizzled one-eyed mercenary recruiting sergeant with a black eyepatch and grey stubble, a worn leather jerkin with a small brass company badge, standing behind a table with a contract ledger and a quill, a rack of spears behind him',
  trader: 'a shrewd middle-aged merchant woman with a dark headscarf and gold earrings, a fur-trimmed dark green coat, weighing coins on small brass scales at a trading post counter, sacks and crates behind her',
};

const JOBS = {
  ground: { list: GROUND, w: 1024, h: 1024, style: G_STYLE, out: async (k, src) => { await sharp(src).resize(768, 768).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(PUB, 'b3d', 'g_' + k + '.jpg')); } },
  backdrop: { list: BACKDROP, w: 1792, h: 576, style: B_STYLE, out: async (k, src) => { await sharp(src).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(PUB, 'b3d', 'bd_' + k + '.jpg')); } },
  result: { list: RESULT, w: 768, h: 1024, style: S_STYLE, out: async (k, src) => { await sharp(src).resize(372, 498, { fit: 'cover' }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(PUB, 'scenes', 'res_' + k + '.jpg')); } },
  portrait: { list: PORTRAIT, w: 768, h: 960, style: P_STYLE, out: async (k, src) => { await sharp(src).resize(256, 320, { fit: 'cover' }).png({ palette: true, quality: 90 }).toFile(path.join(PUB, 'portraits', k + '.png')); } },
};

const [cmd, ...rest] = process.argv.slice(2); const ids = rest.filter(x => !x.startsWith('--'));
const kinds = cmd === 'all' ? Object.keys(JOBS) : JOBS[cmd] ? [cmd] : [];
if (!kinds.length) { console.log('ground | backdrop | result | portrait | all  [키…] [--free]'); process.exit(0); }
let started = false;
for (const kind of kinds) {
  const J = JOBS[kind]; const dir = path.join(RAW, kind); fs.mkdirSync(dir, { recursive: true });
  for (const k of Object.keys(J.list)) {
    if (ids.length && !ids.includes(k)) continue;
    const raw = path.join(dir, k + '.png');
    if (ids.length || !fs.existsSync(raw)) {
      if (!started) { await ensureComfy(); started = true; }
      const t0 = Date.now();
      fs.writeFileSync(raw, await run(wfZImage({ prompt: J.style(J.list[k]), lora: null, seed: seed + hash(kind + k), width: J.w, height: J.h, steps: 8 })));
      console.log('ok', kind, k, Math.round((Date.now() - t0) / 100) / 10 + 's');
    }
    await J.out(k, raw);
  }
  // 확인용 모음
  const have = Object.keys(J.list).filter(k => fs.existsSync(path.join(dir, k + '.png'))); if (!have.length) continue;
  const cols = kind === 'backdrop' ? 2 : 4; const tw = kind === 'backdrop' ? 896 : 320, th = Math.round(tw * J.h / J.w);
  const comp = await Promise.all(have.map(async (k, i) => ({ input: await sharp(path.join(dir, k + '.png')).resize(tw, th).toBuffer(), left: (i % cols) * tw, top: Math.floor(i / cols) * th })));
  await sharp({ create: { width: cols * tw, height: Math.ceil(have.length / cols) * th, channels: 3, background: '#111' } }).composite(comp).jpeg({ quality: 84 }).toFile(path.join(RAW, kind + '-check.jpg'));
}
if (started && process.argv.includes('--free')) await free();
