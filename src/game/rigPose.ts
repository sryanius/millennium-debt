/**
 * 뼈대가 든 병사 모델의 몸짓: 지금 상태(걷는 중·치는 중·맞음·쓰러짐)에서 뼈마다 돌릴 각(도)을 낸다.
 * three.js 를 쓰지 않는 셈 식이라 도구(tools/rig.mjs)가 같은 식으로 확인 그림을 그린다.
 * 뼈 이름과 자리는 tools/rig-bind.mjs · tools/rig-hints.mjs. 모델은 +z 를 보고, 병사의 오른손이 −x.
 *   x 축 회전: 음수 = 늘어뜨린 팔다리가 앞으로 · y 축: 양수 = 오른 어깨가 앞으로 · z 축: 양수 = 늘어뜨린 팔다리가 +x 쪽으로
 */
export interface RigInfo {
  kind: 'human' | 'mount';
  /** 긴 옷: 다리가 따로 안 보여 보폭을 줄인다 */
  robe?: boolean;
  /** 팔 뼈가 있는가(가슴에 붙여 든 물건이 있으면 없다) */
  aR?: boolean; aL?: boolean;
  /** 손에 든 것: 'down' 끝이 아래(칼·망치) · 'up' 끝이 위(창·지팡이) · 'bow' · 'shield' · 'hold' */
  wR?: string; wL?: string;
}
export interface RigState {
  /** 흐른 시간(초)과 병사마다 다른 어긋남 */
  t: number; ph: number;
  /** 걷는 정도 0~1 과 걸음 위상(라디안) */
  walk: number; walkT: number;
  /** 공격 몸짓과 진행 0~1 */
  act: 'melee' | 'bow' | 'cast' | null; u: number;
  /** 맞은 직후 1 → 0 */
  hit: number;
  /** 쓰러짐 0~1 */
  dead: number;
}
export type Pose = Record<string, [number, number, number]>;

const eOut = (t: number): number => 1 - (1 - t) * (1 - t) * (1 - t);
const eIO = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

export function poseRig(rig: RigInfo, s: RigState, out: Pose = {}): Pose {
  for (const k in out) { const v = out[k]; v[0] = 0; v[1] = 0; v[2] = 0; }
  const add = (b: string, x: number, y = 0, z = 0): void => { let v = out[b]; if (!v) v = out[b] = [0, 0, 0]; v[0] += x; v[1] += y; v[2] += z; };
  const mount = rig.kind === 'mount';
  // 주로 쓰는 손(팔 뼈가 있는 쪽, 오른손 먼저)
  const main = rig.aR ? 'R' : rig.aL ? 'L' : '';
  const off = main === 'R' ? (rig.aL ? 'L' : '') : '';
  const sg = main === 'L' ? -1 : 1;                 // 왼손잡이면 좌우를 뒤집는다
  const grip = main === 'R' ? rig.wR : main === 'L' ? rig.wL : undefined;
  const offGrip = off === 'L' ? rig.wL : undefined;
  const A = 'arm' + main, F = 'fore' + main, Wp = 'wpn' + main, OA = 'arm' + off, OF = 'fore' + off;
  const outward = (side: string): number => (side === 'L' ? 1 : -1);
  const dead = clamp01(s.dead), alive = 1 - dead;

  // ── 걷기
  const a = clamp01(s.walk) * alive;
  if (a > 0.001) {
    const sw = Math.sin(s.walkT), cw = Math.cos(s.walkT);
    if (mount) {
      const B = 24 * a;
      add('legFR', -B * sw); add('legBL', -B * sw); add('legFL', B * sw); add('legBR', B * sw);
      add('shinFR', 34 * Math.max(0, cw) * a); add('shinFL', 34 * Math.max(0, -cw) * a); add('shinBL', -24 * Math.max(0, cw) * a); add('shinBR', -24 * Math.max(0, -cw) * a);
      add('hneck', 4 * Math.sin(s.walkT * 2) * a); add('chest', 2.5 * Math.sin(s.walkT * 2 + 0.6) * a);
    } else {
      const T = (rig.robe ? 13 : 30) * a, K = (rig.robe ? 10 : 38) * a;
      add('thighR', -T * sw); add('thighL', T * sw); add('shinR', K * Math.max(0, cw)); add('shinL', K * Math.max(0, -cw));
      const sway = (g: string | undefined): number => (g === 'down' ? 0.5 : g ? 0.2 : 1);
      if (rig.aR) { add('armR', T * 0.55 * sw * sway(rig.wR)); if (!rig.wR) add('foreR', -8 * a); }
      if (rig.aL) { add('armL', -T * 0.55 * sw * sway(rig.wL)); if (!rig.wL) add('foreL', -8 * a); }
      add('chest', 3 * a, -5 * sw * a); add('head', -2 * a, 3 * sw * a);
    }
  }
  // ── 서 있을 때의 숨·두리번
  const idle = (1 - a) * alive;
  if (idle > 0.001) {
    add('chest', Math.sin(s.t * 1.6 + s.ph) * 1.1 * idle); add('head', Math.sin(s.t * 0.9 + s.ph) * 1.5 * idle, Math.sin(s.t * 0.6 + s.ph * 2) * 5 * idle);
    if (main) add(A, Math.sin(s.t * 1.2 + s.ph) * 1.5 * idle);
    if (off) add(OA, Math.sin(s.t * 1.1 + s.ph + 2) * 1.5 * idle);
    if (mount) add('hneck', Math.sin(s.t * 0.8 + s.ph) * 3 * idle, Math.sin(s.t * 0.5 + s.ph) * 4 * idle);
  }
  // ── 공격
  if (s.act && alive > 0) {
    const u = clamp01(s.u);
    if (s.act === 'melee') {
      // 맞는 순간에 시작한다 → 곧장 내지르고 천천히 거둔다
      const e = (u < 0.2 ? eOut(u / 0.2) : 1 - eIO((u - 0.2) / 0.8)) * alive;
      if (!main) { add('chest', 14 * e, 10 * e); add('head', -5 * e); }
      else if (grip === 'up' || grip === 'hold') { add(A, -30 * e); add(F, -25 * e); add(Wp, 128 * e); add('chest', 8 * e, 14 * e * sg); } // 세워 든 창: 팔이 든 만큼 더 눕혀 앞을 겨눈다
      else if (grip === 'bow') { add(A, -50 * e); add('chest', 6 * e, 12 * e * sg); }
      else if (grip === 'shield') { add(A, -45 * e); add(F, -20 * e); add('chest', 8 * e, 14 * e * sg); }
      else { add(A, -78 * e, 0, 12 * e * sg); add(F, -28 * e); add(Wp, -12 * e); add('chest', 6 * e, 20 * e * sg); }
      if (off) { if (offGrip === 'shield') add(OA, -10 * e); else if (offGrip === 'down') { add(OA, -40 * e); add(OF, -20 * e); } else add(OA, 14 * e); }
      add('head', 0, -8 * e * sg);
      if (mount) add('hneck', -6 * e);
      else { const k = rig.robe ? 0.4 : 1; add(sg > 0 ? 'thighL' : 'thighR', -18 * e * k); add(sg > 0 ? 'shinL' : 'shinR', 14 * e * k); add(sg > 0 ? 'thighR' : 'thighL', 10 * e * k); }
    } else if (s.act === 'bow') {
      const k = (u < 0.15 ? eOut(u / 0.15) : 1 - eIO((u - 0.15) / 0.85)) * alive;
      if (grip === 'bow') { // 활 든 팔을 앞으로 들고(활은 세운 채) 다른 손으로 시위를 당긴다
        add(A, -72 * k); add(Wp, 72 * k); add('chest', -3 * k, 24 * k * sg); add('head', 0, -14 * k * sg);
        if (off) { add(OA, -58 * k, 0, 10 * k * outward(off)); add(OF, -62 * k); }
      } else if (main) { add(A, -112 * k); add(F, -24 * k); add('chest', 4 * k, 16 * k * sg); } // 돌팔매: 팔을 크게 휘두른다
      else add('chest', -6 * k, 6 * k);                                                     // 쇠뇌: 반동
      if (mount) add('hneck', -3 * k);
    } else {
      const k = Math.sin(u * Math.PI) * alive;
      if (main) { add(A, -62 * k); if (grip === 'up') add(Wp, 30 * k); }
      if (off) add(OA, -70 * k, 0, 25 * k * outward(off));
      add('head', -10 * k); add('chest', main ? -6 * k : -9 * k);
    }
  }
  // ── 맞음
  if (s.hit > 0 && alive > 0) {
    const h = s.hit * s.hit * alive;
    add('chest', -15 * h); add('head', -12 * h);
    if (rig.aR) add('armR', 0, 0, -10 * h); if (rig.aL) add('armL', 0, 0, 10 * h);
    if (mount) add('hneck', -10 * h);
  }
  // ── 쓰러짐(몸 전체가 넘어가는 것은 battle3d 가 한다 · 여기서는 팔다리가 풀린다)
  if (dead > 0) {
    const d = eOut(dead);
    if (rig.aR) { add('armR', -20 * d, 0, -40 * d); add('wpnR', 30 * d); }
    if (rig.aL) { add('armL', -20 * d, 0, 40 * d); add('wpnL', 30 * d); }
    add('head', -14 * d);
    if (mount) { add('legFR', -30 * d); add('legFL', -22 * d); add('shinFR', 55 * d); add('shinFL', 45 * d); add('legBR', 22 * d); add('legBL', 16 * d); add('shinBR', -35 * d); add('shinBL', -28 * d); add('hneck', 18 * d); add('chest', -10 * d); }
    else { const k = rig.robe ? 0.4 : 1; add('thighR', -18 * d * k); add('shinR', 28 * d * k); add('thighL', -6 * d * k); add('shinL', 12 * d * k); }
  }
  return out;
}
