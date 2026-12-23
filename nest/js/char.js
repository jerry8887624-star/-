// 方案 C 的角色：Polyfork 的身體（有骨架、真實動作）＋我們自己做的 Q 版大頭
// 身體：Polyfork 人物（CC BY 4.0），用頂點顏色換衣服顏色、換膚色、藏起手上的道具
// 動作：Quaternius（CC0）的坐、吃、澆水、跳舞…放在 anims/；走路、待機、跑步、大笑從 Polyfork 線上讀取（沒網路時用備用動作）
// 抱抱、親親、牽手、揮手這些沒有現成動作，用程式把手臂轉到指定方向
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import * as SkeletonUtils from '../vendor/SkeletonUtils.js';
import { Avatar as HeadMaker, HAIR_COLORS, SKINS, heartMesh, HATS, NECKS, EARS } from './avatar.js';
import { toonGrad } from './models.js';
import { bodyProfile, buildNeckwear } from './neckwear.js';

export { HAIRS, HAIR_COLORS, SKINS, HEADS, EYES, MOUTHS, CHEEKS, ACCS, GLASSES, GLASSES_P, HATS, NECKS, EARS, heartMesh } from './avatar.js';

// ---------- 身體（衣服） ----------
// 每個身體列出顏色區塊：skin 皮膚、top 上衣、bottom 褲子、print 圖案、hide 手上的道具（藏起來）
const BODIES = {
  tee: { id: 'neighborhood-child-8cc5ac', skin: ['daaf87'], top: ['d27f69'], bottom: ['3f4a58'] },
  hoodie: { id: 'teen-player-37865e', skin: ['d5b192'], top: ['3d9679', '38896f', '3b8e73'], print: ['d1a737'], bottom: ['302f2f'] },
  sweater: { id: 'kite-kid-0a7d70', skin: ['dbad8b'], top: ['b54f46', 'a3473f', 'a84941', 'a84a40', 'a84a41', 'bf463e'], bottom: ['6683a1', '718fab', '6683a2'], hide: ['b7845a', 'c4a990', '9a6e49', 'dfdde0'] },
  long: { id: 'student-in-a-hoodie-7c8223', skin: ['dcb490'], top: ['d1c8bd', 'c6bdb2', 'beb5aa', 'c3baaf', 'f0ede9'], bottom: ['56534f', '4b4946'], hide: ['6e4f39', '4a494b', 'e7e3dd', '6a4b32', '292a2c'] },
  street: { id: 'street-skater-4ee28b', skin: ['d7a47d'], top: ['5c554c'], print: ['d8673d', '5e92b7', '37373d', 'c5bbaa'], bottom: ['8e9fa7', '83939d'], hide: ['c74333', '8c959d', '242427', 'c8945e', '2e2e30', 'dfaf3d', '508ebf'] },
  /* 新身體：模型的每個部位有名字（attach-coat-mesh…），用名字分：帽子、頭髮、眼鏡、手上的道具藏起來，body 最多的顏色＝皮膚 */
  holiday: { id: 'holidaymaker-in-a-sun-2ba5e5', auto: 1 }, pool: { id: 'pool-guest-78b655', auto: 1 }, cardigan: { id: 'player-in-a-cardigan-b558c9', auto: 1 },
  longcoat: { id: 'graduate-student-945ef0', auto: 1 }, trench: { id: 'passenger-ac425a', auto: 1 }, sailor: { id: 'school-student-385134', auto: 1 },
  aloha: { id: 'slot-tourist-08b37d', auto: 1 }, wintercoat: { id: 'spectator-d086fe', auto: 1 }, plaid: { id: 'student-with-backpack-65d2b4', auto: 1 },
  vest: { id: 'schoolkid-da94c1', auto: 1 }, hiker: { id: 'backpacker-f56207', auto: 1 }, safari: { id: 'park-ranger-c1697e', auto: 1 },
  waistcoat: { id: 'cocktail-server-eb211b', auto: 1 }, blazer: { id: 'front-desk-clerk-99f0c2', auto: 1 }, yukata: { id: 'townswoman-5ca8b5', auto: 1 },
  knit: { id: 'motel-clerk-950c39', auto: 1 }, puffer: { id: 'parent-chaperone-79e535', auto: 1 }, apron: { id: 'barista-505240', auto: 1 },
  wetsuit: { id: 'swimmer-in-a-wetsuit-9fca8f', auto: 1 }, witch: { id: 'kid-witch-01c770', auto: 1 }, gardener: { id: 'village-gardener-9f7af6', auto: 1 },
  skier: { id: 'skier-e7ad44', auto: 1 }, skisuit: { id: 'piste-patroller-cef4c2', auto: 1 }, parka: { id: 'lift-operator-899cf8', auto: 1 }, overcoat: { id: 'commuter-381e7f', auto: 1 },
  scuba: { id: 'scuba-diver-bdd1c8', auto: 1 }, lifeguard: { id: 'lifeguard-321302', auto: 1 },
  tux: { id: 'el-catr-n-be48ea', auto: 1 }, gown: { id: 'high-roller-9d0aa1', auto: 1 }, attendant: { id: 'flight-attendant-befaf4', auto: 1 }, whitesuit: { id: 'lounge-crooner-ad77ec', auto: 1 },
  magician: { id: 'stage-magician-2ecd48', auto: 1 }, rosegown: { id: 'la-catrina-b427ca', auto: 1 }, cheer: { id: 'cheerleader-90875e', auto: 1 }, dotdress: { id: 'china-cueca-dancer-c1707a', auto: 1 },
};
// 衣服：kind = 'casual' 休閒、'pj' 睡衣、'couple' 情侶裝（兩個人穿一樣）
export const OUTFITS = [
  { name: '珊瑚色T恤', kind: 'casual', body: 'tee' },
  { name: '綠色帽T', kind: 'casual', body: 'hoodie' },
  { name: '紅色毛衣', kind: 'casual', body: 'sweater' },
  { name: '米色大學T', kind: 'casual', body: 'long' },
  { name: '街頭T恤', kind: 'casual', body: 'street' },
  { name: '天藍T恤', kind: 'casual', body: 'tee', top: '#78aee0', bottom: '#d8cbaa' },
  { name: '鵝黃帽T', kind: 'casual', body: 'hoodie', top: '#eec850', bottom: '#5a6a8a', print: '#ffffff' },
  { name: '粉紅睡衣', kind: 'pj', body: 'hoodie', top: '#f59ab4', bottom: '#f59ab4', print: '#ffffff', cap: '#f59ab4' },
  { name: '天藍睡衣', kind: 'pj', body: 'hoodie', top: '#86b8ea', bottom: '#86b8ea', print: '#ffffff', cap: '#86b8ea' },
  { name: '小雞睡衣', kind: 'pj', body: 'sweater', top: '#f8d050', bottom: '#f8d050', cap: '#f8d050' },
  { name: '情侶白T', kind: 'couple', body: 'tee', top: '#f8f6f0', bottom: '#4a6a9a', heart: true },
  { name: '情侶粉帽T', kind: 'couple', body: 'hoodie', top: '#f4a6bc', bottom: '#4a4f5a', print: '#ffffff', heart: true },
  { name: '情侶紅毛衣', kind: 'couple', body: 'sweater', top: '#c8323c', bottom: '#3a4a6a', heart: true },
  /* ↓ 新衣服（只能往後加：存檔記的是編號）。price：0 直接能穿，其他用島幣買；tint：把某個部位整件換色（保留原本的明暗） */
  { name: '度假亞麻衫', kind: 'island', body: 'holiday', price: 0 },
  { name: '亞麻衫・天藍', kind: 'island', body: 'holiday', price: 120, tint: { coat: '#a9cfe8' } },
  { name: '夏威夷花襯衫', kind: 'island', body: 'aloha', price: 0 },
  { name: '海邊罩衫', kind: 'island', body: 'pool', price: 0 },
  { name: '罩衫・蜜桃', kind: 'island', body: 'pool', price: 120, tint: { coat: '#f6c3b0' } },
  { name: '潛水衣', kind: 'island', body: 'wetsuit', price: 150 },
  { name: '芥末黃開襟衫', kind: 'casual', body: 'cardigan', price: 0 },
  { name: '開襟衫・湖水綠', kind: 'casual', body: 'cardigan', price: 120, tint: { coat: '#86c4b2' } },
  { name: '開襟衫・奶茶', kind: 'casual', body: 'cardigan', price: 120, tint: { coat: '#cdb092' } },
  { name: '格紋襯衫＋後背包', kind: 'casual', body: 'plaid', price: 0 },
  { name: '撞色羽絨背心', kind: 'casual', body: 'vest', price: 0 },
  { name: '奶油黃針織衫', kind: 'casual', body: 'knit', price: 0 },
  { name: '針織衫・薰衣草', kind: 'casual', body: 'knit', price: 120, tint: { coat: '#c4b2e2' } },
  { name: '咖啡師圍裙', kind: 'casual', body: 'apron', price: 0 },
  { name: '園藝工作服', kind: 'casual', body: 'gardener', price: 0 },
  { name: '米白長大衣', kind: 'out', body: 'longcoat', price: 200 },
  { name: '長大衣・炭灰', kind: 'out', body: 'longcoat', price: 200, tint: { coat: '#5c5f68' } },
  { name: '駝色風衣', kind: 'out', body: 'trench', price: 250 },
  { name: '風衣・經典黑', kind: 'out', body: 'trench', price: 250, tint: { coat: '#2e2e33' } },
  { name: '海軍藍水手服', kind: 'out', body: 'sailor', price: 180 },
  { name: '水手服・純白', kind: 'out', body: 'sailor', price: 180, tint: { coat: '#eef0f3' } },
  { name: '黑色西裝外套', kind: 'out', body: 'blazer', price: 220 },
  { name: '酒紅背心套裝', kind: 'out', body: 'waistcoat', price: 220 },
  { name: '卡其獵裝', kind: 'out', body: 'safari', price: 150 },
  { name: '登山背包客', kind: 'out', body: 'hiker', price: 150 },
  { name: '海軍藍大衣＋圍巾', kind: 'season', body: 'wintercoat', price: 200 },
  { name: '橘色羽絨外套', kind: 'season', body: 'puffer', price: 0 },
  { name: '羽絨外套・草莓粉', kind: 'season', body: 'puffer', price: 150, tint: { top: '#f2a9bf' } },
  { name: '和風浴衣', kind: 'season', body: 'yukata', price: 300 },
  { name: '小巫師斗篷', kind: 'season', body: 'witch', price: 180 },
  { name: '情侶花襯衫', kind: 'couple', body: 'aloha', price: 0 },
  { name: '情侶風衣', kind: 'couple', body: 'trench', price: 300 },
  /* 0.35：冬季、潛水／海灘、約會正裝、更多情侶裝 */
  { name: '海軍藍滑雪外套', kind: 'winter', body: 'skier', price: 0 },
  { name: '滑雪外套・櫻花粉', kind: 'winter', body: 'skier', price: 150, tint: { coat: '#f2a9bf' } },
  { name: '滑雪外套・奶油白', kind: 'winter', body: 'skier', price: 150, tint: { coat: '#efe8da' } },
  { name: '紅色滑雪連身裝', kind: 'winter', body: 'skisuit', price: 180 },
  { name: '長版派克大衣', kind: 'winter', body: 'parka', price: 220 },
  { name: '派克大衣・燕麥', kind: 'winter', body: 'parka', price: 220, tint: { coat: '#d8c7a8' } },
  { name: '灰色大衣＋圍巾', kind: 'winter', body: 'overcoat', price: 200 },
  { name: '大衣・駝色', kind: 'winter', body: 'overcoat', price: 200, tint: { coat: '#b98d5e' } },
  { name: '水肺潛水裝', kind: 'island', body: 'scuba', price: 0 },
  { name: '救生員', kind: 'island', body: 'lifeguard', price: 0 },
  { name: '救生員・珊瑚紅', kind: 'island', body: 'lifeguard', price: 120, tint: { top: '#f0786a' } },
  { name: '黑色燕尾禮服', kind: 'date', body: 'tux', price: 300 },
  { name: '白色西裝', kind: 'date', body: 'whitesuit', price: 280 },
  { name: '魔術師禮服', kind: 'date', body: 'magician', price: 260 },
  { name: '翡翠綠晚禮服', kind: 'date', body: 'gown', price: 300 },
  { name: '晚禮服・香檳金', kind: 'date', body: 'gown', price: 300, tint: { coat: '#e8d3a2' } },
  { name: '玫瑰紅晚禮服', kind: 'date', body: 'rosegown', price: 300 },
  { name: '海軍藍小洋裝', kind: 'date', body: 'attendant', price: 240 },
  { name: '圓點舞裙', kind: 'date', body: 'dotdress', price: 220 },
  { name: '天藍啦啦隊裙', kind: 'date', body: 'cheer', price: 200 },
  { name: '情侶滑雪外套', kind: 'couple', body: 'skier', price: 250, tint: { coat: '#c8323c' }, heart: true },
  { name: '情侶派克大衣', kind: 'couple', body: 'parka', price: 280, heart: true },
  { name: '情侶潛水裝', kind: 'couple', body: 'scuba', price: 200, heart: true },
  { name: '情侶救生員', kind: 'couple', body: 'lifeguard', price: 150, heart: true },
];
export const KIND_NAMES = { casual: '日常', island: '海島度假', out: '外出', winter: '冬季', date: '約會正裝', season: '季節節慶', pj: '睡衣', couple: '情侶裝' };
const CASUAL = OUTFITS.map((o, i) => (o.kind === 'casual' || o.kind === 'island') && !o.price ? i : -1).filter(i => i >= 0); /* 隨機只抽免費的 */
const freeOf = (arr, chance) => { const f = arr.map((x, i) => i && !x.p ? i : -1).filter(i => i > 0); return Math.random() < chance ? f[Math.floor(Math.random() * f.length)] : 0; };

export function randomLook(gender) {
  const g = gender || (Math.random() < 0.5 ? 'f' : 'm'), r = n => Math.floor(Math.random() * n);
  const fh = [1, 2, 3, 4, 6, 8, 9, 10], mh = [0, 5, 0, 7, 8];
  return { gender: g, hair: g === 'f' ? fh[r(fh.length)] : mh[r(mh.length)], hairColor: Math.random() < 0.8 ? r(4) : r(HAIR_COLORS.length), skin: r(3),
    outfit: CASUAL[r(CASUAL.length)], glasses: Math.random() < 0.15 ? 1 + r(2) : 0, head: 0, eye: r(5), mouth: r(5), cheek: Math.random() < 0.75 ? 0 : 1 + r(2), acc: 0, hat: freeOf(HATS, 0.35), neck: freeOf(NECKS, 0.2), ear: freeOf(EARS, 0.25) };
}

// ---------- 載入 ----------
const loader = new GLTFLoader(), bodyCache = new Map();
/* 下載失敗會重試（iPhone 更新完的那一刻，離線快取正在切換，偶爾會拿不到檔案）；失敗不會被記住，下次再要時重新下載 */
const retry = (fn, n = 4, wait = 700) => fn().catch(e => n > 1 ? new Promise(r => setTimeout(r, wait)).then(() => retry(fn, n - 1, wait * 2)) : Promise.reject(e));
function loadBody(id) {
  if (!bodyCache.has(id)) bodyCache.set(id, retry(() => loader.loadAsync(`models/chars/${id}.glb`)).catch(e => { bodyCache.delete(id); throw e; }));
  return bodyCache.get(id);
}
export function preloadBodies(looks) { return Promise.all(looks.map(l => loadBody(BODIES[OUTFITS[l.outfit % OUTFITS.length].body].id).catch(() => null))); }

// 動作：本機的（CC0）與線上的（Polyfork）
const LOCAL = ['Sitting', 'Sitting talking', 'Talking', 'Arms folded', 'Interact', 'Pick up', 'Crouch', 'Eating', 'Planting', 'Watering', 'Walk formal', 'Jog', 'Dance', 'Leaning on rail', 'Phone call', 'Harvesting', 'Idle', 'Walk', 'Run', 'Laughing', 'Agree']; /* 走路、待機也放在自己這邊：以前要連到 polyfork.dev 才有，連不到時會換成「雙手抱胸」的動作，看起來駝背、怪怪的 */
const ONLINE = ['Idle', 'Walk', 'Run', 'Laughing', 'Agree'];
const FALLBACK = { Idle: 'Arms folded', Walk: 'Walk formal', Run: 'Jog', Laughing: 'Talking', Agree: 'Talking' };
const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const rawCache = new Map();
function getRaw(name) {
  if (!rawCache.has(name)) {
    const url = LOCAL.includes(name) ? `anims/anim-${slug(name)}.json` : `https://polyfork.dev/cdn/anim-${slug(name)}.json`;
    rawCache.set(name, retry(() => fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }), LOCAL.includes(name) ? 4 : 2)
      .catch(() => { if (LOCAL.includes(name)) rawCache.delete(name); return FALLBACK[name] ? getRaw(FALLBACK[name]) : null; }));
  }
  return rawCache.get(name);
}
export function preloadClips() { return Promise.all([...ONLINE, 'Sitting', 'Dance', 'Eating', 'Watering', 'Planting', 'Pick up', 'Talking', 'Arms folded'].map(getRaw)); }
function toClip(raw, name, bones, restHipsY) {
  const tracks = [];
  for (const [bn, values] of Object.entries(raw.tracks)) { const b = bones[bn]; if (b && values.length) tracks.push(new THREE.QuaternionKeyframeTrack(`${b.uuid}.quaternion`, raw.times.slice(), Float32Array.from(values))); }
  const h = bones.Hips, ratio = restHipsY / 0.95, pos = new Float32Array(raw.hips.length);
  for (let i = 0; i < raw.hips.length; i += 3) { pos[i] = h.position.x; pos[i + 1] = restHipsY + raw.hips[i + 1] * ratio; pos[i + 2] = h.position.z; }
  tracks.push(new THREE.VectorKeyframeTrack(`${h.uuid}.position`, raw.times.slice(), pos));
  return new THREE.AnimationClip(name, -1, tracks);
}

// ---------- 顏色 ----------
const _c = new THREE.Color();
const hexOf = (r, g, b) => _c.setRGB(r, g, b, THREE.LinearSRGBColorSpace).getHexString();
function near(hex, list) { const a = parseInt(hex, 16); for (const h of list) { const b = parseInt(h, 16); if (Math.abs((a >> 16) - (b >> 16)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255)) < 14) return h; } return null; }
/* 新身體：照部位名字處理 */
const HIDE_PART = /^(hair|hat|eyes|face|lefthand|righthand)$/;
const partOf = o => { let q = o; while (q) { const m = /attach-(\w+?)-mesh/.exec(q.name || ''); if (m) return m[1]; if (/^body/i.test(q.name || '')) return 'body'; q = q.parent; } return 'body'; };
const csum = h => parseInt(h.slice(0, 2), 16) + parseInt(h.slice(2, 4), 16) + parseInt(h.slice(4, 6), 16);
function recolorAuto(model, out, skinHex) {
  const meshes = []; model.traverse(o => { if (o.isSkinnedMesh || o.isMesh) meshes.push(o); });
  const count = {}; /* 每個部位最多的顏色 */
  meshes.forEach(o => { const part = partOf(o); if (HIDE_PART.test(part)) { o.visible = false; return; } o.geometry = o.geometry.clone(); const col = o.geometry.attributes.color; if (!col) return; const c = count[part] || (count[part] = {}); for (let i = 0; i < col.count; i++) { const h = hexOf(col.getX(i), col.getY(i), col.getZ(i)); c[h] = (c[h] || 0) + 1; } });
  const main = p => { const c = count[p]; if (!c) return null; let best = null; for (const h in c) if (!best || c[h] > c[best]) best = h; return best; };
  const skinBase = main('body'), tint = Object.entries(out.tint || {}).map(([p, t]) => [p, main(p), t]).filter(x => x[1]);
  meshes.forEach(o => { if (!o.visible) return; const col = o.geometry.attributes.color; if (!col) return; const part = partOf(o), tt = tint.find(x => x[0] === part);
    for (let i = 0; i < col.count; i++) { const h = hexOf(col.getX(i), col.getY(i), col.getZ(i));
      let base = null, target = null; if (skinBase && near(h, [skinBase])) { base = skinBase; target = skinHex; } else if (tt) { base = tt[1]; target = tt[2]; }
      if (!target) continue; const k = Math.min(1.3, (csum(h) + 1) / (csum(base) + 1)); _c.set(target); col.setXYZ(i, Math.min(1, _c.r * k), Math.min(1, _c.g * k), Math.min(1, _c.b * k)); }
    col.needsUpdate = true; });
}
function recolor(model, spec, out, skinHex) {
  if (spec.auto) return recolorAuto(model, out, skinHex);
  const zones = [['skin', skinHex], ['top', out.top], ['bottom', out.bottom], ['print', out.print]];
  model.traverse(o => {
    if (!o.isSkinnedMesh && !o.isMesh) return;
    o.geometry = o.geometry.clone();
    const col = o.geometry.attributes.color, pos = o.geometry.attributes.position; if (!col) return;
    let anchor = -1;
    for (let i = 0; i < col.count; i++) {
      const hex = hexOf(col.getX(i), col.getY(i), col.getZ(i));
      if (spec.hide && near(hex, spec.hide)) { // 手上的道具：縮成一點
        if (anchor < 0) anchor = i; pos.setXYZ(i, pos.getX(anchor), pos.getY(anchor), pos.getZ(anchor)); continue;
      }
      for (const [zone, target] of zones) {
        if (!target || !spec[zone]) continue; const base = near(hex, spec[zone]); if (!base) continue;
        // 保留原本的深淺差別
        const sum = h => parseInt(h.slice(0, 2), 16) + parseInt(h.slice(2, 4), 16) + parseInt(h.slice(4, 6), 16);
        const k = Math.min(1.25, (sum(hex) + 1) / (sum(base) + 1));
        _c.set(target); _c.r = Math.min(1, _c.r * k); _c.g = Math.min(1, _c.g * k); _c.b = Math.min(1, _c.b * k);
        col.setXYZ(i, _c.r, _c.g, _c.b); break;
      }
    }
    col.needsUpdate = true; pos.needsUpdate = true;
  });
}

// ---------- 角色 ----------
const NECK_Y = 0.86;      // 脖子（頭骨）離地高度：決定身體大小
const HEAD_SIZE = 0.6;    // Q 版頭的大小
const HIP_SEAT = 0.306;   // 坐下時屁股離腳底的高度（main.js 的 HIP）
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const LAP = [-0.02, 0.06, 0.2];                 // 腿上放東西的位置（相對屁股）
export const GUITAR = { scale: 0.62, tilt: 0.42, neck: [0.34, 0.16] }; // 吉他：大小、琴頸往上翹的角度、左手握的位置
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Avatar {
  constructor(look) {
    this.root = new THREE.Group();
    this.body = new THREE.Group(); this.root.add(this.body);
    this.t = Math.random() * 10; this.pose = 'stand'; this.handSide = 0; this.reaching = false; this.leanSide = 0;
    this.emoteKind = null; this.emoteT = 0; this.emoteDur = 0; this.clipEmote = null; this.ready = false;
    this.w = {}; // 各個手動姿勢的權重（平滑過渡）
    this.handSlot = new THREE.Group(); this.item = null;
    this.lap = new THREE.Group(); this.root.add(this.lap); this.lapItem = null; // 抱在腿上的東西（吉他）
    this.lastPos = new THREE.Vector3(); this.speed = 0;
    // 影子
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.01; this.root.add(sh); this.shadow = sh;
    this.setLook(look);
  }

  async setLook(look) {
    this.look = { ...look }; const token = this._tok = Symbol(); this._lookAt = performance.now();
    const out = OUTFITS[(look.outfit | 0) % OUTFITS.length], spec = BODIES[out.body];
    const g = await loadBody(spec.id).catch(() => null); if (!g || token !== this._tok) return;
    // 換掉舊的身體
    if (this.model) { this.body.remove(this.model); this.mixer?.stopAllAction(); }
    const model = SkeletonUtils.clone(g.scene); this.model = model;
    const skinHex = SKINS[(look.skin | 0) % SKINS.length];
    recolor(model, spec, out, skinHex);
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGrad() });
    model.traverse(o => { if (o.isMesh) { o.material = mat; o.frustumCulled = false; o.userData.avatar = this; } });
    const bones = {}; model.traverse(o => { if (o.isBone && !bones[o.name]) bones[o.name] = o; }); this.bones = bones;
    // 每一格先把骨頭放回原位，再套動作與手動姿勢（不然沒有動畫軌道的骨頭會一直累加轉動）
    this.bind = Object.values(bones).map(b => [b, b.quaternion.clone()]);
    // 縮放：脖子高度一樣
    model.updateMatrixWorld(true); const hp = bones.Head.getWorldPosition(new THREE.Vector3());
    const sc = NECK_Y / hp.y; model.scale.setScalar(sc); this.modelScale = sc;
    this.body.add(model);
    // 裝頭、愛心之前先把身體擺正（躺著、坐著、盪鞦韆時換衣服，頭才不會歪掉）
    const keep = { rr: this.root.rotation.clone(), br: this.body.rotation.clone(), bp: this.body.position.clone() };
    this.root.rotation.set(0, 0, 0); this.body.rotation.set(0, 0, 0); this.body.position.set(0, 0, 0); this.root.updateMatrixWorld(true);
    // 換上 Q 版頭：原本的頭縮到看不見，我們的頭掛在頭骨上
    const hb = bones.Head; hb.scale.setScalar(0.01); model.updateMatrixWorld(true);
    const maker = new HeadMaker({ ...look, outfit: 0, acc: look.acc | 0, neck: 0 }), head = maker.head; head.parent.remove(head); head.position.set(0, 0, 0);
    const holder = new THREE.Group(); holder.add(head); hb.add(holder);
    const hw = hb.getWorldPosition(new THREE.Vector3()), tgt = hw.clone().add(V(0, HEAD_SIZE * 0.33, 0.01));
    holder.position.copy(hb.worldToLocal(tgt.clone()));
    hb.getWorldQuaternion(_q); this.root.getWorldQuaternion(_q2); holder.quaternion.copy(_q.invert().multiply(_q2));
    const ws = hb.getWorldScale(new THREE.Vector3()); holder.scale.setScalar(HEAD_SIZE / 0.84 / ws.x);
    this.head = head; this.headHolder = holder; this.halo = maker.halo;
    /* 項鍊／圍巾：量這件衣服的脖子和胸口，貼著身體做，掛在胸口的骨頭上（跟著身體動） */
    const nk = (look.neck | 0) % NECKS.length; this.neckwear = null;
    if (nk) { const chin = this.root.worldToLocal(tgt.clone()).y - 0.42 * 0.95 * HEAD_SIZE / 0.84, P = bodyProfile(model, this.root, chin - 0.4, chin + 0.03), nw = buildNeckwear(nk, P, chin), sp = bones.Spine2 || bones.Neck;
      const hold = new THREE.Group(); sp.add(hold); hold.applyMatrix4(new THREE.Matrix4().copy(sp.matrixWorld).invert().multiply(this.root.matrixWorld)); hold.add(nw); this.neckwear = hold; nw.traverse(o => { if (o.isMesh) o.userData.avatar = this; }); }
    head.traverse(o => { if (o.isMesh) o.userData.avatar = this; });
    // 睡帽、情侶裝的愛心
    if (out.cap) { const capG = new THREE.Group(), cm = new THREE.MeshToonMaterial({ color: out.cap, gradientMap: toonGrad() }); const cone = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.62, 16, 1, true), cm); cone.position.y = 0.5; cone.rotation.z = -0.35; capG.add(cone); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.07, 8, 20), new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGrad() })); rim.rotation.x = Math.PI / 2; rim.position.y = 0.22; capG.add(rim); const pom = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), rim.material); pom.position.set(0.32, 0.74, 0); capG.add(pom); capG.position.y = 0.12; head.add(capG); }
    if (out.heart) { const h = heartMesh(0.1, new THREE.MeshToonMaterial({ color: '#ff5a8a', gradientMap: toonGrad() })); h.position.set(0, -0.02, 0.17); const sp = bones.Spine2; const holderH = new THREE.Group(); holderH.add(h); sp.add(holderH); sp.getWorldQuaternion(_q); this.root.getWorldQuaternion(_q2); holderH.quaternion.copy(_q.invert().multiply(_q2)); const s2 = sp.getWorldScale(new THREE.Vector3()); holderH.scale.setScalar(1 / s2.x); }
    this.root.rotation.copy(keep.rr); this.body.rotation.copy(keep.br); this.body.position.copy(keep.bp); this.root.updateMatrixWorld(true);
    // 手上的東西
    bones.RightHand.add(this.handSlot); const hs = bones.RightHand.getWorldScale(new THREE.Vector3()); this.handSlot.scale.setScalar(1 / hs.x);
    // 動作
    this.mixer = new THREE.AnimationMixer(model); this.actions = {}; this.cur = null;
    const restY = bones.Hips.position.y;
    const names = [...ONLINE, ...LOCAL.filter(n => n !== 'Walk formal' && n !== 'Jog')];
    const raws = await Promise.all(names.map(getRaw)); if (token !== this._tok) return;
    names.forEach((n, i) => { if (raws[i]) this.actions[n] = this.mixer.clipAction(toClip(raws[i], n, bones, restY)); });
    this.play('Idle', 0); this.mixer.update(Math.random() * 3);
    this.ready = true;
  }
  play(name, fade = 0.25, ts = 1) {
    const a = this.actions?.[name]; if (!a) return; a.timeScale = ts;
    if (this.cur === a) return; a.reset().play(); if (this.cur) this.cur.crossFadeTo(a, fade, false); else a.fadeIn(fade); this.cur = a;
  }

  // ---- 跟舊版一樣的介面 ----
  emote(kind, dur = 1.6) {
    const clipMap = { dance: 'Dance', laugh: 'Laughing', eat: 'Eating', water: 'Watering', plant: 'Planting', pickup: 'Pick up', talk: 'Talking', crouch: 'Crouch', interact: 'Interact', harvest: 'Harvesting', phone: 'Phone call', lean_rail: 'Leaning on rail', sittalk: 'Sitting talking', fold: 'Arms folded', agree: 'Agree' };
    // 動作＋手的姿勢一起：蹲下摸狗
    const COMBO = { petdog: ['Idle', 'petdog'] };
    if (COMBO[kind]) { this.clipEmote = COMBO[kind][0]; this.emoteKind = COMBO[kind][1]; }
    else if (clipMap[kind]) { this.clipEmote = clipMap[kind]; this.emoteKind = null; } else { this.emoteKind = kind; this.clipEmote = null; }
    this.emoteT = 0; this.emoteDur = dur;
  }
  setPose(p) { this.pose = p || 'stand'; }
  holdHand(side) { this.handSide = side | 0; }
  setItem(obj) { if (this.item) this.handSlot.remove(this.item); this.item = obj || null; if (obj) this.handSlot.add(obj); }
  setLap(obj) { if (this.lapItem) this.lap.remove(this.lapItem); this.lapItem = obj || null; if (obj) this.lap.add(obj); }
  reach(on) { this.reaching = !!on; }
  dig() { this.digT = 0.5; this.emoteT = 0; }
  holdUmbrella(on) { this.umb = !!on; }
  lean(side) { this.leanSide = side | 0; }
  kneel() {} hold() {}

  // 把骨頭（到子骨頭的方向）轉向角色空間的某個方向；w = 0..1
  aim(name, child, dir, w, fr) {
    if (w < 0.01) return; const b = this.bones[name], c = this.bones[child]; if (!b || !c) return;
    b.getWorldPosition(_v1); c.getWorldPosition(_v2); const cur = _v2.sub(_v1).normalize();
    (fr || this.root).getWorldQuaternion(_q2); /* fr：用哪個座標系（躺著時用身體本身，才會沿著身體方向） */ const want = dir.clone().normalize().applyQuaternion(_q2);
    _q.setFromUnitVectors(cur, want);                        // 世界空間的轉動
    b.getWorldQuaternion(_q3); _q3.premultiply(_q);           // 新的世界朝向
    b.parent.getWorldQuaternion(_q2); _q2.invert().multiply(_q3); // 換回父骨頭空間
    b.quaternion.slerp(_q2, w); b.updateMatrixWorld(true);
  }
  // 兩段手臂伸到角色空間的某一點（簡單 IK）；pole：手肘往哪邊彎
  ik(up, lo, hand, tgt, pole, w) {
    if (w < 0.01) return; const B = this.bones; if (!B[up] || !B[lo] || !B[hand]) return;
    const sh = B[up].getWorldPosition(new THREE.Vector3()), el = B[lo].getWorldPosition(new THREE.Vector3()), hd = B[hand].getWorldPosition(new THREE.Vector3());
    const a = sh.distanceTo(el), b = el.distanceTo(hd), T = this.root.localToWorld(tgt.clone());
    this.root.getWorldQuaternion(_q2); const iq = _q2.clone().invert();
    const toT = T.clone().sub(sh); const d = Math.min(toT.length(), (a + b) * 0.995); toT.normalize();
    const cosA = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))), sinA = Math.sqrt(1 - cosA * cosA);
    const pw = pole.clone().applyQuaternion(_q2); pw.sub(toT.clone().multiplyScalar(pw.dot(toT))).normalize();
    const elbow = sh.clone().add(toT.clone().multiplyScalar(a * cosA)).add(pw.multiplyScalar(a * sinA));
    this.aim(up, lo, elbow.clone().sub(sh).applyQuaternion(iq), w);
    const e2 = B[lo].getWorldPosition(new THREE.Vector3()); const tt = sh.clone().add(toT.multiplyScalar(d));
    this.aim(lo, hand, tt.sub(e2).applyQuaternion(iq), w);
  }
  // 另一半身上的某一點（世界座標）：骨頭位置＋往他的前／右／上偏移（公尺）
  matePt(bone, fwd = 0, right = 0, up = 0) {
    const M = this.mate, b = M?.bones?.[bone]; if (!b) return null;
    const p = b.getWorldPosition(new THREE.Vector3()); M.root.getWorldQuaternion(_q);
    return p.add(V(-right, up, fwd).applyQuaternion(_q)); // 角色空間 +x 是左邊
  }
  reachTo(up, lo, hand, world, pole, w) { if (!world) return false; this.ik(up, lo, hand, this.root.worldToLocal(world.clone()), pole, w); return true; }
  // 在角色空間繞某軸轉（彎腰、側靠）
  twist(name, axis, ang) {
    if (Math.abs(ang) < 1e-3) return; const b = this.bones[name]; if (!b) return;
    this.root.getWorldQuaternion(_q2); const ax = axis.clone().applyQuaternion(_q2);
    _q.setFromAxisAngle(ax, ang); b.getWorldQuaternion(_q3); _q3.premultiply(_q); b.parent.getWorldQuaternion(_q2); _q2.invert().multiply(_q3); b.quaternion.copy(_q2); b.updateMatrixWorld(true);
  }
  wt(k, on, dt, speed = 8) { speed = typeof speed === 'number' ? speed : 8; const v = this.w[k] || 0; return (this.w[k] = v + ((on ? 1 : 0) - v) * Math.min(1, dt * speed)); }

  update(dt, moving) {
    this.t += dt;
    // 速度：用位置變化算
    const p = this.root.position; const sp = dt > 0 ? Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z) / dt : 0; this.lastPos.copy(p);
    this.speed += (Math.min(sp, 8) - this.speed) * Math.min(1, dt * 8);
    if (this.halo) { this.halo.rotation.y += dt * 1.2; }
    if (!this.model || !this.actions) return;
    const pose = this.pose, seated = pose === 'sit' || pose === 'swing' || pose === 'recline' || pose === 'floor' || pose === 'ride' || pose === 'horse';
    const k = Math.min(1, dt * 8);
    // 1. 選動作
    if (this.emoteKind || this.clipEmote) { this.emoteT += dt; if (this.emoteT > this.emoteDur) { this.emoteKind = null; this.clipEmote = null; } }
    if (seated) this.play('Sitting', 0.3);
    else if (this.yoga) this.play('Arms folded', 0.4, 0.04); /* 瑜伽：身體不要跟著待機動作晃 */
    else if (pose === 'lie' || pose === 'swim') this.play('Arms folded', 0.4, 0.04); // 躺著：動作幾乎停住（原本站姿的晃動躺下來會變成一直抖）
    else if (pose === 'crouch') this.play('Crouch', 0.35, 0.25);
    else if (pose === 'hold' && !this.clipEmote) this.play('Idle', 0.35, 0.35);
    else if (this.clipEmote && this.actions[this.clipEmote]) this.play(this.clipEmote, 0.3);
    else if (moving && this.speed > 0.2) { if (this.speed > 3.6 && this.actions.Run) this.play('Run', 0.2, Math.min(1.5, this.speed / 4.6)); else this.play('Walk', 0.2, Math.max(0.6, Math.min(1.8, this.speed / 1.3))); }
    else this.play(this.reaching ? 'Arms folded' : 'Idle', 0.3);
    for (const [b, q0] of this.bind) b.quaternion.copy(q0);
    this.mixer.update(dt);
    this.model.updateMatrixWorld(true);
    // 2. 坐下時把屁股對到椅子的高度；躺下時整個人往後倒
    const hips = this.bones.Hips; hips.getWorldPosition(_v1); this.model.worldToLocal(_v1);
    const hipY = _v1.y * this.modelScale;
    this.lieAmt = (this.lieAmt || 0) + ((pose === 'lie' ? 1 : 0) - (this.lieAmt || 0)) * k;
    const seatOff = seated ? HIP_SEAT - hipY : 0; this.seatOff = (this.seatOff || 0) + (seatOff - (this.seatOff || 0)) * k;
    let by = this.seatOff + this.lieAmt * 0.16;
    this.swimAmt = (this.swimAmt || 0) + ((pose === 'swim' ? 1 : 0) - (this.swimAmt || 0)) * k;
    this.body.rotation.x = (-Math.PI / 2 + (this.lieTilt || 0)) * this.lieAmt + (Math.PI / 2 - 0.08) * this.swimAmt; /* lieTilt：頭那端抬高一點（吊床）；浮潛：臉朝下趴在水面，頭微微抬起 */
    if (this.swimAmt > 0.5) by += Math.sin(this.t * 1.5) * 0.012; /* 浮在水面上，跟著水輕輕起伏 */
    if (pose === 'swim' && !this.maskG && this.head) this.maskG = snorkelMask(this.head); if (this.maskG) this.maskG.visible = pose === 'swim';
    /* 躺著的小動作：偶爾翻身側躺、伸懶腰、雙手枕在頭後、曲起一隻腳；抱著睡時固定側身面向對方 */
    let roll = 0; const LI = this.lieIdle || (this.lieIdle = { k: null, t: 0, dur: 0, wait: 3 + Math.random() * 4, side: 1, e: 0 });
    if (pose === 'lie' && this.lieAmt > 0.8) {
      if (LI.k) { LI.t += dt; if (LI.t > LI.dur) { LI.k = null; LI.wait = 5 + Math.random() * 7; } }
      else if (!this.emoteKind && !this.clipEmote && (LI.wait -= dt) < 0) {
        const opts = this.lieFace ? ['stretch', 'head'] : ['roll', 'roll', 'stretch', 'head', this.covered ? 'roll' : 'knee'];
        LI.k = opts[Math.floor(Math.random() * opts.length)]; LI.t = 0; LI.side = Math.random() < 0.5 ? -1 : 1;
        LI.dur = { roll: 7 + Math.random() * 7, stretch: 2.8, head: 6 + Math.random() * 6, knee: 5 + Math.random() * 4 }[LI.k];
      }
      LI.e = LI.k ? Math.max(0, Math.min(1, LI.t / 0.9, (LI.dur - LI.t) / 0.9)) : 0;
      roll = this.lieFace ? this.lieFace * 0.85 : LI.k === 'roll' ? LI.side * 0.8 : 0;
    } else { LI.k = null; LI.e = 0; }
    this.lieRoll = (this.lieRoll || 0) + (roll - (this.lieRoll || 0)) * Math.min(1, dt * 2.2);
    this.body.rotation.y = this.lieRoll * this.lieAmt;
    if (this.lieAmt > 0.5) by += Math.sin(this.t * 1.6) * 0.006; // 躺著輕輕的呼吸
    this.shadow.visible = this.lieAmt < 0.3 && (this.swimAmt || 0) < 0.3 && !seated && !this.noBlob; /* noBlob：屋外有真實陰影時不用地上的圓影 */
    // 3. 手動姿勢（覆蓋在動作上）
    const e = this.emoteKind, et = this.emoteT, R = 'RightArm', RF = 'RightForeArm', RH = 'RightHand', L = 'LeftArm', LF = 'LeftForeArm', LH = 'LeftHand';
    const s = (n, on, sp) => this.wt(n, on, dt, sp);
    let w;
    // 坐著：大腿往前、小腿往下（椅子）；坐地上：腳往前伸；斜躺：腳抬高一點
    const LL = [['LeftUpLeg', 'LeftLeg', 'LeftFoot', 1], ['RightUpLeg', 'RightLeg', 'RightFoot', -1]];
    // 騎腳踏車：兩腳輪流踩踏板（有在動才踩）
    this.pedal = (this.pedal || 0) + dt * Math.min(9, this.speed * 1.6);
    if ((w = s('legHorse', pose === 'horse'))) LL.forEach(([u, l, f, sx]) => { this.aim(u, l, V(0.5 * sx, -0.72, 0.42), w); this.aim(l, f, V(0.1 * sx, -1, -0.12), w); }); /* 騎馬：雙腿跨在馬背兩側 */
    if ((w = s('legRide', pose === 'ride'))) LL.forEach(([u, l, f, sx], j) => { const ph = this.pedal + j * Math.PI; this.aim(u, l, V(0.07 * sx, -0.5 + Math.sin(ph) * 0.38, 0.85), w); this.aim(l, f, V(0.03 * sx, -1, -0.05 + Math.cos(ph) * 0.3), w); });
    if ((w = s('legChair', pose === 'sit' || pose === 'swing'))) LL.forEach(([u, l, f, sx]) => { this.aim(u, l, V(0.08 * sx, -0.05, 1), w); this.aim(l, f, V(0.03 * sx, -1, 0.12), w); });
    if ((w = s('legFloor', pose === 'floor'))) LL.forEach(([u, l, f, sx]) => { this.aim(u, l, V(0.12 * sx, 0.02, 1), w); this.aim(l, f, V(0.08 * sx, -0.1, 1), w); });
    if ((w = s('legRecl', pose === 'recline'))) LL.forEach(([u, l, f, sx]) => { this.aim(u, l, V(0.06 * sx, 0.18, 1), w); this.aim(l, f, V(0.04 * sx, -0.35, 1), w); });
    /* 躺平：兩腳伸直、兩手自然放在身體兩側（才不會從被子裡戳出來） */
    const BD = this.body, lk = pose === 'lie' ? this.lieIdle?.k : null, le = this.lieIdle?.e || 0, side = Math.abs(this.lieRoll || 0) > 0.35;
    if ((w = s('legLie', pose === 'lie'))) LL.forEach(([u, l, f, sx]) => { this.aim(u, l, V(0.06 * sx, -1, 0), w, BD); this.aim(l, f, V(0.04 * sx, -1, 0), w, BD); });
    if ((w = s('armLie', pose === 'lie' && !this.emoteKind))) { const ax = this.covered ? 0.16 : 0.3, az = this.covered ? -0.12 : 0.06; this.aim(R, RF, V(-ax, -1, az), w, BD); this.aim(RF, RH, V(-0.1, -1, 0.1), w, BD); this.aim(L, LF, V(ax, -1, az), w, BD); this.aim(LF, LH, V(0.1, -1, 0.1), w, BD); }
    /* 浮潛：兩腳伸直上下交替打水（速度跟著游的快慢），兩手放在身體兩側輕輕划 */
    this.kick = (this.kick || 0) + dt * (2.2 + Math.min(4, this.speed * 5));
    if ((w = s('legSwim', pose === 'swim'))) LL.forEach(([u, l, f, sx], j) => { const ph = Math.sin(this.kick + j * Math.PI); this.aim(u, l, V(0.07 * sx, -1, ph * 0.22), w, BD); this.aim(l, f, V(0.05 * sx, -1, ph * 0.32 - 0.05), w, BD); });
    if ((w = s('armSwim', pose === 'swim' && !this.emoteKind))) { const sc = Math.sin(this.kick * 0.5) * 0.12; this.aim(R, RF, V(-0.32, -1, 0.18 + sc), w, BD); this.aim(RF, RH, V(-0.12, -1, 0.22 + sc), w, BD); this.aim(L, LF, V(0.32, -1, 0.18 - sc), w, BD); this.aim(LF, LH, V(0.12, -1, 0.22 - sc), w, BD); }
    /* 側躺：膝蓋微彎、手往前收 */
    if ((w = s('lieSide', pose === 'lie' && side, 3))) { LL.forEach(([u, l, f, sx]) => { this.aim(u, l, V(0.05 * sx, -0.72, 0.6), w, BD); this.aim(l, f, V(0.03 * sx, -0.85, -0.45), w, BD); }); if (!this.emoteKind) { this.aim(R, RF, V(-0.15, -0.5, 0.85), w, BD); this.aim(RF, RH, V(0.25, -0.4, 0.85), w, BD); this.aim(L, LF, V(0.15, -0.5, 0.85), w, BD); this.aim(LF, LH, V(-0.25, -0.4, 0.85), w, BD); } }
    /* 伸懶腰：兩手舉過頭 */
    if ((w = s('lieStretch', lk === 'stretch' && le > 0.15, 3))) { this.aim(R, RF, V(-0.22, 1, 0.12), w, BD); this.aim(RF, RH, V(-0.08, 1, 0.12), w, BD); this.aim(L, LF, V(0.22, 1, 0.12), w, BD); this.aim(LF, LH, V(0.08, 1, 0.12), w, BD); }
    /* 雙手枕在頭後 */
    if ((w = s('lieHead', lk === 'head' && le > 0.15, 3))) { this.aim(R, RF, V(-0.85, 0.5, 0.05), w, BD); this.aim(RF, RH, V(0.7, 0.45, -0.5), w, BD); this.aim(L, LF, V(0.85, 0.5, 0.05), w, BD); this.aim(LF, LH, V(-0.7, 0.45, -0.5), w, BD); }
    /* 曲起一隻腳 */
    if ((w = s('lieKnee', lk === 'knee' && le > 0.15, 3))) { const [u, l, f, sx] = LL[this.lieIdle.side > 0 ? 0 : 1]; this.aim(u, l, V(0.08 * sx, -0.45, 0.85), w, BD); this.aim(l, f, V(0.03 * sx, -0.7, -0.7), w, BD); }
    if ((w = s('swing', pose === 'swing'))) { this.aim(R, RF, V(-0.22, 1, 0.12), w); this.aim(RF, RH, V(-0.15, 1, 0.1), w); this.aim(L, LF, V(0.22, 1, 0.12), w); this.aim(LF, LH, V(0.15, 1, 0.1), w); }
    /* 站姿挺直一點：原本的待機和走路動作上半身往前傾，配上大頭看起來像駝背 */
    if ((w = s('upright', (pose === 'stand' || pose === 'hold') && !this.yoga))) { this.twist('Spine1', V(1, 0, 0), -0.11 * w); this.twist('Neck', V(1, 0, 0), 0.03 * w); }
    if ((w = s('recline', pose === 'recline'))) this.twist('Spine', V(1, 0, 0), -(this.reclineAng ?? 0.45) * w); // 往後靠的角度（海灘椅比沙發躺得更斜）
    if ((w = s('reach', this.reaching && pose !== 'lie'))) { this.aim(R, RF, V(-0.18, -0.15, 1), w); this.aim(RF, RH, V(-0.05, 0.1, 1), w); this.aim(L, LF, V(0.18, -0.2, 1), w * 0.8); this.aim(LF, LH, V(0.05, 0.05, 1), w * 0.8); }
    // 牽手：靠近對方的那隻手伸到兩個人中間，跟對方的手碰在一起
    const mate = this.mate && this.mate.bones && this.mate.root.visible && this.mate.root.position.distanceTo(this.root.position) < 1.4 ? this.mate : null;
    let mateSide = 0; if (mate) { _v1.copy(mate.root.position); this.root.worldToLocal(_v1); mateSide = _v1.x > 0 ? 1 : -1; }
    const holding = this.handSide !== 0 && !seated && pose !== 'lie';
    if ((w = s('handM', holding && !!mate)) && mate) { /* && mate：對方走遠的那幾格，手還在慢慢放下，這時 mate 已經是空的（以前會出錯，整格畫面壞掉） */
      const a = this.bones.Hips.getWorldPosition(new THREE.Vector3()), b = mate.bones.Hips.getWorldPosition(new THREE.Vector3()), mid = a.add(b).multiplyScalar(0.5); mid.y -= 0.12;
      this.root.getWorldQuaternion(_q); mid.add(V(0, 0, 0.06).applyQuaternion(_q));
      if (mateSide > 0) this.reachTo(L, LF, LH, mid, V(1, -0.6, -0.3), w); else this.reachTo(R, RF, RH, mid, V(-1, -0.6, -0.3), w);
    }
    if ((w = s('handR', holding && !mate && this.handSide < 0))) { this.aim(R, RF, V(-0.42, -0.9, 0.12), w); this.aim(RF, RH, V(-0.35, -0.92, 0.18), w); }
    if ((w = s('handL', holding && !mate && this.handSide > 0))) { this.aim(L, LF, V(0.42, -0.9, 0.12), w); this.aim(LF, LH, V(0.35, -0.92, 0.18), w); }
    if ((w = s('lean', !!this.leanSide))) this.twist('Spine1', V(0, 0, 1), -this.leanSide * 0.2 * w);
    const osc = Math.sin(et * 14);
    if ((w = s('wave', e === 'wave'))) { this.aim(R, RF, V(-0.92, 0.38, 0.12), w); this.aim(RF, RH, V(-0.35 + osc * 0.4, 1, 0.25), w); }
    if ((w = s('cheer', e === 'cheer' || e === 'jump' || this.tramp))) { /* 彈跳床在空中：雙手舉高 */ this.aim(R, RF, V(-0.85, 0.55, 0.1), w); this.aim(RF, RH, V(-0.45, 1, 0.1), w); this.aim(L, LF, V(0.85, 0.55, 0.1), w); this.aim(LF, LH, V(0.45, 1, 0.1), w); }
    if (e === 'jump' || e === 'cheer') by += Math.abs(Math.sin(et * (e === 'jump' ? 7 : 6))) * (e === 'jump' ? 0.3 : 0.15);
    if ((w = s('clap', e === 'clap'))) { const c = 0.35 + Math.sin(et * 18) * 0.25; this.aim(R, RF, V(-0.3, -0.25, 1), w); this.aim(RF, RH, V(c, 0.25, 1), w); this.aim(L, LF, V(0.3, -0.25, 1), w); this.aim(LF, LH, V(-c, 0.25, 1), w); }
    // 抱抱：兩手繞到對方背後（真的抱住）；沒有對方時才用原本的姿勢
    if ((w = s('hugM', e === 'hug' && !!mate))) { this.twist('Spine1', V(1, 0, 0), 0.3 * w); this.reachTo(R, RF, RH, this.matePt('Spine1', -0.05, 0.17, 0.06), V(-1, -0.3, -0.2), w); this.reachTo(L, LF, LH, this.matePt('Spine1', -0.04, -0.17, 0.0), V(1, -0.3, -0.2), w); } /* 身體往前靠，手環到對方腰側、貼著背 */
    if ((w = s('hug', e === 'hug' && !mate))) { this.aim(R, RF, V(-0.5, 0.05, 1), w); this.aim(RF, RH, V(0.85, 0.05, 0.55), w); this.aim(L, LF, V(0.5, 0.05, 1), w); this.aim(LF, LH, V(-0.85, 0.05, 0.55), w); this.twist('Spine1', V(1, 0, 0), 0.12 * w); }
    // 親親：身體往前傾到臉碰在一起；有對方時兩手扶在對方腰上
    if ((w = s('kiss', e === 'kiss'))) { this.twist('Spine1', V(1, 0, 0), 0.32 * w * Math.min(1, et * 3)); if (mate) { this.reachTo(R, RF, RH, this.matePt('Hips', 0.02, 0.15, 0.12), V(-1, -0.8, 0), w); this.reachTo(L, LF, LH, this.matePt('Hips', 0.02, -0.15, 0.12), V(1, -0.8, 0), w); } else { this.aim(R, RF, V(-0.3, -0.8, -0.5), w); this.aim(L, LF, V(0.3, -0.8, -0.5), w); } }
    // 摸頭：手放在對方頭頂上輕輕拍
    if ((w = s('pat', e === 'pat'))) { const top = mate?.head ? mate.head.getWorldPosition(new THREE.Vector3()).add(V(0, 0.3 + Math.sin(et * 12) * 0.04, 0)) : null; if (!this.reachTo(R, RF, RH, top, V(-1, 0.2, -0.3), w)) { this.aim(R, RF, V(-0.15, 0.65, 0.8), w); this.aim(RF, RH, V(0.15, 0.1 + Math.sin(et * 12) * 0.25, 1), w); } }
    if ((w = s('shy', e === 'shy'))) { this.aim(R, RF, V(-0.3, -0.55, 0.75), w); this.aim(RF, RH, V(0.35, 0.92, 0.2), w); this.aim(L, LF, V(0.3, -0.55, 0.75), w); this.aim(LF, LH, V(-0.35, 0.92, 0.2), w); this.twist('Spine1', V(0, 0, 1), Math.sin(et * 3) * 0.12 * w); }
    // 蹲下摸狗：右手往前下方輕輕摸
    // 撐傘：右手舉在肩膀前面
    if ((w = s('umb', this.umb && !seated && pose !== 'lie'))) { this.aim(R, RF, V(-0.3, -0.35, 0.55), w); this.aim(RF, RH, V(-0.05, 0.95, 0.2), w); }
    // 蹲著挖沙：雙手輪流往前下方挖
    if ((w = s('dig', pose === 'crouch'))) { const k = this.digT || 0; this.digT = Math.max(0, k - dt); const f = k > 0 ? Math.sin(et * 14) : 0; this.aim(R, RF, V(-0.2, -0.7, 0.7), w); this.aim(RF, RH, V(-0.05, -0.75 + f * 0.25, 0.6), w); this.aim(L, LF, V(0.2, -0.7, 0.7), w); this.aim(LF, LH, V(0.05, -0.75 - f * 0.25, 0.6), w); }
    // 彎腰摸狗：上半身往前彎、右手往前下方輕輕摸
    if ((w = s('petdog', e === 'petdog'))) { this.twist('Spine', V(1, 0, 0), 0.5 * w); this.twist('Spine1', V(1, 0, 0), 0.35 * w); this.aim(R, RF, V(-0.12, -0.75, 0.65), w); this.aim(RF, RH, V(0, -0.8 + Math.sin(et * 9) * 0.2, 0.6), w); this.aim(L, LF, V(0.25, -0.9, 0.2), w); }
    // 丟球：手往後舉 → 往前甩
    if ((w = s('throw', e === 'throw', 14))) { if (et < 0.35) { this.aim(R, RF, V(-0.3, 0.85, -0.45), w); this.aim(RF, RH, V(-0.1, 1, -0.3), w); } else { this.aim(R, RF, V(-0.2, 0.4, 1), w); this.aim(RF, RH, V(-0.1, 0.25, 1), w); } }
    // 坐著吃東西：手拿到嘴邊
    if ((w = s('eatseat', e === 'eatseat'))) { const k = (Math.sin(et * 3.5) + 1) / 2; this.aim(R, RF, V(-0.15, -0.35, 0.9), w); this.aim(RF, RH, V(0.25, 0.3 + k * 0.65, 0.6 - k * 0.3), w); }
    // 咬耳朵：身體往前傾、右手半遮在嘴邊
    if ((w = s('whisper', e === 'whisper'))) { this.twist('Spine', V(1, 0, 0), 0.22 * w); this.twist('Spine1', V(0, 1, 0), 0.25 * w); this.aim(R, RF, V(-0.3, -0.15, 0.85), w); this.aim(RF, RH, V(0.55, 0.8, 0.25), w); }
    // 彈吉他：左手扶琴頸、右手撥弦
    if ((w = s('strum', e === 'strum'))) {
      // 吉他橫抱在腿上：左手握琴頸（往左伸）、右手在音孔上撥弦，身體微微前傾跟著打拍子
      const lp = this.lap.position, sw = Math.sin(et * 9);
      this.twist('Spine', V(1, 0, 0), (0.18 + sw * 0.02) * w); this.twist('Spine1', V(0, 0, 1), -0.06 * w);
      this.ik(L, LF, LH, V(lp.x + GUITAR.neck[0], lp.y + GUITAR.neck[1], lp.z + 0.1), V(0.3, -1, -0.4), w);
      this.ik(R, RF, RH, V(lp.x - 0.02, lp.y + 0.08 + sw * 0.04, lp.z + 0.14), V(-0.6, -0.2, -1), w);
    }
    // 划船：兩手握住槳柄（位置由 main.js 每格算好，世界座標），身體跟著一推一拉前後擺
    if (this.rowGrip) this._grip = this.rowGrip; // 停槳時手慢慢放下，這段時間用最後的槳柄位置
    if ((w = s('row', e === 'row' && !!this.rowGrip, 6)) && this._grip) {
      const [A, B] = this._grip.map(p => this.root.worldToLocal(p.clone())), [Lp, Rp] = A.x > B.x ? [A, B] : [B, A];
      const lean = Math.max(-0.25, Math.min(0.3, ((Lp.z + Rp.z) / 2 - 0.3) * 0.8));
      this.twist('Spine', V(1, 0, 0), lean * 1.1 * w); this.twist('Spine1', V(1, 0, 0), lean * 0.5 * w);
      this.ik(L, LF, LH, Lp, V(1, -0.7, -0.5), w); this.ik(R, RF, RH, Rp, V(-1, -0.7, -0.5), w);
    }
    /* ===== 瑜伽姿勢：骨盆轉、四肢指向固定方向，最後把最低的手腳貼到地上 ===== */
    let yw = 0; const Y = this.yoga, br = Y ? Math.sin(this.t * 1.57) : 0; /* br：呼吸（4 秒一次） */
    const legs = (uL, lL, uR, lR, ww) => { const [a, b] = LL; this.aim(a[0], a[1], uL, ww); this.aim(a[1], a[2], lL, ww); this.aim(b[0], b[1], uR, ww); this.aim(b[1], b[2], lR, ww); };
    const arms = (uL, lL, uR, lR, ww) => { this.aim(L, LF, uL, ww); this.aim(LF, LH, lL, ww); this.aim(R, RF, uR, ww); this.aim(RF, RH, lR, ww); };
    if ((w = s('yMountain', Y === 'mountain', 3))) { yw = Math.max(yw, w); legs(V(0.06, -1, 0), V(0.04, -1, 0), V(-0.06, -1, 0), V(-0.04, -1, 0), w); const up = 0.85 + br * 0.2; arms(V(0.55, up, 0.05), V(0.35, 1, 0.05), V(-0.55, up, 0.05), V(-0.35, 1, 0.05), w); /* 雙手往上打開成 V，大頭才擋不住 */ }
    if ((w = s('yTree', Y === 'tree', 3))) { yw = Math.max(yw, w); legs(V(0.8, -0.3, 0.45), V(-0.75, -0.6, 0.1), V(-0.03, -1, 0), V(-0.02, -1, 0), w); arms(V(0.5, 0.85, 0.1), V(0.2, 1, 0.1), V(-0.5, 0.85, 0.1), V(-0.2, 1, 0.1), w); this.twist('Hips', V(0, 0, 1), Math.sin(this.t * 0.9) * 0.02 * w); }
    if ((w = s('yWarrior', Y === 'warrior', 3))) { yw = Math.max(yw, w); legs(V(0.12, -0.55, 0.85), V(0.03, -1, 0.05), V(-0.12, -0.75, -0.7), V(-0.05, -0.75, -0.7), w); arms(V(1, 0.08, 0.15), V(1, 0.05, 0.15), V(-1, 0.08, -0.15), V(-1, 0.05, -0.15), w); this.twist('Spine1', V(0, 1, 0), 0.25 * w); }
    if ((w = s('yDog', Y === 'dog', 3))) { yw = Math.max(yw, w); this.twist('Neck', V(1, 0, 0), -0.7 * w); this.twist('Hips', V(1, 0, 0), (1.95 + br * 0.04) * w); legs(V(0.1, -1, -0.4), V(0.06, -1, -0.4), V(-0.1, -1, -0.4), V(-0.06, -1, -0.4), w); arms(V(0.2, -1, 0.42), V(0.16, -1, 0.42), V(-0.2, -1, 0.42), V(-0.16, -1, 0.42), w); } /* 屁股是最高點，身體和手臂一直線往前下撐地 */
    if ((w = s('yCat', Y === 'cat', 3))) { yw = Math.max(yw, w); this.twist('Neck', V(1, 0, 0), -0.7 * w); this.twist('Hips', V(1, 0, 0), 1.57 * w); this.twist('Spine1', V(1, 0, 0), br * 0.32 * w); legs(V(0.12, -1, 0.02), V(0.08, 0, -1), V(-0.12, -1, 0.02), V(-0.08, 0, -1), w); arms(V(0.22, -1, 0.05), V(0.16, -1, 0.05), V(-0.22, -1, 0.05), V(-0.16, -1, 0.05), w); }
    if ((w = s('yChild', Y === 'child', 3))) { yw = Math.max(yw, w); this.twist('Neck', V(1, 0, 0), -0.7 * w); this.twist('Hips', V(1, 0, 0), (1.7 + br * 0.04) * w); legs(V(0.18, -0.6, 0.8), V(0.08, -0.05, -1), V(-0.18, -0.6, 0.8), V(-0.08, -0.05, -1), w); arms(V(0.28, -0.75, 0.75), V(0.22, -0.5, 1), V(-0.28, -0.75, 0.75), V(-0.22, -0.5, 1), w); } /* 跪坐：膝蓋在前、小腿平貼、屁股坐在腳跟上，上身往前趴 */
    if (yw > 0.01) { /* 最低的手、腳、膝蓋貼地 */
      const ry = this.root.getWorldPosition(_v2).y, cur = this.body.position.y; let low = 1e9;
      for (const [bn, pad] of [['LeftFoot', 0.07], ['RightFoot', 0.07], ['LeftLeg', 0.06], ['RightLeg', 0.06], ['LeftHand', 0.04], ['RightHand', 0.04], ['LeftToeBase', 0.03], ['RightToeBase', 0.03]]) { const b = this.bones[bn]; if (!b) continue; low = Math.min(low, b.getWorldPosition(_v1).y - ry - cur - pad); }
      if (this.head) { this.head.getWorldPosition(_v1); low = Math.min(low, _v1.y - ry - cur - HEAD_SIZE * 0.52); } /* 大頭也算：額頭貼地，不會埋進地板 */
      if (low < 1e8) { this.yogaBy = (this.yogaBy ?? -low) + (-low - (this.yogaBy ?? -low)) * Math.min(1, dt * 5); by = by * (1 - yw) + this.yogaBy * yw; }
    } else this.yogaBy = null;
    this.body.position.y = by;
    if (this.lapItem) { this.bones.Hips.getWorldPosition(_v1); this.root.worldToLocal(_v1); this.lap.position.set(_v1.x + LAP[0], _v1.y + LAP[1], _v1.z + LAP[2]); }
    // 4. 手上的東西保持跟身體同方向；頭微微晃
    if (this.item) { this.handSlot.parent.getWorldQuaternion(_q); this.root.getWorldQuaternion(_q2); this.handSlot.quaternion.copy(_q.invert().multiply(_q2)); }
    if (this.headHolder) this.head.rotation.z = (e === 'shy' ? Math.sin(et * 3) * 0.15 : (e === 'hug' && this.mate) ? 0.38 * (this.w.hugM || 0) : e === 'kiss' && this.mate ? 0.18 * (this.w.kiss || 0) : Math.sin(this.t * 1.3) * 0.03); // 抱抱時頭歪向一邊，兩顆頭才不會撞在一起
  }
}

/* 浮潛面鏡：一片藍色鏡片蓋住兩隻眼睛、黑色鏡框、繞過頭的帶子，右邊一根黃色呼吸管往上 */
function snorkelMask(head) {
  const g = new THREE.Group(), frame = new THREE.MeshToonMaterial({ color: '#25303a' }), lens = new THREE.MeshToonMaterial({ color: '#8fd4f0', transparent: true, opacity: 0.55 }), tube = new THREE.MeshToonMaterial({ color: '#ffd23a' });
  const f = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 6, 20), frame); f.scale.set(1.35, 0.62, 1); f.position.set(0, 0.0, 0.43); g.add(f);
  const l = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), lens); l.scale.set(1.35, 0.62, 1); l.position.set(0, 0.0, 0.435); g.add(l);
  const st = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.022, 4, 28), frame); st.rotation.x = Math.PI / 2; st.position.y = 0.02; g.add(st);
  /* 只有趴著游的時候戴：那時臉朝下、後腦勺朝天，所以呼吸管沿著頭的側邊往後腦勺（-z）伸出水面 */
  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 8), tube); t1.rotation.x = Math.PI / 2 - 0.25; t1.position.set(0.45, 0.1, -0.22); g.add(t1);
  const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), tube); t2.rotation.z = Math.PI / 2; t2.position.set(0.3, -0.16, 0.36); g.add(t2);
  const t3 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 8), tube); t3.rotation.x = 0.35; t3.position.set(0.45, -0.07, 0.24); g.add(t3);
  g.visible = false; head.add(g); return g;
}
