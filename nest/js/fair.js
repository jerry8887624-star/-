// 遊樂園、海邊咖啡館、潮池：模型擺設、碰撞、遊樂設施的運轉（照共同時鐘，兩支手機看到的角度一樣）、座位的位置
import * as THREE from '../vendor/three.module.min.js';
import { standH } from './terrain.js';
import { one, fitTop, topAt, TABLE_OVER, animal, mixers, CIRCLES, BOXES } from './models.js';

/* 位置都在平地上（量過）；ry：模型正面（+z）朝哪裡 */
export const FAIR = {
  wheel: { x: -7, z: -21, ry: 0, s: 0.6 },
  cups: { x: -27, z: 22.5, ry: 0, s: 0.55 },
  carousel: { x: -18.8, z: 25.6, ry: 0, s: 0.55 },
  cotton: { x: -22.9, z: 21.8, ry: 0, s: 0.62 },
  cafe: { x: -35.2, z: 16, ry: -Math.PI / 2, s: 0.8 },
  tables: [{ x: -39.4, z: 13.9 }, { x: -39.4, z: 18.1 }],
  pool: { x: -43, z: 9.5, s: 1.5 },
};
/* 運轉表：先停下來讓人上下（load 秒），再轉（run 秒）；每一輪剛好轉整數圈，停下來時同一個車廂／杯子／木馬回到上車的地方 */
export const RIDE = { wheel: { load: 14, run: 64, rev: 1 }, cups: { load: 12, run: 28, rev: 2 }, carousel: { load: 12, run: 32, rev: 2 } };
export function rideState(k, now = Date.now() / 1000) {
  const R = RIDE[k], P = R.load + R.run, n = Math.floor(now / P), ph = now - n * P, running = ph >= R.load, p = running ? (ph - R.load) / R.run : 0;
  const e = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p); /* 慢慢開始、慢慢停 */
  return { n, ph, running, p, e, left: running ? 0 : R.load - ph, next: running ? P - ph : 0 };
}
const F = {}; /* 載入後的模型與節點 */
export function fairParts() { return F; }

function stopAuto(o) { /* one() 會自動播動畫：遊樂設施改成自己照時鐘轉 */ for (let i = mixers.length - 1; i >= 0; i--) if (mixers[i].getRoot() === o) { mixers[i].stopAllAction(); mixers.splice(i, 1); } }
/* 從上往下打一條線，量某個物件在 (x, z) 的表面高度 */
const _rc = new THREE.Raycaster(), _dn = new THREE.Vector3(0, -1, 0);
function surfaceY(obj, x, z, fromY) { obj.updateMatrixWorld(true); _rc.set(new THREE.Vector3(x, fromY, z), _dn); _rc.far = 30; const h = _rc.intersectObject(obj, true)[0]; return h ? h.point.y : null; }

export async function buildFair(S, W) {
  const A = FAIR, jobs = [];
  jobs.push(one(S, 'ferris-wheel-ca5b0b', A.wheel.x, A.wheel.z, A.wheel.ry, A.wheel.s).then(o => { if (!o) return; stopAuto(o); F.wheel = o; F.wheelNode = o.getObjectByName('wheel'); F.gondolas = []; for (let i = 0; i < 12; i++) F.gondolas.push(o.getObjectByName('gondola-' + i)); }));
  jobs.push(one(S, 'spinning-teacup-ride-878c01', A.cups.x, A.cups.z, A.cups.ry, A.cups.s).then(o => { if (!o) return; stopAuto(o); F.cups = o; F.turntable = o.getObjectByName('turntable'); F.cupNodes = []; for (let i = 1; i <= 6; i++) F.cupNodes.push(o.getObjectByName('cup-' + i)); }));
  jobs.push(one(S, 'carousel-39cbc8', A.carousel.x, A.carousel.z, A.carousel.ry, A.carousel.s).then(o => { if (!o) return; stopAuto(o); F.carousel = o; F.platform = o.getObjectByName('platform'); F.hOuter = o.getObjectByName('horses-outer'); F.hInner = o.getObjectByName('horses-inner'); F.hOuterY = F.hOuter.position.y; F.hInnerY = F.hInner.position.y; }));
  jobs.push(one(S, 'cotton-candy-cart-b6ab7d', A.cotton.x, A.cotton.z, A.cotton.ry, A.cotton.s).then(o => { F.cotton = o; }));
  jobs.push(one(S, 'kafeneio-25e357', A.cafe.x, A.cafe.z, A.cafe.ry, A.cafe.s).then(o => { if (o) { stopAuto(o); F.cafe = o; } }));
  F.chairs = [];
  /* 小圓桌＋咖啡椅（椅背在 -z）＋每桌一支咖啡陽傘（插在靠海那一側） */
  F.tables = []; A.tables.forEach((t, i) => { jobs.push(one(S, 'bistro-table-877a6d', t.x, t.z, 0, 1.0).then(o => { F.tables[i] = o; })); [-1, 1].forEach(sd => { const cz = t.z + sd * 0.62; jobs.push(one(S, 'bistro-chair-7c354d', t.x, cz, sd > 0 ? Math.PI : 0, 1.0).then(o => { F.chairs[i * 2 + (sd > 0 ? 1 : 0)] = o; })); });
    jobs.push(one(S, 'cafe-parasol-61a313', t.x - 0.95, t.z, 0, 0.78, { col: 0.12 })); });
  /* 咖啡館擴充：吧台的甜點櫃＋咖啡機、門口的冰淇淋櫃、柱子上的黑板菜單、拱門下的吊盆、兩邊的橄欖盆栽 */
  const pY = 0.71; /* 拱廊地板高 */
  jobs.push(one(S, 'pastry-display-case-8bcce5', -35.8, 16.0, -Math.PI / 2, 0.62, { y: pY }).then(async o => { if (!o) return; F.pastry = o; const top = topAt(o, -35.75, 16.0); if (top != null) await one(S, 'espresso-machine-a2db84', -35.7, 16.1, -Math.PI / 2, 0.5, { y: top }); }));
  jobs.push(one(S, 'gelato-display-freezer-07eb8f', -37.6, 19.9, -Math.PI / 2, 0.72, { col: 0.5 }));
  jobs.push(one(S, 'chalkboard-menu-board-a24d9d', -36.86, 16.0, -Math.PI / 2, 0.62, { y: pY - 0.2 }));
  [14.6, 17.4].forEach(z => jobs.push(one(S, 'hanging-plant-basket-66a002', -37.0, z, 0, 0.55, { y: pY - 0.45 })));
  [[-37.4, 12.3], [-37.4, 21.0]].forEach(([x, z]) => jobs.push(one(S, 'potted-olive-tree-7eee05', x, z, 0.5, 0.7, { col: 0.35 })));
  jobs.push(one(S, 'rock-pool-937f01', A.pool.x, A.pool.z, 0.4, A.pool.s).then(o => { if (o) F.pool = o; }));
  /* 碰撞：遊樂設施整台圍起來（上下車用跳的，跟彈跳床一樣），其他照模型形狀（world.js 的 solidify） */
  CIRCLES.push([A.cups.x, A.cups.z, 6 * A.cups.s + 0.1], [A.carousel.x, A.carousel.z, 4.95 * A.carousel.s + 0.1], [A.pool.x, A.pool.z, 0.62 * A.pool.s]);
  const ws = A.wheel.s; BOXES.push([A.wheel.x - 8.2 * ws, A.wheel.z - 3.75 * ws, A.wheel.x + 8.2 * ws, A.wheel.z + 3.4 * ws]); /* 摩天輪：前面留一條上車的平台 */
  await Promise.all(jobs);
  /* 螃蟹：在潮池附近爬來爬去 */
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; animal(S, 'shore-crab-6889f5', A.pool.x + Math.cos(a) * 1.6, A.pool.z + Math.sin(a) * 1.6, { s: 2.4, roam: 2.2, speed: 0.25, walk: 'Walk Sideways' }); }
  W.fair = F; initSeats(); return F;
}

/* ---------- 座位（模型裡的位置，載入後量一次） ---------- */
function initSeats() {
  /* 咖啡館的桌子：照椅子座面定桌面高度（Q 版角色坐下來，桌面在手肘的高度），F.tableTop 給點的飲料放 */
  F.tableTop = []; FAIR.tables.forEach((t, i) => { const tb = F.tables?.[i], ch = F.chairs?.[i * 2]; if (!tb || !ch) return; const seat = topAt(ch, ch.position.x, ch.position.z, ch.position.y + 2); if (seat == null) return; fitTop(tb, seat + TABLE_OVER); F.tableTop[i] = topAt(tb, t.x, t.z, seat + 2) ?? seat + TABLE_OVER; });
  /* 摩天輪：停的時候在最下面的那個車廂 */
  if (F.wheel) { tickFair(0, true); F.wheel.updateMatrixWorld(true); let low = 0, ly = 1e9; F.gondolas.forEach((g, i) => { const y = g.getWorldPosition(new THREE.Vector3()).y; if (y < ly) { ly = y; low = i; } }); F.gIdx = low;
    const g = F.gondolas[low], body = g.children[0], gp = g.getWorldPosition(new THREE.Vector3()), s = FAIR.wheel.s, right = new THREE.Vector3(Math.cos(FAIR.wheel.ry), 0, -Math.sin(FAIR.wheel.ry));
    F.gSeat = [-1, 1].map(sd => { const x = gp.x + right.x * sd * 0.4, z = gp.z + right.z * sd * 0.4, y = surfaceY(body, x, z, gp.y - 0.05) ?? gp.y - 1.4 * s; return g.worldToLocal(new THREE.Vector3(x, y, z)); }); }
  /* 咖啡杯：最靠近正面的杯子，兩個人坐在杯子裡的兩邊 */
  if (F.cups) { tickFair(0, true); F.cups.updateMatrixWorld(true); let best = 0, bz = -1e9; F.cupNodes.forEach((c, i) => { const p = c.getWorldPosition(new THREE.Vector3()), f = (p.x - FAIR.cups.x) * Math.sin(FAIR.cups.ry) + (p.z - FAIR.cups.z) * Math.cos(FAIR.cups.ry); if (f > bz) { bz = f; best = i; } }); F.cIdx = best;
    const c = F.cupNodes[best], cp = c.getWorldPosition(new THREE.Vector3()), top = cp.y + 3;
    F.cSeat = [-1, 1].map(sd => { const x = cp.x + sd * 0.42, z = cp.z, y = surfaceY(c, x, z, top) ?? cp.y + 0.3; return c.worldToLocal(new THREE.Vector3(x, y, z)); }); }
  /* 旋轉木馬：外圈最靠近樓梯的兩匹木馬（照模型的頂點分出每一匹；壓縮過的模型要先換成世界座標） */
  if (F.carousel && F.hOuter) { tickFair(0, true); F.carousel.updateMatrixWorld(true); const mesh = F.hOuter.children[0], P = mesh.geometry.attributes.position, v = new THREE.Vector3(), cx = FAIR.carousel.x, cz = FAIR.carousel.z, pts = [];
    for (let i = 0; i < P.count; i += 2) { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); pts.push([Math.atan2(v.z - cz, v.x - cx), Math.hypot(v.x - cx, v.z - cz), v.y]); }
    const angs = pts.map(q => q[0]).sort((a, b) => a - b), gaps = []; for (let i = 0; i < angs.length; i++) { const a = angs[i], b = i + 1 < angs.length ? angs[i + 1] : angs[0] + Math.PI * 2; if (b - a > 0.1) gaps.push((a + b) / 2); }
    const r = pts.reduce((s2, q) => s2 + q[1], 0) / pts.length, horses = [];
    for (let i = 0; i < gaps.length; i++) { let a0 = gaps[i], a1 = gaps[(i + 1) % gaps.length]; if (a1 <= a0) a1 += Math.PI * 2; const a = (a0 + a1) / 2, tx = -Math.sin(a), tz = Math.cos(a);
      const wx = cx + Math.cos(a) * r + tx * 0.14, wz = cz + Math.sin(a) * r + tz * 0.14, y = surfaceY(mesh, wx, wz, 30); if (y == null) continue; /* 從木馬背上往下量：避開中間的柱子 */
      /* 馬頭朝哪邊：背上面高起來的部分（脖子＋頭）在切線的哪一側；柱子在正中間，不算 */
      let hs = 0; for (const q of pts) { let da = q[0] - a; da = Math.atan2(Math.sin(da), Math.cos(da)); if (Math.abs(da) > (a1 - a0) / 2) continue; const off = da * q[1]; if (q[2] > y + 0.12 && q[2] < y + 1.2 && Math.abs(off) > 0.1) hs += off; }
      const head = hs >= 0 ? 1 : -1, bx = cx + Math.cos(a) * r - tx * 0.16 * head, bz = cz + Math.sin(a) * r - tz * 0.16 * head, by = surfaceY(mesh, bx, bz, 30) ?? y; /* 坐在柱子後面的馬鞍上（不是坐在脖子上） */
      const loc = mesh.worldToLocal(new THREE.Vector3(bx, by, bz)); horses.push({ a, local: loc, y: by, head, front: (Math.cos(a) * r) * Math.sin(FAIR.carousel.ry) + (Math.sin(a) * r) * Math.cos(FAIR.carousel.ry) }); }
    horses.sort((p2, q) => q.front - p2.front); F.horses = horses; F.hPick = horses.slice(0, 2); }
}
/* ---------- 每一格：照時鐘轉 ---------- */
export function tickFair(now, force) {
  if (!F.wheel && !F.cups && !F.carousel) return; const t = force ? 0 : now;
  if (F.wheelNode) { const s = force ? { n: 0, e: 0, running: false } : rideState('wheel', t), ang = (s.n + (s.running ? s.e : 0)) * Math.PI * 2 * RIDE.wheel.rev; F.wheelNode.rotation.z = -ang; F.gondolas.forEach(g => { g.rotation.z = ang; }); } /* 車廂反著轉，一直保持正正的 */
  if (F.turntable) { const s = force ? { n: 0, e: 0, running: false } : rideState('cups', t), ang = (s.n + (s.running ? s.e : 0)) * Math.PI * 2 * RIDE.cups.rev; F.turntable.rotation.y = ang; F.cupNodes.forEach((c, i) => { c.rotation.y = -ang * 2 + i; }); }
  if (F.platform) { const s = force ? { n: 0, e: 0, running: false, p: 0 } : rideState('carousel', t), ang = (s.n + (s.running ? s.e : 0)) * Math.PI * 2 * RIDE.carousel.rev, bob = s.running ? Math.sin(s.p * Math.PI * 16) * 0.22 * Math.sin(s.p * Math.PI) : 0;
    F.platform.rotation.y = ang; if (F.hOuter) F.hOuter.position.y = F.hOuterY + bob; if (F.hInner) F.hInner.position.y = F.hInnerY - bob; }
}
/* 座位現在在世界的哪裡：{ x, y, z, ry }（slot 0／1：兩個人各一個位置） */
const _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
export function seatOf(k, slot) {
  if (k === 'wheel' && F.gSeat) { const g = F.gondolas[F.gIdx]; g.updateMatrixWorld(true); g.localToWorld(_w.copy(F.gSeat[slot])); const ry = FAIR.wheel.ry + (slot ? -Math.PI / 2 : Math.PI / 2); return { x: _w.x, y: _w.y, z: _w.z, ry }; } /* 面對面坐 */
  if (k === 'cups' && F.cSeat) { const c = F.cupNodes[F.cIdx]; c.updateMatrixWorld(true); c.localToWorld(_w.copy(F.cSeat[slot])); const cp = c.getWorldPosition(new THREE.Vector3()); return { x: _w.x, y: _w.y, z: _w.z, ry: Math.atan2(cp.x - _w.x, cp.z - _w.z) }; }
  if (k === 'carousel' && F.hPick?.[slot]) { const h = F.hPick[slot], m = F.hOuter.children[0]; m.updateMatrixWorld(true); m.localToWorld(_w.copy(h.local)); m.getWorldQuaternion(_q); _e.setFromQuaternion(_q, 'YXZ'); const cx = FAIR.carousel.x, cz = FAIR.carousel.z, ra = Math.atan2(_w.z - cz, _w.x - cx); return { x: _w.x, y: _w.y, z: _w.z, ry: Math.atan2(-Math.sin(ra), Math.cos(ra)) + (h.head < 0 ? Math.PI : 0) }; } /* 沿著圓圈的切線，臉朝馬頭那一邊 */
  return null;
}
/* 上車的地方（設施外面、站得到的地方） */
export function gateOf(k) {
  const A = FAIR[k]; if (!A) return null; const fx = Math.sin(A.ry || 0), fz = Math.cos(A.ry || 0);
  if (k === 'wheel') return { x: A.x + fx * 2.9 * A.s / 0.6, z: A.z + fz * 2.9 * A.s / 0.6, ry: (A.ry || 0) + Math.PI };
  const R = k === 'cups' ? 6 * A.s + 0.75 : 5.75 * A.s + 0.75; return { x: A.x + fx * R, z: A.z + fz * R, ry: (A.ry || 0) + Math.PI };
}
