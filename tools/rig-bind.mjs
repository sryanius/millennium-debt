/**
 * 뼈대 세우기와 살 붙이기(꼭짓점마다 어느 뼈를 얼마나 따라갈지).
 * 방법: 모델을 작은 상자(복셀)로 채우고, 뼈마다 «살 속으로 이어진 길»의 거리를 재서 가까운 뼈에 붙인다.
 *       → 다리 옆에 늘어뜨린 칼처럼 «가깝지만 떨어져 있는 것»이 다리에 딸려 가지 않는다.
 * 좌표는 rig.mjs loadMesh 의 것(발 원점 · 전체 높이 1 · 얼굴 +z · 병사의 오른손이 −x).
 */

/** 뼈 이름과 부모. 뼈의 처음 방향은 모두 세계 축 그대로(회전 없음) */
export const HUMAN = { hips: null, chest: 'hips', head: 'chest', armR: 'chest', foreR: 'armR', wpnR: 'foreR', armL: 'chest', foreL: 'armL', wpnL: 'foreL', thighR: 'hips', shinR: 'thighR', thighL: 'hips', shinL: 'thighL' };
export const MOUNT = { hips: null, chest: 'hips', head: 'chest', armR: 'chest', foreR: 'armR', wpnR: 'foreR', armL: 'chest', foreL: 'armL', wpnL: 'foreL', hneck: 'hips', legFR: 'hips', legFL: 'hips', legBR: 'hips', legBL: 'hips', shinFR: 'legFR', shinFL: 'legFL', shinBR: 'legBR', shinBL: 'legBL' };

/** 몸 종류마다의 비율(몸 키를 1 로 봤을 때). fat = 몸통·팔다리 굵기 배율 */
export const PROP = {
  human: { hipY: 0.52, waistY: 0.6, shY: 0.8, neckY: 0.855, headY: 0.93, kneeY: 0.28, fat: 1 },
  orc: { hipY: 0.5, waistY: 0.58, shY: 0.79, neckY: 0.845, headY: 0.92, kneeY: 0.27, fat: 1.25 },
  halfling: { hipY: 0.45, waistY: 0.53, shY: 0.74, neckY: 0.79, headY: 0.89, kneeY: 0.23, fat: 1.2 },
  dwarf: { hipY: 0.43, waistY: 0.52, shY: 0.74, neckY: 0.79, headY: 0.89, kneeY: 0.22, fat: 1.55 },
  golem: { hipY: 0.42, waistY: 0.52, shY: 0.8, neckY: 0.88, headY: 0.93, kneeY: 0.22, fat: 2.2 },
};

// ---------- 큰 면 나누기
/** 변이 L 보다 긴 면을 가운데서 나눈다(모양은 그대로). 면 줄이기에서 넓적한 곳이 큰 면 몇 장으로 뭉쳐 나오는데,
 *  꼭짓점이 없으면 그 사이를 굽힐 수 없다. 같은 변은 어느 면에서 보든 같은 자리에서 나뉘므로 틈이 안 생긴다 */
export function subdivide(m, L, maxPass = 6) {
  let pos = Array.from(m.pos), uv = Array.from(m.uv), nrm = Array.from(m.nrm), idx = Array.from(m.idx);
  for (let pass = 0; pass < maxPass; pass++) {
    const N = pos.length / 3; const mid = new Map(); let any = false; const out = [];
    const len = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
    const M = (a, b) => { const k = a < b ? a * 4194304 + b : b * 4194304 + a; let v = mid.get(k); if (v !== undefined) return v; v = pos.length / 3;
      pos.push((pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2); uv.push((uv[a * 2] + uv[b * 2]) / 2, (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2);
      let x = nrm[a * 3] + nrm[b * 3], y = nrm[a * 3 + 1] + nrm[b * 3 + 1], z = nrm[a * 3 + 2] + nrm[b * 3 + 2]; const l = Math.hypot(x, y, z) || 1; nrm.push(x / l, y / l, z / l); mid.set(k, v); return v; };
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2]; const e0 = len(a, b) > L, e1 = len(b, c) > L, e2 = len(c, a) > L; const n = e0 + e1 + e2;
      if (!n) { out.push(a, b, c); continue; } any = true;
      if (n === 3) { const ab = M(a, b), bc = M(b, c), ca = M(c, a); out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
      else if (n === 1) { // 긴 변 하나: 둘로
        const [p, q, r] = e0 ? [a, b, c] : e1 ? [b, c, a] : [c, a, b]; const pq = M(p, q); out.push(p, pq, r, pq, q, r); }
      else { // 긴 변 둘: 셋으로. 안 긴 변이 pq 가 되게 돌린다
        const [p, q, r] = !e0 ? [a, b, c] : !e1 ? [b, c, a] : [c, a, b]; const qr = M(q, r), rp = M(r, p); out.push(r, rp, qr);
        if (len(p, qr) < len(q, rp)) out.push(p, q, qr, p, qr, rp); else out.push(p, q, rp, q, qr, rp); }
    }
    idx = out; if (!any) break;
  }
  m.pos = Float32Array.from(pos); m.uv = Float32Array.from(uv); m.nrm = Float32Array.from(nrm); m.idx = Uint32Array.from(idx); m.n = pos.length / 3; return m;
}

// ---------- 복셀
export function voxelize(m, vs) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < m.n; i++) for (let a = 0; a < 3; a++) { const v = m.pos[i * 3 + a]; if (v < mn[a]) mn[a] = v; if (v > mx[a]) mx[a] = v; }
  const o = mn.map(v => v - vs * 2.5); const nx = Math.ceil((mx[0] - o[0]) / vs) + 3, ny = Math.ceil((mx[1] - o[1]) / vs) + 3, nz = Math.ceil((mx[2] - o[2]) / vs) + 3;
  const N = nx * ny * nz; const surf = new Uint8Array(N);
  const at = (x, y, z) => { const ix = Math.floor((x - o[0]) / vs), iy = Math.floor((y - o[1]) / vs), iz = Math.floor((z - o[2]) / vs); return (iz * ny + iy) * nx + ix; };
  const p = m.pos;
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3;
    const e = Math.max(Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]), Math.hypot(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]), Math.hypot(p[c] - p[b], p[c + 1] - p[b + 1], p[c + 2] - p[b + 2]));
    const st = Math.max(1, Math.ceil(e / (vs * 0.45)));
    for (let i = 0; i <= st; i++) for (let j = 0; j <= st - i; j++) { const u = i / st, w = j / st; surf[at(p[a] + (p[b] - p[a]) * u + (p[c] - p[a]) * w, p[a + 1] + (p[b + 1] - p[a + 1]) * u + (p[c + 1] - p[a + 1]) * w, p[a + 2] + (p[b + 2] - p[a + 2]) * u + (p[c + 2] - p[a + 2]) * w)] = 1; }
  }
  // 바깥에서 물을 부어 닿는 곳 = 바깥. 나머지(겉 + 속)가 살
  const out = new Uint8Array(N); const st = new Int32Array(N); let sp = 0;
  const push = (i) => { if (!surf[i] && !out[i]) { out[i] = 1; st[sp++] = i; } };
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (x === 0 || y === 0 || z === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1) push((z * ny + y) * nx + x);
  while (sp) { const i = st[--sp]; const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
    if (x > 0) push(i - 1); if (x < nx - 1) push(i + 1); if (y > 0) push(i - nx); if (y < ny - 1) push(i + nx); if (z > 0) push(i - nx * ny); if (z < nz - 1) push(i + nx * ny); }
  const solid = new Uint8Array(N); let ns = 0, nf = 0; for (let i = 0; i < N; i++) { if (!out[i]) { solid[i] = 1; ns++; } if (surf[i]) nf++; }
  return { vs, o, nx, ny, nz, N, solid, surf, at, ns, nf, fill: (ns - nf) / Math.max(1, nf) };
}
const cidx = (V, x, y, z) => [Math.floor((x - V.o[0]) / V.vs), Math.floor((y - V.o[1]) / V.vs), Math.floor((z - V.o[2]) / V.vs)];
/** (x, y) 자리에서 앞뒤(z)로 살이 있는 곳의 가운데. 여러 덩이면 가장 두꺼운 덩이 */
export function midZ(V, x, y, fallback = 0) {
  const [ix, iy] = cidx(V, x, y, 0); if (ix < 0 || iy < 0 || ix >= V.nx || iy >= V.ny) return fallback;
  let best = 0, bz = fallback, run = 0, rs = 0;
  for (let z = 0; z <= V.nz; z++) { const on = z < V.nz && V.solid[(z * V.ny + iy) * V.nx + ix]; if (on) { if (!run) rs = z; run++; } else { if (run > best) { best = run; bz = V.o[2] + (rs + run / 2) * V.vs; } run = 0; } }
  return bz;
}
/** 높이 y 의 단면에서 이어진 덩이들(넓이 순). 다리 찾기에 쓴다 */
export function sliceBlobs(V, y0, y1) {
  const { nx, nz, ny } = V; const mask = new Uint8Array(nx * nz); const [, ia] = cidx(V, 0, y0, 0), [, ib] = cidx(V, 0, y1, 0);
  for (let y = Math.max(0, ia); y <= Math.min(ny - 1, ib); y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) if (V.solid[(z * ny + y) * nx + x]) mask[z * nx + x] = 1;
  const lab = new Int32Array(nx * nz).fill(-1); const blobs = []; const st = [];
  for (let i = 0; i < nx * nz; i++) { if (!mask[i] || lab[i] >= 0) continue; const id = blobs.length; let n = 0, sx = 0, sz = 0; lab[i] = id; st.push(i);
    while (st.length) { const j = st.pop(); const x = j % nx, z = Math.floor(j / nx); n++; sx += x; sz += z;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue; const q = zz * nx + xx; if (mask[q] && lab[q] < 0) { lab[q] = id; st.push(q); } } }
    blobs.push({ n, x: V.o[0] + (sx / n + 0.5) * V.vs, z: V.o[2] + (sz / n + 0.5) * V.vs }); }
  return blobs.sort((a, b) => b.n - a.n);
}

// ---------- 뼈대
const med = (a) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[s.length >> 1]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** 한쪽 팔과 그 손에 든 것 */
function armSide(s, hint, f, pt, J, cap, parent) {
  const arm = hint['a' + s];
  if (arm) {
    const S = pt(arm[0]), E = pt(arm[1]), Hd = pt(arm[2]);
    J['arm' + s] = S; J['fore' + s] = E; cap('arm' + s, S, E, 0.042 * f); cap('fore' + s, E, Hd, 0.038 * f);
    }
  const w = hint['w' + s];
  if (w) { const a = pt(w.a), b = pt(w.b); J['wpn' + s] = a; cap('wpn' + s, a, b, w.r ?? 0.025); if (w.g) cap('wpn' + s, a, a, w.g); for (const [p, q, r] of w.more ?? []) cap('wpn' + s, pt(p), pt(q), r ?? w.r ?? 0.025);
    if (w.disc) { const [c, R, nrm] = w.disc; for (let k = 0; k < 3; k++) { const an = k * Math.PI / 3; const u = Math.cos(an) * R, v = Math.sin(an) * R; const off = nrm === 'x' ? [0, v, u] : [u, v, 0]; cap('wpn' + s, [c[0] - off[0], c[1] - off[1], c[2] - off[2]], add(c, off), w.r ?? R * 0.55); } }
    if (!arm || w.on === 'chest') parent['wpn' + s] = 'chest'; }
}

/** 사람 꼴 뼈대. 돌려주는 것: joints{이름: [x,y,z]}, caps[{bone, a, b, r}] (살 붙일 때 쓰는 뼈 둘레 굵기), meta */
export function humanSkeleton(m, V, info, hint) {
  const bt = hint.top ?? info.top / info.h; const P = { ...PROP[hint.body ?? 'human'], ...hint }; const f = P.fat * bt; const Y = (k) => P[k] * bt;
  // 몸 가운데: 머리 높이 꼭짓점들의 가운데값(옆에 든 창·깃발에 덜 끌린다)
  const hx = [], hz = [], tz = [];
  for (let i = 0; i < m.n; i++) { const y = m.pos[i * 3 + 1]; if (y > Y('neckY') + 0.02 * bt && y < bt - 0.02 * bt && Math.abs(m.pos[i * 3]) < 0.2) { hx.push(m.pos[i * 3]); hz.push(m.pos[i * 3 + 2]); } if (y > Y('hipY') && y < Y('shY')) tz.push(m.pos[i * 3 + 2]); }
  const cx = hint.cx ?? med(hx), cz = hint.cz ?? med(tz), hcz = med(hz);
  const pt = (p, fb) => p ? [p[0], p[1], p[2] ?? midZ(V, p[0], p[1], cz)] : fb;
  // 다리: 정강이 높이 단면의 큰 덩이 둘
  const legAt = (y) => { const bl = sliceBlobs(V, y - 0.012 * bt, y + 0.012 * bt); const big = bl.filter(b => b.n >= bl[0].n * 0.25 && Math.abs(b.x - cx) < 0.2 * f + 0.06 && Math.abs(b.z - cz) < 0.07 * f + 0.03); const R = big.filter(b => b.x < cx).sort((a, b) => b.n - a.n)[0], L = big.filter(b => b.x >= cx).sort((a, b) => b.n - a.n)[0]; return R && L && L.x - R.x > 0.05 * f ? { R, L } : null; };
  const sh = legAt(0.13 * bt), kn = legAt(Y('kneeY'));
  const robe = hint.robe ?? !sh;
  const J = {}; const caps = []; const parent = { ...HUMAN }; const cap = (bone, a, b, r) => caps.push({ bone, a, b, r });
  J.hips = [cx, Y('hipY'), cz]; J.chest = [cx, Y('waistY'), cz]; J.head = [cx, Y('neckY'), lerp3([0, 0, cz], [0, 0, hcz], 0.5)[2]];
  cap('hips', [cx - 0.05 * f, Y('hipY'), cz], [cx + 0.05 * f, Y('hipY'), cz], 0.075 * f); cap('hips', J.hips, lerp3(J.hips, J.chest, 0.6), 0.075 * f);
  for (const dx of [0, -0.06, 0.06]) cap('chest', [cx + dx * f, Y('waistY'), cz], [cx + dx * f, Y('shY') - 0.01 * bt, cz], 0.075 * f);
  cap('head', [cx, Y('neckY') + 0.02 * bt, J.head[2]], [cx, Y('headY'), hcz], (P.headR ?? 0.07) * bt * (P.fat > 1.4 ? 1.25 : 1));
  for (const s of ['R', 'L']) {
    const sg = s === 'R' ? -1 : 1; const leg = hint['leg' + s];
    const ankle = pt(leg?.[2], sh ? [sh[s].x, 0.05 * bt, sh[s].z] : [cx + sg * 0.05 * f, 0.05 * bt, cz]);
    const knee = pt(leg?.[1], kn ? [kn[s].x, Y('kneeY'), kn[s].z] : [lerp3([cx + sg * 0.055 * f, 0, 0], ankle, 0.5)[0], Y('kneeY'), lerp3([0, 0, cz], ankle, 0.5)[2]]);
    const hip = pt(leg?.[0], [cx + (knee[0] - cx) * 0.8, Y('hipY') - 0.015 * bt, lerp3([0, 0, cz], knee, 0.4)[2]]);
    J['thigh' + s] = hip; J['shin' + s] = knee;
    cap('thigh' + s, hip, knee, 0.055 * f); cap('shin' + s, knee, ankle, 0.045 * f); cap('shin' + s, ankle, add(ankle, [0, -0.025 * bt, 0.06 * bt]), 0.04 * f);
    armSide(s, hint, f, pt, J, cap, parent);
  }
  const meta = { kind: 'human', robe, aR: !!hint.aR, aL: !!hint.aL, wR: hint.wR?.grip ?? null, wL: hint.wL?.grip ?? null, c: [cx, cz] };
  return { J, caps, parent, meta };
}

/** 말 탄 병사: 말(몸통·목·다리 넷) + 탄 사람(몸통·머리·팔·든 것). 탄 사람의 다리는 말 몸통을 따라간다 */
export function mountSkeleton(m, V, info, hint) {
  const H = hint.horse, Rd = hint.rider; const J = {}; const caps = []; const cap = (bone, a, b, r) => caps.push({ bone, a, b, r }); const parent = { ...MOUNT }; const f = Rd.fat ?? 0.7;
  const pt = (p) => [p[0], p[1], p[2] ?? midZ(V, p[0], p[1], 0)];
  J.hips = lerp3(H.body[0], H.body[1], 0.5); cap('hips', H.body[0], H.body[1], H.body[2]);
  J.hneck = H.neck[0]; cap('hneck', H.neck[0], H.neck[1], 0.075); cap('hneck', H.neck[1], H.neck[2], 0.055);
  for (const k of ['FR', 'FL', 'BR', 'BL']) { const [a, b, c] = H.legs[k]; J['leg' + k] = a; J['shin' + k] = b; cap('leg' + k, a, b, 0.05); cap('shin' + k, b, c, 0.032); }
  J.chest = Rd.seat; J.head = Rd.neck;
  for (const dx of [0, -0.045, 0.045]) cap('chest', add(Rd.seat, [dx * f, 0.04, 0]), add(Rd.neck, [dx * f, -0.04, 0]), 0.07 * f);
  cap('head', add(Rd.neck, [0, 0.015, 0]), Rd.head, 0.065 * f);
  for (const s of ['R', 'L']) armSide(s, hint, f, pt, J, cap, parent);
  const meta = { kind: 'mount', robe: false, aR: !!hint.aR, aL: !!hint.aL, wR: hint.wR?.grip ?? null, wL: hint.wL?.grip ?? null, c: [J.hips[0], J.hips[2]] };
  return { J, caps, parent, meta };
}

// ---------- 살 붙이기
class Heap { constructor(n) { this.k = new Float32Array(n); this.v = new Int32Array(n); this.n = 0; }
  push(k, v) { let i = this.n++; if (i >= this.k.length) { const k2 = new Float32Array(i * 2), v2 = new Int32Array(i * 2); k2.set(this.k); v2.set(this.v); this.k = k2; this.v = v2; } while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= k) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; } this.k[i] = k; this.v[i] = v; }
  pop() { const k0 = this.k[0], v0 = this.v[0]; const k = this.k[--this.n], v = this.v[this.n]; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= this.n) break; if (c + 1 < this.n && this.k[c + 1] < this.k[c]) c++; if (this.k[c] >= k) break; this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c; } this.k[i] = k; this.v[i] = v; return [k0, v0]; } }
const segDist = (p, a, b) => { const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2]; const l2 = abx * abx + aby * aby + abz * abz; let t = l2 ? ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - abx * t, p[1] - a[1] - aby * t, p[2] - a[2] - abz * t); };

/** 뼈 둘레(캡슐) 하나에서 살 속으로 퍼지는 거리(굵기로 나눈 값). 여러 캡슐이면 dist 에 작은 쪽을 남긴다 */
function spread(V, c, dist, snap = false) {
  const { nx, ny, nz, vs, o, solid } = V; const d = new Float32Array(V.N).fill(Infinity); const h = new Heap(4096);
  if (snap) { // 손에 든 것: 축을 따라가며 가장 가까운 살에 내려앉힌다(눈으로 읽은 자리가 조금 어긋나도 되게)
    const len = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]); const n = Math.max(1, Math.ceil(len / vs)); const K = 6;
    for (let s = 0; s <= n; s++) { const t = s / n; const p = [c.a[0] + (c.b[0] - c.a[0]) * t, c.a[1] + (c.b[1] - c.a[1]) * t, c.a[2] + (c.b[2] - c.a[2]) * t]; const q = cidx(V, p[0], p[1], p[2]); let best = Infinity, bi = -1;
      for (let dz = -K; dz <= K; dz++) for (let dy = -K; dy <= K; dy++) for (let dx = -K; dx <= K; dx++) { const x = q[0] + dx, y = q[1] + dy, z = q[2] + dz; if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue; const i = (z * ny + y) * nx + x; if (!solid[i]) continue; const dd = dx * dx + dy * dy + dz * dz; if (dd < best) { best = dd; bi = i; } }
      if (bi >= 0 && d[bi] > 0) { d[bi] = 0; h.push(0, bi); } }
  }
  for (let R = Math.max(c.r * 1.3, vs * 2.2), tries = 0; !snap && tries < 4 && !h.n; tries++, R *= 1.8) {
    const lo = cidx(V, Math.min(c.a[0], c.b[0]) - R, Math.min(c.a[1], c.b[1]) - R, Math.min(c.a[2], c.b[2]) - R), hi = cidx(V, Math.max(c.a[0], c.b[0]) + R, Math.max(c.a[1], c.b[1]) + R, Math.max(c.a[2], c.b[2]) + R);
    for (let z = Math.max(0, lo[2]); z <= Math.min(nz - 1, hi[2]); z++) for (let y = Math.max(0, lo[1]); y <= Math.min(ny - 1, hi[1]); y++) for (let x = Math.max(0, lo[0]); x <= Math.min(nx - 1, hi[0]); x++) {
      const i = (z * ny + y) * nx + x; if (!solid[i]) continue; const dd = segDist([o[0] + (x + 0.5) * vs, o[1] + (y + 0.5) * vs, o[2] + (z + 0.5) * vs], c.a, c.b); if (dd > R) continue; d[i] = dd / c.r; h.push(d[i], i); }
  }
  const nb = []; for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy || dz) nb.push([dx, dy, dz, Math.hypot(dx, dy, dz) * vs / c.r]);
  while (h.n) { const [k, i] = h.pop(); if (k > d[i]) continue; const x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
    for (const [dx, dy, dz, w] of nb) { const xx = x + dx, yy = y + dy, zz = z + dz; if (xx < 0 || yy < 0 || zz < 0 || xx >= nx || yy >= ny || zz >= nz) continue; const j = (zz * ny + yy) * nx + xx; if (!solid[j]) continue; const nd = Math.fround(k + w); if (nd < d[j]) { d[j] = nd; h.push(nd, j); } } }
  for (let i = 0; i < V.N; i++) if (d[i] < dist[i]) dist[i] = d[i];
}

/** 꼭짓점마다 뼈 넷까지의 무게. 돌려주는 것: { names, jo(Uint8 n*4), we(Float32 n*4) } */
export function bind(m, V, sk, tau = 0.18) {
  const names = Object.keys(sk.parent).filter(b => sk.J[b]); const B = names.length; const fields = names.map(() => new Float32Array(V.N).fill(Infinity));
  const isW = names.map(b => b.startsWith('wpn'));
  for (const c of sk.caps) { const bi = names.indexOf(c.bone); if (bi >= 0) spread(V, c, fields[bi], isW[bi]); }
  const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // 같은 자리의 꼭짓점(그림 조각 경계에서 겹친 것)은 한 묶음으로: 따로 놀면 움직일 때 틈이 벌어진다
  const gid = new Int32Array(m.n); const map = new Map(); let G = 0;
  for (let i = 0; i < m.n; i++) { const key = Math.round(m.pos[i * 3] * 20000) + ',' + Math.round(m.pos[i * 3 + 1] * 20000) + ',' + Math.round(m.pos[i * 3 + 2] * 20000); let g = map.get(key); if (g === undefined) { g = G++; map.set(key, g); } gid[i] = g; }
  let W = new Float32Array(G * B); const done = new Uint8Array(G);
  for (let i = 0; i < m.n; i++) { const g = gid[i]; if (done[g]) continue; done[g] = 1;
    const p = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]; const vi = V.at(p[0], p[1], p[2]); let smin = Infinity; const s = new Float32Array(B);
    for (let b = 0; b < B; b++) { s[b] = fields[b][vi]; if (!isW[b] && s[b] < smin) smin = s[b]; }
    if (!isFinite(smin)) { // 살에서 떨어진 조각: 곧은 거리로 가장 가까운 뼈
      for (let b = 0; b < B; b++) if (!isW[b]) s[b] = Infinity; for (const c of sk.caps) { const bi = names.indexOf(c.bone); if (bi < 0 || isW[bi]) continue; const dd = segDist(p, c.a, c.b) / c.r; if (dd < s[bi]) s[bi] = dd; } smin = Infinity; for (let b = 0; b < B; b++) if (!isW[b] && s[b] < smin) smin = s[b]; }
    // 손에 든 것: 그 축에서 «닿는 거리» 안이면 통째로 그것을 따라간다(딱딱한 물건) — 바깥으로 갈수록 몸 쪽 뼈에 넘긴다
    let ww = 0; for (let b = 0; b < B; b++) if (isW[b]) { const w = 1 - sstep(1, 1.6, s[b]); W[g * B + b] = w; ww += w; }
    if (ww > 1) { for (let b = 0; b < B; b++) if (isW[b]) W[g * B + b] /= ww; ww = 1; }
    let sum = 0; for (let b = 0; b < B; b++) if (!isW[b]) { const w = Math.exp(-(s[b] - smin) / tau); W[g * B + b] = w; sum += w; }
    for (let b = 0; b < B; b++) if (!isW[b]) W[g * B + b] *= (1 - ww) / sum;
  }
  // 이웃끼리 고르게(복셀 계단 자국 없애기)
  const pairs = new Set(); for (let t = 0; t < m.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = gid[m.idx[t + e]], b = gid[m.idx[t + (e + 1) % 3]]; if (a !== b) pairs.add(a < b ? a * G + b : b * G + a); }
  const ea = new Int32Array(pairs.size), eb = new Int32Array(pairs.size); let q = 0; for (const k of pairs) { ea[q] = Math.floor(k / G); eb[q++] = k % G; }
  for (let it = 0; it < 3; it++) { const acc = new Float32Array(G * B), cnt = new Float32Array(G);
    for (let e = 0; e < q; e++) { const a = ea[e], b = eb[e]; cnt[a]++; cnt[b]++; for (let k = 0; k < B; k++) { acc[a * B + k] += W[b * B + k]; acc[b * B + k] += W[a * B + k]; } }
    const W2 = new Float32Array(G * B); for (let g = 0; g < G; g++) for (let k = 0; k < B; k++) W2[g * B + k] = cnt[g] ? W[g * B + k] * 0.5 + acc[g * B + k] / cnt[g] * 0.5 : W[g * B + k]; W = W2; }
  // 손에 든 것은 딱딱한 물건: 손잡이에서 먼 곳은 «그것이냐 아니냐»로 가르고, 둘에 걸친 면은 지운다
  //   (칼끝이 장화에, 방패가 옆구리에 붙어 나온 모델 — 그대로 두면 팔다리가 움직일 때 길게 늘어난다)
  const gpos = new Float32Array(G * 3); for (let i = m.n - 1; i >= 0; i--) { gpos[gid[i] * 3] = m.pos[i * 3]; gpos[gid[i] * 3 + 1] = m.pos[i * 3 + 1]; gpos[gid[i] * 3 + 2] = m.pos[i * 3 + 2]; }
  const hard = new Int8Array(G).fill(-1); // -1 손잡이 둘레(부드럽게 섞음) · 0 몸 · 1+ 든 것(뼈 번호 + 1)
  for (let g = 0; g < G; g++) { let far = true, top = -1, tw = 0, any = false;
    // 손잡이 둘레에서 «든 것 ↔ 그 팔» 사이만 부드럽게 섞는다. 허벅지·몸통에 붙은 곳은 손잡이 가까이라도 잘라 뗀다
    let db = -1, dw = 0; for (let b = 0; b < B; b++) if (!isW[b] && W[g * B + b] > dw) { dw = W[g * B + b]; db = b; }
    for (let b = 0; b < B; b++) if (isW[b]) { any = true; const a = sk.J[names[b]]; const side = names[b].slice(3); const own = db >= 0 && (names[db] === 'fore' + side || names[db] === 'arm' + side);
      if (own && Math.hypot(gpos[g * 3] - a[0], gpos[g * 3 + 1] - a[1], gpos[g * 3 + 2] - a[2]) < (sk.gripR ?? 0.085)) far = false; if (W[g * B + b] > tw) { tw = W[g * B + b]; top = b; } }
    if (!any || !far) continue;
    if (tw >= 0.5) { for (let b = 0; b < B; b++) W[g * B + b] = b === top ? 1 : 0; hard[g] = top + 1; }
    else { let sum = 0; for (let b = 0; b < B; b++) { if (isW[b]) W[g * B + b] = 0; else sum += W[g * B + b]; } for (let b = 0; b < B; b++) W[g * B + b] /= sum || 1; hard[g] = 0; } }
  const keep = []; let cut = 0;
  for (let t = 0; t < m.idx.length; t += 3) { const a = hard[gid[m.idx[t]]], b = hard[gid[m.idx[t + 1]]], c = hard[gid[m.idx[t + 2]]]; const mx = Math.max(a, b, c); const mn = Math.min(a < 0 ? mx : a, b < 0 ? mx : b, c < 0 ? mx : c);
    if (mx > 0 && mn !== mx) { cut++; continue; } keep.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]); }
  const jo = new Uint8Array(m.n * 4), we = new Float32Array(m.n * 4); const ord = Array.from({ length: B }, (_, i) => i);
  for (let i = 0; i < m.n; i++) { const g = gid[i]; ord.sort((a, b) => W[g * B + b] - W[g * B + a]); let sum = 0; for (let k = 0; k < 4; k++) { const w = k < B ? W[g * B + ord[k]] : 0; sum += w < 0.02 && k > 0 ? 0 : w; }
    for (let k = 0; k < 4; k++) { let w = k < B ? W[g * B + ord[k]] : 0; if (w < 0.02 && k > 0) w = 0; jo[i * 4 + k] = w > 0 ? ord[k] : 0; we[i * 4 + k] = w / sum; } }
  return { names, jo, we, idx: new Uint32Array(keep), cut };
}

// ---------- 자세 잡아 보기(확인용 · 게임의 계산과 같은 식)
const rotXYZ = (x, y, z) => { const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c]; };   // three.js Euler 'XYZ' 와 같다
const mul3 = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return o; };
const app3 = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
/** pose: { 뼈이름: [x,y,z 라디안] } → 움직인 꼭짓점 자리 */
export function skin(m, sk, bd, pose) {
  const R = {}, T = {}; const D = Math.PI / 180;
  for (const b of bd.names) { const par = sk.parent[b]; const e = pose[b] ?? [0, 0, 0]; const loc = rotXYZ(e[0] * D, e[1] * D, e[2] * D);
    if (!par || !R[par]) { R[b] = loc; T[b] = sk.J[b]; } else { R[b] = mul3(R[par], loc); const off = [sk.J[b][0] - sk.J[par][0], sk.J[b][1] - sk.J[par][1], sk.J[b][2] - sk.J[par][2]]; T[b] = add(T[par], app3(R[par], off)); } }
  const out = new Float32Array(m.n * 3);
  for (let i = 0; i < m.n; i++) { const p = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]; let x = 0, y = 0, z = 0;
    for (let k = 0; k < 4; k++) { const w = bd.we[i * 4 + k]; if (!w) continue; const b = bd.names[bd.jo[i * 4 + k]]; const j = sk.J[b]; const q = app3(R[b], [p[0] - j[0], p[1] - j[1], p[2] - j[2]]); x += w * (q[0] + T[b][0]); y += w * (q[1] + T[b][1]); z += w * (q[2] + T[b][2]); }
    out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z; }
  return out;
}
export const BONE_COLOR = { hips: [200, 200, 60], chest: [70, 130, 230], head: [240, 240, 240], armR: [230, 60, 60], foreR: [250, 150, 40], wpnR: [255, 60, 220], armL: [40, 190, 90], foreL: [40, 220, 220], wpnL: [150, 90, 250], thighR: [150, 60, 30], shinR: [230, 190, 150], thighL: [30, 90, 60], shinL: [150, 230, 190],
  hneck: [240, 240, 240], legFR: [150, 60, 30], shinFR: [230, 190, 150], legFL: [30, 90, 60], shinFL: [150, 230, 190], legBR: [120, 40, 120], shinBR: [220, 160, 220], legBL: [60, 60, 140], shinBL: [160, 160, 240] };
