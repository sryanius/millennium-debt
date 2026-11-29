/**
 * 병사 3D 모델에 뼈대를 넣는다(팔다리가 따로 움직이게).
 *   node mercenary/tools/rig.mjs view [키…]   앞·옆 모습을 격자와 함께 그려 본다 → tools/.cache/u3d/rig/view_*.jpg
 *   node mercenary/tools/rig.mjs build [키…]  뼈대·살 붙이기 → public/art/models/<키>.glb (그림 webp · meshopt 압축까지)
 *   node mercenary/tools/rig.mjs pose [키…]   넣은 뼈대로 걷기·치기 자세를 그려 본다 → tools/.cache/u3d/rig/pose_*.jpg
 * 원본은 tools/.cache/u3d/glb/<키>.glb (units-3d.mjs 3d 가 만든 것). 뼈대 자리는 tools/rig-hints.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import sharp from 'sharp';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIR = path.join(ROOT, 'mercenary/tools/.cache/u3d'); export const RIG = path.join(DIR, 'rig'); fs.mkdirSync(RIG, { recursive: true });
const req2 = createRequire(path.join(ROOT, 'verdan/package.json'));   // 묶는 도구는 베르단 쪽에 깔린 것을 빌려 쓴다
const imp = (n) => import('file:///' + req2.resolve(n).split(path.sep).join('/'));
export const gt = async () => {
  const core = await imp('@gltf-transform/core'); const ext = await imp('@gltf-transform/extensions'); const fn = await imp('@gltf-transform/functions'); const mo = await imp('meshoptimizer');
  await mo.MeshoptEncoder.ready; await mo.MeshoptDecoder.ready;
  const io = new core.NodeIO().registerExtensions(ext.ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': mo.MeshoptEncoder, 'meshopt.decoder': mo.MeshoptDecoder });
  return { core, ext, fn, mo, io };
};

/** 원본을 읽어 «발이 원점 · 전체 높이 1 · 얼굴이 +z» 로 맞춘다(가로·앞뒤는 상자 가운데) */
export async function loadMesh(io, file, pre = []) {
  const doc = await io.read(file); if (pre.length) await doc.transform(...pre); const node = doc.getRoot().listNodes().find(n => n.getMesh()); const prim = node.getMesh().listPrimitives()[0];
  const P = prim.getAttribute('POSITION'), U = prim.getAttribute('TEXCOORD_0'), NA = prim.getAttribute('NORMAL'), I = prim.getIndices();
  const n = P.getCount(); const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), nrm = new Float32Array(n * 3); const idx = new Uint32Array(I.getArray());
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; const v = [0, 0, 0];
  for (let i = 0; i < n; i++) { P.getElement(i, v); for (let a = 0; a < 3; a++) { pos[i * 3 + a] = v[a]; mn[a] = Math.min(mn[a], v[a]); mx[a] = Math.max(mx[a], v[a]); } U.getElement(i, v); uv[i * 2] = v[0]; uv[i * 2 + 1] = v[1]; NA.getElement(i, v); nrm[i * 3] = v[0]; nrm[i * 3 + 1] = v[1]; nrm[i * 3 + 2] = v[2]; }
  const k = 1 / (mx[1] - mn[1]); const cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
  for (let i = 0; i < n; i++) { pos[i * 3] = (pos[i * 3] - cx) * k; pos[i * 3 + 1] = (pos[i * 3 + 1] - mn[1]) * k; pos[i * 3 + 2] = (pos[i * 3 + 2] - cz) * k; }
  const img = doc.getRoot().listTextures()[0].getImage();
  const { data, info } = await sharp(Buffer.from(img)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { doc, node, prim, n, pos, uv, nrm, idx, tex: { data, w: info.width, h: info.height }, img };
}

/** 정사영으로 그린다. view: 'front'(앞에서, 화면 오른쪽 = +x) | 'side'(옆에서, 화면 오른쪽 = +z = 앞) */
export function raster(m, pos, view, W, H, scale, col) {
  const out = Buffer.alloc(W * H * 3, 24), zb = new Float32Array(W * H).fill(-1e9);
  const sx = new Float32Array(m.n), sy = new Float32Array(m.n), sd = new Float32Array(m.n);
  for (let i = 0; i < m.n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; sx[i] = W / 2 + (view === 'front' ? x : z) * scale; sy[i] = H - 10 - y * scale; sd[i] = view === 'front' ? z : -x; }
  const { data, w: tw, h: th } = m.tex;
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t], b = m.idx[t + 1], c = m.idx[t + 2];
    const x0 = sx[a], y0 = sy[a], x1 = sx[b], y1 = sy[b], x2 = sx[c], y2 = sy[c];
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(area) < 1e-9) continue;
    // 면의 기울기로 밝기를 준다
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2], vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const lit = view === 'front' ? nx * 0.3 + ny * 0.5 + nz * 0.8 : nz * 0.3 + ny * 0.5 - nx * 0.8; const sh = 0.5 + 0.5 * Math.abs(lit);
    const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2))), xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2))), ya = Math.max(0, Math.floor(Math.min(y0, y1, y2))), yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area, w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area, w2 = 1 - w0 - w1;
      if (w0 < -0.001 || w1 < -0.001 || w2 < -0.001) continue;
      const d = w0 * sd[a] + w1 * sd[b] + w2 * sd[c]; const o = y * W + x; if (d <= zb[o]) continue; zb[o] = d;
      let r, g, bl;
      if (col) { r = w0 * col[a * 3] + w1 * col[b * 3] + w2 * col[c * 3]; g = w0 * col[a * 3 + 1] + w1 * col[b * 3 + 1] + w2 * col[c * 3 + 1]; bl = w0 * col[a * 3 + 2] + w1 * col[b * 3 + 2] + w2 * col[c * 3 + 2]; }
      else { const u = w0 * m.uv[a * 2] + w1 * m.uv[b * 2] + w2 * m.uv[c * 2], vv = w0 * m.uv[a * 2 + 1] + w1 * m.uv[b * 2 + 1] + w2 * m.uv[c * 2 + 1];
        const tx = Math.min(tw - 1, Math.max(0, Math.floor((u - Math.floor(u)) * tw))), ty = Math.min(th - 1, Math.max(0, Math.floor((vv - Math.floor(vv)) * th))); const q = (ty * tw + tx) * 3; r = data[q]; g = data[q + 1]; bl = data[q + 2]; }
      out[o * 3] = Math.min(255, r * sh * 1.25); out[o * 3 + 1] = Math.min(255, g * sh * 1.25); out[o * 3 + 2] = Math.min(255, bl * sh * 1.25);
    }
  }
  return out;
}
/** 격자(0.1 마다) + 글자 + 점·선 표시를 얹는 SVG */
export function overlay(W, H, scale, title, marks = []) {
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`;
  for (let i = -5; i <= 5; i++) { const x = W / 2 + i * 0.1 * scale; if (x < 0 || x > W) continue; s += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${i === 0 ? '#ff5' : '#6cf'}" stroke-opacity="${i === 0 ? 0.55 : 0.28}" stroke-width="1"/><text x="${x + 2}" y="${H - 1}" font-size="10" fill="#9df" font-family="Arial">${i === 0 ? '0' : (i * 0.1).toFixed(1)}</text>`; }
  for (let j = 0; j <= 10; j++) { const y = H - 10 - j * 0.1 * scale; s += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="#6cf" stroke-opacity="${j % 5 === 0 ? 0.5 : 0.28}" stroke-width="1"/><text x="2" y="${y - 2}" font-size="10" fill="#9df" font-family="Arial">${(j * 0.1).toFixed(1)}</text>`; }
  for (const mk of marks) {
    if (mk.line) s += `<line x1="${W / 2 + mk.line[0] * scale}" y1="${H - 10 - mk.line[1] * scale}" x2="${W / 2 + mk.line[2] * scale}" y2="${H - 10 - mk.line[3] * scale}" stroke="${mk.c ?? '#f44'}" stroke-width="2.5"/>`;
    if (mk.dot) s += `<circle cx="${W / 2 + mk.dot[0] * scale}" cy="${H - 10 - mk.dot[1] * scale}" r="3.5" fill="${mk.c ?? '#fff'}" stroke="#000"/>`;
  }
  s += `<text x="6" y="16" font-size="15" font-weight="700" fill="#fff" stroke="#000" stroke-width="0.6" font-family="Arial">${title}</text></svg>`;
  return Buffer.from(s);
}
export async function sheet(cells, cols, W, H, file) {
  const comp = cells.map((c, i) => ({ input: c, left: (i % cols) * W, top: Math.floor(i / cols) * H }));
  await sharp({ create: { width: cols * W, height: Math.ceil(cells.length / cols) * H, channels: 3, background: '#000' } }).composite(comp).jpeg({ quality: 82 }).toFile(file);
}
export const cell = async (buf, W, H, svg) => sharp(buf, { raw: { width: W, height: H, channels: 3 } }).composite([{ input: svg }]).png().toBuffer();

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2); const all = fs.readdirSync(path.join(DIR, 'glb')).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4));
  const keys = rest.filter(x => !x.startsWith('--')).length ? rest.filter(x => !x.startsWith('--')) : all;
  const G = await gt(); const { io } = G;
  if (cmd === 'view') {
    const W = Number(process.env.VW ?? 380), H = 520, S = 500; const per = Number(process.env.PER ?? 3);
    for (let i = 0; i < keys.length; i += per) {
      const cells = [];
      for (const k of keys.slice(i, i + per)) { const m = await loadMesh(io, path.join(DIR, 'glb', k + '.glb'));
        cells.push(await cell(raster(m, m.pos, 'front', W, H, S), W, H, overlay(W, H, S, k + ' 앞')), await cell(raster(m, m.pos, 'side', W, H, S), W, H, overlay(W, H, S, k + ' 옆(오른쪽=앞)'))); }
      const f = path.join(RIG, 'view_' + keys.slice(i, i + per).join('_') + '.jpg'); await sheet(cells, per * 2, W, H, f); console.log(f);
    }
  } else if (cmd === 'build') {
    const { HINTS } = await import('./rig-hints.mjs'); const B = await import('./rig-bind.mjs');
    const { poseRig } = await import('../src/game/rigPose.ts');
    const PUB = path.join(ROOT, 'mercenary/public/art/models'); const infoFile = path.join(PUB, 'units3d.json'); const INFO = JSON.parse(fs.readFileSync(infoFile, 'utf8'));
    const dry = process.argv.includes('--dry'); const TEXPX = Number(process.env.PACKTEX ?? 768);
    for (const k of keys) {
      const hint = HINTS[k]; if (!hint) { console.log(k, '— 뼈대 자리(rig-hints.mjs)가 없어 건너뜀'); continue; }
      const t0 = Date.now(); const info = INFO[k];
      const m = await loadMesh(io, path.join(DIR, 'glb', k + '.glb'), [G.fn.dedup(), G.fn.weld()]);
      const n0 = m.n; B.subdivide(m, Number(process.env.SUBDIV ?? 0.04));
      const V = B.voxelize(m, 1 / 128);
      const sk = hint.body === 'mount' ? B.mountSkeleton(m, V, info, hint) : B.humanSkeleton(m, V, info, hint);
      const bd = B.bind(m, V, sk);
      m.idx = bd.idx; // 붙은 자리를 잘라 낸 면 목록
      // 확인 그림: 뼈 색 · 걷기 · 치기
      const W = hint.body === "mount" ? 500 : 300, H = 420, S = 395; const col = new Float32Array(m.n * 3);
      for (let i = 0; i < m.n; i++) for (let q = 0; q < 4; q++) { const w = bd.we[i * 4 + q]; if (!w) continue; const c = B.BONE_COLOR[bd.names[bd.jo[i * 4 + q]]] ?? [128, 128, 128]; col[i * 3] += c[0] * w * 0.8; col[i * 3 + 1] += c[1] * w * 0.8; col[i * 3 + 2] += c[2] * w * 0.8; }
      const marks = (ax) => { const o = []; for (const b of bd.names) { const p = sk.J[b], par = sk.parent[b]; if (par && sk.J[par]) o.push({ line: [sk.J[par][ax], sk.J[par][1], p[ax], p[1]], c: '#fff' }); o.push({ dot: [p[ax], p[1]], c: '#ff0' }); } for (const c of sk.caps) o.push({ line: [c.a[ax], c.a[1], c.b[ax], c.b[1]], c: '#0f0' }); return o; };
      // 게임과 같은 몸짓 식(src/game/rigPose.ts)으로 자세를 잡아 본다
      const rig = { kind: sk.meta.kind, robe: sk.meta.robe, aR: sk.meta.aR, aL: sk.meta.aL, wR: sk.meta.wR ?? undefined, wL: sk.meta.wL ?? undefined };
      const st = (o) => ({ t: 0, ph: 0, walk: 0, walkT: 0, act: null, u: 0, hit: 0, dead: 0, ...o });
      const third = rig.wR === 'bow' || k === 'slinger' || k.toLowerCase().includes('crossbow') ? ['쏘기', st({ act: 'bow', u: 0.15 })] : ['주문', st({ act: 'cast', u: 0.5 })];
      const POSES = [['걷기 옆', 'side', st({ walk: 1, walkT: 0.7 })], ['치기', 'front', st({ act: 'melee', u: 0.2 })], ['치기 옆', 'side', st({ act: 'melee', u: 0.2 })], [third[0] + ' 옆', 'side', third[1]], ['쓰러짐 옆', 'side', st({ dead: 1 })]];
      const cells = [await cell(raster(m, m.pos, 'front', W, H, S, col), W, H, overlay(W, H, S, k + ' 뼈', marks(0)))];
      for (const [name, view, state] of POSES) { const pz = {}; for (const [b, v] of Object.entries(poseRig(rig, state))) pz[b] = v; const p = B.skin(m, sk, bd, pz); cells.push(await cell(raster(m, p, view, W, H, S), W, H, overlay(W, H, S, name))); }
      await sheet(cells, 6, W, H, path.join(RIG, 'dbg_' + k + '.jpg'));
      const msg = [k, 'v' + n0 + '→' + m.n, '복셀 ' + V.ns, '속 채움 ' + V.fill.toFixed(2), sk.meta.robe ? '긴옷' : '', '뼈 ' + bd.names.length, bd.cut ? '자른 면 ' + bd.cut : '', Math.round((Date.now() - t0) / 100) / 10 + 's'];
      if (!dry) {
        // 모델에 써 넣기: 자리(몸 가운데가 원점) · 뼈 번호·무게 · 뼈 마디 · 그림 webp · meshopt
        const { doc, node, prim } = m; const buf = doc.getRoot().listBuffers()[0]; const [cx, cz] = sk.meta.c;
        const pos = new Float32Array(m.n * 3); for (let i = 0; i < m.n; i++) { pos[i * 3] = m.pos[i * 3] - cx; pos[i * 3 + 1] = m.pos[i * 3 + 1]; pos[i * 3 + 2] = m.pos[i * 3 + 2] - cz; }
        prim.getAttribute('POSITION').setArray(pos); prim.getAttribute('NORMAL').setArray(m.nrm); prim.getAttribute('TEXCOORD_0').setArray(m.uv);
        prim.getIndices().setArray(bd.idx);
        prim.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(bd.jo).setBuffer(buf));
        prim.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(bd.we).setBuffer(buf));
        node.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
        const bones = {}; const ibm = new Float32Array(bd.names.length * 16); const skn = doc.createSkin('rig'); const scene = doc.getRoot().listScenes()[0];
        bd.names.forEach((b, i) => { const p = [sk.J[b][0] - cx, sk.J[b][1], sk.J[b][2] - cz]; const par = sk.parent[b]; const pp = par ? [sk.J[par][0] - cx, sk.J[par][1], sk.J[par][2] - cz] : [0, 0, 0];
          const n = doc.createNode(b).setTranslation([p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]]); bones[b] = n; if (par) bones[par].addChild(n); else { scene.addChild(n); skn.setSkeleton(n); }
          skn.addJoint(n); ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p[0], -p[1], -p[2], 1], i * 16); });
        skn.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buf)); node.setSkin(skn);
        doc.createExtension(G.ext.EXTTextureWebP).setRequired(true);
        for (const t of doc.getRoot().listTextures()) t.setImage(await sharp(Buffer.from(t.getImage())).resize(TEXPX, TEXPX, { kernel: 'lanczos3' }).webp({ quality: 86 }).toBuffer()).setMimeType('image/webp');
        await doc.transform(G.fn.prune(), G.fn.meshopt({ encoder: G.mo.MeshoptEncoder, level: 'medium' }));
        await io.write(path.join(PUB, k + '.glb'), doc); msg.push(Math.round(fs.statSync(path.join(PUB, k + '.glb')).size / 1024) + 'KB');
        INFO[k] = { ...info, rig: { kind: sk.meta.kind, robe: sk.meta.robe || undefined, aR: sk.meta.aR || undefined, aL: sk.meta.aL || undefined, wR: sk.meta.wR ?? undefined, wL: sk.meta.wL ?? undefined } };
        fs.writeFileSync(infoFile, JSON.stringify(INFO));
      }
      console.log(msg.filter(Boolean).join(' · '));
    }
  } else if (cmd === 'sheet') {
    // 확인 그림 여러 장을 한 장으로(세로로 쌓기)
    const per = Number(process.env.PER ?? 4);
    for (let i = 0; i < keys.length; i += per) { const ks = keys.slice(i, i + per).filter(k => fs.existsSync(path.join(RIG, 'dbg_' + k + '.jpg'))); if (!ks.length) continue;
      const comp = ks.map((k, j) => ({ input: path.join(RIG, 'dbg_' + k + '.jpg'), left: 0, top: j * 420 }));
      const f = path.join(RIG, 'all_' + ks.join('_') + '.jpg'); await sharp({ create: { width: 1800, height: ks.length * 420, channels: 3, background: '#000' } }).composite(comp).jpeg({ quality: 80 }).toFile(f); console.log(f); }
  } else console.log('view [키…] | build [키…] [--dry] | sheet [키…]');
}
