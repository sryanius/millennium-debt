import Phaser from 'phaser';
import { K } from './theme';

/**
 * UI 스킨(요즘 식): 창·패널·단추를 코드로 그린 텍스처(9분할). 둥근 모서리 + 위아래 그러데이션 + 가는 밝은 테.
 * 캔버스 픽셀 1:1 로 보이게 설계 크기의 K 배로 그리고, 놓을 때 1/K 로 줄인다(nine). 그림 파일이 없어도 되고, 색만 바꿔 단추 변형을 만든다.
 */
type RGB = [number, number, number];
const hex = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const css = ([r, g, b]: RGB, a = 1) => `rgba(${r},${g},${b},${a})`;
const mix = (a: RGB, b: RGB, t: number): RGB => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
const INK: RGB = [14, 10, 6], WHITE: RGB = [255, 244, 222], GOLD: RGB = [227, 179, 65];

/** 설계 크기 w×h 의 캔버스 텍스처(안에서는 설계 좌표로 그린다) */
function canvasTex(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
  if (scene.textures.exists(key)) return;
  const t = scene.textures.createCanvas(key, w * K, h * K)!; const ctx = t.getContext();
  ctx.scale(K, K); draw(ctx); t.refresh();
}
/** 둥근 네모 길 */
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function grad(ctx: CanvasRenderingContext2D, y0: number, y1: number, a: string, b: string): CanvasGradient { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; }

/** 9분할 칸 크기(설계 px): 키 앞머리로 정한다 */
const EDGE: [string, number][] = [['sk_btn', 5], ['sk_win', 10], ['sk_panel', 7], ['sk_shadow', 16], ['sk_pill', 7], ['sk_card', 5]];
const edgeOf = (key: string) => (EDGE.find(([p]) => key.startsWith(p)) ?? ['', 6])[1];

/** 판(32×32): 위가 살짝 밝은 어두운 갈색 + 가는 밝은 테. gold 면 위쪽에 금빛 실선 */
function panelTex(scene: Phaser.Scene, key: string, top: RGB, bottom: RGB, alpha: number, r: number, gold: boolean): void {
  canvasTex(scene, key, 32, 32, ctx => {
    rr(ctx, 0.5, 0.5, 31, 31, r); ctx.fillStyle = grad(ctx, 0, 32, css(top, alpha), css(bottom, alpha)); ctx.fill();
    ctx.lineWidth = 2 / K; ctx.strokeStyle = css(WHITE, 0.16); ctx.stroke();
    // 안쪽 윗선: 살짝 밝게(입체감)
    ctx.save(); rr(ctx, 0.5, 0.5, 31, 31, r); ctx.clip();
    ctx.fillStyle = gold ? css(GOLD, 0.85) : css(WHITE, 0.1); ctx.fillRect(0, 0.5, 32, gold ? 0.9 : 0.6);
    ctx.restore();
  });
}
/** 그림자(48×48, 칸 16): 창 뒤에 깔리는 흐린 검정 */
function shadowTex(scene: Phaser.Scene): void {
  canvasTex(scene, 'sk_shadow', 48, 48, ctx => { ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 9 * K; ctx.shadowOffsetY = 2 * K; rr(ctx, 12, 11, 24, 24, 6); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill(); });
}
/** 단추(16×16, 칸 5): 바탕색별로 만든다. state: n 보통, h 올림, d 못 누름 */
export function buttonKey(scene: Phaser.Scene, base: number, state: 'n' | 'h' | 'd'): string {
  const key = `sk_btn_${base.toString(16)}_${state}`;
  let f = hex(base); if (state === 'h') f = mix(f, WHITE, 0.16); if (state === 'd') f = [52, 49, 46];
  canvasTex(scene, key, 16, 16, ctx => {
    // 아래 턱(눌리는 두께)
    rr(ctx, 0.5, 1.2, 15, 14.3, 4); ctx.fillStyle = css(mix(f, INK, 0.62), state === 'd' ? 0.7 : 1); ctx.fill();
    rr(ctx, 0.5, 0.5, 15, 14, 4); ctx.fillStyle = grad(ctx, 0, 15, css(mix(f, WHITE, state === 'd' ? 0.04 : 0.2), state === 'd' ? 0.85 : 1), css(mix(f, INK, 0.16), state === 'd' ? 0.85 : 1)); ctx.fill();
    ctx.lineWidth = 2 / K; ctx.strokeStyle = css(WHITE, state === 'd' ? 0.1 : 0.3); ctx.stroke();
    ctx.save(); rr(ctx, 0.5, 0.5, 15, 14, 4); ctx.clip(); ctx.fillStyle = css(WHITE, state === 'd' ? 0.04 : 0.16); ctx.fillRect(0, 0.6, 16, 0.6); ctx.restore();
  });
  return key;
}
/** 알약 모양 바탕(이름표·기록 줄): 반투명 어두운 판 */
function pillTex(scene: Phaser.Scene, key: string, fill: RGB, alpha: number, line: RGB, la: number): void {
  canvasTex(scene, key, 20, 14, ctx => { rr(ctx, 0.4, 0.4, 19.2, 13.2, 6.6); ctx.fillStyle = css(fill, alpha); ctx.fill(); ctx.lineWidth = 2 / K; ctx.strokeStyle = css(line, la); ctx.stroke(); });
}
/** 카드(목록 줄·대원 카드): 아주 옅은 밝은 판 */
function cardTex(scene: Phaser.Scene, key: string, fill: RGB, a0: number, a1: number, line: RGB, la: number): void {
  canvasTex(scene, key, 16, 16, ctx => { rr(ctx, 0.4, 0.4, 15.2, 15.2, 4); ctx.fillStyle = grad(ctx, 0, 16, css(fill, a0), css(fill, a1)); ctx.fill(); ctx.lineWidth = 2 / K; ctx.strokeStyle = css(line, la); ctx.stroke(); });
}

/** 작은 아이콘(12×12 설계): 글꼴에 없는 기호(⚙ ⚑ 🔒)를 대신한다. 크림색 + 옅은 그림자 */
function iconTex(scene: Phaser.Scene, key: string, draw: (ctx: CanvasRenderingContext2D) => void): void {
  canvasTex(scene, key, 12, 12, ctx => { ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 0.8 * K; ctx.shadowOffsetY = 0.4 * K; ctx.fillStyle = '#fbf6ea'; ctx.strokeStyle = '#fbf6ea'; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; draw(ctx); });
}
function makeIcons(scene: Phaser.Scene): void {
  iconTex(scene, 'ic_gear', ctx => {
    ctx.translate(6, 6); ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.save(); ctx.rotate(a); ctx.rect(-1.05, -5.1, 2.1, 2.4); ctx.restore(); }
    ctx.fill(); ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, Math.PI * 2); ctx.arc(0, 0, 1.5, 0, Math.PI * 2, true); ctx.fill('evenodd');
  });
  iconTex(scene, 'ic_flag', ctx => {
    ctx.fillRect(2.6, 1.4, 1.2, 9.6);
    ctx.beginPath(); ctx.moveTo(3.8, 1.8); ctx.quadraticCurveTo(6.6, 0.8, 10.2, 2.6); ctx.quadraticCurveTo(8, 3.9, 10, 6.4); ctx.quadraticCurveTo(6.6, 5.6, 3.8, 6.8); ctx.closePath(); ctx.fill();
  });
  iconTex(scene, 'ic_lock', ctx => {
    ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(6, 5, 2.3, Math.PI, 0); ctx.lineTo(8.3, 6); ctx.moveTo(3.7, 5); ctx.lineTo(3.7, 6); ctx.stroke();
    rr(ctx, 2.6, 5.4, 6.8, 5, 1.2); ctx.fill();
  });
}

export function makeSkin(scene: Phaser.Scene): void {
  makeIcons(scene);
  panelTex(scene, 'sk_win', [50, 40, 30], [26, 20, 15], 0.97, 7, true);
  panelTex(scene, 'sk_panel', [44, 35, 26], [24, 19, 14], 0.9, 5, false);
  shadowTex(scene);
  pillTex(scene, 'sk_pill', [20, 15, 10], 0.74, WHITE, 0.16);
  pillTex(scene, 'sk_pill_gold', [236, 190, 84], 0.96, [255, 233, 168], 0.9);
  pillTex(scene, 'sk_pill_red', [120, 34, 28], 0.9, [255, 170, 150], 0.5);
  cardTex(scene, 'sk_card', WHITE, 0.1, 0.04, WHITE, 0.14);
  cardTex(scene, 'sk_card_gold', GOLD, 0.26, 0.08, GOLD, 0.75);
  cardTex(scene, 'sk_card_red', [224, 87, 76], 0.5, 0.3, [255, 170, 150], 0.6);
}
export const hasSkin = (scene: Phaser.Scene) => scene.textures.exists('sk_win');

/**
 * 9분할 판. 텍스처가 K 배라 크기·칸을 K 배로 주고 1/K 로 줄여 놓는다(설계 좌표 x,y,w,h 그대로 쓴다).
 * 주의: 이 판에 누르는 범위(hitArea)를 줄 때는 K 배 좌표로 줘야 한다.
 */
export function nine(scene: Phaser.Scene, x: number, y: number, w: number, h: number, key: string, _edge = 6): Phaser.GameObjects.NineSlice {
  const e = edgeOf(key) * K; const tw = Math.max(Math.round(w * K), e * 2), th = Math.max(Math.round(h * K), e * 2);
  return scene.add.nineslice(x, y, key, undefined, tw, th, e, e, e, e).setOrigin(0).setScale(w * K / tw / K, h * K / th / K);
}
