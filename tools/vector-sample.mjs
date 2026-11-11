/**
 * «직접 그린 그림» 시안을 파일 하나로 묶는다(고르기용. 게임에는 안 들어간다).
 *   node mercenary/tools/vector-sample.mjs
 * 원본: docs/mercenary/art-samples/vector/sample.html — 병사·전장을 전부 코드(SVG)로 그린다. 로컬 AI 를 쓰지 않는다.
 * 비교용 그림 둘만 밖에서 가져온다: 지금 게임 화면(modern-ingame/battle2.jpg), 지금 게임의 AI 병사 8종(public/art/units.webp 에서 잘라 모음).
 * 결과: docs/mercenary/art-samples/vector-sample.html
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = path.join(ROOT, 'docs/mercenary/art-samples/vector');
// 비교용 그림 준비
const FW = 288, FH = 256; const frames = [0, 7, 6, 9, 21, 27, 25, 26]; // 카엘·중장보병·검병·석궁병·치유사·도적 두목·도적·도적 궁수
const comp = await Promise.all(frames.map(async (f, i) => ({ input: await sharp(path.join(ROOT, 'mercenary/public/art/units.webp')).extract({ left: (f % 7) * FW, top: Math.floor(f / 7) * FH, width: FW, height: FH }).png().toBuffer(), left: i * FW, top: 0 })));
await sharp({ create: { width: FW * 8, height: FH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comp).webp({ quality: 88, alphaQuality: 92 }).toFile(path.join(DIR, 'ai-units.webp'));
await sharp(path.join(ROOT, 'docs/mercenary/art-samples/modern-ingame/battle2.jpg')).jpeg({ quality: 84 }).toFile(path.join(DIR, 'now-battle.jpg'));

const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
let html = fs.readFileSync(path.join(DIR, 'sample.html'), 'utf8'); let n = 0;
html = html.replace(/\.\/([\w-]+)\.(png|jpg|webp)/g, (m, name, ext) => { const b = fs.readFileSync(path.join(DIR, name + '.' + ext)); n++; return 'data:' + MIME[ext] + ';base64,' + b.toString('base64'); });
const out = path.join(ROOT, 'docs/mercenary/art-samples/vector-sample.html');
fs.writeFileSync(out, html); console.log('그림 ' + n + '곳 →', out, Math.round(html.length / 1024) + 'KB');
