// 小島場景：地形、海、天空（白天黑夜）、擺設、小屋室內
import * as THREE from '../vendor/three.module.min.js';
import { groundH, standH, shoreR, sandAmt, walkable, DOCK, HILL, LAND_Y, YOGA, K, inl, shr } from './terrain.js';
/* 島放大：內陸的點拉 K 倍（inl）、海邊的點跟著岸邊往外移（shr）、區域整塊平移（mv） */
const P2 = ([x, z]) => ({ x, z }), dIn = (x, z) => [x * (K - 1), z * (K - 1)], dSh = (x, z) => { const [a, b] = shr(x, z); return [a - x, b - z]; };
function mv(o, [dx, dz]) { if (Array.isArray(o)) return typeof o[0] === 'number' ? [o[0] + dx, o[1] + dz, ...o.slice(2)] : o.map(v => mv(v, [dx, dz])); if (!o || typeof o !== 'object') return o; const r = {}; for (const [k, v] of Object.entries(o)) r[k] = /^(x|x0|x1|boatX)$/.test(k) && typeof v === 'number' ? v + dx : /^(z|z0|z1|boatZ)$/.test(k) && typeof v === 'number' ? v + dz : typeof v === 'object' ? mv(v, [dx, dz]) : v; return r; }
const DDX = shr(27, 0)[0] - 27; /* 碼頭往外移的距離 */
import { M, load, cloneModel, one, fitTop, topAt, TABLE_OVER, scatter, animal, toon, CIRCLES, BOXES, animals, mixers, props } from './models.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import * as SkeletonUtils from '../vendor/SkeletonUtils.js';
import { FAIR, buildFair, gateOf } from './fair.js';

// 各個活動的位置（main.js 用）
export const SPOTS = {
  door: { x: 0, z: -3.3 },
  mailbox: { x: 3.2, z: -2.6 },
  garden: mv({ x: -10, z: 0.4, plots: [[-12, -1.6], [-10, -1.6], [-8, -1.6]] }, dIn(-10, 0.4)),
  swing: P2(inl(-15, -11)),
  hammock: P2(inl(12, -11)),
  campfire: P2(inl(11, 6)),
  picnic: P2(inl(-10, 8)),
  sunbathe: P2(shr(2, 23)),
  sandcastle: P2(shr(-4.8, 18.4)),
  beach: P2(shr(8.5, 23.5)),
  fishing: { x: 41.6 + DDX, z: 0 },
  boat: { x: 33.5 + DDX, z: 1.6, boatX: 35.5 + DDX, boatZ: 2.4 },
  sunset: P2(shr(-23.2, -9.5)),
  tent: P2(inl(15.6, 9.2)),
  dog: { x: 3.2, z: 0.8 },
  coop: P2(inl(9, -2.6)),
  bike: { x: -5.2, z: -3.4 },
};
// 室內（另一個場景，原點在房間中央）
// 格局（由後往前）：左後臥室、中間客廳（電視牆）、右後廚房（流理台＋爐子＋水槽一整排）、右前餐廳、左前閱讀角、前牆中間偏右是門
export const ROOM = { w: 14, d: 10, h: 3 };
export const INSPOTS = {
  exit: { x: 0.8, z: 4.3 },
  bed: { x: -4.6, z: -2.0 },
  sofa: { x: 0, z: -0.1 },
  kitchen: { x: 4.4, z: -3.3 },
  dining: { x: 2.8, z: 1.6 },
  read: { x: -3.6, z: 1.8 },
};
// 家具位置（main.js 的活動也用）
export const FURN = {
  bed: { x: -4.6, z: -3.43, sx: 1.35, sz: 1.3 }, /* 雙人加大床：寬 2 公尺、長 2.9 公尺 */ sofa: { x: 0, z: -0.9 }, tv: { x: 0, z: -4.6 }, cook: { x: 4.5, z: -4.55 },
  table: { x: 4.3, z: 1.6 }, desk: { x: 6.52, z: -1.6, top: 0.75 }, nook: { x: -4.7, z: 2.9 }, beans: [[-5.55, 2.05, Math.PI / 2 + 0.35], [-5.55, 3.75, Math.PI / 2 - 0.35]],
};

const inRect = (x, z, R, m) => x > R.x0 - m && x < R.x1 + m && z > R.z0 - m && z < R.z1 + m;
function seeded(s) { return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

// ---------- 地形 ----------
function makeIsland() {
  const N = 300, size = 140; /* 島放大後地形網格也要更大 */
  const geo = new THREE.PlaneGeometry(size, size, N, N); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  const grass = new THREE.Color('#8fd06a'), grass2 = new THREE.Color('#74bd5a'), grass3 = new THREE.Color('#b0d46e'), grass4 = new THREE.Color('#5ea64f'), sand = new THREE.Color('#f3e2b3'), wet = new THREE.Color('#d9bf88'), deep = new THREE.Color('#c9b07a'), rockC = new THREE.Color('#9aa59a');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = groundH(x, z); pos.setY(i, h);
    const s = sandAmt(x, z), n = (Math.sin(x * 0.7) * Math.cos(z * 0.6) + Math.sin(x * 0.23 + z * 0.31)) * 0.5;
    c.copy(grass).lerp(grass2, 0.5 + n * 0.5);
    /* 草地不要一整片同一個綠：大片曬得比較黃的、比較茂密深綠的，再加一點細碎的明暗 */
    const n2 = Math.sin(x * 0.29 + 1.3) * Math.cos(z * 0.23 - 0.7) * 0.7 + Math.sin(x * 0.11 - z * 0.13 + 2.1) * 0.6, n3 = Math.sin(x * 2.1 + z * 1.7) * Math.sin(z * 2.3 - x * 0.9);
    c.lerp(grass3, Math.min(0.75, Math.max(0, n2) * 0.8)); c.lerp(grass4, Math.min(0.6, Math.max(0, -n2) * 0.6)); c.offsetHSL(0, 0, n3 * 0.03);
    let sa = s; if (h > LAND_Y + 0.25) sa = 0; // 山丘上是草
    c.lerp(sand, sa);
    if (h < 0.15) c.lerp(wet, Math.min(1, (0.15 - h) / 0.3));
    if (h < -0.3) c.lerp(deep, 0.6);
    const dh = Math.hypot(x - HILL.x, z - HILL.z); if (dh < 3.5) c.lerp(rockC, 0.35 * (1 - dh / 3.5));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, toon('#ffffff', { vertexColors: true })); m.name = 'ground'; return m;
}

// ---------- 海：顏色依離岸距離由淺到深，岸邊有白色浪花 ----------
function makeWater() {
  const geo = new THREE.PlaneGeometry(600, 600, 120, 120); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uShallow: { value: new THREE.Color('#5fd8cf') }, uDeep: { value: new THREE.Color('#2f86c8') }, uFoam: { value: new THREE.Color('#ffffff') }, uDark: { value: 0 }, uSky: { value: new THREE.Color('#bfe6ff') }, uReef: { value: new THREE.Vector3(REEF.x, REEF.z, REEF.r) } },
    vertexShader: `uniform float uTime; varying vec3 vP;
      void main(){ vec3 p = position; float r = length(p.xz);
        p.y += (sin(p.x*0.35+uTime*1.2)*0.06 + sin(p.z*0.42+uTime*0.9)*0.05) * smoothstep(29.0, 58.0, r);
        vec4 w = modelMatrix * vec4(p,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uShallow, uDeep, uFoam, uSky, uReef; uniform float uDark; varying vec3 vP;
      void main(){ float a = atan(vP.z, vP.x); float R = 1.45 * (33.0 + 2.5*sin(3.0*a) + 1.5*sin(5.0*a+1.0)); /* 跟 terrain.js 的 K 一樣 */
        float r = length(vP.xz); float d = r - (R - 4.6);
        vec3 c = mix(uShallow, uDeep, smoothstep(-2.0, 22.0, d));
        float rip = sin(vP.x*1.3 + uTime*1.6) * sin(vP.z*1.1 - uTime*1.3);
        c += vec3(0.06) * smoothstep(0.6, 1.0, rip);
        float wave = sin(d*1.4 - uTime*1.8);
        float foam = smoothstep(1.4, 0.0, abs(d - 0.2 - wave*0.35)) * 0.9 + smoothstep(0.85, 1.0, wave) * smoothstep(5.0, 1.0, d) * 0.5;
        c = mix(c, uFoam, clamp(foam, 0.0, 1.0) * (1.0 - uDark*0.6));
        c = mix(c, uSky, smoothstep(80.0, 260.0, r) * 0.55);
        c *= mix(1.0, 0.32, uDark);
        float alpha = mix(0.55, 0.95, smoothstep(-3.0, 6.0, d));
        float clr = 1.0 - smoothstep(uReef.z * 0.7, uReef.z * 1.45, length(vP.xz - uReef.xy)); /* 珊瑚礁上面的水特別清澈，從水面看得到珊瑚 */
        alpha = mix(alpha, 0.46, clr); c = mix(c, uShallow, clr * 0.3);
        gl_FragColor = vec4(c, alpha); }`,
  });
  const m = new THREE.Mesh(geo, mat); m.position.y = 0; m.renderOrder = 1; return m;
}

// ---------- 岸邊浪花：浪沖上沙灘（前緣白色泡沫）→ 退回去（留下深色濕沙），兩道浪錯開 ----------
// 一條貼著地面的環狀帶子：d = 離「岸邊基準線」的距離（負的往陸地、正的往海），水線大約在 d = -0.25
function makeSurf() {
  const N = 1300, D = [-3.6, -3, -2.5, -2, -1.6, -1.2, -0.85, -0.5, -0.25, 0, 0.4, 0.9, 1.5];
  const pos = [], ad = [], aa = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2 - Math.PI, R = shoreR(Math.cos(a), Math.sin(a));
    for (const d of D) { const r = R - 4.6 + d, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, Math.max(groundH(x, z), 0) + 0.02, z); ad.push(d); aa.push(a); }
  }
  const M = D.length; for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) { const a = i * M + j, b = a + M; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(ad, 1)); g.setAttribute('aA', new THREE.Float32BufferAttribute(aa, 1)); g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    uniforms: { uTime: { value: 0 }, uDark: { value: 0 } },
    vertexShader: `attribute float aD, aA; varying float vD, vS;
      void main(){ vD = aD; vS = aA * 47.9; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime, uDark; varying float vD, vS;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), u.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), u.x), u.y); }
      // 沖上來快（前 40%），退回去慢
      float swash(float u){ return u < 0.4 ? sin(u / 0.4 * 1.5708) : cos((u - 0.4) / 0.6 * 1.5708); }
      void main(){
        float wl = -0.25, sheetA = 0.0, foam = 0.0, wet = 0.0;
        for (int k = 0; k < 2; k++) {
          float fk = float(k);
          float u = fract(uTime / 7.0 + noise(vec2(vS * 0.04, fk * 9.0)) * 0.5 + fk * 0.5);
          float run = (1.5 + 1.1 * noise(vec2(vS * 0.07, 3.0 + fk * 7.0))) * (k == 1 ? 0.72 : 1.0);
          float edge = wl - run * swash(u) + (noise(vec2(vS * 0.7, uTime * 0.35 + fk)) - 0.5) * 0.3;
          float lace = noise(vec2(vS * 1.7, vD * 3.2 - uTime * 0.5 + fk * 4.0));
          float sheet = smoothstep(edge - 0.04, edge + 0.22, vD);
          sheetA = max(sheetA, sheet);
          float front = smoothstep(0.5, 0.0, abs(vD - edge - 0.14)) * (u < 0.4 ? 1.0 : 1.0 - (u - 0.4) / 0.6 * 0.75);
          foam = max(foam, front * (0.6 + 0.6 * lace) + sheet * smoothstep(0.58, 0.9, lace) * 0.45 * smoothstep(wl + 1.4, wl - 0.2, vD));
          float maxEdge = wl - run;
          wet = max(wet, (1.0 - sheet) * smoothstep(maxEdge - 0.15, maxEdge + 0.35, vD) * (u > 0.4 ? 1.0 - (u - 0.4) / 0.6 : 0.35 + u));
        }
        float seaFade = 1.0 - smoothstep(wl + 0.4, 1.5, vD); // 往海裡慢慢交給原本的海水
        vec3 water = vec3(0.7, 0.96, 0.93), sand = vec3(0.42, 0.32, 0.2);
        vec3 c = mix(sand, water, sheetA); float a = max(wet * 0.32, sheetA * 0.42 * seaFade);
        c = mix(c, vec3(1.0), clamp(foam, 0.0, 1.0)); a = max(a, clamp(foam, 0.0, 1.0) * 0.92 * seaFade);
        c *= mix(1.0, 0.35, uDark);
        gl_FragColor = vec4(c, a); }`,
  });
  const m = new THREE.Mesh(g, mat); m.renderOrder = 2; return m;
}

// ---------- 天空：漸層圓頂＋星星＋太陽月亮＋雲 ----------
function makeSky() {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uBot: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uTop, uMid, uBot, uGlow; uniform vec3 uSun; varying vec3 vD;
      void main(){ float y = vD.y; vec3 c = y > 0.0 ? mix(uMid, uTop, smoothstep(0.0, 0.55, y)) : mix(uMid, uBot, smoothstep(0.0, -0.2, y));
        float s = max(dot(normalize(vD), normalize(uSun)), 0.0); c += uGlow * pow(s, 8.0) * 0.6 + uGlow * pow(s, 200.0) * 1.5;
        gl_FragColor = vec4(c, 1.0); }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat); dome.renderOrder = -2; g.add(dome); /* 最先畫，夜空天球疊在它上面 */
  // 星星
  const n = 900, sp = new Float32Array(n * 3), r = seeded(7);
  for (let i = 0; i < n; i++) { const u = r() * 2 - 1, th = r() * Math.PI * 2, y = Math.abs(u) * 0.9 + 0.08, k = Math.sqrt(1 - y * y); sp.set([Math.cos(th) * k * 380, y * 380, Math.sin(th) * k * 380], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); g.add(stars);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(10, 20, 12), new THREE.MeshBasicMaterial({ color: '#fff4d0', fog: false })); g.add(sun);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(7, 20, 12), new THREE.MeshBasicMaterial({ color: '#f4f0dc', fog: false })); g.add(moon);
  // 雲：幾團白色圓球
  const clouds = new THREE.Group(), cm = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: null, fog: false, transparent: true, opacity: 0.95 });
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Group(), k = 3 + Math.floor(r() * 4);
    for (let j = 0; j < k; j++) { const b = new THREE.Mesh(new THREE.SphereGeometry(4 + r() * 4, 10, 8), cm); b.position.set(j * 5 - k * 2.5, r() * 2, r() * 3); b.scale.y = 0.65; c.add(b); }
    const a = r() * Math.PI * 2, d = 150 + r() * 90; c.position.set(Math.cos(a) * d, 45 + r() * 35, Math.sin(a) * d); c.lookAt(0, c.position.y, 0); clouds.add(c);
  }
  g.add(clouds);
  return { g, mat, stars, sun, moon, clouds, cm };
}

// 一天的顏色：[時, 天頂, 地平線, 光色, 光強, 環境光強, 霧色, 夜晚程度]
const KEYS = [
  [0, '#0b1030', '#1b2350', '#6a7ab8', 0.25, 0.35, '#141a3a', 1],
  [4.5, '#141a44', '#3a3a6a', '#7a86c0', 0.3, 0.4, '#262a55', 0.9],
  [5.6, '#4a5aa0', '#f2a07a', '#ffb08a', 0.8, 0.6, '#d9a090', 0.4],
  [7, '#6ab4f0', '#ffe2b8', '#fff0d8', 1.6, 0.9, '#cfe6f2', 0],
  [12, '#4aa6f0', '#bfe6ff', '#ffffff', 2.0, 1.0, '#cde8f7', 0],
  [16.5, '#5aa8ea', '#ffe6b0', '#fff0c8', 1.7, 0.9, '#e6e2c8', 0],
  [18, '#5a6ab8', '#ff9a6a', '#ffa070', 1.2, 0.7, '#e8a088', 0.15],
  [18.9, '#2c2f70', '#e0708a', '#d07a9a', 0.6, 0.5, '#7a5070', 0.55],
  [20, '#10163a', '#2a2a5a', '#6a7ab8', 0.3, 0.38, '#1a2045', 0.95],
  [24, '#0b1030', '#1b2350', '#6a7ab8', 0.25, 0.35, '#141a3a', 1],
];
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function lerpKey(t) {
  let i = 0; while (i < KEYS.length - 2 && t >= KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = (t - a[0]) / (b[0] - a[0]);
  const col = j => _c1.set(a[j]).clone().lerp(_c2.set(b[j]), k), num = j => a[j] + (b[j] - a[j]) * k;
  return { top: col(1), hor: col(2), light: col(3), li: num(4), amb: num(5), fog: col(6), night: num(7) };
}

// ---------- 程式做的小東西 ----------
const wood = () => toon('#b07a4a'), woodD = () => toon('#8a5a32');
function box(w, h, d, mat, x, y, z, parent) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent?.add(m); return m; }

/* 雙人鞦韆（Polyfork 鞦韆組）：兩個座位各自掛在橫桿上（swing-l／swing-r 是轉軸），座位往中間挪近一點，兩個人才靠得到肩膀 */
const SWING_S = 1.2;
async function buildSwing(S, W) {
  const { x, z } = SPOTS.swing, o = await one(S, 'backyard-swing-set-38637e', x, z, 0, SWING_S); if (!o) return;
  for (let i = mixers.length - 1; i >= 0; i--) if (mixers[i].getRoot() === o) { mixers[i].stopAllAction(); mixers.splice(i, 1); } /* 擺動由活動自己控制 */
  const pivots = ['swing-l', 'swing-r'].map((n, k) => { const pv = o.getObjectByName(n); pv.children.forEach(c => { c.position.x += k ? -0.25 : 0.25; }); return pv; });
  o.updateMatrixWorld(true);
  pivots.forEach(pv => { const m = pv.children[0], b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), top = topAt(m, c.x, c.z, b.min.y + 0.3) ?? b.min.y + 0.05; pv.userData.seat = pv.worldToLocal(new THREE.Vector3(c.x, top, c.z)); });
  o.userData.pivots = pivots; W.swing = o;
  [-1, 1].forEach(sx => [-1, 1].forEach(sz => CIRCLES.push([x + sx * 1.62 * SWING_S, z + sz * 0.8 * SWING_S, 0.18]))); /* 四隻腳 */
}
// 野餐墊＋籃子
function makePicnic() {
  const g = new THREE.Group(), c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#f6f0e6' : '#e86a7a'; x.fillRect(i * 8, j * 8, 8, 8); }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshToonMaterial({ map: t }); const mat2 = toon('#c8955a');
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.04, 3.0), mat); /* 野餐墊加大：兩個人躺得下 */ cloth.position.y = 0.02; g.add(cloth);
  const basket = new THREE.Group(); basket.position.set(0.9, 0.04, -0.6); g.add(basket);
  box(0.55, 0.3, 0.38, mat2, 0, 0.15, 0, basket);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 16, Math.PI), mat2); handle.position.y = 0.3; basket.add(handle);
  // 盤子上的水果（野餐時才出現）
  const food = new THREE.Group(); food.visible = false; g.add(food); g.userData.food = food;
  const plate = (px, pz) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.03, 16), toon('#ffffff')); p.position.set(px, 0.06, pz); food.add(p); return p; };
  plate(-0.3, 0); plate(0.3, 0.1);
  [[-0.35, 0.05], [-0.25, -0.05], [-0.3, 0.08]].forEach(([a, b]) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), toon('#e23a4a')); s.position.set(a, 0.11, b); s.scale.y = 1.2; food.add(s); });
  const wm = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 12, 1, false, 0, Math.PI), toon('#ff6a6a')); wm.rotation.x = Math.PI / 2; wm.position.set(0.3, 0.16, 0.1); food.add(wm);
  const sw = box(0.22, 0.08, 0.22, toon('#f2d79a'), 0.3, 0.11, 0.1, null); sw.rotation.y = 0.6; food.add(sw);
  return g;
}
// 菜園：三塊土
function makePlot() { const g = new THREE.Group(); box(1.5, 0.18, 1.5, toon('#8a6a48'), 0, 0.09, 0, g); box(1.3, 0.04, 1.3, toon('#5e4330'), 0, 0.19, 0, g); return g; }
// 碼頭：木板＋柱子
function makeDock() {
  const g = new THREE.Group(), W = wood(), D = woodD(), L = DOCK.x1 - DOCK.x0, w = DOCK.z1 - DOCK.z0;
  for (let i = 0; i < L / 0.42; i++) { const p = box(0.38, 0.1, w, i % 2 ? W : toon('#c08a58'), DOCK.x0 + 0.21 + i * 0.42, DOCK.y - 0.05, 0, g); }
  for (let x = DOCK.x0 + 1; x <= DOCK.x1; x += 3) [-1, 1].forEach(s => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 8), D); p.position.set(x, DOCK.y - 0.9, (w / 2 + 0.05) * s); g.add(p); });
  // 盡頭的平台
  box(2.4, 0.1, 3.4, W, DOCK.x1 - 1.2, DOCK.y - 0.05, 0, g);
  return g;
}
// 屋外的燈串（Polyfork 營地串燈）：從小屋屋簷往外接兩段，燈泡拆出來用自己的材質，晚上才會亮
const LIGHT_COLS = ['#ffd9a0', '#ffc6b0', '#fff0c8', '#ffb98a'];
function splitBulbs(m) { /* 燈泡（橘黃色的頂點）跟電線分開：同一個模型只拆一次，複製出來的共用 */
  const g = m.geometry; if (g.userData.bulbGeo !== undefined) return g.userData.bulbGeo;
  const P = g.attributes.position, C = g.attributes.color, N = g.attributes.normal, idx = g.index ? g.index.array : null, n = idx ? idx.length : P.count;
  const bp = [], bn = [], keep = [];
  for (let t = 0; t < n; t += 3) { const v = [0, 1, 2].map(k => idx ? idx[t + k] : t + k), bulb = v.every(i => C.getX(i) > 0.4);
    if (bulb) v.forEach(i => { bp.push(P.getX(i), P.getY(i), P.getZ(i)); if (N) bn.push(N.getX(i), N.getY(i), N.getZ(i)); }); else keep.push(...v); }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); if (bn.length) bg.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3));
  if (idx || keep.length !== n) { g.setIndex(keep); } /* 電線只留下深色的三角形 */
  g.userData.bulbGeo = bp.length ? bg : null; return g.userData.bulbGeo;
}
async function makeLights(S, C, far, s = 1.15, runs = 2) {
  const g = new THREE.Group(), mats = LIGHT_COLS.map(c => new THREE.MeshBasicMaterial({ color: c })); g.userData.mats = mats; g.userData.cols = LIGHT_COLS; S.add(g);
  const dx = C[0] - far[0], dz = C[1] - far[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ry = Math.atan2(-uz, ux); /* 模型的 +x 端（沒有柱子）接在屋簷上 */
  for (let k = 0; k < runs; k++) { const cx = C[0] - ux * (2 * s + 4 * s * k), cz = C[1] - uz * (2 * s + 4 * s * k);
    const o = await one(g, 'string-light-run-01ba14', cx, cz, ry, s, { y: LAND_Y }); if (!o) continue;
    for (let i = mixers.length - 1; i >= 0; i--) if (mixers[i].getRoot() === o) { mixers[i].stopAllAction(); mixers.splice(i, 1); }
    ['lights-0', 'lights-1'].forEach((n, j) => { const m = o.getObjectByName(n); if (!m) return; const bg = splitBulbs(m); if (bg) m.add(new THREE.Mesh(bg, mats[(k * 2 + j) % 4])); });
    CIRCLES.push([cx - ux * 2 * s, cz - uz * 2 * s, 0.15], [cx, cz, 0.15]); /* 兩根柱子 */ }
  return g;
}

// ---------- 建立整個小島 ----------
/* 海邊瑜伽亭：木棧平台＋四根柱子＋木格屋頂＋白色紗簾＋兩張瑜伽墊（面向海） */
function buildYoga(S) {
  const g = new THREE.Group(), Y = YOGA, ca = Math.cos(Y.a), sa = Math.sin(Y.a);
  g.position.set(Y.x, 0, Y.z); g.rotation.y = Math.atan2(ca, sa); /* 這個群組的 +z ＝ 往海的方向、+x ＝ 側邊 */
  const wood = toon('#c9a27a'), dark = toon('#9a7350'), light = toon('#e2c7a3'), white = new THREE.MeshToonMaterial({ color: '#fffaf2', transparent: true, opacity: 0.82, side: THREE.DoubleSide });
  const B = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
  const W = Y.hv * 2, D = Y.hu * 2, top = Y.y;
  const gy = (lx, lz) => groundH(Y.x + lx * sa + lz * ca, Y.z - lx * ca + lz * sa); /* 群組座標（+x 側邊、+z 往海）→ 地面高度 */
  for (let i = 0; i < 12; i++) B(W, 0.06, D / 12 - 0.02, i % 2 ? wood : light, 0, top - 0.03, -D / 2 + (i + 0.5) * D / 12); /* 木板 */
  B(W + 0.1, 0.12, 0.12, dark, 0, top - 0.1, -D / 2); B(W + 0.1, 0.12, 0.12, dark, 0, top - 0.1, D / 2); B(0.12, 0.12, D, dark, -W / 2, top - 0.1, 0); B(0.12, 0.12, D, dark, W / 2, top - 0.1, 0);
  for (const lx of [-W / 2, 0, W / 2]) for (const lz of [-D / 2, 0, D / 2]) { const h = Math.max(0.05, top - gy(lx, lz) + 0.4); B(0.14, h, 0.14, dark, lx, top - h / 2, lz); } /* 木樁插進沙裡 */
  /* 往海那邊下去的三階木梯 */
  for (let i = 0; i < 3; i++) B(1.2, 0.06, 0.32, i % 2 ? light : wood, 0, top - 0.18 * (i + 1), D / 2 + 0.2 + i * 0.3);
  /* 柱子與屋頂 */
  const H = 2.7; for (const lx of [-W / 2 + 0.15, W / 2 - 0.15]) for (const lz of [-D / 2 + 0.15, D / 2 - 0.15]) B(0.16, H, 0.16, wood, lx, top + H / 2, lz);
  B(W + 0.4, 0.14, 0.18, dark, 0, top + H, -D / 2 + 0.15); B(W + 0.4, 0.14, 0.18, dark, 0, top + H, D / 2 - 0.15);
  for (let i = 0; i < 9; i++) B(0.1, 0.1, D + 0.4, light, -W / 2 + (i + 0.5) * W / 9, top + H + 0.12, 0); /* 木格 */
  const can = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.2, D - 0.2, 10, 6), white); can.rotation.x = -Math.PI / 2; can.position.y = top + H + 0.2; g.add(can); /* 遮陽的白布 */
  /* 紗簾：四個角綁起來的白紗，隨風輕輕飄 */
  const curtains = [];
  for (const lx of [-W / 2 + 0.15, W / 2 - 0.15]) for (const lz of [-D / 2 + 0.15, D / 2 - 0.15]) {
    const geo = new THREE.PlaneGeometry(0.9, H - 0.1, 6, 10); geo.translate(0, -(H - 0.1) / 2, 0);
    const c = new THREE.Mesh(geo, white); c.position.set(lx + (lx < 0 ? 0.48 : -0.48), top + H - 0.05, lz + (lz < 0 ? 0.1 : -0.1)); c.userData.base = geo.attributes.position.array.slice(); c.userData.ph = curtains.length; g.add(c); curtains.push(c);
  }
  /* 兩張瑜伽墊（粉、藍）、坐墊、香氛燈 */
  const MATS = [[-0.75, '#f3a6b8'], [0.75, '#8fc3e6']];
  MATS.forEach(([lx, col]) => { B(0.66, 0.025, 1.8, toon(col), lx, top + 0.013, 0.55); });
  B(0.36, 0.1, 0.36, toon('#e8d6c0'), -2.2, top + 0.05, -1.4); B(0.36, 0.1, 0.36, toon('#e8d6c0'), -2.2, top + 0.05, -0.9);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.22, 10), new THREE.MeshBasicMaterial({ color: '#ffe1a8' })); lamp.position.set(2.3, top + 0.12, -1.5); g.add(lamp);
  g.traverse(o => { if (o.isMesh) { o.castShadow = o.material !== white; o.receiveShadow = true; o.userData.shOK = true; } });
  S.add(g);
  const mat = lx => new THREE.Vector3(lx, 0, 0.55).applyMatrix4(g.matrixWorld);
  g.updateMatrixWorld(true);
  return { g, curtains, face: g.rotation.y, mats: MATS.map(([lx]) => mat(lx)), enter: new THREE.Vector3(0, 0, -D / 2 - 0.9).applyMatrix4(g.matrixWorld) };
}
/* ---------- 木屋前的峇里島庭院：踏腳石步道、火把、峇里涼亭（臥榻）、錦鯉蓮花池、熱帶植物 ---------- */
/* 狗屋：木屋右前方，門朝著院子；狗狗晚上、想睡的時候會自己走回來睡 */
export const DOGHOUSE = { x: 4.85, z: -9.0, ry: Math.PI / 2 }; /* 貼著木屋東邊的牆，門朝東：不擋到屋前和雞舍之間的路 */
export const BALI = { bale: { x: 5.6, z: 4.4, ry: -Math.PI / 2, s: 0.85 }, pond: { x: -3.3, z: 1.3, ry: 0.15, s: 1.05 }, torches: [[-1.15, 1.6], [1.15, 1.6], [-1.15, 6.2], [1.15, 6.2]], gate: { x: 0, z: 7.55, gap: 2.1 } };
function buildBali(S, W) {
  const B = BALI.bale, jobs = [], g = new THREE.Group(); S.add(g);
  /* 步道：門口一路到庭院前緣，左右微微錯開 */
  const stones = []; for (let z = -2.55, k = 0; z < 7.2; z += 0.74, k++) stones.push([(k % 2 ? 0.14 : -0.14), z, k * 1.7, 0.95 + (k % 3) * 0.06]);
  jobs.push(scatter(S, 'round-path-stone-4130f3', stones, { y: LAND_Y + 0.004 }));
  /* 涼亭：四根柱子有碰撞，中間是一張大臥榻 */
  jobs.push(one(S, 'poolside-cabana-d603cf', B.x, B.z, B.ry, B.s));
  const hs = 1.45 * B.s / 0.85; [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([a, b]) => CIRCLES.push([B.x + a * hs, B.z + b * hs, 0.14]));
  const bed = new THREE.Group(); bed.position.set(B.x, LAND_Y, B.z); bed.rotation.y = B.ry; S.add(bed);
  const L = 2.0, Wd = 1.5, H = 0.36, add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; bed.add(m); return m; };
  add(new THREE.BoxGeometry(Wd + 0.12, H, L + 0.12), woodD(), 0, H / 2, 0);
  const mat = add(new THREE.BoxGeometry(Wd, 0.13, L), toon('#f6efe2'), 0, H + 0.065, 0); mat.geometry.translate(0, 0, 0);
  [-0.42, 0.42].forEach(x => { const c = add(new THREE.BoxGeometry(0.62, 0.2, 0.3), toon('#e9d3b4'), x, H + 0.22, -L / 2 + 0.2); c.rotation.x = -0.35; });
  add(new THREE.BoxGeometry(0.42, 0.12, 0.3), toon('#7fa38a'), -0.5, H + 0.19, -L / 2 + 0.48).rotation.y = 0.3;
  add(new THREE.BoxGeometry(Wd * 0.92, 0.02, 0.55), toon('#c9785a'), 0, H + 0.14, L / 2 - 0.35); /* 尾端的蠟染毯 */
  const tray = add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 16), toon('#a8774c'), 0.5, H + 0.15, 0.55); add(new THREE.CylinderGeometry(0.05, 0.04, 0.12, 10), toon('#f2c94c'), 0.45, H + 0.23, 0.55); add(new THREE.SphereGeometry(0.06, 10, 8), toon('#f7f3ea'), 0.58, H + 0.21, 0.5);
  { const c = Math.cos(B.ry), sn = Math.sin(B.ry), ex = Math.abs(c) * (Wd + 0.12) / 2 + Math.abs(sn) * (L + 0.12) / 2, ez = Math.abs(sn) * (Wd + 0.12) / 2 + Math.abs(c) * (L + 0.12) / 2; BOXES.push([B.x - ex, B.z - ez, B.x + ex, B.z + ez]); }
  /* 鋪位資訊給 main.js：腳那一端在 local +z（面向步道） */
  W.bale = { x: B.x, z: B.z, ry: B.ry, top: LAND_Y + H + 0.13, L, Wd, bed };
  /* 錦鯉池＋蓮花 */
  const P = BALI.pond; jobs.push(one(S, 'japanese-koi-pond-78d204', P.x, P.z, P.ry, P.s));
  CIRCLES.push([P.x - 0.55, P.z, 0.9 * P.s], [P.x + 0.55, P.z, 0.9 * P.s]);
  jobs.push(one(S, 'lotus-flower-cluster-bc129a', P.x - 0.65, P.z + 0.15, 0.4, 0.45, { y: LAND_Y + 0.28 }), one(S, 'lotus-flower-cluster-bc129a', P.x + 0.75, P.z - 0.3, 2, 0.32, { y: LAND_Y + 0.28 }));
  W.pond = { x: P.x, z: P.z, edge: [P.x + 0.1, P.z + 1.45] };
  /* 火把：晚上會亮 */
  W.torches = []; BALI.torches.forEach(([x, z]) => { jobs.push(one(S, 'reed-fire-torch-f7453e', x, z, x * 0.7, 0.6, { col: 0.25 }));
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.85, depthWrite: false })); f.position.set(x, LAND_Y + 1.78, z); f.visible = false; S.add(f); W.torches.push(f); });
  /* 峇里分裂門（candi bentar）：庭院和沙灘的分界。踏腳石走到門口結束，穿過門才是往海邊的木棧道。
     兩半左右對稱，內側是一刀切開的直面，外側一層一層往下收；紅磚身、灰石腰帶和雕花板 */
  { const G = BALI.gate, g = G.gap / 2, brick = toon('#b45a3e'), brickD = toon('#94452f'), stone = toon('#a49d90'), stoneD = toon('#827b70');
    const g2 = new THREE.Group(); g2.position.set(G.x, LAND_Y, G.z); S.add(g2);
    [-1, 1].forEach(s => { const half = new THREE.Group(); half.scale.x = s; g2.add(half);
      const hb = (w, h, d, mat, x0, y0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x0 + w / 2, y0 + h / 2, z); m.castShadow = true; m.receiveShadow = true; half.add(m); return m; };
      hb(1.3, 0.22, 1.0, stoneD, g - 0.06, 0); /* 石頭底座 */
      hb(1.12, 0.98, 0.8, brick, g, 0.22); /* 紅磚門身 */
      [-1, 1].forEach(f => { hb(0.5, 0.5, 0.03, stone, g + 0.34, 0.42, f * 0.41); hb(0.3, 0.3, 0.03, stoneD, g + 0.44, 0.52, f * 0.43); }); /* 前後兩面的雕花石板 */
      hb(1.2, 0.1, 0.9, stone, g - 0.04, 1.2); /* 石腰帶 */
      let y = 1.3; for (let k = 0; k < 4; k++) { const w = 1.0 - k * 0.2, d = 0.76 - k * 0.1;
        hb(w, 0.24, d, k % 2 ? brickD : brick, g, y); hb(w + 0.05, 0.05, d + 0.06, stone, g - 0.02, y + 0.24); /* 一層磚、一層石簷 */
        hb(0.1, 0.12, 0.1, stone, g + w - 0.08, y + 0.29); /* 每層外側翹起的小石角 */
        y += 0.29; }
      hb(0.16, 0.26, 0.16, stone, g, y); hb(0.1, 0.1, 0.1, stoneD, g + 0.03, y + 0.26); /* 頂上的尖 */
    });
    [-1, 1].forEach(s => BOXES.push(s < 0 ? [G.x - g - 1.24, G.z - 0.5, G.x - g + 0.06, G.z + 0.5] : [G.x + g - 0.06, G.z - 0.5, G.x + g + 1.24, G.z + 0.5])); }
  /* 熱帶植物（雞蛋花用櫻花樹換成白黃花） */
  jobs.push(one(S, 'cherry', -2.6, 8.1, 1.2, 0.85, { col: 0.4 }).then(o => o && frangipani(o)), one(S, 'cherry', -6.9, 2.0, 2.6, 0.8, { col: 0.4 }).then(o => o && frangipani(o)));
  jobs.push(one(S, 'banana-plant-978d7f', -6.6, -2.2, 0.6, 0.42, { col: 0.35 }), one(S, 'banana-plant-978d7f', 8.2, 6.6, 2.2, 0.38, { col: 0.35 }));
  jobs.push(one(S, 'ti-plant-a7ad06', -1.3, -3.75, 0.3, 0.5), one(S, 'ti-plant-a7ad06', 1.3, -3.75, 2.1, 0.5)); /* 矮植物：不擋路，人可以從旁邊擦過 */
  jobs.push(scatter(S, 'taro-plant-8c0493', [[-5.3, 0.4, 0.5, 0.8], [-4.8, 2.6, 1.2, 0.65]]));
  jobs.push(scatter(S, 'tropical-fern-bush-c70147', [[3.2, 6.7, 0.3, 1], [8.5, 2.6, 1.4, 0.9], [-3.6, 6.4, 0.8, 0.9]]));
  jobs.push(one(S, 'bamboo-grove-clump-7c747d', -5.6, -6.6, 0, 0.32, { col: 0.6 }), one(S, 'bamboo-grove-clump-7c747d', 5.6, -6.6, 1.5, 0.3, { col: 0.6 }));
  jobs.push(one(S, 'clay-storage-pot-626452', -2.3, -3.85, 0.4, 1.3), one(S, 'gilded-urn-palm-435c00', 3.6, -3.75, 0, 0.6)); /* 靠著牆放，門口的路空出來 */
  return Promise.all(jobs);
}
/* 雞蛋花：花換成奶白，中間一點黃 */
function frangipani(o) { o.traverse(m => { if (!m.isMesh || !m.geometry.attributes.color) return; m.geometry = m.geometry.clone(); /* 頂點色：先複製，不然全島的櫻花都會變白 */
  const C = m.geometry.attributes.color; for (let i = 0; i < C.count; i++) { const r = C.getX(i), g = C.getY(i), b = C.getZ(i); if (r > 0.45 && g < r * 0.85 && b > g * 0.9) { const k = (r + g + b) / 3 / r; C.setXYZ(i, ...(k > 0.75 ? [0.98, 0.95, 0.88] : [0.97, 0.82, 0.42])); } } C.needsUpdate = true; }); }
/* ---------- 小島市集：小木屋西邊的草地（田和木屋中間）。三個攤位面向木屋（+x），客人站在攤位前、老闆站在攤位後
   早市 6–12：阿海的魚攤（藍白遮雨棚）、阿土伯的菜攤；夜市 17–23：同一個遮雨棚換燈婆婆賣燈籠、小麥的屋台小吃 ---------- */
export const MARKET = { ry: Math.PI / 2, stalls: { fish: { x: -14.6, z: -11.2, d: 0.5 }, farm: { x: -14.6, z: -7.8, d: 1.0, back: [0.35, -1.42] }, snack: { x: -14.6, z: -4.6, d: 0.62 } }, sign: { x: -11.4, z: -13.4 }, poles: [[-12.0, -13.0], [-12.0, -3.2]] };
/* 客人站的地方、老闆站的地方（攤位前後） */
export const mktFront = k => { const S = MARKET.stalls[k]; return { x: S.x + S.d + 1.05, z: S.z }; };
export const mktBack = k => { const S = MARKET.stalls[k]; return S.back ? { x: S.x + S.back[0], z: S.z + S.back[1] } : { x: S.x - S.d - 0.55, z: S.z }; }; /* 菜攤後面是一整面木牆，阿土伯站在攤子旁邊才看得到 */
function buildMarket(S, W) {
  const jobs = [], M = MARKET, add = (par, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; par.add(m); return m; };
  W.mkt = { day: [], night: [], bulbs: null };
  /* 遮雨棚攤位（魚攤／燈籠攤）：自己做的，前面在 local +z */
  { const F = M.stalls.fish, g = new THREE.Group(); g.position.set(F.x, LAND_Y, F.z); g.rotation.y = M.ry; S.add(g);
    const W2 = 1.9, D = 0.8, H = 0.74, post = woodD(), top = wood();
    add(g, new THREE.BoxGeometry(W2, 0.07, D), top, 0, H, 0); add(g, new THREE.BoxGeometry(W2 - 0.1, H - 0.1, 0.05), toon('#c9a77a'), 0, (H - 0.1) / 2 + 0.03, D / 2 - 0.06); /* 檯面＋前面的木板 */
    [[-1, 1, 2.05], [1, 1, 2.05], [-1, -1, 2.3], [1, -1, 2.3]].forEach(([a, b, h]) => add(g, new THREE.BoxGeometry(0.08, h, 0.08), post, a * (W2 / 2 - 0.04), h / 2, b * (D / 2 - 0.04)));
    /* 藍白條紋的遮雨棚，前低後高；前緣一排波浪邊 */
    const aw = new THREE.Group(); aw.position.set(0, 2.18, 0); aw.rotation.x = 0.26; g.add(aw); const n = 7, sw = (W2 + 0.3) / n;
    for (let i = 0; i < n; i++) { const m = add(aw, new THREE.BoxGeometry(sw, 0.03, D + 0.55), toon(i % 2 ? '#f6f2ea' : '#4f86c6'), -(W2 + 0.3) / 2 + sw * (i + 0.5), 0, 0.1);
      const sc = add(aw, new THREE.CircleGeometry(sw / 2, 12, Math.PI, Math.PI), m.material, m.position.x, 0.012, 0.1 + (D + 0.55) / 2 + 0.002); sc.rotation.x = -0.26; sc.castShadow = false; } /* 前緣的波浪邊：往下垂的半圓 */
    /* 白天：三箱魚＋一塊價目板 */
    const day = new THREE.Group(); g.add(day); W.mkt.day.push(day);
    [-0.6, 0, 0.6].forEach((x, i) => jobs.push(one(day, 'fish-crate-3c3f7b', x, 0, (i - 1) * 0.08, 0.95, { y: H + 0.035 }).then(o => { if (o) o.rotation.y = Math.PI / 2 + (i - 1) * 0.08; })));
    add(day, new THREE.BoxGeometry(0.5, 0.32, 0.03), toon('#3a3f46'), 0.62, 1.55, D / 2 + 0.2);
    /* 晚上：遮雨棚前緣掛三顆紙燈籠、檯面上擺幾盞小燈 */
    const night = new THREE.Group(); g.add(night); W.mkt.night.push(night); W.mkt.lampMats = [];
    [-0.62, 0, 0.62].forEach((x, i) => { const lm = new THREE.MeshToonMaterial({ color: i === 1 ? '#f2e2c4' : '#e0503c', emissive: i === 1 ? '#ffd9a0' : '#ff7048', emissiveIntensity: 0 }); W.mkt.lampMats.push(lm);
      add(night, new THREE.CylinderGeometry(0.004, 0.004, 0.22, 4), toon('#3a2a20'), x, 1.83, D / 2 + 0.36);
      const L = add(night, new THREE.SphereGeometry(0.17, 14, 10), lm, x, 1.6, D / 2 + 0.36); L.scale.y = 1.2; L.castShadow = false;
      add(night, new THREE.CylinderGeometry(0.09, 0.09, 0.04, 12), toon('#2a2622'), x, 1.81, D / 2 + 0.36); add(night, new THREE.CylinderGeometry(0.09, 0.09, 0.04, 12), toon('#2a2622'), x, 1.39, D / 2 + 0.36); });
    [-0.55, 0.05, 0.55].forEach((x, i) => jobs.push(one(night, i === 1 ? 'andon-floor-lantern-b1b7ea' : 'paper-bag-luminaria-0e8a1a', x, 0, 0, i === 1 ? 0.5 : 0.9, { y: H + 0.035 })));
    BOXES.push([F.x - F.d, F.z - W2 / 2 - 0.05, F.x + F.d, F.z + W2 / 2 + 0.05]); }
  /* 菜攤：農家路邊攤＋幾籃蔬果 */
  { const F = M.stalls.farm; jobs.push(one(S, 'roadside-farm-stand-e218ca', F.x, F.z, M.ry, 1)); BOXES.push([F.x - F.d, F.z - 1.0, F.x + F.d, F.z + 1.0]);
    const day = new THREE.Group(); S.add(day); W.mkt.day.push(day);
    [[F.x + 1.25, F.z - 1.05], [F.x + 1.2, F.z + 1.1]].forEach(([x, z], i) => { jobs.push(one(day, 'basket-of-produce-7420cf', x, z, i * 1.3, 0.9)); CIRCLES.push([x, z, 0.22]); }); }
  /* 屋台：小麥晚上的小吃攤 */
  { const F = M.stalls.snack; jobs.push(one(S, 'ramen-yatai-stall-53974b', F.x, F.z, M.ry, 1)); BOXES.push([F.x - F.d, F.z - 0.96, F.x + F.d, F.z + 0.96]); }
  /* 告示牌 */
  { const G = M.sign, g = new THREE.Group(); g.position.set(G.x, LAND_Y, G.z); g.rotation.y = 0.5; S.add(g);
    [-0.5, 0.5].forEach(x => add(g, new THREE.BoxGeometry(0.08, 1.45, 0.08), woodD(), x, 0.72, 0));
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 300; const c = cv.getContext('2d');
    c.fillStyle = '#f3e4c6'; c.fillRect(0, 0, 512, 300); c.strokeStyle = '#8a5a32'; c.lineWidth = 14; c.strokeRect(7, 7, 498, 286);
    c.fillStyle = '#c0442c'; c.font = 'bold 78px "PingFang TC","Noto Sans TC","Noto Sans CJK TC",sans-serif'; c.textAlign = 'center'; c.fillText('小島市集', 256, 102);
    c.fillStyle = '#4a3424'; c.font = 'bold 46px "PingFang TC","Noto Sans TC","Noto Sans CJK TC",sans-serif'; c.fillText('早市  6:00 – 12:00', 256, 182); c.fillText('夜市 17:00 – 23:00', 256, 250);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    add(g, new THREE.BoxGeometry(1.2, 0.72, 0.06), woodD(), 0, 1.2, -0.01); const face = add(g, new THREE.PlaneGeometry(1.1, 0.64), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), 0, 1.2, 0.025); face.castShadow = false;
    const back = face.clone(); back.rotation.y = Math.PI; back.position.z = -0.045; g.add(back);
    CIRCLES.push([G.x - 0.44, G.z + 0.24, 0.1], [G.x + 0.44, G.z - 0.24, 0.1]); }
  /* 燈串：兩根燈柱之間，從客人的頭上拉過去；晚上亮 */
  { const [A, B] = M.poles, hA = 2.7, n = 34, sag = 0.55;
    [A, B].forEach(([x, z]) => { add(S, new THREE.CylinderGeometry(0.05, 0.065, hA, 8), woodD(), x, LAND_Y + hA / 2, z); CIRCLES.push([x, z, 0.12]); });
    const pts = []; for (let i = 0; i <= 60; i++) { const t = i / 60; pts.push(new THREE.Vector3(A[0] + (B[0] - A[0]) * t, LAND_Y + hA - 0.05 - sag * 4 * t * (1 - t), A[1] + (B[1] - A[1]) * t)); }
    S.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#3a2e26' })));
    const bm = new THREE.MeshBasicMaterial({ color: '#d8d2c2', toneMapped: false }), bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 8, 6), bm, n), Mx = new THREE.Matrix4(), cols = ['#ffd27a', '#ff9a7a', '#fff1c4', '#9fd8ff', '#ffb0d0'];
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; Mx.makeTranslation(A[0] + (B[0] - A[0]) * t, LAND_Y + hA - 0.14 - sag * 4 * t * (1 - t), A[1] + (B[1] - A[1]) * t); bulbs.setMatrixAt(i, Mx); bulbs.setColorAt(i, new THREE.Color(cols[i % cols.length])); }
    S.add(bulbs); W.mkt.bulbs = bulbs; W.mkt.bulbMat = bm; }
  /* 夜市的暖光：一盞一直都在的點光源，白天關掉（燈的數量不變，不會讓材質重編） */
  W.mkt.light = new THREE.PointLight('#ffc89a', 0, 10, 2); W.mkt.light.position.set(-13.2, LAND_Y + 2.4, -8); S.add(W.mkt.light);
  return Promise.all(jobs);
}
/* 市集白天／晚上換擺設、燈串亮不亮 */
export function tickMarket(W, tod, night) { const m = W?.mkt; if (!m) return; const eve = tod >= 15 || tod < 4;
  m.day.forEach(g => { g.visible = !eve; }); m.night.forEach(g => { g.visible = eve; });
  const on = night && tod >= 17 && tod < 23.5; if (m.on === on) return; m.on = on;
  m.bulbMat.color.set(on ? '#ffffff' : '#7d7869'); m.lampMats.forEach(l => { l.emissiveIntensity = on ? 1.2 : 0; }); m.light.intensity = on ? 3.2 : 0; }
export function tickBali(W, t, night) { (W?.torches || []).forEach((f, i) => { f.visible = night; if (night) { const k = 1 + Math.sin(t * 13 + i * 2) * 0.12 + Math.sin(t * 7.3 + i) * 0.08; f.scale.set(k, k * 1.3, k); } }); }
/* ---------- 小生物：白天花叢邊有蝴蝶、蜜蜂；晚上池塘和草地有螢火蟲 ---------- */
export function buildCritters(S, W) {
  const G = new THREE.Group(); S.add(G); const GD = dIn(-10, 0.4), flowers = [[-3.4, -3.3], [2.3, -3.4], mv([-10, 0.4], GD), mv([-12, -1.6], GD), mv([-8, -1.6], GD), [-4.6, 4.8], [-3.3, 2.6], [3.2, 6.7], [-2.6, 8.1], inl(7, -7.5), inl(-12.6, 10.6), inl(-15, 3)];
  const wingM = c => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
  const fly = [];
  ['#ffffff', '#f6d24a', '#f39a5a', '#8fc2f0', '#f7a6c8', '#c8a6f0', '#ffffff', '#f6d24a', '#9ad3b8', '#f39a5a'].forEach((c, i) => { const g = new THREE.Group(), m = wingM(c), wg = new THREE.PlaneGeometry(0.11, 0.08); wg.translate(0.055, 0, 0);
    const L = new THREE.Mesh(wg, m), R = new THREE.Mesh(wg, m); R.scale.x = -1; g.add(L, R); const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.05, 2, 4), new THREE.MeshBasicMaterial({ color: '#3a2a20' })); b.rotation.x = Math.PI / 2; g.add(b);
    const [ax, az] = flowers[i % flowers.length]; G.add(g); fly.push({ g, L, R, ax, az, ph: Math.random() * 9, sp: 0.5 + Math.random() * 0.4, rest: 0 }); });
  const bees = []; const beeB = new THREE.MeshBasicMaterial({ color: '#f2c230' }), beeK = new THREE.MeshBasicMaterial({ color: '#2a2418' }), beeW = wingM('#e8f4ff'); beeW.opacity = 0.6;
  for (let i = 0; i < 7; i++) { const g = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), beeB); body.scale.set(1, 0.9, 1.4); const band = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 4, 10), beeK); band.position.z = -0.008;
    const wg = new THREE.PlaneGeometry(0.04, 0.025); wg.translate(0.02, 0, 0); const L = new THREE.Mesh(wg, beeW), R = new THREE.Mesh(wg, beeW); R.scale.x = -1; L.position.y = R.position.y = 0.025; g.add(body, band, L, R);
    const [ax, az] = flowers[(i * 3 + 1) % flowers.length]; G.add(g); bees.push({ g, L, R, ax, az, ph: Math.random() * 9 }); }
  /* 螢火蟲：一顆顆發光的小點，忽明忽暗 */
  const N = 46, pos = new Float32Array(N * 3), ff = [], spots = [[-3.3, 1.3, 2.6], [5.6, 4.4, 3], [...inl(0, -22), 12], [...inl(10, -18), 10], [...inl(-12, -20), 8], [...inl(-20, 4), 8], [...inl(-10, 8), 5], [...inl(11, 6), 4], [...inl(17, 18), 5]];
  for (let i = 0; i < N; i++) { const [x, z, r] = spots[i % spots.length], a = Math.random() * 6.28, d = Math.random() * r; ff.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, ph: Math.random() * 20, sp: 0.4 + Math.random() * 0.5 }); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const al = new Float32Array(N); geo.setAttribute('a', new THREE.BufferAttribute(al, 1));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,210,1)'); gr.addColorStop(0.25, 'rgba(220,255,140,.85)'); gr.addColorStop(1, 'rgba(180,255,90,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
  const ptsM = new THREE.PointsMaterial({ size: 0.3, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#e9ffb0', fog: false });
  ptsM.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float a; varying float vA;\nvoid main() { vA = a;'); sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vA;\nvoid main() {').replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor.a *= vA;\n#include <premultiplied_alpha_fragment>'); };
  const pts = new THREE.Points(geo, ptsM); pts.frustumCulled = false; S.add(pts);
  W.critters = { fly, bees, ff, pts, pos, al, geo };
}
export function tickCritters(W, t, dt, hour, wet) {
  const C = W?.critters; if (!C) return; const day = hour >= 6.5 && hour < 18 && !wet, night = (hour >= 18.8 || hour < 5) && !wet; /* 下雨下雪：蝴蝶蜜蜂螢火蟲都躲起來 */
  C.fly.forEach(f => { f.g.visible = day; if (!day) return; const k = t * f.sp + f.ph, x = f.ax + Math.sin(k * 0.7) * 1.6 + Math.sin(k * 1.9) * 0.4, z = f.az + Math.cos(k * 0.55) * 1.4 + Math.sin(k * 2.3) * 0.3, y = standH(x, z) + 0.55 + Math.sin(k * 1.3) * 0.3 + Math.sin(k * 5) * 0.06;
    const px = f.g.position.x, pz = f.g.position.z; f.g.position.set(x, y, z); f.g.rotation.y = Math.atan2(x - px, z - pz); const flap = Math.sin(t * 17 + f.ph) * 1.1; f.L.rotation.z = flap; f.R.rotation.z = -flap; });
  C.bees.forEach(b => { b.g.visible = day; if (!day) return; const k = t * 1.3 + b.ph, x = b.ax + Math.sin(k) * 0.9, z = b.az + Math.sin(k * 2) * 0.45, y = standH(x, z) + 0.45 + Math.sin(k * 3.1) * 0.12;
    const px = b.g.position.x, pz = b.g.position.z; b.g.position.set(x, y, z); b.g.rotation.y = Math.atan2(x - px, z - pz); const flap = Math.sin(t * 70 + b.ph) * 0.8; b.L.rotation.z = flap; b.R.rotation.z = -flap; });
  C.pts.visible = night; if (!night) return;
  C.ff.forEach((f, i) => { const k = t * f.sp + f.ph, x = f.x + Math.sin(k * 0.6) * 0.8, z = f.z + Math.cos(k * 0.45) * 0.8; C.pos[i * 3] = x; C.pos[i * 3 + 1] = standH(x, z) + 0.45 + Math.sin(k * 0.9) * 0.3; C.pos[i * 3 + 2] = z; const bl = Math.sin(t * 1.6 + f.ph * 3); C.al[i] = Math.max(0, bl) ** 2; });
  C.geo.attributes.position.needsUpdate = true; C.geo.attributes.a.needsUpdate = true;
}
/* ---------- 海邊木棧道：從庭院的踏腳石一路接到沙灘，盡頭是看海平台；沙灘上有救生塔、冰淇淋車、沖腳、划船出發點 ---------- */
const BZ = dSh(0, 22)[1]; /* 沙灘往外移的距離 */
export const BEACH = { walk: { x: 0, z0: 7.9, z1: 21 + BZ, w: 1.5 }, deck: { x0: -1.25, x1: 0.75, z0: 21 + BZ, z1: 23.4 + BZ }, kiosk: { ...P2(shr(4.8, 18.8)), ry: Math.PI / 2 }, shower: P2(shr(-1.9, 19.6)),
  launch: P2(shr(11.6, 26.2)), loop: { ...P2(shr(4, 35.5)), r: 5.4 } };
function buildBeach(S, W) {
  const jobs = [], plank = toon('#c8a275'), plankD = toon('#9a7450'), rope = toon('#e6d3ae'), B = BEACH;
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true; m.castShadow = true; S.add(m); return m; };
  /* 木棧道：一片一片橫的木板，跟著地面高低 */
  for (let z = B.walk.z0; z < B.walk.z1; z += 0.36) { const y = Math.max(groundH(B.walk.x, z), LAND_Y - 0.1) + 0.035; add(new THREE.BoxGeometry(B.walk.w, 0.05, 0.3), (Math.round(z / 0.36) % 3) ? plank : plankD, B.walk.x + Math.sin(z * 7) * 0.02, y, z); }
  /* 兩邊的繩子欄杆（短木樁＋麻繩），入口留著不擋路 */
  const posts = []; for (let z = B.walk.z0 + 1.4; z < B.walk.z1; z += 1.8) [-1, 1].forEach(s => { const x = B.walk.x + s * (B.walk.w / 2 + 0.08), y = groundH(x, z); posts.push([x, y, z]); add(new THREE.CylinderGeometry(0.05, 0.06, 0.55, 6), plankD, x, y + 0.27, z); });
  [-1, 1].forEach(s => { const L = posts.filter(p => Math.sign(p[0] - B.walk.x) === s); for (let i = 0; i < L.length - 1; i++) { const [x0, y0, z0] = L[i], [x1, y1, z1] = L[i + 1], len = Math.hypot(z1 - z0, y1 - y0); const r = add(new THREE.CylinderGeometry(0.014, 0.014, len, 5), rope, x0, (y0 + y1) / 2 + 0.42, (z0 + z1) / 2); r.rotation.x = Math.PI / 2; } });
  /* 盡頭的看海平台 */
  const D = B.deck, dy = groundH((D.x0 + D.x1) / 2, D.z0) + 0.06;
  for (let z = D.z0; z < D.z1; z += 0.34) add(new THREE.BoxGeometry(D.x1 - D.x0, 0.06, 0.3), (Math.round(z / 0.34) % 3) ? plank : plankD, (D.x0 + D.x1) / 2, dy, z);
  [[D.x0, D.z1], [D.x1, D.z1], [D.x0, D.z0], [D.x1, D.z0]].forEach(([x, z]) => add(new THREE.CylinderGeometry(0.07, 0.08, 0.7, 6), plankD, x, dy - 0.2, z));
  jobs.push(one(S, 'back-to-back-promenade-8c153b', (D.x0 + D.x1) / 2, D.z1 - 0.7, 0, 0.62, { y: dy + 0.03, col: 0.4 }), one(S, 'seafront-lamp-post-28bada', D.x1 - 0.55, D.z0 + 0.45, 0, 0.55, { y: dy, col: 0.15 }).then(o => { W.beachLamp = o; }));
  /* 沙灘上的東西 */
  jobs.push(one(S, 'ice-cream-kiosk-on-40a568', B.kiosk.x, B.kiosk.z, B.kiosk.ry, 0.62, { col: 0.75 }).then(o => { W.kiosk = o; const f = o?.getObjectByName('flap-pivot'); if (f) f.rotation.x = -1.1; }));
  jobs.push(one(S, 'beach-shower-post-719ac6', B.shower.x, B.shower.z, 0.4, 0.7, { col: 0.2 }));
  jobs.push(one(S, 'lifeguard-tower-183c37', ...shr(-9.2, 23.6), Math.PI, 0.55, { col: 1.0 }), one(S, 'beach-flag-pole-2bf334', ...shr(-4.4, 24.6), 0.3, 0.55, { col: 0.15 }), one(S, 'lifebuoy-on-a-post-57421b', ...shr(-6.4, 22.4), 0.5, 0.75, { col: 0.25 }));
  jobs.push(one(S, 'life-jacket-post-15c73a', ...shr(13.6, 24.3), -0.9, 0.7, { col: 0.3 }), one(S, 'sea-kayak-97b592', ...shr(10.3, 25.3), 0.7, 0.5).then(o => { W.kayakRest = o; }), one(S, 'stand-up-paddleboard-92874f', ...shr(12.2, 25.9), 0.5, 0.6).then(o => { W.supRest = o; }), one(S, 'swan-pedal-boat-8dc50b', ...shr(14.6, 26.2), 0.6, 0.58, { col: 0.6 }).then(o => { W.swanRest = o; }));
  jobs.push(scatter(S, 'marram-grass-tuft-8c7a99', [[-1.6, 16.4, 0.3, 0.6], [1.7, 17.2, 1.2, 0.55], [-1.7, 18.0, 2, 0.6], [2.4, 20.2, 0.7, 0.6], [-4.8, 21, 1.6, 0.6], [6.6, 21.3, 2.5, 0.55], [-7.3, 20.4, 0.2, 0.6], [9.6, 21.6, 1, 0.5]].map(([x, z, ...r]) => [...shr(x, z), ...r])));
  jobs.push(one(S, 'driftwood-log-90340b', ...shr(-12.4, 25.4), 0.8, 0.8), one(S, 'driftwood-log-90340b', ...shr(15.4, 23.6), 2.2, 0.7));
  return Promise.all(jobs);
}
/* ---------- 地中海藍頂小教堂：木屋北邊面海的白色平台；可以一起敲鐘、在教堂門口許下約定、燭光晚餐 ---------- */
const CD = dIn(5.6, -23.7); /* 教堂整塊往外搬 */
const BAR_RY = -Math.PI / 2;
export const CHAPEL = mv({ x: 2.6, z: -23.8, ry: Math.PI / 2, s: 0.7, terrace: { x0: 0.2, x1: 11, z0: -27.2, z1: -20.2 }, bell: { x: 7.6, z: -20.0 }, table: { x: 8.7, z: -25.4 }, bar: { x: 9.95, z: -21.9 } }, CD);
/* ---------- 珊瑚礁（浮潛）：教堂東北邊的沙灘外，水深大約 0.75 公尺；岸邊的入水點在沙灘上走得到 ---------- */
export const REEF = (() => { const a = -55 * Math.PI / 180, R = shoreR(Math.cos(a), Math.sin(a)), r = R + 0.3; let e = R - 10; while (groundH(Math.cos(a) * e, Math.sin(a) * e) > -0.05 && e < R) e += 0.05;
  return { a, x: Math.cos(a) * r, z: Math.sin(a) * r, r: 3.0, entry: { x: Math.cos(a) * e, z: Math.sin(a) * e } }; })(); /* entry：水深 5 公分的水邊（浪打得到、還踩得到沙） */
const REEF_CORALS = [['table-coral-193fa6', 0.28], ['staghorn-coral-422d23', 0.34], ['open-brain-coral-50344c', 0.24], ['pillar-coral-b6deba', 0.36], ['toadstool-coral-d9db0b', 0.3], ['finger-leather-coral-a1ce23', 0.34], ['torch-coral-ba58c2', 0.32], ['small-reef-rock-99062d', 0.3]];
function buildReef(S, W) {
  const R = REEF, jobs = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; /* 固定亂數：兩支手機長得一模一樣 */
  for (let i = 0; i < 22; i++) { const [key, h] = REEF_CORALS[i % REEF_CORALS.length], ang = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * R.r * 0.95, x = R.x + Math.cos(ang) * d, z = R.z + Math.sin(ang) * d, ry = rnd() * 6.28, hh = Math.min(h * (0.75 + rnd() * 0.5), -groundH(x, z) - 0.32); if (hh < 0.1) continue; /* 珊瑚頂端至少離水面 32 公分：趴在水面游過去不會碰到 */
    jobs.push(one(S, key, x, z, ry, 1).then(o => { if (!o) return; o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o), sz = b.max.y - b.min.y; if (sz > 0.001) o.scale.multiplyScalar(hh / sz); o.position.y = groundH(x, z) - 0.03; })); } /* 珊瑚長在海底，最高的也離水面 20 公分以上，游過去不會撞到 */
  for (let i = 0; i < 7; i++) { const ang = i / 7 * Math.PI * 2, d = 0.8 + (i % 3) * 0.7; jobs.push(animal(S, 'fish', R.x + Math.cos(ang) * d, R.z + Math.sin(ang) * d, { s: 0.45 + (i % 3) * 0.08, roam: 2.2, speed: 0.5, swim: true, y: -0.45 - (i % 2) * 0.08 })); }
  jobs.push(animal(S, 'turtle', R.x + 1.2, R.z - 0.6, { s: 0.4, roam: 2.6, speed: 0.25, swim: true, y: -0.6 }).then(a => { W.turtle = a; }));
  return Promise.all(jobs);
}
function buildChapel(S, W) {
  const C = CHAPEL, T = C.terrace, jobs = [], y = LAND_Y - 0.02, white = toon('#f6f2ea'), whiteD = toon('#e6dfd2'), blue = toon('#3f74b8');
  /* 白色石板平台：一塊塊方磚（只比地面高 1 公分：人走上去、桌椅放上去都剛好踩在磚上，不會陷進去） */
  for (let x = T.x0; x < T.x1 - 0.01; x += 0.9) for (let z = T.z0; z < T.z1 - 0.01; z += 0.9) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.86), ((Math.floor(x / 0.9) + Math.floor(z / 0.9)) % 4) ? white : whiteD); m.position.set(x + 0.45, y, z + 0.45); m.receiveShadow = true; S.add(m); }
  jobs.push(one(S, 'blue-domed-chapel-297391', C.x, C.z, C.ry, C.s).then(o => { W.chapel = o; }));
  { const hw = 4 * C.s / 2, hl = 8 * C.s / 2, c = Math.abs(Math.cos(C.ry)), sn = Math.abs(Math.sin(C.ry)); BOXES.push([C.x - (hw * c + hl * sn), C.z - (hw * sn + hl * c), C.x + (hw * c + hl * sn), C.z + (hw * sn + hl * c)]); }
  /* 面海那一邊的矮白牆（中間留缺口可以看海） */
  [[2.0 + CD[0], T.z0 - 0.1], [9.4 + CD[0], T.z0 - 0.1]].forEach(([x, z]) => { jobs.push(one(S, 'low-garden-wall-run-a34d05', x, z, 0, 0.7)); CIRCLES.push([x - 0.9, z, 0.3], [x, z, 0.3], [x + 0.9, z, 0.3]); });
  /* 鐘門：兩根白柱子、上面一根橫樑，鐘掛在中間 */
  const B = C.bell; [-0.75, 0.75].forEach(dx => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.3, 0.32), white); m.position.set(B.x + dx, LAND_Y + 1.15, B.z); m.castShadow = true; S.add(m); CIRCLES.push([B.x + dx, B.z, 0.22]); });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 0.42), white); beam.position.set(B.x, LAND_Y + 2.42, B.z); beam.castShadow = true; S.add(beam);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), blue); cap.position.set(B.x, LAND_Y + 2.57, B.z); S.add(cap);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.04), toon('#c9a54a')); cross.position.set(B.x, LAND_Y + 3.0, B.z); S.add(cross);
  jobs.push(one(S, 'church-bell-ccef99', B.x, B.z, 0, 0.62, { y: LAND_Y + 1.62 }).then(o => { W.bell = o; }));
  /* 燭光晚餐的桌子（藍白格子桌巾、兩張藍椅子），兩個人都看得到海 */
  const candle = new THREE.Group(); candle.position.set(C.table.x, LAND_Y + 0.75, C.table.z);
  jobs.push(one(S, 'taverna-table-set-6b4bc1', C.table.x, C.table.z, Math.PI / 2, 0.95).then(o => { W.taverna = o; if (!o) return; /* 桌面照椅子座面定高度；蠟燭放在量出來的桌面上（不會浮在半空） */
    const tb = o.getObjectByName('table'), ch = o.getObjectByName('chair-front'); if (!tb || !ch) return; const cp = ch.getWorldPosition(new THREE.Vector3()), seat = topAt(ch, cp.x, cp.z, LAND_Y + 2) ?? LAND_Y + 0.44;
    fitTop(tb, seat + TABLE_OVER); C.table.seat = seat; candle.position.y = C.table.top = topAt(tb, C.table.x, C.table.z, LAND_Y + 2) ?? seat + TABLE_OVER; }));
  CIRCLES.push([C.table.x, C.table.z, 0.42]); const cb = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), toon('#f8f2e4')); cb.position.y = 0.06; candle.add(cb);
  const fl = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffc85a' })); fl.scale.y = 1.6; fl.position.y = 0.15; candle.add(fl); S.add(candle); W.candle = { g: candle, fl };
  /* 燭光晚餐的小吧台：店員在這裡做菜，做好端到桌上 */
  jobs.push(one(S, 'cafe-counter-d8b226', C.bar.x, C.bar.z, BAR_RY, 0.9).then(o => { W.chapelBar = o; })); BOXES.push([C.bar.x - 0.42, C.bar.z - 0.86, C.bar.x + 0.8, C.bar.z + 1.47]); /* 吧台（量過的範圍）走不過去 */
  /* 植物、燈 */
  jobs.push(one(S, 'bougainvillea-cb4728', C.x + 0.4, C.z + 2.35, 0, 0.6), one(S, 'bougainvillea-cb4728', 10.6 + CD[0], -26.9 + CD[1], 0.4, 0.55));
  jobs.push(one(S, 'olive-tree-3cb4a4', 13.4 + CD[0], -20.6 + CD[1], 1.2, 0.5, { col: 0.4 }), one(S, 'flowering-agave-84b67c', 11.8 + CD[0], -22.6 + CD[1], 0.6, 0.6, { col: 0.3 }));
  jobs.push(scatter(S, 'pencil-cypress-73f3f4', [[-0.9, -25.6, 0, 0.42], [-1.1, -21.6, 1, 0.38], [12.3, -26.2, 2, 0.4]].map(v => mv(v, CD)), { col: 0.3 }));
  jobs.push(scatter(S, 'geraniums-in-olive-oil-70e682', [[6.1, -20.4, 0.3, 0.9], [9.1, -20.4, 1.4, 0.9], [10.6, -24.2, 2.2, 0.85], [5.0, -26.9, 0.8, 0.85]].map(v => mv(v, CD)), { col: 0.15 }));
  jobs.push(one(S, 'harbour-lamp-post-3d8032', 0.7 + CD[0], -20.6 + CD[1], 0, 0.55, { col: 0.15 }), one(S, 'harbour-lamp-post-3d8032', 10.7 + CD[0], -20.6 + CD[1], 0, 0.55, { col: 0.15 }));
  return Promise.all(jobs);
}
export function tickChapel(W, t, dt) {
  if (W?.candle) { const k = 1 + Math.sin(t * 13) * 0.12 + Math.sin(t * 7.7) * 0.08; W.candle.fl.scale.set(k, 1.6 * k, k); }
  const B = W?.bell; if (!B) return; const bell = B.userData.bellPart || (B.userData.bellPart = B.getObjectByName('bell')), cl = B.userData.clap || (B.userData.clap = B.getObjectByName('clapper'));
  if (B.userData.ring > 0) { B.userData.ring -= dt; const k = B.userData.ring, a = Math.sin((3.2 - k) * 5.5) * Math.min(1, k / 1.2) * 0.5; if (bell) bell.rotation.x = a; if (cl) cl.rotation.x = -a * 0.6; } else if (bell) bell.rotation.x *= 0.9;
}
/* ---------- 小農場：菜園西邊的田（草莓、番茄、南瓜、蕪菁、麥子、稻草人、水井），西南邊的牧場（綿羊、山羊、乳牛、小豬） ---------- */
const FD = dIn(-17.3, -5.4), PD = dIn(-20, 9.6); /* 田、牧場各自往外搬 */
export const FARM = { field: mv({ x0: -20, x1: -14.6, z0: -7.6, z1: -3.2 }, FD), pasture: mv({ x: -20, z: 9.6, w: 6, d: 5 }, PD), stand: mv({ x: -13.4, z: -2.6, ry: Math.PI / 2 }, FD), well: mv({ x: -21.6, z: -1.4 }, FD) };
function buildFarm(S, W) {
  const F = FARM, fd = F.field, jobs = [];
  /* 田：一格一格翻過的土，四排作物 */
  const soil = []; for (let x = fd.x0; x < fd.x1; x += 1) for (let z = fd.z0; z < fd.z1; z += 1) soil.push([x + 0.5, z + 0.5, 0, 1]);
  jobs.push(scatter(S, 'tilled-soil-tile-d9152e', soil, { y: LAND_Y + 0.005 }));
  const row = (key, z, s, step = 1) => { const L = []; for (let x = fd.x0 + 0.55; x < fd.x1 - 0.2; x += step) L.push([x, z, Math.random() * 6.28, s]); return scatter(S, key, L); };
  /* 前三排是你們自己種的田（main.js 的 drawField 依存檔畫出來），最後一排麥子是裝飾 */
  jobs.push(row('wheat-crop-7e08e6', fd.z0 + 3.9, 1.05, 0.55));
  CIRCLES.push([(fd.x0 + fd.x1) / 2 - 1.4, (fd.z0 + fd.z1) / 2, 1.5], [(fd.x0 + fd.x1) / 2 + 1.4, (fd.z0 + fd.z1) / 2, 1.5]); /* 人走田埂，不踩進田裡 */
  jobs.push(one(S, 'scarecrow-334079', (fd.x0 + fd.x1) / 2, fd.z0 + 2.2, 0.3, 0.75), one(S, 'wheelbarrow-0f8406', fd.x1 + 0.7, fd.z0 + 0.6, -0.8, 0.8, { col: 0.35 }), one(S, 'basket-of-produce-7420cf', F.stand.x + 0.1, F.stand.z + 1.15, 0, 0.8, { col: 0.2 }));
  jobs.push(one(S, 'stone-well-b2dfcd', F.well.x, F.well.z, 0.4, 0.85, { col: 0.45 }), one(S, 'roadside-farm-stand-e218ca', F.stand.x, F.stand.z, F.stand.ry, 0.62, { col: 0.6 }));
  /* 牧場：木柵欄圍一圈，東邊留門 */
  const P = F.pasture, hw = P.w / 2, hd = P.d / 2, fence = [];
  for (let x = P.x - hw + 1; x < P.x + hw; x += 2) fence.push([x, P.z - hd, 0, 1], [x, P.z + hd, 0, 1]);
  for (let z = P.z - hd + 1; z < P.z + hd; z += 2) { fence.push([P.x - hw, z, Math.PI / 2, 1]); if (Math.abs(z - P.z) > 0.9) fence.push([P.x + hw, z, Math.PI / 2, 1]); }
  jobs.push(scatter(S, 'wooden-fence-section-d72055', fence));
  fence.forEach(([x, z, r]) => { const c = Math.abs(Math.cos(r)), sn = Math.abs(Math.sin(r)); BOXES.push([x - c * 1 - sn * 0.12, z - sn * 1 - c * 0.12, x + c * 1 + sn * 0.12, z + sn * 1 + c * 0.12]); }); /* 柵欄擋人也擋動物 */
  jobs.push(one(S, 'open-stable-dbf2d5', P.x - hw + 1.6, P.z - hd + 1.4, 0, 0.62), one(S, 'water-trough-df3ced', P.x + 0.6, P.z + hd - 0.6, 0, 0.8), one(S, 'hay-bale-079e8c', P.x + 0.3, P.z - 0.4, 0.5, 0.9), one(S, 'milk-churn-895735', P.x + hw + 0.5, P.z + 1.4, 0, 0.7, { col: 0.15 }), one(S, 'feed-sack-c84641', P.x + hw + 0.5, P.z - 1.5, 0.4, 0.8, { col: 0.15 }));
  W.farmAnimals = [];
  [['sheep-7b0187', 0.6, -1.4, 0.8], ['sheep-7b0187', 0.58, 0.6, -1], ['goat-1dedee', 0.5, 1.6, 0.6], ['cow-c61a66', 0.62, -0.6, 1.2], ['pig-868bda', 0.48, 1.4, -1.2]].forEach(([k, sc, dx, dz]) =>
    jobs.push(animal(S, k, P.x + dx, P.z + dz, { s: sc, roam: 1.6, speed: 0.35 }).then(a => { if (a) { a.home = { x: P.x + dx * 0.6, z: P.z + dz * 0.6 }; W.farmAnimals.push(a); } })));
  return Promise.all(jobs);
}
/* ---------- 拴馬樁：木屋東邊的草地，兩匹上好馬鞍的馬（一人一匹） ---------- */
export const RANCH = mv({ rail: { x: 18.4, z: -9.6 }, homes: [{ x: 17.5, z: -8.3 }, { x: 19.3, z: -8.3 }] }, dIn(18.4, -9));
/* ---------- 島民的家：六間小房子散在島上，門口有一條小路接到大路 ---------- */
/* 房子都放在平地上（斜坡上會有一角懸空）；hw/hd：模型的半寬、半深（公尺，還沒乘 s）；door：門在正面的左右位置（模型座標）；ry 是房子正面朝哪裡（模型 +z 是正面） */
const Q = Math.PI / 2;
export const VILLAGE = {
  hai: { key: 'harbour-master-s-hut-226f34', x: 32.1, z: -6.6, ry: 0, s: 0.95, hw: 2, hd: 2, door: -0.2 },
  mai: { key: 'village-shopfront-d3088e', x: -9.5, z: 21, ry: Q, s: 1, hw: 2, hd: 2, door: -0.95 },
  tu: { key: 'thatched-cottage-0e63f5', x: -33, z: 1.3, ry: Q, s: 0.85, hw: 3, hd: 2, door: -0.5 },
  deng: { key: 'lighthouse-keeper-s-cottage-4f6d33', x: -13.9, z: -31.3, ry: 0, s: 0.72, hw: 3.31, hd: 3.05, door: 0 },
  lan: { key: 'cube-house-module-a9b8e8', x: 22, z: -28, ry: 0, s: 0.9, hw: 2, hd: 2, door: -1.15 },
  you: { key: 'mushroom-cottage-1135d1', x: 10.5, z: 24.5, ry: Math.PI, s: 2.3, hw: 0.7, hd: 0.7, door: 0 },
};
/* 門口（out：門外幾公尺；out 是負的＝屋子裡面） */
export function doorOf(h, out = 0.9) { const lx = h.door * h.s, lz = h.hd * h.s + out, c = Math.cos(h.ry), sn = Math.sin(h.ry); return { x: h.x + lx * c + lz * sn, z: h.z - lx * sn + lz * c, ry: h.ry }; }
function houseBox(h, pad = 0) { const sw = Math.abs(Math.sin(h.ry)) > 0.5, a = (sw ? h.hd : h.hw) * h.s + pad, b = (sw ? h.hw : h.hd) * h.s + pad; return [h.x - a, h.z - b, h.x + a, h.z + b]; }
/* 遊樂園、咖啡館、潮池附近不長樹 */
const nearFair = (x, z) => Math.hypot(x - FAIR.wheel.x, z - FAIR.wheel.z) < 8 || Math.hypot(x - FAIR.cups.x, z - FAIR.cups.z) < 5.5 || Math.hypot(x - FAIR.carousel.x, z - FAIR.carousel.z) < 5 || Math.hypot(x - FAIR.cotton.x, z - FAIR.cotton.z) < 2.5 || Math.hypot(x - FAIR.cafe.x, z - FAIR.cafe.z) < 5.5 || FAIR.tables.some(t => Math.hypot(x - t.x, z - t.z) < 3) || Math.hypot(x - FAIR.pool.x, z - FAIR.pool.z) < 3.5;
const nearHouse = (x, z, m) => Object.values(VILLAGE).some(h => { const [x0, z0, x1, z1] = houseBox(h, m), d = doorOf(h, 1.5); return (x > x0 && x < x1 && z > z0 && z < z1) || Math.hypot(x - d.x, z - d.z) < m + 1; });
function buildVillage(S, W) {
  const jobs = []; W.village = {};
  for (const [id, h] of Object.entries(VILLAGE)) { BOXES.push(houseBox(h, -0.05)); jobs.push(one(S, h.key, h.x, h.z, h.ry, h.s).then(o => { W.village[id] = o; })); }
  /* 每家門口的小東西 */
  const at = (id, dx, dz) => { const h = VILLAGE[id], c = Math.cos(h.ry), sn = Math.sin(h.ry); return [h.x + dx * c + dz * sn, h.z - dx * sn + dz * c]; };
  { const [x, z] = at('hai', 2.9, 1.2); NOPAVE.push([x, z, 1.45, 1.45]); jobs.push(one(S, 'fishing-net-heap-d0ce10', x, z, 0.4, 0.8, { col: 0.55 })); const [x2, z2] = at('hai', -2.7, 1.6); jobs.push(one(S, 'fish-crate-3c3f7b', x2, z2, 0.2, 1.2, { col: 0.3 }), one(S, 'fish-crate-3c3f7b', x2 + 0.1, z2 + 0.9, -0.3, 1.2, { col: 0.3 })); }
  { const [x, z] = at('mai', 2.9, 1.4); jobs.push(one(S, 'melon-cart-75f0cc', x, z, VILLAGE.mai.ry, 0.9, { col: 0.6 })); }
  { const [x, z] = at('tu', 0.6, -3.4); jobs.push(one(S, 'laundry-line-run-dcbc64', x, z, VILLAGE.tu.ry, 0.8)); }
  return Promise.all(jobs);
}
function buildRanch(S, W) {
  const R = RANCH, jobs = [];
  jobs.push(one(S, 'horse-tether-rail-b26462', R.rail.x, R.rail.z, 0, 0.9, { col: 0.35 }), one(S, 'saddle-on-a-rack-f034cd', R.rail.x - 2.4, R.rail.z - 0.2, 0.5, 0.75, { col: 0.3 }), one(S, 'hay-bale-079e8c', R.rail.x + 2.3, R.rail.z - 0.1, 0.3, 0.9, { col: 0.35 }), one(S, 'water-trough-df3ced', R.rail.x + 2.1, R.rail.z + 1.2, 1.57, 0.7, { col: 0.3 }));
  CIRCLES.push([R.rail.x - 0.5, R.rail.z, 0.3], [R.rail.x + 0.5, R.rail.z, 0.3]);
  W.horses = [];
  R.homes.forEach((h, i) => jobs.push(animal(S, 'saddled-horse-da86d3', h.x, h.z, { s: 0.6, idleOnly: true }).then(a => { if (!a) return; a.o.rotation.y = 0; a.home = { ...h }; a.ix = i; W.horses[i] = a; })));
  return Promise.all(jobs);
}
/* ---------- 碰撞照模型的真實形狀：量 0.3–1.6 公尺高（會撞到身體的高度）實心部分的範圍 ---------- */
/* 樹葉、陽傘這種在頭上的不算；坐、躺的地方由活動自己把人放上去，不受影響 */
const SOLID = new Set(['kafeneio-25e357', 'kafeneio-table-6d2b91', 'painted-taverna-chair-f4e97e', 'cotton-candy-cart-b6ab7d', 'open-stable-dbf2d5', 'hammock', 'lifeguard-tower-183c37', 'logBench', 'water-trough-df3ced', 'chicken-coop-371f97', 'hay-bale-079e8c', 'deckChair', 'ice-cream-kiosk-on-40a568', 'taverna-table-set-6b4bc1', 'melon-cart-75f0cc', 'roadside-farm-stand-e218ca', 'lighthouse']);
function solidify(S) {
  const v = new THREE.Vector3();
  for (const o of props) {
    const k = o.userData.key; if (!SOLID.has(k) || o.parent !== S) continue; o.updateMatrixWorld(true);
    const ox = o.position.x, oz = o.position.z, gy = standH(ox, oz), ry = o.rotation.y, c = Math.cos(ry), sn = Math.sin(ry);
    let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9, rmax = 0, any = false;
    o.traverse(m => { if (!m.isMesh) return; const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); const h = v.y - gy; if (h < 0.3 || h > 1.6) continue; any = true;
      const dx = v.x - ox, dz = v.z - oz, u = dx * c - dz * sn, w = dx * sn + dz * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w); rmax = Math.max(rmax, Math.hypot(dx, dz)); } });
    if (!any) continue;
    if (k === 'lighthouse') { CIRCLES.push([ox, oz, rmax - 0.1]); continue; } /* 圓的燈塔：一個大圓 */
    const sh = 0.06; u0 += sh; u1 -= sh; w0 += sh; w1 -= sh; if (u1 <= u0 || w1 <= w0) continue;
    const toW = (u, w) => [ox + u * c + w * sn, oz - u * sn + w * c], q = ((ry % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    if (q < 0.03 || q > Math.PI / 2 - 0.03) { const [ax, az] = toW(u0, w0), [bx, bz] = toW(u1, w1); BOXES.push([Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)]); continue; } /* 正放：方框 */
    const along = u1 - u0 >= w1 - w0, L = along ? u1 - u0 : w1 - w0, r = (along ? w1 - w0 : u1 - u0) / 2, n = Math.max(1, Math.ceil(L / (r * 1.2))); /* 斜放：沿長邊排一串圓 */
    for (let i = 0; i <= n; i++) { const t = L * i / n; CIRCLES.push(along ? [...toW(u0 + t, (w0 + w1) / 2), r] : [...toW((u0 + u1) / 2, w0 + t), r]); }
  }
}
/* ---------- 小路網：從庭院的路口走到每個區域（自動繞開障礙物），一路鋪踏腳石、路燈，路口有指示牌 ---------- */
const HUB = { x: 0, z: 9.4 };
function pathDests() { const LHD = { x: HILL.x - 0.2 + 4.6, z: HILL.z - 0.2 + 1.2 };
  return [['⛪ 小教堂', CHAPEL.bell.x, CHAPEL.bell.z + 2.2], ['🍓 農田', FARM.field.x1 + 1.6, (FARM.field.z0 + FARM.field.z1) / 2], ['🐑 牧場', FARM.pasture.x + FARM.pasture.w / 2 + 2, FARM.pasture.z],
    ['🗼 燈塔', LHD.x + 1.5, LHD.z + 1.5], ['🐴 拴馬樁', RANCH.rail.x - 1.6, RANCH.rail.z + 2.6], ['⚓ 碼頭', DOCK.x0 - 1.2, 0], ['🔥 營火', SPOTS.campfire.x - 1.8, SPOTS.campfire.z + 1.2],
    ['🧘 瑜伽教室', YOGA.x - Math.cos(YOGA.a) * 4.2, YOGA.z - Math.sin(YOGA.a) * 4.2], ['🧺 野餐', SPOTS.picnic.x + 2.5, SPOTS.picnic.z - 0.9], ['🪢 鞦韆', SPOTS.swing.x + 1.5, SPOTS.swing.z + 2.2], ['🎡 摩天輪', gateOf('wheel').x, gateOf('wheel').z + 1.2], ['🎠 遊樂園', (FAIR.cups.x + FAIR.carousel.x) / 2, FAIR.cotton.z + 1.6], ['☕ 海邊咖啡館', FAIR.cafe.x - 2.4, FAIR.cafe.z]]; }
/* 不鋪石頭的地方：野餐墊（3.6 × 3.0）四周多留一點，路繞過去，石頭不會從墊子裡冒出來 */
/* 其他不鋪路的地方：鞦韆架下面、腳踏車停的地方、阿海家門口的漁網（[x, z, 半寬, 半深]） */
const NOPAVE = [];
const noPave = (x, z, m = 0) => (Math.abs(x - SPOTS.picnic.x) < 1.8 + 0.4 + m && Math.abs(z - SPOTS.picnic.z) < 1.5 + 0.4 + m) || NOPAVE.some(([cx, cz, hx, hz]) => Math.abs(x - cx) < hx + m && Math.abs(z - cz) < hz + m);
/* 把某一批隨機物件的第 i 個藏起來（縮成 0） */
const _hideM = new THREE.Matrix4().makeScale(0, 0, 0);
function hideInst(g, i) { g.children.forEach(im => { if (im.isInstancedMesh) { im.setMatrixAt(i, _hideM); im.instanceMatrix.needsUpdate = true; } }); g.userData.hidden ||= new Set(); g.userData.hidden.add(i); }
/* 隨機種的東西在房子、道具載入之前就決定位置了，載入完再檢查一次：跟建築、道具、其他樹重疊的拿掉（兩支手機算出來一樣） */
const CLUTTER_R = { rock: 0.6, palm: 0.55, sapling: 0.4, bush: 0.45, gardenRock: 0.35, wildflower: 0.14, pebble: 0.22, shells: 0.2 };
function declutter(S) {
  const groups = Object.keys(CLUTTER_R).flatMap(k => S.children.filter(g => g.userData?.scatter === k)), key = (x, z) => x.toFixed(3) + ',' + z.toFixed(3);
  const own = new Set(groups.flatMap(g => g.userData.list.map(([x, z]) => key(x, z)))), others = CIRCLES.filter(c => !own.has(key(c[0], c[1]))), kept = [];
  for (const g of groups) { const R0 = CLUTTER_R[g.userData.scatter], big = R0 >= 0.35;
    g.userData.list.forEach(([x, z, , sc = 1], i) => { const rr = R0 * Math.min(1.4, sc);
      const bad = blocked(x, z, rr, others, BOXES) || kept.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + rr + (!big && q[3] ? 0.45 : 0)) || noPave(x, z, -0.2); /* 小東西離樹幹多留一點（椰子樹幹是斜的） */
      if (!bad) { kept.push([x, z, rr, big]); return; }
      hideInst(g, i); const ci = CIRCLES.findIndex(c => key(c[0], c[1]) === key(x, z)); if (ci >= 0) CIRCLES.splice(ci, 1); });
    g.children.forEach(im => im.isInstancedMesh && im.computeBoundingSphere()); }
}
/* 先用直線估計路會經過哪裡（種隨機花草時避開），真正的路蓋好房子之後再用 A* 算 */
export function onPath(x, z, m) { for (const [, tx, tz] of pathDests()) { const ux = tx - HUB.x, uz = tz - HUB.z, L2 = ux * ux + uz * uz, k = Math.max(0, Math.min(1, ((x - HUB.x) * ux + (z - HUB.z) * uz) / L2)); if (Math.hypot(HUB.x + ux * k - x, HUB.z + uz * k - z) < m) return true; } return false; }
function astar(sx, sz, tx, tz) {
  const C = 0.5, N = Math.ceil(2 * 60 / C), idx = (i, j) => i * N + j, toI = v => Math.round((v + 60) / C), toV = i => i * C - 60;
  const ok = (i, j) => { const x = toV(j), z = toV(i); return groundH(x, z) > 0.12 && !blocked(x, z, 0.75, CIRCLES, BOXES) && !noPave(x, z); };
  const si = toI(sz), sj = toI(sx), ti = toI(tz), tj = toI(tx), g = new Float32Array(N * N).fill(1e9), from = new Int32Array(N * N).fill(-1), open = [[0, si, sj]]; g[idx(si, sj)] = 0;
  const free = new Uint8Array(N * N); /* 0 未算、1 可走、2 不可走 */ const can = (i, j) => { if (i < 0 || j < 0 || i >= N || j >= N) return false; const k = idx(i, j); if (!free[k]) free[k] = ok(i, j) ? 1 : 2; return free[k] === 1; };
  let it = 0; while (open.length && it++ < 60000) { let bi = 0; for (let q = 1; q < open.length; q++) if (open[q][0] < open[bi][0]) bi = q; const [, i, j] = open.splice(bi, 1)[0];
    if (Math.abs(i - ti) <= 1 && Math.abs(j - tj) <= 1) { const out = []; let k = idx(i, j); while (k >= 0) { out.push([toV(k % N), toV(Math.floor(k / N))]); k = from[k]; } return out.reverse(); }
    for (const [di, dj, w] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]]) { const ni = i + di, nj = j + dj; if (!can(ni, nj) && !(Math.abs(ni - ti) + Math.abs(nj - tj) < 3)) continue; const ng = g[idx(i, j)] + w; if (ng < g[idx(ni, nj)]) { g[idx(ni, nj)] = ng; from[idx(ni, nj)] = idx(i, j); open.push([ng + Math.hypot(ni - ti, nj - tj) * 1.05, ni, nj]); } } }
  return null;
}
/* 把 A* 的鋸齒路拉直：看得到就直接連過去 */
function smoothPath(pts) { const clear = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 0.4); for (let k = 1; k < n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (blocked(x, z, 0.7, CIRCLES, BOXES) || groundH(x, z) < 0.12) return false; } return true; };
  const out = [pts[0]]; let i = 0; while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j; } return out; }
function signTex(text) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#7a5434'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#f6ead2'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 34); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
async function buildPaths(S, W) { const _t0 = performance.now();
  /* 像真的路網一樣：最近的地方先從庭院路口拉一條主路，其他地方從「離它最近的那條路」分岔出去（不會十條路從同一個點並排散開，滿地石頭） */
  const paths = [], segDist = (x, z) => { let best = null, bd = 1e9; for (const pa of paths) for (let s2 = 0; s2 < pa.pts.length - 1; s2++) { const [ax, az] = pa.pts[s2], [bx, bz] = pa.pts[s2 + 1], ux = bx - ax, uz = bz - az, L2 = ux * ux + uz * uz || 1, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / L2)), px = ax + ux * k, pz = az + uz * k, dd = Math.hypot(px - x, pz - z); if (dd < bd) { bd = dd; best = [px, pz]; } } return [best, bd]; };
  const dests = pathDests().map(([name, x, z]) => ({ name, x, z })).sort((a, b) => Math.hypot(a.x - HUB.x, a.z - HUB.z) - Math.hypot(b.x - HUB.x, b.z - HUB.z));
  for (const d of dests) {
    let [st, sd] = segDist(d.x, d.z); const hd = Math.hypot(d.x - HUB.x, d.z - HUB.z); if (!st || hd < sd + 3) st = [HUB.x, HUB.z]; /* 從庭院路口出發比較近就從路口出發 */
    const raw = astar(st[0], st[1], d.x, d.z); if (!raw) continue; const P = smoothPath(raw); P[0] = st; paths.push({ name: d.name, pts: P, at: st });
  }
  /* 每一家門口：接一條小路到最近的路（不放指示牌） */
  for (const [id, h] of Object.entries(VILLAGE)) {
    const d = doorOf(h, 1.1), [best, bd] = segDist(d.x, d.z); if (!best || bd < 1.5) continue;
    const raw = astar(d.x, d.z, best[0], best[1]); if (!raw) continue; const P = smoothPath(raw); P[0] = [d.x, d.z]; P[P.length - 1] = best; paths.push({ name: id, lane: true, pts: P.reverse(), at: best });
  }
  W.paths = paths; W.pathMs = Math.round(performance.now() - _t0);
  /* 石頭：沿著路一顆一顆鋪；兩條路交會的地方不重複鋪（附近 0.5 公尺已經有就跳過） */
  const stones = [], grid = new Map(), gk = (x, z) => Math.round(x / 0.5) + ',' + Math.round(z / 0.5), near = (x, z) => { const i0 = Math.round(x / 0.5), j0 = Math.round(z / 0.5); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of grid.get((i0 + a) + ',' + (j0 + b)) || []) if (Math.hypot(q[0] - x, q[1] - z) < 0.5) return true; return false; };
  for (const pa of paths) { let k = 0; const P = pa.pts, gap = pa.lane ? 0.66 : 0.62, sd = pa.lane ? 0.2 : 0.22;
    for (let s2 = 0; s2 < P.length - 1; s2++) { const [ax, az] = P[s2], [bx, bz] = P[s2 + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / (L || 1), uz = (bz - az) / (L || 1);
      for (let d = 0.3; d < L; d += gap) { const x = ax + ux * d, z = az + uz * d; if (Math.hypot(x - HUB.x, z - HUB.z) < 1.2 || Math.abs(x) < 1.0 && z < 9 || noPave(x, z, -0.15)) continue; k++; const side = k % 2 ? sd : -sd, sx = x - uz * side, sz = z + ux * side; if (near(sx, sz)) continue;
        stones.push([sx, sz, k * 1.3, 0.85 + (k % 3) * 0.08]); const key = gk(sx, sz); (grid.get(key) || grid.set(key, []).get(key)).push([sx, sz]); } } }
  /* 小花、小石子、貝殼剛好長在踏腳石上的拿掉 */
  for (const g of S.children) { const k = g.userData?.scatter; if (!['wildflower', 'pebble', 'shells', 'gardenRock', 'bush'].includes(k)) continue; const rr = CLUTTER_R[k];
    g.userData.list.forEach(([x, z], i) => { if (g.userData.hidden?.has(i)) return; const i0 = Math.round(x / 0.5), j0 = Math.round(z / 0.5); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const q of grid.get((i0 + a) + ',' + (j0 + b)) || []) if (Math.hypot(q[0] - x, q[1] - z) < rr + 0.32) { hideInst(g, i); return; } });
    g.children.forEach(im => im.isInstancedMesh && im.computeBoundingSphere()); }
  await scatter(S, 'round-path-stone-4130f3', stones, { yOff: 0.004 }); /* 每顆石頭貼著地面（山坡、沙灘不會埋進去或浮起來） */
  /* 路燈：大路旁每 15 公尺一盞，離所有的路都至少 1 公尺（不會站在別條路上），兩盞之間至少 6 公尺 */
  const lamps = [];
  for (const pa of paths) { if (pa.lane) continue; let acc = 7; const P = pa.pts;
    for (let s2 = 0; s2 < P.length - 1; s2++) { const [ax, az] = P[s2], [bx, bz] = P[s2 + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / (L || 1), uz = (bz - az) / (L || 1);
      for (let d = 0; d < L; d += 0.5) { acc += 0.5; if (acc < 15) continue; for (const side of [1.15, -1.15]) { const x = ax + ux * d - uz * side, z = az + uz * d + ux * side; if (segDist(x, z)[1] < 1.0 || blocked(x, z, 0.4, CIRCLES, BOXES) || lamps.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < 6)) continue; lamps.push([x, z]); CIRCLES.push([x, z, 0.15]); acc = 0; break; } } } }
  const post = toon('#6b4a2e'), lampM = new THREE.MeshToonMaterial({ color: '#ffe3a0', emissive: '#ffb040', emissiveIntensity: 0, gradientMap: null });
  W.pathLamps = lamps.map(([x, z]) => { const g = new THREE.Group(); g.position.set(x, standH(x, z), z); const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.7, 6), post); p2.position.y = 0.85; g.add(p2);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.12, 6), post); cap.position.y = 1.92; g.add(cap); const lt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.18), lampM); lt.position.y = 1.76; g.add(lt); S.add(g); return g; });
  W.pathLampMat = lampM;
  /* 指示牌：每個分岔口一支，插在路口旁邊「離所有路都 1.4 公尺以上」的空地（牌子在頭的高度，不能伸到路上） */
  const forks = []; for (const pa of paths) { if (pa.lane) continue; const [ax, az] = pa.pts[0], nx = pa.pts[Math.min(2, pa.pts.length - 1)], ang = Math.atan2(nx[0] - ax, nx[1] - az); const f = forks.find(F => Math.hypot(F.x - ax, F.z - az) < 2); if (f) f.items.push({ name: pa.name, ang }); else forks.push({ x: ax, z: az, items: [{ name: pa.name, ang }] }); }
  W.signs = [];
  for (const F of forks) { let best = null, bc = 0;
    for (const r of [1.8, 2.3, 2.8, 3.4, 4.0]) for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, x = F.x + Math.cos(a) * r, z = F.z + Math.sin(a) * r, c = segDist(x, z)[1]; if (c < 1.4 || blocked(x, z, 0.5, CIRCLES, BOXES) || groundH(x, z) < 0.12 || (Math.abs(x) < 3.2 && z > -4.5 && z < 10.8) || (Math.abs(x - BEACH.walk.x) < BEACH.walk.w + 1.3 && z > BEACH.walk.z0 - 1 && z < BEACH.deck.z1 + 1)) continue; /* 也不放在小木屋前面的步道、海邊木棧道上 */ if (c > bc) { bc = c; best = [x, z]; } }
    if (!best) continue; const [gx, gz] = best, n = F.items.length, g = new THREE.Group(); g.position.set(gx, standH(gx, gz), gz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.3 + n * 0.28, 6), post); pole.position.y = (1.3 + n * 0.28) / 2; g.add(pole);
    F.items.forEach((it, i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.22, 0.04), new THREE.MeshBasicMaterial({ map: signTex(it.name + ' ›') })); b.position.set(0, 1.05 + i * 0.28, 0); b.rotation.y = it.ang - Math.PI / 2; b.translateX(0.36); g.add(b); });
    CIRCLES.push([gx, gz, 0.5]); /* 連牌子一起算：走路不會擦過牌子 */ S.add(g); W.signs.push(g); }
}
export function tickPaths(W, night) { if (W?.pathLampMat) { const v = night ? 1.6 : 0; if (W.pathLampMat.emissiveIntensity !== v) W.pathLampMat.emissiveIntensity = v; } }
export function tickYoga(W, t) { if (!W?.yoga) return; W.yoga.curtains.forEach(c => { const P = c.geometry.attributes.position, b = c.userData.base; for (let i = 0; i < P.count; i++) { const y = b[i * 3 + 1], k = Math.min(1, -y / 2.4); P.setZ(i, b[i * 3 + 2] + Math.sin(t * 1.3 + c.userData.ph + b[i * 3] * 2) * 0.14 * k * k); } P.needsUpdate = true; }); }
/* ---------- 營地升級：帆布營帳（可以躺進去）、水滴露營車、料理桌＋露營爐、冰桶、營火烤架 ---------- */
export const TENT = { ry: -0.7, s: 0.75 }; /* 門（+z）朝西南，跟以前的圓頂帳篷一樣 */
async function buildCamp(S, W) {
  const T = SPOTS.tent, C = SPOTS.campfire, jobs = [];
  jobs.push(one(S, 'canvas-wall-tent-de8a04', T.x, T.z, TENT.ry, TENT.s, { col: 1.35 }).then(o => { if (!o) return; W.tent = o;
    ['flap-l', 'flap-r'].forEach(n => { const f = o.getObjectByName(n); if (f) f.rotation.x = -1.25; }); /* 門簾往上掀開，從外面看得到裡面 */
    W.tentFloor = topAt(o, T.x, T.z, standH(T.x, T.z) + 1.2); }));
  const tr = [24.3, 9.5], trRy = -1.05, ax = Math.sin(trRy), az = Math.cos(trRy);
  jobs.push(one(S, 'teardrop-trailer-580e25', tr[0], tr[1], trRy, 0.9)); CIRCLES.push([tr[0] + ax * 0.7, tr[1] + az * 0.7, 0.8], [tr[0] - ax * 0.7, tr[1] - az * 0.7, 0.8]);
  jobs.push(one(S, 'camp-kitchen-table-dfa2ab', 19.8, 5.3, 0, 0.9, { col: 0.5 }).then(async o => { if (!o) return; const top = topAt(o, 20.05, 5.3); if (top != null) await one(S, 'two-burner-camp-stove-3e83f5', 20.05, 5.28, 0, 0.75, { y: top }); }));
  jobs.push(one(S, 'camp-cooler-8ba941', 21.3, 5.45, -0.25, 0.8, { col: 0.35 }));
  jobs.push(one(S, 'campfire-cooking-grate-884d56', C.x + 0.05, C.z, Math.PI / 2, 1.0));
  NOPAVE.push([20.4, 5.4, 1.5, 0.7], [tr[0], tr[1], 1.6, 1.6]);
  await Promise.all(jobs);
  [[24.5, 4.2], [19.6, 15.2]].forEach(([x, z]) => animal(S, 'rabbit', x, z, { s: 0.9, roam: 3, speed: 0.6 })); /* 營地附近的兔子 */
}
/* ---------- 海邊漁村角落（阿海家前面的沙灘）：沙灘上的彩繪小船、漁網堆、龍蝦籠、曬章魚、漂流木、碼頭入口的三角旗＋海鷗 ---------- */
async function buildFishCorner(S, W) {
  const jobs = [], shore = 0.46; /* 這一段海岸線的方向 */
  jobs.push(one(S, 'painted-rowing-boat-ca5c1a', 38.6, -8.9, shore, 0.8)); CIRCLES.push([38.6 - 0.45 * 0.6, -8.9 - 0.9 * 0.6, 0.55], [38.6 + 0.45 * 0.6, -8.9 + 0.9 * 0.6, 0.55]);
  jobs.push(one(S, 'net-pile-0bd489', 36.5, -11.3, shore, 0.7, { col: 0.6 }));
  jobs.push(one(S, 'lobster-pot-stack-d870f0', 40.1, -4.2, 0.4, 0.8, { col: 0.4 }));
  jobs.push(one(S, 'octopus-drying-line-750d63', 37.1, -6.6, -1.1, 0.85)); CIRCLES.push([37.1 - 0.39, -6.6 - 0.76, 0.12], [37.1 + 0.39, -6.6 + 0.76, 0.12]); /* 兩根竿子 */
  jobs.push(one(S, 'driftwood-log-89a68f', 34.9, -11.6, 1.25, 0.7));
  NOPAVE.push([38.6, -8.9, 1.2, 1.6], [36.5, -11.3, 1.1, 0.9], [40.1, -4.2, 0.6, 0.6], [37.1, -6.6, 0.7, 1.1], [34.9, -11.6, 1.1, 0.6]);
  /* 碼頭入口：兩根木樁掛三角旗 */
  const bx = DOCK.x0 + 0.35, by = DOCK.y - 0.25;
  jobs.push(one(S, 'bunting-run-2ac207', bx, 0, Math.PI / 2, 1.0, { y: by }));
  [-2, 2].forEach(z => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.6, 7), woodD()); p.position.set(bx, by + 3.2 - 1.8, z); S.add(p); CIRCLES.push([bx, z, 0.15]); });
  await Promise.all(jobs);
  [[35.6, -10.6], [39.4, -6.4]].forEach(([x, z]) => animal(S, 'gull', x, z, { s: 1.2, roam: 1.5, speed: 0.3 }));
  /* 咖啡館拱廊下的慵懶貓咪（不會跑走，躺著甩尾巴）、野餐那邊散步的小鴨 */
  animal(S, 'lounging-cat-a35803', -36.25, 13.75, { s: 1.6, idleOnly: true, idle: 'Lounge', y: 0.71 }).then(a => { if (a) a.o.rotation.y = 0.9; });
  [[-19.6, 14.6], [-20.2, 15.2], [-19.1, 15.4]].forEach(([x, z], i) => animal(S, 'duck', x, z, { s: i ? 0.6 : 0.9, roam: 1.8, speed: 0.4 }));
}

export async function buildIsland(S) {
  const W = {};
  W.ground = makeIsland(); S.add(W.ground);
  W.yoga = buildYoga(S); window.__yoga = W.yoga;
  CIRCLES.push([DOGHOUSE.x, DOGHOUSE.z, 0.62]); /* 人不會穿過狗屋（狗狗自己可以走進去） */
  const dogHouseJob = one(S, 'backyard-doghouse-50a492', DOGHOUSE.x, DOGHOUSE.z, DOGHOUSE.ry, 1).then(o => { W.doghouse = o; });
  const baliJob = buildBali(S, W), beachJob = buildBeach(S, W), chapelJob = buildChapel(S, W), reefJob = buildReef(S, W), farmJob = buildFarm(S, W), ranchJob = buildRanch(S, W), villageJob = buildVillage(S, W), fairJob = buildFair(S, W), marketJob = buildMarket(S, W); buildCritters(S, W);
  W.water = makeWater(); S.add(W.water); W.surf = makeSurf(); S.add(W.surf);
  W.sky = makeSky(); S.add(W.sky.g); const starJob = buildStarDome(W);
  W.hemi = new THREE.HemisphereLight('#dff2ff', '#a89a70', 1); S.add(W.hemi);
  W.sunL = new THREE.DirectionalLight('#ffffff', 1.8); W.sunL.position.set(30, 60, 20); S.add(W.sunL); S.add(W.sunL.target);
  /* 真實陰影：太陽的影子框跟著玩家走（main.js 每格更新位置） */
  { const sh = W.sunL.shadow; sh.mapSize.set(2048, 2048); sh.camera.left = sh.camera.bottom = -24; sh.camera.right = sh.camera.top = 24; sh.camera.near = 1; sh.camera.far = 160; sh.bias = -0.0005; sh.normalBias = 0.05; sh.radius = 3; sh.camera.updateProjectionMatrix(); }
  W.ground.receiveShadow = true;
  S.fog = new THREE.Fog('#cde8f7', 90, 330);
  // 夜晚的暖光：小屋門口、營火、碼頭
  W.porchL = new THREE.PointLight('#ffc496', 0, 12, 1.8); /* 門廊燈：暖但不要把整個院子染黃 */ W.porchL.position.set(0, 3, -3.6); S.add(W.porchL);
  W.fireL = new THREE.PointLight('#ff8a3a', 0, 12, 1.5); W.fireL.position.set(SPOTS.campfire.x, 1.6, SPOTS.campfire.z); S.add(W.fireL);
  W.dockL = new THREE.PointLight('#ffd27a', 0, 14, 1.6); W.dockL.position.set(DOCK.x1 - 2, 2.8, 0); S.add(W.dockL);

  // 程式做的：碼頭、鞦韆、野餐墊、菜園
  S.add(makeDock());
  NOPAVE.push([SPOTS.swing.x, SPOTS.swing.z, 2.7, 1.4], [SPOTS.bike.x, SPOTS.bike.z, 1.0, 1.0]); /* 小路不從鞦韆架下面、停腳踏車的地方穿過 */
  W.picnic = makePicnic(); W.picnic.position.set(SPOTS.picnic.x, LAND_Y, SPOTS.picnic.z); S.add(W.picnic);
  W.plots = SPOTS.garden.plots.map(([x, z]) => { const p = makePlot(); p.position.set(x, LAND_Y, z); S.add(p); CIRCLES.push([x, z, 0.6]); return p; });

  // 碰撞：小屋（含前廊）、碼頭兩側是海（walkable 會擋）
  BOXES.push([-4.1, -12.2, 4.1, -4.1]);
  const r = seeded(42), near = (x, z, d) => Object.values(SPOTS).some(s => Math.hypot(s.x - x, s.z - z) < d) || (Math.abs(x) < 9 && z > -13 && z < 9.5) || (x > DOCK.x0 - 3 && Math.abs(z) < 4) || Math.hypot(x - YOGA.x, z - YOGA.z) < 5.5 || inRect(x, z, CHAPEL.terrace, 3) || inRect(x, z, FARM.field, 2.5) || inRect(x, z, { x0: FARM.pasture.x - 5.5, x1: FARM.pasture.x + 5.5, z0: FARM.pasture.z - 4.5, z1: FARM.pasture.z + 4.5 }, 0) || Math.hypot(x - FARM.well.x, z - FARM.well.z) < 2.5 || Math.hypot(x - FARM.stand.x, z - FARM.stand.z) < 2.5 || (Math.abs(x) < 7 && z > 7 && z < BEACH.deck.z1 + 3) || Math.hypot(x - RANCH.rail.x, z - RANCH.rail.z) < 5.5 || nearHouse(x, z, 2) || nearFair(x, z) || onPath(x, z, 2.2); /* 小教堂、農田、牧場、木棧道附近不亂長東西 */ /* 瑜伽木棧旁不長樹，鏡頭不被擋 */
  const ring = (n, rmin, rmax, avoid, f) => { const out = []; let k = 0; while (out.length < n && k++ < n * 40) { const a = r() * Math.PI * 2, R = shoreR(Math.cos(a), Math.sin(a)), d = R - rmin - r() * (rmax - rmin), x = Math.cos(a) * d, z = Math.sin(a) * d; if (!near(x, z, avoid) && walkable(x, z) && groundH(x, z) > 0.05) out.push(f(x, z, r())); } return out; };
  const inland = (n, avoid, f) => { const out = []; let k = 0; while (out.length < n && k++ < n * 50) { const x = (r() - 0.5) * 44 * K, z = (r() - 0.5) * 44 * K, R = shoreR(x, z); if (Math.hypot(x, z) < R - 12 && !near(x, z, avoid)) out.push(f(x, z, r())); } return out; };

  const jobs = [
    buildSwing(S, W),
    makeLights(S, [-3.9, -4.3], [-9.5, 4.5]).then(g => { W.lights = g; }),
    makeLights(S, [3.9, -4.3], [10, 4.8]).then(g => { W.lights2 = g; }),
    one(S, 'cabin', 0, -8, 0, 1, { y: LAND_Y }),
    one(S, 'mailbox', SPOTS.mailbox.x, SPOTS.mailbox.z - 0.6, Math.PI, 1, { col: 0.3 }),
    one(S, 'bike', SPOTS.bike.x, SPOTS.bike.z, 0.4, 1).then(o => { W.bike = o; }),
    one(S, 'chicken-coop-371f97', SPOTS.coop.x, SPOTS.coop.z - 0.6, -Math.PI / 2, 0.8, { col: 1.1 }),
    one(S, 'feed-sack-c84641', SPOTS.coop.x - 1.6, SPOTS.coop.z - 1.4, 0.6, 1, { col: 0.25 }),
    one(S, 'hammock', SPOTS.hammock.x, SPOTS.hammock.z, 0, 1, { }),
    one(S, 'campfire', SPOTS.campfire.x, SPOTS.campfire.z, 0, 1, { col: 0.9 }),
    one(S, 'logBench', SPOTS.campfire.x, SPOTS.campfire.z - 1.9, 0, 1, { col: 0 }),
    one(S, 'logBench', SPOTS.campfire.x, SPOTS.campfire.z + 1.9, Math.PI, 1, { col: 0 }),
    buildCamp(S, W),
    buildFishCorner(S, W),
    buildDive(S, W),
    buildExtras(S, W),
    one(S, 'guitar', SPOTS.campfire.x + 1.6, SPOTS.campfire.z - 1.6, -0.3, 1, { y: LAND_Y + 0.02 }).then(o => { if (o) { o.rotation.x = -1.35; o.position.y = LAND_Y + 0.08; W.guitar = o; } }),
    one(S, 'cherry', ...inl(-12.6, 10.6), 0.4, 1.1, { col: 0.4 }),
    one(S, 'cherry', ...inl(-13.5, -16.5), 1.2, 1.0, { col: 0.4 }),
    one(S, 'cherry', ...inl(7, -7.5), 2.1, 0.9, { col: 0.4 }),
    one(S, 'parasol', SPOTS.sunbathe.x, SPOTS.sunbathe.z - 0.6, 0, 1, { col: 0.15 }),
    ...[-1, 1].map(sd => one(S, 'sun-lounger-2b2603', SPOTS.sunbathe.x + sd * 0.75 - 0.1, SPOTS.sunbathe.z + 0.3, 0, 1, { col: 0 })), /* 躺椅：椅背在 -z、腳朝海；托盤在 +x 那一側 */
    one(S, 'beach-towel-adb6c0', SPOTS.sunbathe.x + 2.4, SPOTS.sunbathe.z + 0.5, 0.15, 1),
    one(S, 'beach-towel-adb6c0', SPOTS.sunbathe.x + 3.5, SPOTS.sunbathe.z + 0.6, -0.12, 1),
    one(S, 'ball', SPOTS.sunbathe.x + 4.8, SPOTS.sunbathe.z + 1.4, 0, 1).then(o => { if (o) W.ball = o; }), /* 海灘球可以踢 */
    one(S, 'bucket', SPOTS.sandcastle.x + 1.1, SPOTS.sandcastle.z + 0.6, 0.6, 1),
    one(S, 'lighthouse', HILL.x, HILL.z, 0.8, 0.62, { col: 3.0 }),
    one(S, 'logBench', SPOTS.sunset.x + 0.3, SPOTS.sunset.z, -Math.PI / 2 - 0.35, 1),
    one(S, 'rowboat', SPOTS.boat.boatX, SPOTS.boat.boatZ, Math.PI / 2, 1, { y: 0.05 }).then(o => { W.boat = o; }),
    one(S, 'dockLamp', DOCK.x0 + 3, DOCK.z0 - 0.15, 0, 1, { y: DOCK.y }),
    one(S, 'dockLamp', DOCK.x1 - 0.4, DOCK.z1 + 1.1, Math.PI, 1, { y: DOCK.y }),
    one(S, 'rod', SPOTS.fishing.x + 0.2, -1.4, Math.PI / 2, 0.8, { y: DOCK.y }),
    one(S, 'flowerBed', -3.4, -3.75, 0, 1, { col: 0.35 }), one(S, 'flowerBed', 2.3, -3.8, 0, 0.8, { col: 0.3 }),
    // 海裡的小石頭、燈塔下的岩石
    scatter(S, 'rock', [[HILL.x + 4, HILL.z - 3, 0.3, 1.6], [HILL.x - 3, HILL.z + 4.6, 1.1, 1.3], [HILL.x - 5.5, HILL.z - 1, 2, 2], [...shr(-28, 14), 0.4, 1.8], [...shr(24, -22), 1, 1.6], [...shr(30, 12), 2, 1.3]], { col: 0.5 }),
    scatter(S, 'palm', ring(24, 6.5, 8.5, 3.5, (x, z, v) => [x, z, v * 6.28, 0.8 + v * 0.4]), { col: 0.35 }),
    scatter(S, 'sapling', ring(14, 6, 9, 3, (x, z, v) => [x, z, v * 6.28, 0.8 + v * 0.5])),
    scatter(S, 'bush', inland(11, 4.5, (x, z, v) => [x, z, v * 6.28, 0.8 + v * 0.6]), { col: 0.45 }), /* 草地上的障礙物少一點，走路不用一直繞 */
    scatter(S, 'gardenRock', inland(6, 4.5, (x, z, v) => [x, z, v * 6.28, 0.8 + v * 0.8]), { col: 0.35 }),
    scatter(S, 'wildflower', inland(120, 2.5, (x, z, v) => [x, z, v * 6.28, 1.2 + v * 0.8])),
    scatter(S, 'pebble', ring(22, 4.5, 8, 2.5, (x, z, v) => [x, z, v * 6.28, 1 + v * 1.5])),
    scatter(S, 'shells', ring(8, 5, 7.5, 3, (x, z, v) => [x, z, v * 6.28, 1])),
  ];
  // 動物：狗跟著你、貓在門廊打盹、兔子在草地、寄居蟹在沙灘、海鷗在碼頭、魚在碼頭下
  const zoo = [
    animal(S, 'dog', SPOTS.dog.x, SPOTS.dog.z, { s: 0.8, speed: 1.4 }).then(a => { W.dog = a; }),
    ...[[0.8, 0.9], [-0.9, 1.1], [0.2, 1.8]].map(([dx, dz]) => animal(S, 'chicken-base', SPOTS.coop.x + dx, SPOTS.coop.z + dz, { s: 0.8, roam: 2.2, speed: 0.5 }).then(a => { if (a) (W.chickens ||= []).push(a); })),
    animal(S, 'cat', 1.6, -3.0, { s: 1.0, idleOnly: true }).then(a => { W.cat = a; if (a) a.o.rotation.y = 0.4; }),
    ...[[-6, 12], [-16, 2], [16, -2], [-24, -18]].map(([x, z]) => animal(S, 'rabbit', ...inl(x, z), { s: 0.9, roam: 4, speed: 0.6 })),
    /* 森林小動物：木屋後面草地上的小鹿、燈塔旁的狐狸（很害羞，跑過去會被嚇跑） */
    ...[[-9, -15], [14, -18]].map(([x, z]) => animal(S, 'deer', ...inl(x, z), { s: 0.55, roam: 5, speed: 0.55 })),
    animal(S, 'pack-donkey-c69029', ...inl(15, -23), { s: 0.6, roam: 3, speed: 0.4 }),
    animal(S, 'fox', ...inl(-11, -21), { s: 0.7, roam: 5, speed: 0.7 }),
    ...ring(4, 5.5, 7, 3, (x, z) => [x, z]).map(([x, z]) => animal(S, 'crab', x, z, { s: 0.22, roam: 2.5, speed: 0.25 })),
    ...[[DOCK.x1 - 0.6, 1.0], [30 + DDX, -0.8], shr(-14, 24)].map(([x, z]) => animal(S, 'gull', x, z, { s: 1.2, roam: 1.5, speed: 0.3 })),
    ...[[40 + DDX, 4], [38 + DDX, -4], [44 + DDX, 2], [42 + DDX, -6]].map(([x, z]) => animal(S, 'fish', x, z, { s: 0.7, roam: 4, speed: 0.8, swim: true, y: -0.5 })),
  ];
  await Promise.all([...jobs, ...zoo, baliJob, beachJob, chapelJob, reefJob, farmJob, ranchJob, villageJob, fairJob, marketJob, dogHouseJob, starJob]);
  declutter(S); /* 隨機種的樹、花、石頭：撞到房子、道具或彼此的拿掉 */
  solidify(S); /* 照模型真正的形狀補碰撞（攤車、馬廄、吊床、長椅…），人和狗都不會穿過去 */
  await buildPaths(S, W); /* 房子、樹都放好了，才算小路 */
  // 狗一開始待在家附近，main.js 會設定 follow
  return W;
}

/* ---------- 夜空天球（love-island-star-dome.glb）：從球的裡面往外看；星空跟著島上時鐘轉，觀星時顯示星座連線 ---------- */
const DOME_R = 3.6; /* 模型半徑 100 → 360 公尺：在天空漸層（400）裡面、太陽月亮（350）外面 */
async function buildStarDome(W) {
  const g = await new GLTFLoader().loadAsync('models/love-island-star-dome.glb').catch(e => { console.warn('夜空載入失敗', e); return null; }); if (!g) return;
  const root = g.scene; root.scale.setScalar(DOME_R);
  const D = { root, mats: [], lineMats: [], lines: [], anchors: [], guide: 0, guideOn: false, night: 0 };
  root.traverse(o => {
    if (o.userData?.label && !o.isMesh && !o.isLine) D.anchors.push({ name: o.userData.label, o });
    if (!o.isMesh && !o.isLine) return;
    o.frustumCulled = false; o.renderOrder = -1;
    const m = o.material; m.fog = false; m.depthWrite = false; m.transparent = true; m.opacity = 0; m.side = THREE.DoubleSide; m.toneMapped = false;
    if (o.isLine) { D.lines.push(o); o.visible = false; } else if (o.name === 'NightDome' || o.parent?.name === 'NightDome') D.domeMat = m; else D.mats.push(m);
  });
  /* 星星原本只有 0.16 公尺寬，拉到天上只剩 1 個像素、在手機上幾乎看不到：每顆星以自己的中心放大一點、亮一點（位置、顏色照模型） */
  root.traverse(o => { if (!o.isMesh || !/Stars/.test(o.name + (o.parent?.name || ''))) return; const P = o.geometry.attributes.position, Cc = o.geometry.attributes.color, I = o.geometry.index, n = P.count;
    /* 一顆星可能是幾個三角形共用頂點：先把連在一起的頂點分成一組（一顆星），再以那顆星的中心放大 */
    const par = new Int32Array(n).map((_, k) => k), f = k => { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; }, un = (a, b) => { a = f(a); b = f(b); if (a !== b) par[a] = b; };
    const T = I ? I.count : n; for (let t = 0; t + 2 < T; t += 3) { const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, c = I ? I.getX(t + 2) : t + 2; un(a, b); un(b, c); }
    const cen = new Map(); for (let k = 0; k < n; k++) { const r = f(k); const q = cen.get(r) || [0, 0, 0, 0]; q[0] += P.getX(k); q[1] += P.getY(k); q[2] += P.getZ(k); q[3]++; cen.set(r, q); }
    for (let k = 0; k < n; k++) { const q = cen.get(f(k)), cx = q[0] / q[3], cy = q[1] / q[3], cz = q[2] / q[3]; P.setXYZ(k, cx + (P.getX(k) - cx) * 2.4, cy + (P.getY(k) - cy) * 2.4, cz + (P.getZ(k) - cz) * 2.4); if (Cc) Cc.setXYZ(k, Math.min(1, Cc.getX(k) * 1.8), Math.min(1, Cc.getY(k) * 1.8), Math.min(1, Cc.getZ(k) * 1.8)); }
    P.needsUpdate = true; if (Cc) Cc.needsUpdate = true; });
  /* 星座連線：WebGL 的線只有 1 個像素寬，手機上幾乎看不到 → 每一段換成一條面向觀眾的細長帶子（寬約 0.9 公尺，拉到天上約 2～3 個像素） */
  root.updateMatrixWorld(true); const lineMat = new THREE.MeshBasicMaterial({ color: '#d6e8ff', transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false }); D.lineMats.push(lineMat);
  const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _w = new THREE.Vector3();
  for (const L of D.lines) { const P = L.geometry.attributes.position, I = L.geometry.index, pos = [];
    const seg = I ? I.count : P.count; for (let t = 0; t + 1 < seg; t += 2) { const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1; _p.fromBufferAttribute(P, a); _q.fromBufferAttribute(P, b);
      L.localToWorld(_p); L.localToWorld(_q); const cw = root.getWorldPosition(new THREE.Vector3()); /* 用世界座標算「朝外」的方向，再轉回線自己的座標 */
      const dir = _q.clone().sub(_p), rad = _p.clone().add(_q).multiplyScalar(0.5).sub(cw).normalize(), side = dir.cross(rad).normalize().multiplyScalar(0.7 * root.scale.x);
      for (const V of [_p.clone().add(side), _p.clone().sub(side), _q.clone().add(side), _p.clone().sub(side), _q.clone().sub(side), _q.clone().add(side)]) { L.worldToLocal(V); pos.push(V.x, V.y, V.z); } }
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const rb = new THREE.Mesh(g2, lineMat); rb.renderOrder = -1; rb.frustumCulled = false; rb.visible = false; L.add(rb); L.visible = true; L.material.visible = false; D.ribbons = (D.ribbons || []).concat(rb); }
  D.mixer = new THREE.AnimationMixer(root); const clip = g.animations.find(a => a.name === 'StarfieldRotation') || g.animations[0];
  if (clip) { D.action = D.mixer.clipAction(clip); D.action.play(); D.action.paused = true; D.len = clip.duration; }
  W.sky.g.add(root); W.sky.stars.visible = false; W.starDome = D; /* 舊的點點星星換成天球 */
}
/* 星空的角度：一天轉一圈（遊戲時鐘），再加上季節（每天早 4 分鐘）：12 月中半夜獵戶座在頭頂 */
function starPhase(t) { const now = new Date(Date.now() + 8 * 3600e3), doy = (now - Date.UTC(now.getUTCFullYear(), 0, 1)) / 864e5; const f = t / 24 + (doy - 349) / 365.25; return f - Math.floor(f); }
function tickStarDome(W, t, night, dt) {
  const D = W.starDome; if (!D) return; D.night = night;
  if (D.action) { D.action.time = starPhase(t) * D.len; D.mixer.update(0); }
  const vis = night > 0.02; D.root.visible = vis; if (!vis) return;
  const clear = W.starClear ?? 1; /* 下雨、多雲：星星被雲遮住 */
  if (D.domeMat) D.domeMat.opacity = night; for (const m of D.mats) m.opacity = night * clear;
  D.guide += ((D.guideOn ? 1 : 0) - D.guide) * Math.min(1, (dt || 0.016) * 2.5); /* 星座連線慢慢淡入淡出 */
  const lo = D.guide * night * clear * 0.85; for (const m of D.lineMats) m.opacity = lo;
  for (const rb of D.ribbons || []) rb.visible = lo > 0.01;
}
export function setStarGuide(W, on) { if (W?.starDome) W.starDome.guideOn = !!on; }
/* 觀星時鏡頭要看哪裡：現在掛在天上、高度最適合抬頭看的那個星座（方位角、仰角） */
export function starTarget(W) { const D = W?.starDome; if (!D) return null; let best = null; const c = W.sky.g.position;
  for (const a of D.anchors) { a.o.getWorldPosition(_av); const dx = _av.x - c.x, dy = _av.y - c.y, dz = _av.z - c.z, el = Math.atan2(dy, Math.hypot(dx, dz)); if (el < 0.2 || el > 1.35) continue; const sc = Math.abs(el - 0.6); if (!best || sc < best.sc) best = { name: a.name, az: Math.atan2(dx, dz), el, sc }; }
  return best; }
/* 星座名字的位置（螢幕上顯示用）：回傳 [{ name, pos(世界座標) }]，沒開觀星或白天時是空的 */
const _av = new THREE.Vector3();
export function starLabels(W) { const D = W?.starDome; if (!D || D.guide * D.night * (W.starClear ?? 1) < 0.15) return []; return D.anchors.map(a => ({ name: a.name, k: D.guide * D.night, pos: a.o.getWorldPosition(_av).clone() })); }

// 每一格：時間（0–24）影響天空、光線、海、燈串
const _v = new THREE.Vector3();
export function setTimeOfDay(W, S, t, camPos) {
  const k = lerpKey(t), sky = W.sky;
  sky.mat.uniforms.uTop.value.copy(k.top); sky.mat.uniforms.uMid.value.copy(k.hor); sky.mat.uniforms.uBot.value.copy(k.hor).multiplyScalar(0.8);
  sky.mat.uniforms.uGlow.value.set(k.night > 0.6 ? '#334' : '#ffcf9a').multiplyScalar(1 - k.night * 0.7);
  // 太陽從東（+x）升起、西（-x）落下
  const a = (t - 6) / 12 * Math.PI; _v.set(Math.cos(a), Math.sin(a), -0.35).normalize();
  sky.mat.uniforms.uSun.value.copy(_v);
  sky.sun.position.copy(_v).multiplyScalar(350); sky.sun.visible = _v.y > -0.1;
  sky.moon.position.set(-_v.x * 350, -_v.y * 350, 120); sky.moon.visible = _v.y < 0.15;
  sky.stars.material.opacity = k.night * 0.95;
  sky.cm.color.set('#ffffff').lerp(_c1.set('#3a4070'), k.night).lerp(_c2.set('#ffb0a0'), (t > 17 && t < 19.5) ? 0.35 : 0);
  if (camPos) sky.g.position.set(camPos.x, 0, camPos.z);
  tickStarDome(W, t, k.night, 1 / 60);
  W.sunL.color.copy(k.light); W.sunL.intensity = k.li;
  const sp = _v.y > 0 ? _v : _v.set(-_v.x, -_v.y, _v.z);
  /* 環境光：白天留一點天空的藍（影子偏藍、不是死灰）；日出日落時地面反射暖光、環境光少一點，陽光的顏色才看得出來；晚上環境光是暗藍的月光，地面不會一片灰白 */
  const gold = Math.max(0, 1 - Math.abs(t - 18.1) / 1.5) + Math.max(0, 1 - Math.abs(t - 6.2) / 1.2);
  W.sunL.position.set(sp.x * 60, Math.max(10, sp.y * 60), 30); W.hemi.intensity = k.amb * 1.1 * (1 - gold * 0.1) * (1 + k.night * 0.6); /* 晚上：人和路還看得清楚 */
  W.hemi.color.copy(k.top).lerp(_c1.set('#ffffff'), 0.42 - k.night * 0.12).lerp(_c2.set('#ffb48a'), gold * 0.3).lerp(_c2.set('#9fb4ff'), k.night * 0.35); W.hemi.groundColor.set('#b49a6a').lerp(k.light, gold * 0.6).lerp(_c2.set('#4a5a80'), k.night * 0.8)/* 晚上地面反射的是冷冷的月光，不是暖黃 */
  S.fog.color.copy(k.fog);
  W.water.material.uniforms.uDark.value = k.night * 0.85; if (W.surf) W.surf.material.uniforms.uDark.value = k.night * 0.85; W.water.material.uniforms.uSky.value.copy(k.hor);
  const lamp = Math.max(0, Math.min(1, (k.night - 0.15) * 2));
  W.porchL.intensity = lamp * 10; W.dockL.intensity = lamp * 10;
  const hueT = performance.now() / 1000; /* W.rainbow：升級解鎖後燈串會慢慢變色 */
  [W.lights, W.lights2].forEach(l => l?.userData.mats.forEach((m, i) => { if (W.rainbow) m.color.setHSL((hueT * 0.08 + i * 0.25) % 1, 0.85, 0.65); else m.color.set(l.userData.cols[i]); m.color.multiplyScalar(0.35 + lamp * 0.9); }));
  return k;
}

// ---------- 小屋室內（另一個場景） ----------
// 屋內風格：muji 無印風（淺色原木、米白、亞麻、灰米）、wood 溫潤木屋（原木牆、深木地板、暖光）
// 家具只換淺色的部分（保留明暗），原本的顏色記在 userData.base，換風格時重新上色
export const THEMES = {
  muji: { name: '無印風', bg: '#3a342e', walls: 'plaster', wall: '#f1ece3', wainscot: '#d6c3a5', floorA: '#c8ab88', floorB: '#d1b694', trim: '#b49a7a', beam: '#c4a986',
    hemi: ['#fff6ea', '#9c8f7e', 1.0], key: ['#fff0dc', 11], dl: ['#fff6ea', 0.5], lamp: ['#ffdcae', 1.6],
    linen: '#f3efe7', sofa: '#cfc7ba', rug: '#e0d6c4', cushion: '#a8a39a', blanket: '#e9e1d2', table: '#c4ab8e', wood: '#d2bea2', cream: '#f4f1ea', island: '#c9b296', pot: '#e6dfd2', dark: '#5e5a54',
    cabinet: '#e4d6c0', steel: '#c3c6c6', bean: '#c9bfae', bean2: '#a9a49b', door: '#cfb894', counter: '#efe9de' },
  wood: { name: '溫潤木屋', bg: '#1c130f', walls: 'log', logA: '#946746', logB: '#a2734f', floorA: '#6a4630', floorB: '#755037', trim: '#4e3322', beam: '#5e3c26',
    hemi: ['#f5d7b8', '#33221a', 0.62], key: ['#ffc48a', 11], dl: ['#ffd6a8', 0.3], lamp: ['#ffae5c', 3],
    linen: '#ece0cb', sofa: '#8aa38c', rug: '#b9694a', cushion: '#cf9c45', blanket: '#c48c7c', table: '#7c553a', wood: '#a97c55', cream: '#e4d7c2', island: '#7a978f', pot: '#b9694a', dark: '#4e3322',
    cabinet: '#8a603f', steel: '#b8bcbe', bean: '#c98b5a', bean2: '#8aa38c', door: '#6a4630', counter: '#d9c7a8' },
};
function paint(obj, tint, glow, full) {
  if (!obj) return; const T = new THREE.Color(tint || '#ffffff'), warm = new THREE.Color('#7a4a2a'), hsl = {};
  obj.traverse(m => {
    if (!m.isMesh) return;
    if (!m.userData.base) { m.material = m.material.clone(); m.userData.base = m.material.color.clone(); }
    const c = m.material.color; c.copy(m.userData.base); c.getHSL(hsl);
    // 顏色畫在頂點上的家具（例如電視櫃）：算出頂點顏色的平均亮度，整件提亮成指定的木色
    const vc = m.geometry.attributes.color;
    if (full && tint && vc && m.material.vertexColors) {
      if (m.userData.vAvg == null) { let sum = 0; for (let i = 0; i < vc.count; i++) sum += vc.getX(i) * 0.3 + vc.getY(i) * 0.59 + vc.getZ(i) * 0.11; m.userData.vAvg = Math.max(0.02, sum / vc.count); }
      c.copy(T).multiplyScalar(Math.min(5, 0.45 / m.userData.vAvg)); return;
    }
    if (tint && (hsl.l > 0.62 || (full && hsl.l > 0.12))) c.copy(T).multiplyScalar(full && hsl.l <= 0.62 ? 0.72 + hsl.l * 0.35 : 0.75 + hsl.l * 0.3); else c.lerp(warm, 0.1);
    if (glow && hsl.l > 0.7) { m.material.emissive = new THREE.Color('#ffc27a'); m.material.emissiveIntensity = 0.5; }
  });
}
export async function buildInterior(themeKey = 'muji') {
  const S = new THREE.Scene();
  const { w, d, h } = ROOM;
  const I = { S, themed: [], walls: [] };
  const mat = role => { const m = toon('#ffffff'); I.themed.push([m, role]); return m; };
  // 地板：木地板，兩種木色交錯
  const fl = new THREE.Group(); S.add(fl);
  for (let i = 0; i < w / 0.5; i++) box(0.48, 0.1, d, mat(i % 3 === 0 ? 'floorB' : 'floorA'), -w / 2 + 0.25 + i * 0.5, -0.05, 0, fl);
  // 四面牆：每面一組（本地 x 沿著牆、+z 朝屋內）；鏡頭轉到哪一邊，那一邊的牆就隱藏（360 度都看得到屋內）
  const wm = mat('wall'), wn = mat('wainscot'), lA = mat('logA'), lB = mat('logB'), beamM = mat('beam'), trimM = mat('trim'), doorM = mat('door');
  const winMat = new THREE.MeshBasicMaterial({ color: '#9fd6ff' }); I.winMat = winMat;
  I.plasters = []; I.logsets = [];
  const SIDES = [
    { k: 'back', n: [0, -1], len: w, x: 0, z: -d / 2, ry: 0, win: [-4.6, 4.5] },
    { k: 'front', n: [0, 1], len: w, x: 0, z: d / 2, ry: Math.PI, win: [4.4, -4.3], door: -0.8 },
    { k: 'left', n: [-1, 0], len: d, x: -w / 2, z: 0, ry: Math.PI / 2, win: [3.4] },
    { k: 'right', n: [1, 0], len: d, x: w / 2, z: 0, ry: -Math.PI / 2, win: [1.6] },
  ];
  for (const sd of SIDES) {
    const G = new THREE.Group(); G.position.set(sd.x, 0, sd.z); G.rotation.y = sd.ry; S.add(G); G.userData.n = sd.n; I.walls.push(G); I[sd.k + 'Wall'] = G;
    const plaster = new THREE.Group(), logs = new THREE.Group(); G.add(plaster); G.add(logs); I.plasters.push(plaster); I.logsets.push(logs);
    box(sd.len + 0.2, h, 0.2, wm, 0, h / 2, 0, plaster); box(sd.len, 0.9, 0.24, wn, 0, 0.45, 0.03, plaster);
    const R = 0.15, n = Math.ceil(h / (R * 2));
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, sd.len + 0.3, 10), i % 2 ? lB : lA); m.rotation.z = Math.PI / 2; m.position.set(0, R + i * R * 2, -0.02); logs.add(m); }
    box(sd.len + 0.4, 0.22, 0.24, beamM, 0, h + 0.05, 0.2, G); box(sd.len, 0.16, 0.2, trimM, 0, 0.08, 0.16, G);
    [-1, 1].forEach(sx => box(0.3, h + 0.2, 0.3, beamM, sx * sd.len / 2, h / 2, 0, G));
    // 窗戶（木窗框、十字格）
    sd.win.forEach(x => { box(1.3, 1.1, 0.05, winMat, x, 1.8, 0.16, G); box(1.5, 0.1, 0.18, trimM, x, 1.22, 0.18, G); box(1.5, 0.1, 0.12, trimM, x, 2.38, 0.18, G); [-0.7, 0, 0.7].forEach(dx => box(0.08, 1.2, 0.1, trimM, x + dx, 1.8, 0.18, G)); box(1.3, 0.06, 0.08, trimM, x, 1.8, 0.18, G); });
    // 門：木門＋門框＋門把＋門口地墊
    if (sd.door != null) { const x = sd.door; box(1.0, 2.1, 0.08, doorM, x, 1.05, 0.15, G); box(1.2, 0.1, 0.14, trimM, x, 2.15, 0.16, G); [-1, 1].forEach(s2 => box(0.1, 2.2, 0.14, trimM, x + s2 * 0.55, 1.1, 0.16, G)); [0.55, 1.45].forEach(y => box(0.8, 0.6, 0.02, trimM, x, y, 0.2, G)); const kn = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), toon('#c9a65a')); kn.position.set(x - 0.35, 1.0, 0.24); G.add(kn); box(1.1, 0.02, 0.6, mat('rug'), x, 0.01, 0.6, G); }
  }
  // 燈光：主燈＋幾盞暖光（床頭、沙發旁、閱讀角、餐桌吊燈）
  I.hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1); S.add(I.hemi);
  I.key = new THREE.PointLight('#ffffff', 10, 22, 1.3); I.key.position.set(0, 2.8, 0.4); S.add(I.key);
  I.dl = new THREE.DirectionalLight('#ffffff', 0.4); I.dl.position.set(2, 6, 6); S.add(I.dl);
  I.lamps = [[-4.6, 1.2, -4.3, 4.5], [1.5, 1.7, -0.4, 4.5], [-6.1, 1.7, 4.3, 4.5], [4.3, 2.0, 1.6, 5]].map(([x, y, z, r]) => { const l = new THREE.PointLight('#ffae5c', 2, r, 2); l.position.set(x, y, z); S.add(l); return l; });
  // 家具：角色（role）決定上什麼顏色
  I.furn = [];
  const o = (k, x, z, ry = 0, s = 1, y = 0, role, glow, parent = S) => one(parent, k, x, z, ry, s, { y }).then(m => { if (m) I.furn.push([m, role, glow]); return m; });
  const F = FURN, P = Math.PI, R = { chairs: [], onTable: [], onDesk: [] };
  await Promise.all([
    // 臥室：床頭靠後牆、兩側床頭櫃＋檯燈，衣櫃靠左牆
    o('bed', F.bed.x, F.bed.z, 0, 1, 0, 'linen').then(m => { if (m) m.scale.set(F.bed.sx, 1, F.bed.sz); }), o('bedside', F.bed.x - 1.3, -4.6, 0, 1, 0, 'wood'), o('bedside', F.bed.x + 1.3, -4.6, 0, 1, 0, 'wood'),
    o('tableLamp', F.bed.x - 1.3, -4.6, 0, 1, 0.55, null, true), o('tableLamp', F.bed.x + 1.3, -4.6, 0, 1, 0.55, null, true),
    o('wardrobe', -6.55, -1.2, P / 2, 1, 0, 'wood'), o('plant', -6.4, -3.0, 0, 0.8, 0, 'pot'),
    // 客廳：電視櫃靠後牆、沙發面對電視，中間地毯＋茶几，沙發旁立燈
    o('rug', 0, -2.5, P / 2, 1.05, 0, 'rug'), o('media', F.tv.x, F.tv.z, 0, 1, 0, 'table'), o('tv', F.tv.x, F.tv.z - 0.05, 0, 1, 0.45),
    o('sofa', F.sofa.x, F.sofa.z, P, 1, 0, 'sofa'), o('coffeeTable', 0, -2.5, 0, 1, 0, 'table'),
    o('cushion', F.sofa.x - 0.6, F.sofa.z + 0.1, P, 1, 0.45, 'cushion'), o('blanket', F.sofa.x + 0.7, F.sofa.z + 0.1, P, 1, 0.5, 'blanket'),
    o('floorLamp', 1.5, -0.4, -P / 2, 1, 0, null, true), o('plant', -1.6, -4.5, 0, 0.9, 0, 'pot'), o('guitar', 1.5, -4.65, 0, 1, 0),
    o('art', -2.6, 0.12, 0, 1.2, 1.35, null, false, I.backWall),
    // 廚房：流理台、水槽、爐子一整排靠後牆，冰箱在角落
    ...[3.5, 4.5, 5.5].map(x => o('worktop', x, F.cook.z, 0, 1, 0, 'counter')), o('hob', 5.0, F.cook.z, 0, 1, 0.155), o('fridge', 6.45, -4.5, 0, 1, 0, 'cream'),
    // 餐廳：在廚房前面、靠近門，吊燈在桌子正上方
    o('diningTable', F.table.x, F.table.z, 0, 1, 0, 'table').then(m => { R.table = m; }),
    ...[[-0.45, -0.98, 0], [0.45, -0.98, 0], [-0.45, 0.98, P], [0.45, 0.98, P]].map(([dx, dz, r]) => o('diningChair', F.table.x + dx, F.table.z + dz, r, 1, 0, 'wood').then(m => { if (m) R.chairs.push(m); })),
    o('pendant', F.table.x, F.table.z, 0, 1, 2.4, null, true), o('plant', 6.4, 4.3, 0, 1, 0, 'pot'),
    // 閱讀角：書櫃靠左牆、地毯、兩顆懶人沙發、閱讀立燈
    o('bookcase', -6.6, 1.7, P / 2, 1, 0, 'table'), o('bookcase', -6.6, 2.75, P / 2, 1, 0, 'table'), o('rug', F.nook.x, F.nook.z, 0, 0.9, 0, 'rug'),
    o('floorLamp', -6.45, 4.5, P / 4, 1, 0, null, true), o('cushion', -3.5, 4.4, -0.6, 1, 0, 'cushion'),
    // 書桌角：靠右牆、在廚房和餐桌中間，面向房間；檯燈、一疊書、地球儀
    o('office-desk-021eb3', F.desk.x, F.desk.z, -P / 2, 1, 0, 'table').then(m => { R.desk = m; }), o('dorm-desk-chair-9b4076', F.desk.x - 0.85, F.desk.z + 0.1, P / 2, 1, 0, 'wood').then(m => { R.deskChair = m; }),
    ...[o('tableLamp', F.desk.x + 0.12, F.desk.z - 0.5, -P / 2, 0.9, F.desk.top, null, true), o('exercise-book-stack-266d9d', F.desk.x + 0.05, F.desk.z + 0.45, 0.3, 1, F.desk.top), o('classroom-globe-16a96e', F.desk.x + 0.12, F.desk.z + 0.1, 0, 0.9, F.desk.top)].map(pr => pr.then(m => { if (m) R.onDesk.push(m); })),
    // 更多盆栽：衣櫃和書櫃中間、電視櫃旁邊、門口、流理台、餐桌
    o('fern-plant-1559b8', -6.35, 0.25, 0.4, 0.75, 0, 'pot'), o('ti-plant-a7ad06', 2.45, -4.4, 0.6, 0.55, 0, 'pot'), o('taro-plant-8c0493', 2.4, 4.3, 2.2, 0.8, 0, 'pot'),
    o('table-herb-pot-3c0cf4', 5.85, F.cook.z, 0.4, 1, 1.0), o('basil-pot-125949', F.table.x + 0.62, F.table.z - 0.1, 0, 0.8, 0.75).then(m => { if (m) R.onTable.push(m); }),
  ]);
  /* 餐桌、書桌照椅子的座面重新定高度（Q 版角色坐下來，桌面在手肘的高度）；桌上的東西跟著放到量出來的桌面上 */
  { const seatOf = c => topAt(c, c.position.x, c.position.z, 2) ?? 0.47;
    if (R.table && R.chairs.length) { const seat = seatOf(R.chairs[0]), top = seat + TABLE_OVER, old = topAt(R.table, F.table.x, F.table.z, 3) ?? 0.75; fitTop(R.table, top); F.table.seat = seat; F.table.top = top; R.onTable.forEach(m => { m.position.y += top - old; }); }
    if (R.desk && R.deskChair) { const seat = seatOf(R.deskChair), top = seat + TABLE_OVER; fitTop(R.desk, top); R.onDesk.forEach(m => { m.position.y += top - F.desk.top; }); F.desk.seat = seat; F.desk.top = top; } }
  /* 靠牆的高家具（衣櫃、書櫃、冰箱…）跟著牆一起：牆因為擋到鏡頭被隱藏時，這些家具也一起隱藏 */
  for (const [m] of I.furn) {
    const b = new THREE.Box3().setFromObject(m); if (b.isEmpty() || b.max.y < 1.15) continue; const c = b.getCenter(new THREE.Vector3());
    for (const [k, dd] of [['left', c.x + w / 2], ['right', w / 2 - c.x], ['back', c.z + d / 2], ['front', d / 2 - c.z]]) if (dd < 1.1) (I[k + 'Wall'].userData.tall ||= []).push(m);
  }
  // 流理台下面的櫃子、水槽、水龍頭、牆上的開放層板（放罐子）
  const cab = mat('cabinet'), steel = mat('steel'), K = F.cook;
  box(3.0, 0.85, 0.56, cab, 4.5, 0.425, K.z, S); [3.0, 3.5, 4.0, 4.5, 5.0, 5.5].forEach(x => box(0.02, 0.7, 0.02, trimM, x + 0.25, 0.45, K.z + 0.29, S));
  box(0.5, 0.06, 0.36, steel, 3.6, 0.98, K.z + 0.02, S); const tap = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 12, Math.PI), steel); tap.position.set(3.6, 1.06, K.z - 0.18); S.add(tap);
  box(2.2, 0.05, 0.28, mat('cabinet'), 4.2, 1.9, -4.75, S);
  [[3.4, '#e9dcc6'], [3.7, '#d6c3a5'], [4.0, '#f1ece3'], [4.6, '#b8c4b0'], [4.9, '#e9dcc6']].forEach(([x, c]) => { const j = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 10), toon(c)); j.position.set(x, 2.03, -4.75); S.add(j); });
  // 懶人沙發（無印良品那種軟軟的方形豆袋）
  I.beans = F.beans.map(([x, z, ry], i) => { const g = new THREE.Group(), m = mat(i ? 'bean2' : 'bean'); const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), m); b.scale.set(1.15, 0.62, 1.15); b.position.y = 0.3; g.add(b); const t = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 10), m); t.scale.set(1.1, 0.5, 0.55); t.position.set(0, 0.5, -0.38); g.add(t); g.position.set(x, 0, z); g.rotation.y = ry; S.add(g); return g; });
  // 地上的一疊書和一杯熱可可
  [['#c97b63', 0], ['#7c9a8a', 0.05], ['#e0c27a', 0.1]].forEach(([c, y], i) => box(0.32, 0.05, 0.24, toon(c), -4.9 + i * 0.02, 0.025 + y, 4.45, S).rotation.y = i * 0.3);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 10), toon('#f4efe6')); mug.position.set(-4.5, 0.05, 4.55); S.add(mug);
  applyTheme(I, themeKey);
  // 室內碰撞（相對房間中心）
  I.BOXES = [
    [-5.62, -4.9, -3.58, -1.95], [-6.15, -4.9, -3.05, -4.3], [-6.9, -1.75, -6.25, -0.65], [-6.85, -3.4, -6.0, -2.6], // 臥室
    [-1.0, -4.9, 1.0, -4.3], [-1.0, -1.4, 1.0, -0.4], [-0.6, -2.8, 0.6, -2.2], [1.3, -0.6, 1.7, -0.2], [-1.9, -4.9, -1.3, -4.2], [1.3, -4.9, 1.7, -4.4], // 客廳
    [3.0, -4.9, 6.9, -4.2], // 廚房
    [3.3, 0.45, 5.3, 2.75], [6.0, 3.9, 6.9, 4.9], // 餐廳
    [6.15, -2.35, 6.9, -0.85], [5.4, -1.8, 5.95, -1.2], [-6.8, -0.2, -5.9, 0.7], [2.05, -4.9, 2.85, -4.0], [2.0, 3.9, 2.8, 4.7], // 書桌角、盆栽
    [-6.9, 1.1, -6.35, 3.3], [-6.15, 1.5, -4.95, 2.6], [-6.15, 3.2, -4.95, 4.3], [-6.75, 4.2, -6.15, 4.9], // 閱讀角
  ];
  // 電視螢幕（看電影時會變色）
  I.screen = box(0.95, 0.52, 0.02, new THREE.MeshBasicMaterial({ color: '#111' }), F.tv.x, 0.45 + 0.42, F.tv.z - 0.01, S);
  // 餐桌上的菜（做好飯才出現）
  I.dish = new THREE.Group(); I.dish.position.set(F.table.x, (F.table.top ?? 0.75) + 0.016, F.table.z); I.dish.visible = false; S.add(I.dish);
  return I;
}
// 鏡頭在哪一邊，就把那一邊的牆藏起來（像娃娃屋切開一面）
export function cutaway(I, camX, camZ) {
  const L = Math.hypot(camX, camZ) || 1;
  for (const G of I.walls) { const [nx, nz] = G.userData.n; G.visible = (nx * camX + nz * camZ) / L < 0.35; }
  for (const G of I.walls) for (const t of G.userData.tall || []) t.visible = true;
  for (const G of I.walls) if (!G.visible) for (const t of G.userData.tall || []) t.visible = false;
}
// 換屋內風格
export function applyTheme(I, key) {
  const T = THEMES[key] || THEMES.muji; I.theme = key;
  I.S.background = new THREE.Color(T.bg);
  I.themed.forEach(([m, role]) => { if (T[role]) m.color.set(T[role]); });
  I.plasters.forEach(g => { g.visible = T.walls === 'plaster'; }); I.logsets.forEach(g => { g.visible = T.walls === 'log'; });
  I.hemi.color.set(T.hemi[0]); I.hemi.groundColor.set(T.hemi[1]); I.hemi.intensity = T.hemi[2];
  I.key.color.set(T.key[0]); I.key.intensity = T.key[1]; I.dl.color.set(T.dl[0]); I.dl.intensity = T.dl[1];
  I.lamps.forEach(l => { l.color.set(T.lamp[0]); l.intensity = T.lamp[1]; });
  // 無印風：木頭家具整件換成淺橡木
  I.furn.forEach(([m, role, glow]) => paint(m, role ? T[role] : null, glow, key === 'muji' && ['table', 'wood', 'island'].includes(role)));
}
// 碰撞檢查（圓與方）
export function blocked(x, z, r, circles, boxes) {
  for (const [cx, cz, cr] of circles) if (Math.hypot(x - cx, z - cz) < cr + r) return true;
  for (const [x0, z0, x1, z1] of boxes) if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r) return true;
  return false;
}
export { CIRCLES, BOXES, animals, mixers };

// ================= 搭船出海潛水 =================
/* 船停在碼頭北邊；浮標在外海；海底潛點在很遠的地方（深 28 公尺），下水時畫面變藍、換到那裡 */
export const DIVE = { boat: { x: DOCK.x0 + 10, z: DOCK.z0 - 1.15, ry: Math.PI / 2, s: 0.72 }, buoy: { x: DOCK.x1 + 9, z: -13 }, U: { x: 0, y: -28, z: -240 }, R: 22 };
/* 船上站的位置（模型座標，船頭 +z）：前甲板兩邊，避開中間的艙口 */
export const DIVE_DECK = [[-0.5, 1.55], [0.5, 1.55]];
/* 海底的高度（世界座標）：起伏的沙地，外圍慢慢升高變成一圈礁壁 */
export function seabed(x, z) {
  const U = DIVE.U, lx = x - U.x, lz = z - U.z, e = deepEdge(lx, lz), q = Math.hypot(lx, lz - CITY.z), w = Math.min(1, Math.max(0, (q - 8) / 5)); /* 古城廣場是平的 */
  return U.y + (Math.sin(lx * 0.31) * Math.cos(lz * 0.27) * 0.35 + Math.sin(lx * 0.7 + lz * 0.5) * 0.12) * w + Math.pow(Math.max(0, e + 2) / 8, 2) * 6;
}
/* 海底失落古城：在礁區的另一頭（+z），兩個圓形的場地接在一起。z = 廣場中心，R = 半徑 */
export const CITY = { z: 36, R: 20, lamps: [[-5.2, -4.2], [5.2, -4.2], [-5.2, 4.2], [5.2, 4.2]], throne: { z: 8, x: 0.85 },
  spots: [[-9.2, -1.2], [9.4, 0.6], [-6.4, -9.6], [3.6, -11.4], [-8.4, 6.6], [2.4, 4.6]] };
/* 離可以游的範圍邊緣多遠（負的 = 在裡面） */
export function deepEdge(lx, lz) { return Math.min(Math.hypot(lx, lz) - DIVE.R, Math.hypot(lx, lz - CITY.z) - CITY.R); }
/* 每天的寶物：候選位置（相對潛點中心），用日期挑 4 個 */
export const DIVE_SPOTS = [[-3.6, -2.2], [6.4, -4.2], [9.5, 3.2], [-9.7, 5.5], [2.2, 9.5], [-3.6, 15.4], [12.5, -1.2], [-15, -2], [4.8, 15.2], [-6.8, 11.8], [0.8, -9.8], [14.2, 7.8]];
const SEA_ROCKS = ['coral-pinnacle-0d9756', 'coral-bommie-772b22', 'brain-coral-head-7db21a', 'barrel-sponge-ab460c', 'soft-coral-tree-450af0', 'lettuce-coral-e16e43', 'sea-fan-bafd49', 'encrusted-reef-boulder-972d95'];
async function buildDive(S, W) {
  const D = DIVE, U = D.U, jobs = [];
  /* 碼頭邊的潛水船 */
  jobs.push(one(S, 'caique-fishing-boat-262c24', D.boat.x, D.boat.z, D.boat.ry, D.boat.s, { y: -0.12 }).then(o => { if (!o) return; W.diveBoat = o; o.userData.home = { x: D.boat.x, z: D.boat.z, ry: D.boat.ry }; o.userData.deckY = DIVE_DECK.map(([x, z]) => { const p = o.localToWorld(new THREE.Vector3(x, 0, z)); return topAt(o, p.x, p.z) ?? 0.4; }); }));
  CIRCLES.push(...[-2, -1, 0, 1, 2].map(k => [D.boat.x + k * 0.95, D.boat.z, 0.85]));
  /* 外海的潛水浮標 */
  jobs.push(one(S, 'dive-marker-buoy-21beb7', D.buoy.x, D.buoy.z, 0, 0.8, { y: -1.1 }).then(o => { W.diveBuoy = o; }));
  /* ---- 海底 ---- */
  const G = new THREE.Group(); G.name = 'deep'; G.visible = false; S.add(G); W.deep = G; /* 平常藏起來（很遠，看不到），有人下水才打開 */
  const geo = new THREE.PlaneGeometry(84, 124, 90, 132); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, 20); /* 往古城那邊加長 */
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(), sand = new THREE.Color('#e8d6a6'), sand2 = new THREE.Color('#d2bd8a'), rock = new THREE.Color('#8a9a8c');
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + U.x, z = pos.getZ(i) + U.z, h = seabed(x, z); pos.setX(i, x); pos.setZ(i, z); pos.setY(i, h);
    const n = Math.sin(x * 1.3) * Math.cos(z * 1.1) * 0.5 + 0.5; c.copy(sand).lerp(sand2, n * 0.6).lerp(rock, Math.min(1, Math.max(0, (h - U.y - 0.8) / 3))); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const floor = new THREE.Mesh(geo, toon('#ffffff', { vertexColors: true })); floor.receiveShadow = true; G.add(floor);
  /* 從水裡往上看的水面：亮亮的、會閃 */
  const surfM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uTime; varying vec2 vP; void main(){ float w = sin(vP.x*0.9+uTime*1.3)*sin(vP.y*0.8-uTime*1.1) + sin(vP.x*2.3-uTime*2.0)*sin(vP.y*2.1+uTime*1.7)*0.5; float r = length(vP); vec3 c = mix(vec3(0.55,0.86,0.95), vec3(0.92,1.0,1.0), smoothstep(0.6,1.3,w)); gl_FragColor = vec4(c, (0.55 + 0.25*smoothstep(0.6,1.3,w)) * (1.0 - smoothstep(38.0, 64.0, r))); }' });
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), surfM); surf.rotation.x = Math.PI / 2; surf.position.set(U.x, U.y + 17, U.z + 18); surf.renderOrder = 2; G.add(surf); W.deepSurf = surfM;
  /* 從水面照下來的光束 */
  const rc = document.createElement('canvas'); rc.width = 4; rc.height = 64; { const x = rc.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, '#fff'); g.addColorStop(0.45, '#777'); g.addColorStop(0.85, '#000'); x.fillStyle = g; x.fillRect(0, 0, 4, 64); } /* 光束往下慢慢淡掉，不會蓋住海底 */
  const rayM = new THREE.MeshBasicMaterial({ color: '#d8f6ff', alphaMap: new THREE.CanvasTexture(rc), transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  W.deepRays = [];
  for (let i = 0; i < 9; i++) { const a = i * 2.39, r = 3 + (i % 4) * 4.2, ray = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.8 + (i % 3) * 0.25, 20, 14, 1, true), rayM); ray.position.set(U.x + Math.cos(a) * r, U.y + 8, U.z + Math.sin(a) * r); ray.rotation.z = 0.18; ray.rotation.y = 0.4; ray.userData.ph = i; G.add(ray); W.deepRays.push(ray); }
  /* 擋路的東西：[x, z, 半徑, 頂部高度]；游到上面會自己浮高一點 */
  const OB = W.deepObst = [];
  const put = (key, dx, dz, ry, s, o2 = {}) => { if (Math.abs(dx) < 5 && dz > 16) return Promise.resolve(null); /* 通往古城的路留空 */ const x = U.x + dx, z = U.z + dz; return one(G, key, x, z, ry, s, { y: seabed(x, z) + (o2.dy || 0) }).then(o => { if (!o) return o; o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); if (!o2.thru) OB.push([x, z, o2.r ?? Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * 0.42, b.max.y]); if (o2.tilt) o.rotation.z = o2.tilt; return o; }); };
  jobs.push(put('wooden-wreck-stern-section-2a2ed4', -8.5, -6.5, 0.6, 0.85, { dy: -0.6, tilt: 0.12 }));
  jobs.push(put('sunken-fishing-boat-061c70', 9, 7.5, -0.9, 1.0, { dy: -0.3, tilt: 0.3 }));
  jobs.push(put('reef-swim-through-arch-648930', 0.5, 12.5, 0.15, 1.0, { thru: 1 }).then(o => { if (o) [[-1.7, 0], [1.7, 0]].forEach(([ax, az]) => { const p = o.localToWorld(new THREE.Vector3(ax, 0, az)); OB.push([p.x, p.z, 0.55, U.y + 4]); }); }));
  jobs.push(put('treasure-chest-c2ac4f', -4.6, -3.2, 0.9, 0.95, { r: 0.45 }).then(o => { W.deepChest = o; }));
  jobs.push(put('giant-clam-6408ba', 5.2, -5.4, -0.4, 1.25, { r: 0.6 }).then(o => { W.deepClam = o; }));
  jobs.push(put('admiralty-anchor-bd6882', -11, 2.5, 1.2, 0.9, { tilt: 1.35, r: 0.8 }));
  jobs.push(put('encrusted-cargo-crate-ce0760', -6.8, -1.2, 0.3, 0.8), put('encrusted-cargo-crate-ce0760', -10.8, -9.5, 1.1, 0.7), put('clay-amphora-098d94', 3.2, 10, 0.2, 0.8, { tilt: 1.4 }), put('clay-amphora-098d94', 4.1, 9.2, 1.4, 0.7), put('clay-amphora-098d94', -7.5, -4.6, 2, 0.75, { tilt: 1.5 }));
  jobs.push(put('seabed-bubble-vent-cfa541', 2.5, -1.5, 0, 1.0, { r: 0.4 }));
  /* 珊瑚、海綿、石頭：固定亂數，兩支手機一樣 */
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const keep = [[0, 0, 3], [0, -9, 4.5], [0, -4.5, 2.5], [-8.5, -6.5, 4], [9, 7.5, 3.2], [0.5, 12.5, 2.6], [-4.6, -3.2, 1.6], [5.2, -5.4, 1.6], [-11, 2.5, 1.6], ...DIVE_SPOTS.map(([x, z]) => [x, z, 1.1])];
  for (let i = 0; i < 70; i++) { const a = rnd() * Math.PI * 2, r = 3 + Math.sqrt(rnd()) * (D.R - 2), dx = Math.cos(a) * r, dz = Math.sin(a) * r; if (keep.some(([x, z, k]) => Math.hypot(dx - x, dz - z) < k)) continue;
    const key = SEA_ROCKS[i % SEA_ROCKS.length], big = key === 'coral-pinnacle-0d9756' || key === 'encrusted-reef-boulder-972d95' || key === 'coral-bommie-772b22'; jobs.push(put(key, dx, dz, rnd() * 6.28, (big ? 0.6 : 0.8) + rnd() * 0.5)); }
  REEF_CORALS.forEach(([key, s], i) => { for (let k = 0; k < 4; k++) { const a = rnd() * 6.28, r = 4 + rnd() * (D.R - 5), dx = Math.cos(a) * r, dz = Math.sin(a) * r; if (keep.some(([x, z, q]) => Math.hypot(dx - x, dz - z) < q)) continue; jobs.push(put(key, dx, dz, rnd() * 6.28, s * 2.2, { r: 0.35 })); } });
  const grass = []; for (let i = 0; i < 60; i++) { const a = rnd() * 6.28, r = 2 + rnd() * (D.R - 3), x = U.x + Math.cos(a) * r, z = U.z + Math.sin(a) * r; grass.push([x, z, rnd() * 6.28, 0.7 + rnd() * 0.6]); }
  jobs.push(scatter(G, 'seagrass-tuft-862cc5', grass.map(([x, z, ry, s]) => [x, z, ry, s]), { y: null }).then(g => { if (g) g.children.forEach((im, k) => { for (let i = 0; i < grass.length; i++) { const m = new THREE.Matrix4(); im.getMatrixAt(i, m); const p = new THREE.Vector3().setFromMatrixPosition(m); m.elements[13] += seabed(grass[i][0], grass[i][1]) - standH(grass[i][0], grass[i][1]); im.setMatrixAt(i, m); } im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }); }));
  /* 海裡的動物：沿著固定的路線游（用時間算，兩支手機看到的一樣） */
  const SW = W.swimmers = [];
  const swimmer = (key, s, path, clip = 'Swim') => jobs.push(load(key).then(g => { if (!g) return; const o = SkeletonUtils.clone(g.scene); o.scale.setScalar(s); G.add(o); const mx = new THREE.AnimationMixer(o), cl = g.animations.find(a => a.name === clip) || g.animations[0]; if (cl) mx.clipAction(cl).play(); mx.update(Math.random() * 2); SW.push({ o, mx, path }); }));
  const loopP = (cx, cz, r, h, sp, ph = 0, wob = 0) => t => { const a = t * sp / r + ph, x = U.x + cx + Math.cos(a) * r, z = U.z + cz + Math.sin(a) * r * (1 - wob); return [x, seabed(x, z) + h + Math.sin(t * 0.5 + ph) * 0.3, z, Math.atan2(-Math.sin(a) * Math.sign(sp), Math.cos(a) * Math.sign(sp) * (1 - wob))]; };
  swimmer('sea-turtle-base', 0.9, loopP(0, 2, 9, 2.4, 0.9, 0));
  swimmer('sea-turtle-base', 0.75, loopP(-3, -2, 13, 3.6, -0.7, 2.2, 0.2));
  swimmer('stingray-1ba637', 1.1, loopP(2, -4, 6.5, 0.45, 0.8, 1));
  swimmer('stingray-1ba637', 0.9, loopP(-6, 6, 5, 0.4, -0.7, 4));
  swimmer('reef-grouper-964612', 1.0, loopP(-8, -6, 4, 1.2, 0.5, 0.5));
  for (let i = 0; i < 12; i++) swimmer('reef-fish-base', 0.55 + (i % 3) * 0.1, (f => t => { const p = f(t); p[1] += Math.sin(i * 1.7) * 0.6; return p; })(loopP(4 + (i % 3) * 0.5, 4 + (i % 4) * 0.4, 7 + (i % 4) * 0.35, 2.2, 1.3, i * 0.12)));
  for (let i = 0; i < 8; i++) swimmer('reef-fish-base', 0.5, loopP(-9 + (i % 2) * 0.5, 8, 3.5 + (i % 3) * 0.3, 1.4, -1.1, i * 0.25));
  [[3, 3, 7], [-6, 9, 9], [10, -6, 8]].forEach(([x, z, h], i) => swimmer('moon-jellyfish-0fa43c', 0.6, t => { const X = U.x + x + Math.sin(t * 0.1 + i) * 1.5, Z = U.z + z + Math.cos(t * 0.08 + i) * 1.5; return [X, seabed(X, Z) + h + Math.sin(t * 0.4 + i) * 0.8, Z, t * 0.05]; }));
  jobs.push(animal(G, 'octopus-1aa810', U.x - 6.4, U.z - 1.6, { s: 0.7, idleOnly: true, y: seabed(U.x - 6.4, U.z - 1.6) + 0.5 }), animal(G, 'sea-anemone-9c2a94', U.x + 4, U.z - 6.6, { s: 0.9, idleOnly: true, y: seabed(U.x + 4, U.z - 6.6) }), animal(G, 'sea-anemone-9c2a94', U.x - 2.5, U.z + 6.2, { s: 0.8, idleOnly: true, y: seabed(U.x - 2.5, U.z + 6.2) }),
    animal(G, 'reef-crab-0d2639', U.x + 1.5, U.z + 3, { s: 0.6, idleOnly: true, y: seabed(U.x + 1.5, U.z + 3) }), animal(G, 'sea-urchin-b599d4', U.x - 3, U.z + 1, { s: 0.6, idleOnly: true, y: seabed(U.x - 3, U.z + 1) }));
  await Promise.all(jobs);
}
/* 失落古城：開船出海時才載入（平常不佔流量），只載一次 */
export function loadCity(W) { return W.cityJob || (W.cityJob = buildCity(W).catch(e => { console.warn('古城', e); W.cityJob = null; })); }
async function buildCity(W) {
  const U = DIVE.U, C = CITY, G = new THREE.Group(); G.name = 'city'; const jobs = [], OB = W.deepObst, SOLID = [], POST = [], mix = W.cityMix = [], TALL = W.cityTall = [];
  /* solid：整棟擋住（游不進去、鏡頭也不會穿進去）；post：柱子，只擋腳下那一圈；都沒有：矮的東西，經過會浮到上面；thru：不擋 */
  const put = (key, x, l, ry, s, o2 = {}) => load(key).then(g => { if (!g) return null; const o = cloneModel(g), wx = U.x + x, wz = U.z + C.z + l; o.position.set(wx, seabed(wx, wz) + (o2.dy || 0), wz); o.rotation.set(0, ry, o2.tilt || 0); o.scale.setScalar(s); o.traverse(m => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; } }); G.add(o); o.updateMatrixWorld(true);
    if (g.animations?.length) { const m = new THREE.AnimationMixer(o); g.animations.forEach(c => m.clipAction(c).play()); m.update(Math.abs(x * 1.7) % 3); mix.push(m); }
    const b = new THREE.Box3().setFromObject(o); if (!o2.solid && b.max.y - b.min.y > 1.2 && !o2.keep) TALL.push([o, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 + (o2.post ? 2.3 : 1.4)]); if (o2.solid) SOLID.push([b.min.x, b.min.z, b.max.x, b.max.z, b.max.y]); else if (o2.post) POST.push([wx, wz, o2.post]); else if (!o2.thru) OB.push([wx, wz, o2.r ?? Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * 0.42, b.max.y]); return o; });
  const P = Math.PI, H = P / 2;
  /* 大門、大道 */
  jobs.push(put('atlantean-archway-2a3864', 0, -17, 0, 0.8, { thru: 1, keep: 1 }).then(() => { [-1, 1].forEach(k => SOLID.push([U.x + (k < 0 ? -3.3 : 1.75), U.z + C.z - 18.4, U.x + (k < 0 ? -1.75 : 3.3), U.z + C.z - 15.6, U.y + 6.4])); }));
  [-13, -8.6].forEach(l => [-1, 1].forEach(k => jobs.push(put('atlantean-column-d7a7bb', k * 3.4, l, 0, 0.55, { post: 0.45 }))));
  [-10.8, -6.6].forEach(l => [-1, 1].forEach(k => jobs.push(put('orb-lamp-post-0d4adf', k * 3.3, l, k > 0 ? P : 0, 0.7, { post: 0.3 }))));
  /* 廣場：拼花地磚、海神像、四座水晶方尖碑 */
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) jobs.push(put(i || j ? 'atlantean-plaza-paving-tile-5bb2c5' : 'temple-mosaic-floor-tile-799948', i * 4, j * 4, 0, 1, { thru: 1, dy: i || j ? 0.02 : -0.08 }));
  jobs.push(put('sea-king-statue-52388f', 0, 0, 0, 0.8, { post: 0.85 }));
  W.cityLamps = [];
  C.lamps.forEach(([x, l], i) => jobs.push(put('crystal-capped-obelisk-d128c5', x, l, 0, 0.42, { post: 0.5 }).then(o => { if (!o) return; const cap = o.getObjectByName('crystal-cap-mesh') || o, m = new THREE.MeshToonMaterial({ color: '#7fa9ad', emissive: '#39f0e0', emissiveIntensity: 0 }); cap.traverse(q => { if (q.isMesh) q.material = m; });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.3, 9, 14, 1, true), new THREE.MeshBasicMaterial({ color: '#7ffcf0', transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); beam.position.set(o.position.x, o.position.y + 7.1, o.position.z); beam.visible = false; G.add(beam); W.cityLamps[i] = { m, beam, pos: o.position }; })));
  /* 珊瑚王座：兩張並排，面向廣場；後面是海神殿 */
  W.cityThrones = [];
  [-1, 1].forEach((k, i) => jobs.push(put('coral-shell-throne-9fb227', k * C.throne.x, C.throne.z, P, 0.72, { thru: 1, keep: 1 }).then(o => { if (o) W.cityThrones[i] = o; })));
  jobs.push(put('temple-of-the-sea-06e4b7', 0, 18, P, 0.55, { solid: 1 }));
  /* 周圍的房子 */
  jobs.push(put('atlantean-dwelling-28f0ad', -14.5, -5.5, H, 0.62, { solid: 1 }), put('atlantean-dwelling-28f0ad', 14.8, -4, -H, 0.62, { solid: 1 }), put('domed-rotunda-462349', -13.6, 6, H, 0.55, { solid: 1 }), put('crystal-spire-tower-5da467', 13.8, 7, -H, 0.55, { solid: 1 }),
    put('ring-wall-tower-3bc4e6', -10, -15.5, 0, 0.5, { solid: 1 }), put('ring-wall-tower-3bc4e6', 10, -15.5, 0, 0.5, { solid: 1 }), put('colonnade-run-8e2293', -8.6, 11.5, 0, 0.55, { post: 0.9 }), put('colonnade-run-8e2293', 8.6, 11.5, 0, 0.55, { post: 0.9 }));
  /* 倒下的巨像、沉船、海馬車、石塊 */
  jobs.push(put('fallen-colossus-head-96e26d', 7.8, -10, -0.7, 0.8), put('fallen-colossus-hand-c7dbd7', -8.6, -8, 0.6, 0.8), put('atlantean-galley-wreck-126f07', -9.6, 2.6, 0.5, 0.45, { r: 1.5 }), put('hippocampus-chariot-8174c9', 5.6, 8.6, P + 0.5, 0.7, { r: 1.2 }), put('shell-fountain-675959', 9.6, 3.6, 0, 0.62),
    put('fallen-column-drum-44d911', 5.4, -7.4, 0.8, 0.6), put('fallen-column-drum-44d911', -5.2, 6.9, 2.2, 0.55), put('fallen-frieze-block-019e43', -6, -6.4, 0.4, 0.8), put('fallen-frieze-block-019e43', 10.6, -7, 1.3, 0.8), put('glyph-waymarker-cf0b8d', -2.7, -19.6, 0, 0.8, { post: 0.35 }),
    put('spiral-relief-urn-8a957d', -2.7, 9, 0.5, 0.6), put('spiral-relief-urn-8a957d', 2.7, 9, 2, 0.6), put('balustrade-run-96583c', -7.2, 0, H, 0.5, { thru: 1 }), put('balustrade-run-96583c', 7.2, 0, H, 0.5, { thru: 1 }));
  /* 會發光的海草、海百合、水晶：固定亂數，兩支手機一樣 */
  let seed = 77; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, plants = [['glowing-kelp-stalk-6132a1', 0.75], ['glowing-sea-crystal-5a542b', 0.7], ['glowing-sea-pen-5312c0', 1.2], ['sea-fan-5f05ea', 0.9], ['glowing-sea-lily-26ad1c', 1.1], ['giant-tube-worm-tuft-6ad5a0', 0.8]];
  const keep = [[0, 0, 8.4], [0, -17, 4.5], [0, -10, 4.4], [0, 9, 4.4], [7.8, -10, 2.4], [-8.6, -8, 2], [-9.6, 2.6, 3], [5.6, 8.6, 2.6], [9.6, 3.6, 2.2], ...C.spots.map(([x, l]) => [x, l, 1.3])], boxes = [[-14.5, -5.5, 3.6], [14.8, -4, 3.6], [-13.6, 6, 4.2], [13.8, 7, 3.2], [-10, -15.5, 3], [10, -15.5, 3], [0, 18, 8]];
  for (let i = 0; i < 64; i++) { const a = rnd() * 6.283, r = 6 + Math.sqrt(rnd()) * (C.R - 5), x = Math.cos(a) * r, l = Math.sin(a) * r, ry = rnd() * 6.283, s = 0.8 + rnd() * 0.45; if (l < -19 || [...keep, ...boxes].some(([kx, kl, k]) => Math.hypot(x - kx, l - kl) < k)) continue; const [key, b] = plants[i % plants.length]; jobs.push(put(key, x, l, ry, b * s, { thru: 1 })); }
  /* 住在古城的動物：會發光的魟魚、海豚、礁鯊、繞著神像的魚群 */
  const swim = (key, s, path) => jobs.push(load(key).then(g => { if (!g) return; const o = SkeletonUtils.clone(g.scene); o.scale.setScalar(s); G.add(o); const mx = new THREE.AnimationMixer(o), cl = g.animations.find(a => a.name === 'Swim') || g.animations[0]; if (cl) mx.clipAction(cl).play(); mx.update(Math.random() * 2); W.swimmers.push({ o, mx, path }); }));
  const loop = (cx, cl, r, h, sp, ph = 0) => t => { const a = t * sp / r + ph; return [U.x + cx + Math.cos(a) * r, U.y + h + Math.sin(t * 0.4 + ph) * 0.5, U.z + C.z + cl + Math.sin(a) * r, 0]; };
  swim('glowing-manta-ray-base', 0.75, loop(0, -1, 8.5, 5.6, 1.1, 0)); swim('glowing-manta-ray-base', 0.5, loop(0, -1, 10.5, 7.4, -0.9, 2));
  swim('dolphin-base', 0.9, loop(0, -14, 13, 6.2, 2.2, 0.5)); swim('dolphin-base', 0.8, loop(0, -14, 13.9, 6.6, 2.2, 0.38)); swim('reef-shark-base', 1.0, loop(0, -30, 15, 4.6, 1.2, 3));
  for (let i = 0; i < 10; i++) swim('reef-fish-base', 0.5, loop(0, 0, 2.6 + (i % 3) * 0.4, 2.4 + (i % 4) * 0.45, 1.0, i * 0.33));
  for (let i = 0; i < 3; i++) swim('moon-jellyfish-0fa43c', 0.55, t => [U.x + [-6, 6.5, 0][i] + Math.sin(t * 0.1 + i) * 1.2, U.y + 4.5 + i * 0.6 + Math.sin(t * 0.4 + i) * 0.7, U.z + C.z + [9, -9, -13][i] + Math.cos(t * 0.08 + i) * 1.2, 0]);
  await Promise.all(jobs);
  /* 四盞都亮了：神像上方一道大光、地上一圈光 */
  const add = o => new THREE.MeshBasicMaterial({ color: '#8ffcf2', transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), big = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.5, 15, 24, 1, true), add(0.12)); col.position.y = 7.6; const ring = new THREE.Mesh(new THREE.RingGeometry(5.6, 5.95, 64), add(0.5)); ring.rotation.x = -H; ring.position.y = 0.14; big.add(col, ring); big.position.set(U.x, U.y, U.z + C.z); big.visible = false; G.add(big); W.cityBig = big;
  W.deepSolid = SOLID; W.deepPost = POST; W.deep.add(G); W.city = G; cityLight(W, W.cityBits || 0); return G;
}
/* 哪幾盞水晶亮著（二進位：1、2、4、8） */
export function cityLight(W, bits) { W.cityBits = bits; (W.cityLamps || []).forEach((L, i) => { const on = !!(bits >> i & 1); L.m.emissiveIntensity = on ? 0.95 : 0; L.m.color.set(on ? '#aefcf4' : '#7fa9ad'); L.beam.visible = on; }); if (W.cityBig) W.cityBig.visible = bits === 15; }
/* 每一格：海裡的動物照路線游、光束和水面晃動 */
export function tickDeep(W, dt, t, cam) {
  if (!W?.deep?.visible) return;
  if (cam) for (const [o, r] of W.cityTall || []) o.visible = Math.hypot(o.position.x - cam.position.x, o.position.z - cam.position.z) > r; /* 高的海草、柱子剛好在鏡頭前面：先藏起來，不擋視線 */
  if (cam) { const far = (o, r) => Math.hypot(o.x - cam.position.x, o.z - cam.position.z) > r; if (W.cityBig) W.cityBig.children[0].visible = far(W.cityBig.position, 5); (W.cityLamps || []).forEach((L, i) => { L.beam.visible = !!(W.cityBits >> i & 1) && far(L.pos, 2.6); }); } /* 鏡頭在光柱裡面會整片發白：先關掉 */
  for (const s of W.swimmers || []) { const p = s.path(t), q = s.path(t + 0.15); s.o.position.set(p[0], p[1], p[2]); s.o.lookAt(q[0], q[1], q[2]); s.mx.update(dt); }
  (W.cityMix || []).forEach(m => m.update(dt)); if (W.cityBig?.visible) W.cityBig.children[1].material.opacity = 0.4 + Math.sin(t * 1.6) * 0.18;
  if (W.deepSurf) W.deepSurf.uniforms.uTime.value = t;
  (W.deepRays || []).forEach(r => { r.material.opacity = 0.07 + Math.sin(t * 0.7 + r.userData.ph) * 0.03; r.rotation.y = 0.4 + Math.sin(t * 0.15 + r.userData.ph) * 0.15; });
}

// ================= 海盜小灣、村莊生活、海邊小設施、小動物 =================
/* 位置是用程式量過的：在陸地上、不擋路、不壓到別的東西和活動牌子（_test 的 place 檢查） */
export const COVE = { sloop: { x: -50, z: -22 }, wheel: { x: -36.2, z: -12 }, cannon: { x: -36.6, z: -15.2 }, parrot: { x: -35.2, z: -11.4 }, flag: { x: -35.5, z: -18 } };
export const VLG = { apple1: { x: -27.3, z: -14.4 }, apple2: { x: -21.6, z: -18.2 }, hive: { x: -10, z: 5.7 }, lib: { x: -9, z: 13 }, fount: { x: -5.2, z: 14.3 }, band: { x: 0.3, z: 28 }, kiosk: { x: 7.3, z: 28.8 } };
async function buildExtras(S, W) {
  const C = COVE, V = VLG, J = [], post = (x, z, r) => CIRCLES.push([x, z, r]);
  /* 海盜小灣：外海停一艘海盜帆船、兩根海蝕柱；岸邊瞭望台、海盜旗、小砲台、船舵，還有一隻鸚鵡 */
  J.push(one(S, 'pirate-sloop-d8ead0', C.sloop.x, C.sloop.z, 0.5, 0.9, { y: -0.35 }).then(o => { W.sloop = o; }));
  J.push(one(S, 'sea-stack-369791', -46, -12, 0.3, 1.2, { y: -0.8 }), one(S, 'sea-stack-369791', -50, -34, 2.1, 0.9, { y: -0.8 }));
  J.push(one(S, 'smuggler-cave-mouth-69a07e', -32.8, -21.7, -Math.PI / 2 + 0.25, 0.8, { box: [-33.6, -23.8, -32, -19.6] }));
  J.push(one(S, 'lookout-watchtower-f1a5ce', -31.6, -17.5, 0.4, 0.55, { col: 1.3 }));
  J.push(one(S, 'jolly-roger-pole-803c5a', C.flag.x, C.flag.z, -0.6, 0.7)); post(C.flag.x, C.flag.z, 0.15);
  J.push(one(S, 'deck-cannon-17849e', C.cannon.x, C.cannon.z, -Math.PI / 2, 0.8, { col: 0.55 }).then(o => { W.cannon = o; }));
  J.push(one(S, 'ship-s-wheel-7e7426', C.wheel.x, C.wheel.z, -Math.PI / 2, 0.8, { col: 0.4 }).then(o => { W.shipWheel = o?.getObjectByName('wheel'); }));
  J.push(animal(S, 'cove-parrot-17850c', C.parrot.x, C.parrot.z, { s: 0.32, idleOnly: true, idle: 'Idle (folded wings)' }).then(a => { W.parrot = a; }));
  /* 村莊生活 */
  J.push(one(S, 'apple-tree-ef0ba0', V.apple1.x, V.apple1.z, 0.3, 0.9, { col: 0.5 }), one(S, 'apple-tree-ef0ba0', V.apple2.x, V.apple2.z, 2.1, 0.85, { col: 0.5 }));
  J.push(one(S, 'beehive-2e70bf', -10, 5, 0.4, 0.8, { col: 0.35 }), one(S, 'beehive-2e70bf', -10, 6.5, -0.2, 0.8, { col: 0.35 }));
  J.push(one(S, 'clothes-line-ee47e4', 12.2, 3.2, 0.5, 0.8)); post(12.2 - Math.cos(0.5) * 1.3, 3.2 + Math.sin(0.5) * 1.3, 0.12); post(12.2 + Math.cos(0.5) * 1.3, 3.2 - Math.sin(0.5) * 1.3, 0.12);
  J.push(one(S, 'vine-pergola-run-6e5929', -30.8, 6.6, 0, 0.7)); [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(([a, b]) => post(-30.8 + a * 1.25, 6.6 + b * 1.25, 0.15));
  J.push(one(S, 'shaded-bench-1078c2', -16.3, 9.6, Math.PI, 0.7, { col: 0.7 }));
  J.push(one(S, 'prickly-pear-cactus-57e065', -21, 33, 0.4, 0.6, { col: 0.9 }));
  J.push(one(S, 'spring-rider-c8b8d8', -10, 26, 0.6, 0.9, { col: 0.5 }), one(S, 'playground-roundabout-e4d43b', -6.6, 25.5, 0, 0.8, { col: 1.3 }).then(o => { W.roundabout = o?.getObjectByName('platter'); }));
  J.push(one(S, 'little-free-library-post-755dd2', V.lib.x, V.lib.z, Math.PI, 0.75, { col: 0.35 }).then(o => { W.libDoor = o?.getObjectByName('door'); }));
  J.push(one(S, 'park-drinking-fountain-b1c25b', V.fount.x, V.fount.z, Math.PI, 0.8, { col: 0.4 }));
  J.push(one(S, 'backyard-garden-shed-38d79f', -19, 3, Math.PI / 2, 0.55, { col: 1.3 }));
  J.push(one(S, 'folding-lawn-chair-b7ddbe', 11, 36.1, 0.15, 0.95), one(S, 'folding-lawn-chair-b7ddbe', 12.2, 35.1, -0.1, 0.95)); post(11, 36.1, 0.3); post(12.2, 35.1, 0.3);
  J.push(one(S, 'promenade-bandstand-1a71b5', V.band.x, V.band.z, 0, 0.6, { col: 2.2 }));
  J.push(one(S, 'beach-cafe-kiosk-9e8f6d', V.kiosk.x, V.kiosk.z, Math.PI, 0.6, { col: 1.1 }));
  /* 小動物：農場狗在牧場附近散步、山羊在燈塔的山坡上、雪兔在北邊 */
  J.push(animal(S, 'farm-dog-723730', -27, 13, { s: 0.75, roam: 3, speed: 0.5 }), animal(S, 'alpine-ibex-2a288a', -24.5, -26.5, { s: 0.8, roam: 2.5, speed: 0.35 }), animal(S, 'mountain-hare-d9c64c', -14, -36, { s: 0.9, roam: 3, speed: 0.5 }), animal(S, 'mountain-hare-d9c64c', -12, -38, { s: 0.8, roam: 3, speed: 0.5 }));
  await Promise.all(J);
}
/* 聖誕季的擺設（12/1–1/6），main.js 的 drawSeason 會放上去、季節結束收起來 */
export const XMAS = [
  ['village-christmas-tree-54277a', 30, 12, 0.3, 0.55, 1.3], ['christmas-market-stall-e0ebe9', 26, 16, 0.6, 0.6, 1.2], ['hot-cocoa-stand-884f36', 36, 16, -0.5, 0.55, 1.1],
  ['candy-cane-arch-c17ce3', 28.9, 5.8, 0.2, 0.5, 0], ['kids-snow-fort-c31153', 36, 20, -0.4, 0.8, 1.1], ['wrapped-present-pile-b2ddd9', 31.9, 15, 0.8, 0.8, 0.5],
  ['light-up-wireframe-reindeer-8627df', 27.7, 9.6, 1.0, 1.0, 0.35], ['light-up-wireframe-reindeer-8627df', 32, 9.5, -1.3, 1.0, 0.35], ['letters-to-santa-mailbox-f223e5', 34, 11, -0.9, 0.9, 0.35],
  ['snowman-18c02d', 25, 11, 0.6, 1.0, 0.5], ['two-seat-toboggan-09392b', 33.3, 18, 1.2, 0.8, 0.8]];
