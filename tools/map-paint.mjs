/**
 * 게임 지도 그림: 손그림 대륙 지도(tools/assets/map-far.jpg, 1280×880)를 2배(2560×1760)로 키우고 윤곽을 살짝 세운다.
 *   node mercenary/tools/map-paint.mjs   → public/art/map-paint.jpg
 * 로컬 AI 로 «조금만 다시 그리기»(Z-Image img2img, 1024 조각)도 해 봤지만(2026-11-10): 세게(0.3) 하면 없던 길·점선·호수가 생겨
 * 게임 지형과 어긋나고, 약하게(0.16) 하면 오히려 뿌옇다. 그래서 그림은 그대로 두고 늘리기 + 선명하게만 한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(ROOT, 'mercenary/tools/assets/map-far.jpg'); const OUT = path.join(ROOT, 'mercenary/public/art/map-paint.jpg');
await sharp(SRC).resize(2560, 1760, { kernel: 'lanczos3' }).sharpen({ sigma: 1.4, m1: 1.0, m2: 2.5 }).jpeg({ quality: 84, mozjpeg: true }).toFile(OUT);
console.log(OUT, Math.round(fs.statSync(OUT).size / 1024) + 'KB');
