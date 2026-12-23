// 項鍊／圍巾：照「這件衣服的身體」量出脖子和胸口的形狀，貼著身體做出來（不是一個固定大小的圈圈飄在外面）
// 以前掛在大頭底下、半徑固定，結果每件衣服都對不上：圍巾像游泳圈套在肩膀上、項鍊浮在胸口前面
import * as THREE from '../vendor/three.module.min.js';
import { toonGrad } from './models.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const NB = 36; /* 一圈分 36 格（每格 10 度） */
const mats = new Map();
const mat = (c, em) => { const k = c + (em || ''); if (!mats.has(k)) mats.set(k, new THREE.MeshToonMaterial({ color: c, gradientMap: toonGrad(), ...(em ? { emissive: em } : {}) })); return mats.get(k); };

/* 量身體：每 1 公分高、每 10 度，身體表面離中心多遠（角色空間；+z 是前面） */
function measure(model, root) {
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), v = new THREE.Vector3(), pts = [];
  model.traverse(o => { if (!(o.isMesh || o.isSkinnedMesh) || !o.visible) return; let q = o; while (q) { if (!q.visible) return; q = q.parent; }
    const pos = o.geometry.attributes.position, si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight, bones = o.skeleton?.bones;
    /* 手臂不算：模型是 T 字姿勢，手臂平舉在肩膀旁邊，算進去圍巾會變超大一圈 */
    const armB = bones ? bones.map(b => /Arm|Hand/.test(b.name)) : null;
    for (let i = 0; i < pos.count; i++) {
      if (armB && si) { let best = 0, bw = -1; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; best = si.getComponent(i, j); } } if (armB[best]) continue; }
      o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(inv); pts.push(v.x, v.y, v.z); } });
  return pts;
}
export function bodyProfile(model, root, yLo, yHi) {
  const pts = measure(model, root), step = 0.01, nY = Math.ceil((yHi - yLo) / step) + 1;
  /* 中心線：每一層用正中間（|x| < 5 公分）的前後範圍取中點 */
  const zmin = new Float32Array(nY).fill(9), zmax = new Float32Array(nY).fill(-9);
  for (let i = 0; i < pts.length; i += 3) { const k = Math.round((pts[i + 1] - yLo) / step); if (k < 0 || k >= nY || Math.abs(pts[i]) > 0.05) continue; zmin[k] = Math.min(zmin[k], pts[i + 2]); zmax[k] = Math.max(zmax[k], pts[i + 2]); }
  const cz = new Float32Array(nY); let last = 0; for (let k = nY - 1; k >= 0; k--) { if (zmax[k] > zmin[k]) last = (zmin[k] + zmax[k]) / 2; cz[k] = last; }
  for (let k = 0; k < nY; k++) if (!(zmax[k] > zmin[k])) { let j = k; while (j < nY - 1 && !(zmax[j] > zmin[j])) j++; cz[k] = cz[j]; }
  const R = new Float32Array(nY * NB);
  for (let i = 0; i < pts.length; i += 3) { const k = Math.round((pts[i + 1] - yLo) / step); if (k < 0 || k >= nY) continue; const x = pts[i], z = pts[i + 2] - cz[k], r = Math.hypot(x, z), b = ((Math.round(Math.atan2(x, z) / (Math.PI * 2) * NB) % NB) + NB) % NB; if (r > R[k * NB + b]) R[k * NB + b] = r; }
  /* 空的格子（模型比較稀疏）用旁邊的補 */
  for (let k = 0; k < nY; k++) for (let b = 0; b < NB; b++) if (!R[k * NB + b]) { for (let d = 1; d < NB / 2; d++) { const a = R[k * NB + (b + d) % NB], c = R[k * NB + (b - d + NB) % NB]; if (a || c) { R[k * NB + b] = Math.max(a, c); break; } } }
  /* 半徑：附近 ±2 公分、±10 度裡最外面的（表面不平的地方也不會穿進去） */
  const r = (y, ang) => { const kf = (y - yLo) / step, k0 = Math.max(0, Math.min(nY - 1, Math.round(kf))), bf = ang / (Math.PI * 2) * NB, b0 = Math.round(bf); let m = 0;
    for (let dk = -2; dk <= 2; dk++) { const k = Math.max(0, Math.min(nY - 1, k0 + dk)); for (let db = -1; db <= 1; db++) m = Math.max(m, R[k * NB + (((b0 + db) % NB) + NB) % NB]); } return m; };
  const c = y => cz[Math.max(0, Math.min(nY - 1, Math.round((y - yLo) / step)))];
  /* 身體表面上的一點：高度 y、角度 ang（0 = 正前方）、再往外 off */
  const at = (y, ang, off = 0) => { const d = r(y, ang) + off; return V(Math.sin(ang) * d, y, c(y) + Math.cos(ang) * d); };
  return { r, c, at };
}

/* 一條沿著點走的管子 */
function tube(pts, rad, m, closed = false, seg) { const cur = new THREE.CatmullRomCurve3(pts, closed, 'centripetal'); const g = new THREE.TubeGeometry(cur, seg || pts.length * 3, rad, 8, closed); const o = new THREE.Mesh(g, m); o.castShadow = true; return o; }
/* 一條扁扁的布（圍巾尾巴、領帶）：沿著點走，寬 w、厚 t；寬的方向貼著身體 */
function ribbon(pts, w, t, m) {
  const g = new THREE.Group();
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = a.distanceTo(b), s = new THREE.Mesh(new THREE.BoxGeometry(w, L + t * 0.9, t), m); s.position.copy(a).add(b).multiplyScalar(0.5);
    const up = b.clone().sub(a).normalize(), out = V(s.position.x, 0, s.position.z).normalize(), side = new THREE.Vector3().crossVectors(up, out).normalize(), fwd = new THREE.Vector3().crossVectors(side, up).normalize();
    s.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, fwd)); s.castShadow = true; g.add(s); }
  return g;
}
/* 繞脖子一圈的點：高度 y（可以前面往下垂 dip）、貼著表面再往外 off */
function loop(P, y, off, dip = 0, n = 28, pow = 1.6) { const pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 - Math.PI, f = Math.max(0, Math.cos(a)), yy = y - dip * Math.pow(f, pow); pts.push(P.at(yy, a, off)); } return pts; }

export const NECK_STYLES = {
  1: { n: '針織圍巾', c: '#d8564a', f: '#f3e3d0' }, 7: { n: '條紋長圍巾', c: '#f2efe6', s: '#5b7fb8' }, 8: { n: '格紋圍巾', c: '#b8423c', s: '#2e3e5c' },
};
/* chin：下巴底部的高度；返回一個角色空間的 Group */
export function buildNeckwear(nk, P, chin) {
  const g = new THREE.Group(), yN = chin - 0.012; /* 脖子根：下巴正下方 */
  if (nk === 1 || nk === 7 || nk === 8) { /* 圍巾：貼著脖子圍一圈（粗 3.2 公分），左前方垂下兩條尾巴，貼著胸口 */
    const S = NECK_STYLES[nk], main = mat(S.c), alt = mat(S.s || S.f), th = 0.032;
    g.add(tube(loop(P, yN, th * 0.75, 0.012), th, main, true, 64));
    g.add(tube(loop(P, yN - th * 1.3, th * 0.7, 0.018), th * 0.85, main, true, 64)); /* 圍兩圈，比較蓬 */
    const tail = (a0, len, sw) => { const pts = []; for (let i = 0; i <= 5; i++) { const y = yN - th * 1.6 - len * i / 5, a = a0 + sw * i / 5; pts.push(P.at(y, a, th * 1.15 + 0.004 * i)); } return pts; };
    [[-0.32, 0.2, -0.05], [-0.12, 0.16, 0.06]].forEach(([a0, len, sw], j) => { const pts = tail(a0, len, sw); g.add(ribbon(pts, 0.07, 0.022, main));
      if (S.s) for (let i = 1; i < 5; i += 2) { const q = pts[i].clone().lerp(pts[i + 1], 0.5); const b = ribbon([pts[i].clone().lerp(q, 0.4), q], 0.072, 0.024, alt); g.add(b); } /* 條紋／格紋 */
      const e = pts[5], d = pts[5].clone().sub(pts[4]).normalize(); g.add(ribbon([e, e.clone().addScaledVector(d, 0.03)], 0.074, 0.026, mat(S.f || S.s))); }); /* 尾巴的流蘇 */
  }
  if (nk === 2) { const cols = ['#f7a6c0', '#fbf6ea', '#f6d77a', '#f58a6a']; loop(P, yN - 0.01, 0.03, 0.09, 22).forEach((p, i) => { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 0), mat(cols[i % 4])); f.position.copy(p); f.rotation.set(i, i * 2, 0); g.add(f); }); } /* 花環 */
  if (nk === 3) loop(P, yN - 0.008, 0.012, 0.07, 30).forEach(p => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 8, 6), mat('#fbf8f2', '#2a2826')); b.position.copy(p); g.add(b); }); /* 珍珠 */
  if (nk === 4 || nk === 11) { const pts = loop(P, yN - 0.008, 0.012, 0.07, 30), gold = mat('#f2c94c', '#3a2a00'); g.add(tube(pts, 0.006, gold, true, 90));
    const front = P.at(yN - 0.008 - 0.07 - 0.022, 0, 0.016);
    if (nk === 4) { const h = heart(0.026, mat('#e8506a', '#4a0a1a')); h.position.copy(front); g.add(h); }
    else { const s = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.03, 10), mat('#f6e6da')); s.position.copy(front); s.rotation.x = Math.PI; s.scale.z = 0.4; g.add(s); } } /* 金項鍊＋愛心／貝殼 */
  if (nk === 5) { const c = mat('#2c3e6a'), p = P.at(yN - 0.035, 0, 0.012); [-1, 1].forEach(s => { const w = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.05, 4), c); w.position.copy(p).add(V(0.028 * s, 0, 0)); w.rotation.z = -Math.PI / 2 * s; w.scale.z = 0.45; g.add(w); }); const k = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), c); k.position.copy(p).add(V(0, 0, 0.004)); g.add(k); } /* 領結 */
  if (nk === 6 || nk === 9) { const c = mat(nk === 6 ? '#e9b04a' : '#f2a0b8'); g.add(tube(loop(P, yN, 0.016, 0.01), 0.016, c, true, 60));
    const tri = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.09, 3), c); tri.position.copy(P.at(yN - 0.05, 0, 0.012)); tri.rotation.x = Math.PI; tri.scale.z = 0.25; g.add(tri); } /* 小領巾／絲巾 */
  if (nk === 10) { const c = mat('#7a2a3a'), knot = P.at(yN - 0.022, 0, 0.012), zf = Math.max(...[0, 1, 2, 3, 4, 5].map(i => P.at(yN - 0.04 - i * 0.032, 0, 0.012).z)), pts = [0, 1, 2, 3, 4].map(i => V(0, yN - 0.04 - i * 0.032, zf + i * 0.002)); /* 領帶直直垂下，貼著胸口最凸的地方（不會一節一節） */ /* 領帶：貼著胸口往下 */
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.03, 0.02), c); k.position.copy(knot); g.add(k); g.add(ribbon(pts, 0.045, 0.012, c)); const tip = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.03, 4), c); tip.position.copy(pts[4]).add(V(0, -0.012, 0)); tip.rotation.set(Math.PI, Math.PI / 4, 0); tip.scale.z = 0.35; g.add(tip); }
  return g;
}
function heart(r, m) { const s = new THREE.Shape(); s.moveTo(0, -r); s.bezierCurveTo(r * 1.6, r * 0.2, r * 0.6, r * 1.3, 0, r * 0.5); s.bezierCurveTo(-r * 0.6, r * 1.3, -r * 1.6, r * 0.2, 0, -r); const g = new THREE.ExtrudeGeometry(s, { depth: r * 0.4, bevelEnabled: false }); g.translate(0, 0, -r * 0.2); return new THREE.Mesh(g, m); }
