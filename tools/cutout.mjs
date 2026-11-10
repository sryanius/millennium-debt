/** 로컬 AI 가 단색 배경에 그린 그림에서 배경을 빼는 공용 도구(units-paint · sites-paint) */
import sharp from 'sharp';

/**
 * 배경 빼기. 모델은 «자홍/초록 배경» 을 탁하게(그림마다 다름, 살짝 번지고 발밑 그림자도 있음) 칠한다.
 * 그래서 색 거리 대신 «배경 기운» 으로 가린다: 자홍은 빨강·파랑이 초록보다 센 정도, 초록은 초록이 빨강·파랑보다 센 정도.
 * 가장자리(반투명)는 배경색을 빼서 원래 색을 되찾는다. 돌려주는 값: 둘레를 자른 RGBA.
 */
export async function cutout(src, mode) {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const { width: w, height: h } = info;
  const at = (x, y) => { const i = (y * w + x) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  const cs = [at(6, 6), at(w - 7, 6), at(6, h - 7), at(w - 7, h - 7), at(w >> 1, 6)]; const bg = [0, 1, 2].map(c => cs.map(p => p[c]).sort((x, y) => x - y)[2]);
  const tone = mode === 'g' ? (r, g, b) => g - Math.max(r, b) : (r, g, b) => Math.min(r, b) - g;
  const P = Math.max(20, tone(bg[0], bg[1], bg[2])); const t0 = P * 0.3, t1 = P * 0.72;
  for (let i = 0; i < w * h * 4; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]; const p = tone(r, g, b);
    const a = p <= t0 ? 1 : p >= t1 ? 0 : 1 - (p - t0) / (t1 - t0);
    if (a > 0 && a < 1) { for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.round((data[i + c] - (1 - a) * bg[c]) / a))); }
    else if (a === 1 && p > 4) { const k = Math.min(1, p / t0) * 0.4 * p; if (mode === 'g') data[i + 1] = Math.round(g - k); else { data[i] = Math.round(r - k); data[i + 2] = Math.round(b - k); } } // 몸에 비친 배경빛 살짝 빼기
    data[i + 3] = Math.round(a * 255);
  }
  // 외톨이 점(배경 얼룩) 지우기
  const al = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) al[i] = data[i * 4 + 3] > 128 ? 1 : 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!al[i]) continue; let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += al[i + dy * w + dx]; if (n <= 3) data[i * 4 + 3] = 0; }
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1; const px = Buffer.alloc(cw * ch * 4);
  for (let y = 0; y < ch; y++) data.copy(px, y * cw * 4, ((y + y0) * w + x0) * 4, ((y + y0) * w + x1 + 1) * 4);
  return { px, w: cw, h: ch };
}
