/**
 * [지금은 안 쓴다 — 2026-11-10 사용자: «로컬 AI 로는 성능이 안 나온다» → Kevin MacLeod 곡(tools/music-cc.mjs)으로 바꿈. 기록으로 남긴다]
 * 게임 음악 3곡(지도·전투·엔딩)을 로컬 ComfyUI 의 ACE-Step 1.5 로 만든다(연주곡, MP3).
 *   node mercenary/tools/music-ai.mjs            → 없는 것만
 *   node mercenary/tools/music-ai.mjs battle     → 그것만 다시(SEED=13 으로 씨앗 바꾸기)
 * 결과: tools/.cache/music-ai/<이름>.mp3 (128k) — 게임 폴더는 건드리지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureComfy, free, runAudio, wfAceStep } from './comfy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'mercenary/tools/.cache/music-ai'); fs.mkdirSync(OUT, { recursive: true });
const SONGS = {
  field: { tags: 'medieval fantasy adventure travelling theme, acoustic lute, wooden flute, light hand drums, warm strings, hopeful, calm, folk, cinematic game soundtrack, instrumental', seconds: 90, bpm: 96, keyscale: 'G major' },
  battle: { tags: 'epic fantasy battle music, driving war drums, fast string ostinato, brass fanfare, tense, heroic, orchestral, cinematic game soundtrack, instrumental', seconds: 64, bpm: 140, keyscale: 'D minor' },
  ending: { tags: 'triumphant warm fantasy ending theme, full orchestra, soaring strings, gentle harp, soft choir pads, emotional, hopeful, cinematic game soundtrack, instrumental', seconds: 75, bpm: 80, keyscale: 'C major' },
};
const args = process.argv.slice(2); const seed = Number(process.env.SEED ?? 7);
const todo = Object.keys(SONGS).filter(k => args.length ? args.includes(k) : !fs.existsSync(path.join(OUT, k + '.mp3')));
if (todo.length) await ensureComfy();
for (const k of todo) {
  const t0 = Date.now(); const buf = await runAudio(wfAceStep({ ...SONGS[k], seed: seed + k.length }));
  fs.writeFileSync(path.join(OUT, k + '.mp3'), buf); console.log('ok', k, Math.round(buf.length / 1024) + 'KB', Math.round((Date.now() - t0) / 100) / 10 + 's');
}
if (todo.length) await free();
