import { describe, expect, it } from 'vitest';
import units3d from '../public/art/models/units3d.json';
import { poseRig, type RigInfo, type RigState } from '../src/game/rigPose';

const st = (o: Partial<RigState>): RigState => ({ t: 0, ph: 0, walk: 0, walkT: 0, act: null, u: 0, hit: 0, dead: 0, ...o });
const sword: RigInfo = { kind: 'human', aR: true, aL: true, wR: 'down' };

describe('뼈대 몸짓', () => {
  it('걸으면 두 다리가 서로 반대로 움직인다', () => {
    const p = poseRig(sword, st({ walk: 1, walkT: Math.PI / 2 }), {});
    expect(p.thighR[0]).toBeLessThan(-20); expect(p.thighL[0]).toBeGreaterThan(20);
    const q = poseRig(sword, st({ walk: 1, walkT: -Math.PI / 2 }), {});
    expect(q.thighR[0]).toBeGreaterThan(20); expect(q.thighL[0]).toBeLessThan(-20);
  });
  it('긴 옷은 보폭이 작다', () => {
    const a = poseRig(sword, st({ walk: 1, walkT: Math.PI / 2 }), {}).thighR[0];
    const b = poseRig({ ...sword, robe: true }, st({ walk: 1, walkT: Math.PI / 2 }), {}).thighR[0];
    expect(Math.abs(b)).toBeLessThan(Math.abs(a) * 0.6);
  });
  it('칼은 팔을 앞으로 내뻗고, 세워 든 창은 앞으로 눕힌다', () => {
    const s = poseRig(sword, st({ act: 'melee', u: 0.2 }), {});
    expect(s.armR[0]).toBeLessThan(-60);
    const sp = poseRig({ kind: 'human', aR: true, wR: 'up' }, st({ act: 'melee', u: 0.2 }), {});
    expect(sp.armR[0] + sp.foreR[0] + sp.wpnR[0]).toBeGreaterThan(60); // 팔이 든 것을 빼고도 창끝이 앞을 본다
  });
  it('팔 뼈가 없는 병사(악기·쇠뇌)는 몸통으로 친다', () => {
    const p = poseRig({ kind: 'human' }, st({ act: 'melee', u: 0.2 }), {});
    expect(p.chest[0]).toBeGreaterThan(8); expect(p.armR).toBeUndefined();
  });
  it('공격이 끝나면 선 자세로 돌아오고, 값은 늘 유한하다', () => {
    const p = poseRig(sword, st({ act: 'melee', u: 1 }), {});
    expect(Math.abs(p.armR[0])).toBeLessThan(2);
    for (const act of ['melee', 'bow', 'cast'] as const) for (let u = 0; u <= 1; u += 0.1) for (const kind of ['human', 'mount'] as const)
      for (const v of Object.values(poseRig({ ...sword, kind }, st({ act, u, walk: 0.5, walkT: u * 7, hit: 0.5, dead: u }), {}))) for (const x of v) expect(Number.isFinite(x)).toBe(true);
  });
  it('모든 병사 모델에 뼈대 정보가 있다', () => {
    const info = units3d as unknown as Record<string, { rig?: RigInfo }>;
    const none = Object.entries(info).filter(([, v]) => !v.rig).map(([k]) => k);
    expect(none).toEqual([]);
    expect(Object.values(info).filter(v => v.rig?.kind === 'mount').length).toBe(2);
  });
});
