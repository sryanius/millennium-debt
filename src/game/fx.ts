import Phaser from 'phaser';
import { K } from './theme';

/**
 * 싸움 효과용 그림(코드로 그린 텍스처)과 작은 도우미.
 * 텍스처는 캔버스 픽셀 1:1 로 보이게 설계 크기의 K 배로 그린다 → 놓을 때 1/K 배(FX_S).
 */
export const FX_S = 1 / K;
const GLYPHS = '0123456789+';
/** 숫자 한 칸(설계 px) */
const NUM_W = 12, NUM_H = 22, NUM_PX = 16;
export type NumStyle = 'w' | 'g' | 'h';
const NUM_COL: Record<NumStyle, [string, string]> = { w: ['#ffffff', '#5a1410'], g: ['#ffe07a', '#7a2a08'], h: ['#d8ffc0', '#1f5a16'] };
const adv: Record<string, number> = {};

function canvasTex(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): Phaser.Textures.CanvasTexture | null {
  if (scene.textures.exists(key)) return null;
  const t = scene.textures.createCanvas(key, Math.round(w * K), Math.round(h * K))!; const ctx = t.getContext();
  ctx.scale(K, K); draw(ctx); t.refresh(); return t;
}

export function makeFx(scene: Phaser.Scene): void {
  // 베는 빛: 초승달
  canvasTex(scene, 'fx_slash', 48, 48, ctx => {
    ctx.shadowColor = 'rgba(255,214,120,0.95)'; ctx.shadowBlur = 5 * K;
    ctx.beginPath(); ctx.moveTo(5, 40); ctx.quadraticCurveTo(22, -4, 45, 13); ctx.quadraticCurveTo(22, 7, 5, 40); ctx.closePath();
    ctx.fillStyle = '#fffdf2'; ctx.fill();
  });
  // 불티·먼지·빛 알갱이
  canvasTex(scene, 'fx_dot', 8, 8, ctx => { const g = ctx.createRadialGradient(4, 4, 0, 4, 4, 4); g.addColorStop(0, 'rgba(255,250,225,1)'); g.addColorStop(0.45, 'rgba(255,214,120,0.85)'); g.addColorStop(1, 'rgba(255,190,80,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 8, 8); });
  canvasTex(scene, 'fx_puff', 16, 16, ctx => { const g = ctx.createRadialGradient(8, 8, 0, 8, 8, 8); g.addColorStop(0, 'rgba(236,220,180,0.85)'); g.addColorStop(0.6, 'rgba(226,204,150,0.45)'); g.addColorStop(1, 'rgba(226,204,150,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 16); });
  canvasTex(scene, 'fx_orb', 12, 12, ctx => { const g = ctx.createRadialGradient(6, 6, 0, 6, 6, 6); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(205,150,255,0.95)'); g.addColorStop(1, 'rgba(140,80,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 12, 12); });
  canvasTex(scene, 'fx_heal', 8, 8, ctx => { ctx.shadowColor = 'rgba(70,200,50,0.9)'; ctx.shadowBlur = 2 * K; ctx.fillStyle = '#d6ffbc'; ctx.fillRect(3.1, 1.2, 1.8, 5.6); ctx.fillRect(1.2, 3.1, 5.6, 1.8); });
  // 화살: 꼬리가 흐려지는 궤적 + 살대 + 촉(오른쪽이 앞)
  canvasTex(scene, 'fx_arrow', 30, 5, ctx => {
    const g = ctx.createLinearGradient(0, 0, 30, 0); g.addColorStop(0, 'rgba(255,250,220,0)'); g.addColorStop(0.62, 'rgba(255,250,220,0.5)'); g.addColorStop(0.63, 'rgba(120,84,48,1)'); g.addColorStop(1, 'rgba(120,84,48,1)');
    ctx.fillStyle = g; ctx.fillRect(0, 2, 27, 1); ctx.fillStyle = '#eeeeee'; ctx.beginPath(); ctx.moveTo(30, 2.5); ctx.lineTo(26, 0.8); ctx.lineTo(26, 4.2); ctx.closePath(); ctx.fill();
  });
  // 발밑 그림자(부드러운 타원)
  canvasTex(scene, 'fx_shadow', 32, 10, ctx => { ctx.save(); ctx.translate(16, 5); ctx.scale(1, 5 / 16); const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 16); g.addColorStop(0, 'rgba(20,10,0,0.62)'); g.addColorStop(0.6, 'rgba(20,10,0,0.36)'); g.addColorStop(1, 'rgba(20,10,0,0)'); ctx.fillStyle = g; ctx.fillRect(-16, -16, 32, 32); ctx.restore(); });
  // 부대장 발밑 금테
  canvasTex(scene, 'fx_ring', 34, 12, ctx => { ctx.save(); ctx.translate(17, 6); ctx.scale(1, 4.2 / 14); ctx.shadowColor = 'rgba(227,179,65,0.9)'; ctx.shadowBlur = 3 * K; ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.lineWidth = 2.2; ctx.strokeStyle = '#f0c75e'; ctx.stroke(); ctx.restore(); });
  // 가장자리 어둡게 · 햇살(화면 전체에 늘려 쓴다 — 작게 그려도 흐림이라 티가 안 난다)
  if (!scene.textures.exists('fx_vig')) {
    const t = scene.textures.createCanvas('fx_vig', 240, 135)!; const ctx = t.getContext();
    ctx.save(); ctx.translate(120, 70); ctx.scale(1, 0.62); const g = ctx.createRadialGradient(0, 0, 70, 0, 0, 150); g.addColorStop(0, 'rgba(24,10,0,0)'); g.addColorStop(1, 'rgba(24,10,0,0.62)'); ctx.fillStyle = g; ctx.fillRect(-200, -200, 400, 400); ctx.restore(); t.refresh();
  }
  if (!scene.textures.exists('fx_rays')) {
    const t = scene.textures.createCanvas('fx_rays', 240, 135)!; const ctx = t.getContext();
    const g = ctx.createLinearGradient(0, 0, 215, 115); const a = (p: number, v: number) => g.addColorStop(p, `rgba(255,240,190,${v})`);
    a(0, 0); a(0.14, 0); a(0.22, 0.2); a(0.31, 0); a(0.38, 0); a(0.46, 0.13); a(0.56, 0); a(0.66, 0); a(0.72, 0.09); a(0.8, 0); a(1, 0);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 240, 135); t.refresh();
  }
  // 피해 숫자: 글자 그림을 매번 굽지 않게 숫자를 미리 구워 둔다(흰색·금색·초록)
  if (!scene.textures.exists('fx_num')) {
    const styles = Object.keys(NUM_COL) as NumStyle[];
    const t = scene.textures.createCanvas('fx_num', GLYPHS.length * NUM_W * K, styles.length * NUM_H * K)!; const ctx = t.getContext();
    ctx.scale(K, K); ctx.font = `800 ${NUM_PX}px Pretendard, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    styles.forEach((s, row) => {
      for (let i = 0; i < GLYPHS.length; i++) {
        const ch = GLYPHS[i]; const cx = i * NUM_W + NUM_W / 2, cy = row * NUM_H + NUM_H / 2 + 0.5;
        ctx.lineWidth = 3.6; ctx.strokeStyle = NUM_COL[s][1]; ctx.strokeText(ch, cx, cy); ctx.fillStyle = NUM_COL[s][0]; ctx.fillText(ch, cx, cy);
        adv[ch] = Math.max(6, ctx.measureText(ch).width * 0.94);
        t.add(s + ch, 0, i * NUM_W * K, row * NUM_H * K, NUM_W * K, NUM_H * K);
      }
    });
    t.refresh();
  }
}

/** 숫자(예: '12', '+8')를 미리 구운 글자 그림으로 늘어놓은 묶음. 가운데 정렬 */
export function numberSprite(scene: Phaser.Scene, text: string, style: NumStyle): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0); let w = 0; for (const ch of text) w += adv[ch] ?? 8;
  let x = -w / 2;
  for (const ch of text) { const a = adv[ch] ?? 8; if (GLYPHS.includes(ch)) c.add(scene.add.image(x + a / 2, 0, 'fx_num', style + ch).setScale(FX_S)); x += a; }
  return c;
}
