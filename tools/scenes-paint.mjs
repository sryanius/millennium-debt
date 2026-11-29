/**
 * 큰 사건·엔딩의 삽화(세로 3:4)와 앱 아이콘을 손그림 풍으로 뽑는다(로컬 ComfyUI, Z-Image-Turbo, LoRA 없음).
 *   node mercenary/tools/scenes-paint.mjs              → 없는 것만
 *   node mercenary/tools/scenes-paint.mjs ev4 icon     → 그것만 다시(SEED=13 으로 씨앗 바꾸기)
 * 결과: public/art/scenes/<키>.jpg (372×498 = 설계 124×166 의 3배) — 키는 사건 id 앞머리(ev2 …)·엔딩 이름(end_battle …)
 *       public/icons/icon-192.png · icon-512.png, android/res/mipmap-xxxhdpi/ic_launcher.png
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ensureComfy, free, run, wfZImage } from './comfy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = path.join(ROOT, 'mercenary/tools/.cache/scenes-paint'); const PUB = path.join(ROOT, 'mercenary/public/art/scenes'); const DOC = path.join(ROOT, 'docs/mercenary/art-samples');
fs.mkdirSync(RAW, { recursive: true }); fs.mkdirSync(PUB, { recursive: true });
const STYLE = (scene) => `Semi-realistic digital oil painting, dark gritty medieval fantasy story illustration, vertical composition: ${scene}. Detailed painterly brushwork, realistic proportions and faces, dramatic low-key lighting with deep shadows, muted desaturated earthy colours, moody atmosphere, high detail, no text, no frame, no border`;
const SCENES = {
  // 지역이 열리는 사건
  dwarf_gate: 'a colossal iron gate carved into a snowy mountain, a stern armored dwarf gatekeeper with a long beard standing guard with a halberd, braziers burning',
  elf_border: 'a misty ancient forest gate made of living trees, a tall elf guard captain in green and silver armor blocking the path, shafts of light through the fog',
  islands_ferry: 'a weathered sea captain on a wooden pier beside a moored sailing ship, tropical islands on the horizon, seagulls, sunset sea',
  // 큰 사건 10
  ev2: 'a bard woman with long black curly hair and a red headband in a dark crimson dress holding a lute, travelling on a road beside a small escort of mercenaries, rolling vineyards behind',
  ev3: 'a half-buried ancient stone gate with carved seals in a cracked wasteland, diggers with torches, eerie violet glow from inside',
  ev4: 'a dark cellar under an ivory tower, a huge stone golem with glowing blue runes sitting dormant in chains, an old wizard in blue robes holding a lantern',
  ev5: 'a white hillside convent shrine with a golden dome, nuns in white habits hanging laundry on lines in a quiet courtyard under a pale overcast sky',
  ev6: 'an elven archery tournament in a sunlit forest glade, archers in green drawing longbows at round targets, banners and a watching crowd',
  ev7: 'a highland clan feast at night around a great bonfire, a fur-cloaked clan envoy raising a drinking horn, tents and banners, snowy peaks behind',
  ev8: 'an underground stone vault, a woman scholar with glasses carefully holding a glowing brass and crystal magical device, old machinery around',
  ev9: 'a moonlit palace corridor, a hooded lady-in-waiting secretly handing a sealed letter with a red wax seal to a young knight in a blue cloak',
  ev10: 'a dark castle cellar lit by a single lantern, a young knight in a blue cloak kneeling before an old rusty iron chest, dust and cobwebs',
  blackspear: 'a grim mercenary captain in black armor with a black cape standing on a hill before his company of black spearmen with black banners, stormy sky',
  // 엔딩(가장 많이 번 길) + 나쁜 결말
  end_battle: 'a victorious mercenary company raising a blue banner on a battlefield at sunset, a young knight captain at the front with sword held high',
  end_trade: 'a rich merchant caravan of loaded wagons arriving at a bustling harbor city gate, a small halfling woman merchant with curly auburn hair in a mustard yellow vest holding a ledger in front',
  end_show: 'a grand night concert on a city square stage lit by hundreds of lanterns, a bard woman with long black curly hair in a dark crimson dress playing a lute before a cheering crowd',
  end_build: 'a newly built great stone city wall and towers with wooden scaffolding, a red-bearded dwarf engineer with goggles on his cap and a hammer, workers cheering',
  end_civil: 'townspeople in a small town square gratefully greeting a band of travelling mercenaries delivering crates and letters, warm morning light',
  end_bankrupt: 'an abandoned mercenary camp in the rain at dusk, a torn blue banner lying in the mud, a lone young knight walking away with head down',
};
const args = process.argv.slice(2); const seed = Number(process.env.SEED ?? 7);
const keys = [...Object.keys(SCENES), 'icon'];
const todo = keys.filter(k => args.length ? args.includes(k) : !fs.existsSync(path.join(RAW, k + '.png')));
if (todo.length) await ensureComfy();
for (const k of todo) {
  const t0 = Date.now();
  const wf = k === 'icon'
    ? wfZImage({ prompt: 'Mobile game app icon, hand-painted: a steel knight helmet with a blue plume in front of two crossed swords, with one large plain gold coin stamped with a small crown below it. Full-bleed square image: a flat deep crimson background fills the whole image edge to edge, no rounded corners, no border, no frame. Bold simple shapes, centered, painterly soft cel shading, no text, no letters, no symbols', lora: null, seed: seed + 4, width: 1024, height: 1024, steps: 8 })
    : wfZImage({ prompt: STYLE(SCENES[k]), lora: null, seed: seed + k.length, width: 768, height: 1024, steps: 8 });
  fs.writeFileSync(path.join(RAW, k + '.png'), await run(wf)); console.log('ok', k, Math.round((Date.now() - t0) / 100) / 10 + 's');
}
if (todo.length) await free();
const have = Object.keys(SCENES).filter(k => fs.existsSync(path.join(RAW, k + '.png')));
for (const k of have) await sharp(path.join(RAW, k + '.png')).resize(372, 498, { fit: 'cover' }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(PUB, k + '.jpg'));
// 미리보기판
const cols = 7; const comp = await Promise.all(have.map(async (k, i) => ({ input: await sharp(path.join(PUB, k + '.jpg')).resize(186, 249).toBuffer(), left: (i % cols) * 190 + 2, top: Math.floor(i / cols) * 253 + 2 })));
if (have.length) await sharp({ create: { width: cols * 190 + 2, height: Math.ceil(have.length / cols) * 253 + 2, channels: 3, background: '#1a1410' } }).composite(comp).jpeg({ quality: 85 }).toFile(path.join(DOC, 'scenes-paint.jpg'));
// 앱 아이콘: 가운데를 조금 잘라 꽉 차게
const ic = path.join(RAW, 'icon.png');
if (fs.existsSync(ic)) {
  const base = sharp(ic).extract({ left: 32, top: 32, width: 960, height: 960 });
  await base.clone().resize(512, 512).png().toFile(path.join(ROOT, 'mercenary/public/icons/icon-512.png'));
  await base.clone().resize(192, 192).png().toFile(path.join(ROOT, 'mercenary/public/icons/icon-192.png'));
  // 웹 아이콘은 꽉 찬 네모 그대로(마스크 가능), 안드로이드 앱 아이콘은 모서리를 둥글게 깎는다
  const mask = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="192" height="192" rx="40" ry="40"/></svg>');
  await sharp(await base.clone().resize(192, 192).png().toBuffer()).composite([{ input: mask, blend: 'dest-in' }]).png().toFile(path.join(ROOT, 'mercenary/android/res/mipmap-xxxhdpi/ic_launcher.png'));
}
console.log(have.length + '장', PUB);
