/**
 * «요즘 게임 풍» 시안 한 장짜리 HTML 을 만든다(게임에는 안 들어간다, 고르기용).
 *   node mercenary/tools/modern-mockup.mjs [지금 화면 캡처 폴더]
 * ① 시안이 쓰는 그림을 docs/mercenary/art-samples/modern/ 에 모은다(도트 병사·전장, 지도, 초상, 지금 화면 캡처)
 * ② modern/mockup.html 의 «./이름.png|jpg» 를 전부 data URI 로 바꿔 docs/mercenary/art-samples/modern-mockup.html (파일 하나) 로 낸다
 * 일러스트 병사·전장은 tools/modern-pick.mjs 가 먼저 뽑아 둔다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ART = path.join(ROOT, 'mercenary/public/art'); const DIR = path.join(ROOT, 'docs/mercenary/art-samples/modern');
const SHOTS = process.argv[2]; // 게임 화면 캡처(now-battle1.png, now-squad.png, now-map.png, map-nolabel.png = 이름표·UI 를 숨긴 지도). 없으면 이미 있는 것을 쓴다

fs.copyFileSync(path.join(ART, 'units.png'), path.join(DIR, 'px-units.png'));
fs.copyFileSync(path.join(ART, 'battle/farm.png'), path.join(DIR, 'px-farm.png'));
fs.copyFileSync(path.join(ART, 'portraits/kael.png'), path.join(DIR, 'kael-face.png'));
// 손그림 지도에서 캡처와 같은 자리(카메라 23.6,123 부터 152.9×86 칸 = 그림 94,492 부터 612×344)를 잘라 배경으로
await sharp(path.join(ART, 'map-far.jpg')).extract({ left: 94, top: 492, width: 612, height: 344 }).resize(1440, 810, { kernel: 'cubic' }).jpeg({ quality: 84 }).toFile(path.join(DIR, 'map-paint.jpg'));
if (SHOTS) {
  await sharp(path.join(SHOTS, 'now-battle1.png')).jpeg({ quality: 88 }).toFile(path.join(DIR, 'now-battle.jpg'));
  await sharp(path.join(SHOTS, 'now-squad.png')).jpeg({ quality: 88 }).toFile(path.join(DIR, 'now-squad.jpg'));
  await sharp(path.join(SHOTS, 'now-map.png')).jpeg({ quality: 88 }).toFile(path.join(DIR, 'now-map.jpg'));
  await sharp(path.join(SHOTS, 'map-nolabel.png')).jpeg({ quality: 88 }).toFile(path.join(DIR, 'map-px.jpg'));
}

const MIME = { png: 'image/png', jpg: 'image/jpeg' };
let html = fs.readFileSync(path.join(DIR, 'mockup.html'), 'utf8'); let n = 0, bytes = 0;
html = html.replace(/\.\/([\w-]+)\.(png|jpg)/g, (m, name, ext) => {
  const f = path.join(DIR, name + '.' + ext); if (!fs.existsSync(f)) throw new Error('그림이 없다: ' + f);
  const b = fs.readFileSync(f); n++; bytes += b.length; return 'data:' + MIME[ext] + ';base64,' + b.toString('base64');
});
const out = path.join(ROOT, 'docs/mercenary/art-samples/modern-mockup.html');
fs.writeFileSync(out, html);
console.log('그림 ' + n + '곳, ' + Math.round(bytes / 1024) + 'KB →', out, Math.round(html.length / 1024) + 'KB');
