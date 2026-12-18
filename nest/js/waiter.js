// 店員：點了東西 → 在吧台做 → 端著托盤沿固定路線走到桌邊 → 把東西放到客人面前的桌上 → 走回吧台。
// 每一家店（海邊咖啡館、教堂旁的燭光晚餐）各有一位店員，路線、吧台、桌子位置都是量過的。
// 時間軸照時鐘（Date.now）算：兩支手機看到的一樣，手機切到背景再回來，店員也在該在的地方。
import * as THREE from '../vendor/three.module.min.js';
import { Avatar } from './char.js';
import { CIRCLES } from './models.js';
import { standH } from './terrain.js';

const SPEED = 1.25, PUT = 1.1;
const all = [];

/* cfg：look 造型、home {x,z,ry} 吧台後面站的位置、faceBar 做東西時面向哪、route(table) 去程路線（最後一點是桌邊）、
   table {x,z,top}、spot(slot) 那個位置的東西放哪、floorY(x,z) 地板高度、prep 做多久（秒） */
export function makeWaiter(scene, cfg) {
  const av = new Avatar(cfg.look), home = cfg.home, table = cfg.table, prep = cfg.prep ?? 5;
  av.root.position.set(home.x, cfg.floorY(home.x, home.z), home.z); av.root.rotation.y = home.ry; scene.add(av.root); CIRCLES.push([home.x, home.z, 0.3]);
  let queue = [], cur = null, state = { x: home.x, z: home.z, ry: home.ry };
  const onTable = [null, null];
  const W = {
    av,
    /* items = [{ slot, make() }]（slot：0 / 1 兩個座位），一趟最多端兩份 */
    order(items, onServed) { if (!items.length) return false; queue.push({ items, onServed }); return true; },
    /* 這個位置點的東西還在路上嗎 */
    pending(slot) { return queue.some(o => o.items.some(i => i.slot === slot)) || !!(cur && !cur.put && cur.items.some(i => i.slot === slot && !i.cancel)); },
    /* 客人離開：還沒做的取消；已經端出來的，走到桌邊不會放下，原樣端回去；桌上的收掉 */
    cancel(slot) { queue.forEach(o => { o.items = o.items.filter(i => i.slot !== slot); }); queue = queue.filter(o => o.items.length); if (cur) cur.items.forEach(i => { if (i.slot === slot) i.cancel = 1; }); if (onTable[slot]) { onTable[slot].parent?.remove(onTable[slot]); onTable[slot] = null; } },
    /* 桌上這個位置的東西 */
    onTable(slot) { return onTable[slot] || null; },
    tick(dt) {
      const now = Date.now() / 1000; let moving = false;
      if (!cur && queue.length) { cur = { ...queue.shift(), t0: now }; cur.P = cfg.route(table); cur.walk = pathLen(cur.P) / SPEED; }
      /* 還在做的時候另一個人也點了：一起做、一趟端兩份（不會跑兩趟） */
      while (cur && !cur.go && queue.length && cur.items.length + queue[0].items.length <= 2 && !queue[0].items.some(i => cur.items.some(j => j.slot === i.slot))) { const o = queue.shift(), a = cur.onServed, b = o.onServed; cur.items = cur.items.concat(o.items); cur.onServed = () => { a?.(); b?.(); }; }
      if (cur) {
        const c = cur; c.t = now - c.t0; const t1 = prep, t2 = t1 + c.walk, t3 = t2 + PUT, t4 = t3 + c.walk;
        if (c.items.every(i => i.cancel) && c.t < t1) { c.t0 = now - t4; c.t = t4; av.emote(null, 0); } /* 還在做就被取消：不用端出去 */
        /* 放到桌上：時間到了就一定會放（就算手機在背景、一下子跳過這段） */
        if (!c.put && c.t > t2 + PUT * 0.55) { c.put = 1; let any = 0;
          c.items.forEach(i => { if (i.cancel || !i.obj) return; any = 1; const o = i.obj; o.parent?.remove(o); const [x, z, ry] = cfg.spot(i.slot); if (onTable[i.slot]) onTable[i.slot].parent?.remove(onTable[i.slot]); o.position.set(x, table.top, z); o.rotation.set(0, ry || 0, 0); scene.add(o); onTable[i.slot] = o; });
          if (any) { av.reach(false); av.setItem(null); av.emote('agree', 1.2); c.onServed?.(); } }
        if (c.t < t1) { if (!c.prep) { c.prep = 1; state = { x: home.x, z: home.z, ry: cfg.faceBar }; av.emote('interact', prep); } } /* 轉身向吧台做 */
        else if (c.t < t2) { if (!c.go) { c.go = 1; c.tray = trayWith(c.items.filter(i => !i.cancel)); av.emote(null, 0); av.setItem(c.tray); av.reach(true); } state = along(c.P, (c.t - t1) * SPEED); moving = true; }
        else if (c.t < t3) { if (!c.at) { c.at = 1; const P = c.P[c.P.length - 1]; state = { x: P[0], z: P[1], ry: Math.atan2(table.x - P[0], table.z - P[1]) }; } }
        else if (c.t < t4) { if (!c.back) { c.back = 1; if (av.item) av.reach(true); } state = along(c.P.slice().reverse(), (c.t - t3) * SPEED); moving = true; }
        else { state = { x: home.x, z: home.z, ry: home.ry }; av.reach(false); av.setItem(null); cur = null; }
      }
      av.root.position.set(state.x, cfg.floorY(state.x, state.z), state.z);
      const dr = Math.atan2(Math.sin(state.ry - av.root.rotation.y), Math.cos(state.ry - av.root.rotation.y)); av.root.rotation.y += dr * Math.min(1, dt * 10); /* 轉彎是慢慢轉 */
      av.update(dt, moving);
    },
  };
  all.push(W); return W;
}
export function tickWaiters(dt) { for (const w of all) w.tick(dt); }

function pathLen(P) { let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return L; }
function along(P, d) { for (let i = 1; i < P.length; i++) { const L = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (d <= L || i === P.length - 1) { const t = Math.min(1, d / (L || 1)); return { x: P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, z: P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t, ry: Math.atan2(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) }; } d -= L; } return { x: P[0][0], z: P[0][1], ry: 0 }; }
/* 托盤（圓的、木頭色）：一兩份放在上面，端著走 */
function trayWith(items) { const g = new THREE.Group(), tr = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.015, 18), new THREE.MeshToonMaterial({ color: '#b98a5e' })); tr.position.set(0, 0.02, 0.12); g.add(tr); items.forEach((i, k) => { i.obj = i.make(); i.obj.scale.setScalar(items.length > 1 ? 0.8 : 1); i.obj.position.set(items.length > 1 ? (k ? 0.075 : -0.075) : 0, 0.028, 0.12); g.add(i.obj); }); return g; }

/* 杯子：底部在 y=0（放到桌上剛好貼著桌面），上面一圈飲料的顏色 */
const _white = new THREE.MeshToonMaterial({ color: '#f7f2e8' });
export function cupOf(col) { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.11, 12), _white); b.position.y = 0.055; g.add(b); const d = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.005, 12), new THREE.MeshToonMaterial({ color: col })); d.position.y = 0.1; g.add(d); g.userData.col = col; return g; }
/* 盤子：白色圓盤，上面的菜（food = [[顏色, 大小, x, z, 高]...]）；吃一口就少一點，吃完剩空盤 */
export function plateOf(food) { const g = new THREE.Group(), p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.018, 18), _white); p.position.y = 0.009; g.add(p); const f = new THREE.Group(); f.name = 'food'; food.forEach(([col, r, x, z, h]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshToonMaterial({ color: col })); m.scale.y = h ?? 0.5; m.position.set(x, 0.018 + r * (h ?? 0.5) * 0.7, z); f.add(m); }); g.add(f); g.userData.food = food; return g; }

/* ---------- 海邊咖啡館 ---------- */
/* 店員站在門廊的吧台後面；路線避開門廊前的兩根柱子，從柱子中間走下台階；門廊邊緣 15 公分內慢慢上下台階（不會瞬間跳 11 公分） */
const PORCH = { x0: -36.8, x1: -35.5, z0: 13.3, z1: 18.7, y: 0.71 };
function porchY(x, z) { const g = standH(x, z); if (z < PORCH.z0 || z > PORCH.z1 || x > PORCH.x1) return g; const d = x - PORCH.x0; return d >= 0.15 ? PORCH.y : d <= -0.15 ? g : g + (PORCH.y - g) * (d + 0.15) / 0.3; }
export function cafeWaiter(scene, T, top) {
  return makeWaiter(scene, { look: { gender: 'f', hair: 3, hairColor: 2, skin: 1, outfit: 26, glasses: 0, head: 0, eye: 2, mouth: 1, cheek: 1, acc: 0, hat: 0, neck: 0, ear: 0 }, /* 咖啡師圍裙 */
    home: { x: -36.5, z: 16.0, ry: -Math.PI / 2 }, faceBar: Math.PI / 2, prep: 5, floorY: porchY, table: { x: T.x, z: T.z, top },
    route: t => [[-36.5, 16.0], [-36.45, 14.6], [-37.15, 14.4], [t.x + 0.72, t.z + 0.05]],
    spot: s => [T.x, T.z + (s ? 0.26 : -0.26), 0] }); /* 杯子放在那個人面前、桌子靠他的那一邊 */
}
