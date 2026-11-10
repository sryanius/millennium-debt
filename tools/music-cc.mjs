/**
 * 게임 음악 3곡: Kevin MacLeod (incompetech.com) 의 곡을 받아 128k MP3 로 다시 담는다(용량 16MB → 7MB).
 * 사용 조건: Creative Commons BY 4.0 — 출처 표시 필수(게임 시스템 창 · README 에 적었다). 2026-11-10 사용자가 후보 9곡 중 고름.
 *   node mercenary/tools/music-cc.mjs   → public/music/{field,battle,ending}.mp3
 * ffmpeg 가 없어서 로컬 ComfyUI 의 «소리 읽기 → MP3 로 저장» 기능으로 다시 담는다(모델은 안 쓴다).
 * 로컬 AI 로 만들던 것(tools/music-ai.mjs, ACE-Step)은 품질이 모자라 쓰지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureComfy, putInput, runAudio } from './comfy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = path.join(ROOT, 'mercenary/tools/.cache/music-cc'); const OUT = path.join(ROOT, 'mercenary/public/music');
fs.mkdirSync(RAW, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
/** 쓰임 → 곡 제목(incompetech 의 파일 이름) */
export const TRACKS = { field: 'Suonatore di Liuto', battle: 'Prelude and Action', ending: 'Skye Cuillin' };

await ensureComfy();
for (const [name, title] of Object.entries(TRACKS)) {
  const src = path.join(RAW, name + '.mp3');
  if (!fs.existsSync(src)) {
    const r = await fetch('https://incompetech.com/music/royalty-free/mp3-royaltyfree/' + encodeURIComponent(title) + '.mp3', { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error(title + ' 받기 실패 ' + r.status);
    fs.writeFileSync(src, Buffer.from(await r.arrayBuffer()));
  }
  putInput('mercenary_music_' + name + '.mp3', fs.readFileSync(src));
  const buf = await runAudio({
    1: { class_type: 'LoadAudio', inputs: { audio: 'mercenary_music_' + name + '.mp3' } },
    2: { class_type: 'SaveAudioMP3', inputs: { audio: ['1', 0], filename_prefix: 'mercenary/music_cc', quality: '128k' } },
  });
  fs.writeFileSync(path.join(OUT, name + '.mp3'), buf);
  console.log(name, '«' + title + '»', Math.round(fs.statSync(src).size / 1024) + 'KB →', Math.round(buf.length / 1024) + 'KB');
}
