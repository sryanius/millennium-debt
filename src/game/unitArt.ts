import Phaser from 'phaser';

/**
 * 손그림 병사 그림(art/units.webp, tools/units-paint.mjs): 7×5 칸, 칸 288×256, 발이 칸 아래 가운데.
 * art/units.json 에 칸마다 얼굴 자리(hx,hy,hr)와 몸 키(h)가 있다.
 */
export const UNIT_FW = 288, UNIT_FH = 256;
/** 발바닥 줄(칸 높이에 대한 비율) — 그림 원점 y */
export const UNIT_FOOT = 250 / 256;
export interface UnitMeta { f: number; hx: number; hy: number; hr: number; h: number }
const FALLBACK: UnitMeta = { f: 0, hx: 144, hy: 70, hr: 28, h: 200 };
let byFrame: UnitMeta[] | null = null;

export function unitMeta(scene: Phaser.Scene, frame: number): UnitMeta {
  if (!byFrame) {
    const j = scene.cache.json.get('unitsMeta') as { units: Record<string, UnitMeta> } | undefined;
    if (j) { byFrame = []; for (const m of Object.values(j.units)) byFrame[m.f] = m; }
  }
  return byFrame?.[frame] ?? FALLBACK;
}
/** 병사 얼굴 네모(size×size, 왼쪽 위가 x,y). 그림에서 머리 둘레만 잘라 보여 준다 */
export function unitAvatar(scene: Phaser.Scene, x: number, y: number, size: number, frame: number): Phaser.GameObjects.Image {
  const m = unitMeta(scene, frame); const r = Math.round(m.hr * 1.15); const s = size / (r * 2);
  const cx = Math.max(0, Math.min(UNIT_FW - r * 2, m.hx - r)), cy = Math.max(0, Math.min(UNIT_FH - r * 2, m.hy - r));
  return scene.add.image(x - cx * s, y - cy * s, 'units', frame).setOrigin(0).setCrop(cx, cy, r * 2, r * 2).setScale(s);
}
/** 초상(art/portraits, 256×320)의 얼굴 네모 */
export function faceAvatar(scene: Phaser.Scene, x: number, y: number, size: number, key: string): Phaser.GameObjects.Image | null {
  if (!scene.textures.exists('p_' + key)) return null;
  const img = scene.add.image(0, 0, 'p_' + key).setOrigin(0); const k = img.width / 256; const cx = 62 * k, cy = 22 * k, cw = 132 * k; const s = size / cw;
  return img.setCrop(cx, cy, cw, cw).setScale(s).setPosition(x - cx * s, y - cy * s);
}
