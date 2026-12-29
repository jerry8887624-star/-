// 「我們的小島」網站＋連線伺服器（Cloudflare Worker + Durable Object）
// - 網站檔案由 Workers 靜態資源提供（wrangler.toml 的 [assets]），只有 /api 與 /ws 進到這裡。
// - 每座小島是一個 Island（Durable Object）：兩位島主共用的存檔、時間、訪客留言簿，以及在線上的人。
// - 情侶碼（6 碼，7 天內有效、用一次就失效）記在 Registry（只有一個）。
// - 島主用「鑰匙」（隨機 32 字，只存雜湊）登入；朋友用訪客連結裡的訪客碼，最多 4 位，島主可重設、請離開、鎖島。
// - 不收真實姓名、電話等個資；暱稱與留言用 js/chatfilter.js 過濾（擋網址、聯絡方式、不雅字詞）。
import { checkChat, checkName } from '../js/chatfilter.js';
import { newVapid, okSub, sendPush } from './push.js';

const MAX_GUESTS = 4;
const PAIR_DAYS = 7;
const HOUR_MS = 36000; // 遊戲裡一小時 = 36 秒（跟前端一樣）
// 兩位島主共用的存檔欄位
const SHARED = ['closet', 'santaGot', 'lampsOff', 'letters', 'rares', 'rareDay', 'surFound', 'playDays', 'playDay', 'loveDay', 'keepPlaces', 'born', 'rt', 'names', 'looks', 'anniv', 'love', 'day', 'theme', 'pantry', 'eggs', 'fedDay', 'diary', 'fish', 'fishMax', 'coins', 'inv', 'decor', 'quests', 'rewards', 'questDays', 'snowman', 'shells', 'garden', 'castles', 'letterDay', 'flowersGiven', 'dishes', 'wishes', 'fireworks', 'laps', 'coupleWorn', 'notes', 'tree', 'surprise', 'photos', 'cooked', 'picked', 'puzzle', 'gh', 'npc', 'full', 'rod', 'plots', 'lemon'];
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rnd = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(x => ABC[x % ABC.length]).join(''); };
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const num = (v, lo, hi) => { v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo; };
const int = (v, lo, hi) => Math.round(num(v, lo, hi));
function cleanLook(l) {
  l = l || {};
  /* 衣服、配件會越來越多：上限放寬（只防亂傳的數字），新增欄位也要加在這裡，不然另一半看不到 */
  return { gender: l.gender === 'm' ? 'm' : 'f', hair: int(l.hair, 0, 40), hairColor: int(l.hairColor, 0, 40), skin: int(l.skin, 0, 20), outfit: int(l.outfit, 0, 200),
    glasses: int(l.glasses, 0, 30), acc: int(l.acc, 0, 10), head: int(l.head, 0, 20), eye: int(l.eye, 0, 20), mouth: int(l.mouth, 0, 20), cheek: int(l.cheek, 0, 10),
    hat: int(l.hat, 0, 80), neck: int(l.neck, 0, 40), ear: int(l.ear, 0, 40) };
}
// 情侶每日問答：{ 'YYYY-MM-DD': { q: 題號, a: [答案0, 答案1], ts: [時間0, 時間1], h: [愛心0, 愛心1] } }，最多留 120 天
function cleanQA(qa) {
  const o = {}; if (!qa || typeof qa !== 'object') return o;
  for (const d of Object.keys(qa).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-120)) {
    const e = qa[d] || {}, a = Array.isArray(e.a) ? e.a : [];
    o[d] = { q: int(e.q, 0, 999), a: [0, 1].map(i => typeof a[i] === 'string' ? a[i].slice(0, 140) : ''), ts: [0, 1].map(i => num(e.ts?.[i], 0, 1e14)), h: [0, 1].map(i => e.h?.[i] ? 1 : 0) };
  }
  return o;
}
function mergeNpc(a, b) { /* 兩支手機的島民進度合併：好感度取大的、同一天的委託進度取大的、做完的一直是做完的（不會被舊的蓋回去） */
  a = a && typeof a === 'object' ? a : {}; b = b && typeof b === 'object' ? b : {}; const aff = { ...(a.aff || {}) };
  for (const [k, v] of Object.entries(b.aff || {})) aff[k] = Math.max(aff[k] || 0, v || 0);
  const ra = a.req || {}, rb = b.req || {}, day = Math.max(ra.day || 0, rb.day || 0), la = ra.day === day ? ra.list || {} : {}, lb = rb.day === day ? rb.list || {} : {}, list = {};
  for (const k of new Set([...Object.keys(la), ...Object.keys(lb)])) { const x = la[k] || {}, y = lb[k] || {}; list[k] = { k: x.k || y.k, n: Math.max(x.n || 0, y.n || 0), done: x.done || y.done ? 1 : 0, seen: x.seen || y.seen ? 1 : 0 }; }
  const gift = { ...(a.gift || {}) }; for (const [k, v] of Object.entries(b.gift || {})) gift[k] = Math.max(gift[k] || 0, v || 0); /* 已經收過第幾級的禮物：取大的，不會重複送 */
  const mkt = { ...(a.mkt || {}) }; for (const [k, v] of Object.entries(b.mkt || {})) mkt[k] = Math.max(mkt[k] || 0, v || 0); /* 市集：今天跟誰買賣過了 */
  return { aff, req: { day, list }, gift, mkt };
}
function cleanSave(s, withQA) {
  const o = {}; if (!s || typeof s !== 'object') return o;
  if (withQA && s.qa) o.qa = cleanQA(s.qa); /* 問答只在建立小島時整份帶上來；之後一律用 qa 訊息一題一題合併，兩個人同時回答也不會蓋掉 */
  for (const k of SHARED) if (k in s) o[k] = s[k];
  if (o.looks) o.looks = [cleanLook(o.looks[0]), cleanLook(o.looks[1])];
  if (o.names) o.names = [0, 1].map(i => { const r = checkName(o.names?.[i]); return r.ok ? r.text : ''; });
  if (Array.isArray(o.diary)) o.diary = o.diary.slice(0, 300);
  if ('closet' in o) o.closet = (Array.isArray(o.closet) ? o.closet : []).filter(k => typeof k === 'string' && /^[oghne]\d{1,3}$/.test(k)).slice(0, 400); /* 衣櫃買過的東西 */
  // 冰箱便利貼：最多 20 張，每張 60 字
  if ('notes' in o) o.notes = (Array.isArray(o.notes) ? o.notes : []).slice(0, 20).filter(n => n && typeof n.text === 'string').map(n => ({ by: n.by === 1 ? 1 : 0, text: n.text.slice(0, 60), ts: num(n.ts, 0, 1e14) }));
  // 拼圖：圖片只能是小島拍的照片（或空字串＝預設圖）
  if (o.puzzle && typeof o.puzzle === 'object') { const z = o.puzzle; o.puzzle = { src: typeof z.src === 'string' && z.src.startsWith('data:image/jpeg;base64,') && z.src.length < 30000 ? z.src : '', placed: (Array.isArray(z.placed) ? z.placed : []).slice(0, 12).map(v => v ? 1 : 0), day: int(z.day, 0, 99999), n: [int(z.n?.[0], 0, 99), int(z.n?.[1], 0, 99)], done: int(z.done, 0, 99999) }; }
  // 相片牆：最多 6 張小縮圖
  if ('photos' in o) o.photos = (Array.isArray(o.photos) ? o.photos : []).slice(0, 6).filter(p => p && typeof p.src === 'string' && p.src.startsWith('data:image/jpeg;base64,') && p.src.length < 30000).map(p => ({ src: p.src, d: String(p.d || '').slice(0, 12) }));
  // 兩個人之間的信：最多 30 封，每封 300 字
  if ('letters' in o) o.letters = (Array.isArray(o.letters) ? o.letters : []).slice(0, 30).filter(l => l && typeof l.text === 'string').map(l => ({ id: String(l.id || '').slice(0, 12), by: l.by === 1 ? 1 : 0, text: l.text.slice(0, 300), ts: num(l.ts, 0, 1e14), read: [0, 1].map(i => l.read?.[i] ? 1 : 0) }));
  /* 島民：好感度（每人 0–999）、今天的委託（每人一個） */
  if ('npc' in o) { const z = o.npc && typeof o.npc === 'object' ? o.npc : {}, aff = {}, list = {}, ID = /^[a-z]{2,6}$/;
    for (const [k, v] of Object.entries(z.aff || {}).slice(0, 20)) if (ID.test(k)) aff[k] = int(v, 0, 999);
    for (const [k, v] of Object.entries(z.req?.list || {}).slice(0, 20)) if (ID.test(k) && v && typeof v === 'object') list[k] = { k: String(v.k || '').slice(0, 16), n: int(v.n, 0, 99), done: v.done ? 1 : 0, seen: v.seen ? 1 : 0 };
    const gift = {}, mkt = {}; for (const [k, v] of Object.entries(z.gift || {}).slice(0, 20)) if (ID.test(k)) gift[k] = int(v, 0, 9);
    for (const [k, v] of Object.entries(z.mkt || {}).slice(0, 20)) if (ID.test(k)) mkt[k] = int(v, 0, 1e6);
    o.npc = { aff, req: { day: int(z.req?.day, 0, 1e6), list }, gift, mkt }; }
  if (JSON.stringify(o).length > 200000) delete o.diary;
  return o;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname.replace(/^.*?\/(api|ws)\b/, '/$1');
    if (path === '/api/ping') return json({ ok: true });
    if (path === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
      const island = (url.searchParams.get('island') || '').toUpperCase(); if (!/^[A-Z0-9]{10}$/.test(island)) return new Response('bad island', { status: 400 });
      return env.ISLAND.get(env.ISLAND.idFromName(island)).fetch(req);
    }
    if (req.method !== 'POST' || !path.startsWith('/api/')) return new Response('Not found', { status: 404 });
    let body = {}; try { body = await req.json(); } catch (e) {}
    const reg = env.REGISTRY.get(env.REGISTRY.idFromName('registry'));
    const call = (stub, p, b) => stub.fetch('https://x' + p, { method: 'POST', body: JSON.stringify(b || {}) });
    if (path === '/api/create') {
      const island = rnd(10), stub = env.ISLAND.get(env.ISLAND.idFromName(island));
      const r = await (await call(stub, '/init', { island, save: body.save, role: body.role ? 1 : 0 })).json();
      if (r.error) return json(r, 400);
      const pair = await (await call(reg, '/new', { island })).json();
      await call(stub, '/setpair', { code: pair.code, exp: pair.exp });
      return json({ island, key: r.key, role: r.role, pair: pair.code });
    }
    if (path === '/api/pair') {
      const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const r = await (await call(reg, '/take', { code })).json();
      if (!r.island) return json({ error: '情侶碼不對或已經過期了' }, 400);
      const stub = env.ISLAND.get(env.ISLAND.idFromName(r.island));
      const j = await (await call(stub, '/pair', { code })).json();
      if (j.error) return json(j, 400);
      return json({ island: r.island, key: j.key, role: j.role, relogin: j.relogin ? 1 : 0 });
    }
    if (path === '/api/vapid') { const v = await (await call(reg, '/vapid', {})).json(); return json({ key: v.pub }); }
    if (path === '/api/peekpair') { // 看情侶碼是誰的小島（不會用掉情侶碼）
      const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const r = await (await call(reg, '/look', { code })).json(); if (!r.island) return json({ error: '情侶碼不對或已經過期了' }, 400);
      const j = await (await call(env.ISLAND.get(env.ISLAND.idFromName(r.island)), '/owner', {})).json();
      return json(j, j.error ? 400 : 200);
    }
    if (path === '/api/peek') {
      const island = String(body.island || '').toUpperCase(); if (!/^[A-Z0-9]{10}$/.test(island)) return json({ error: '連結不對' }, 400);
      const j = await (await call(env.ISLAND.get(env.ISLAND.idFromName(island)), '/peek', { guest: body.guest })).json();
      return json(j, j.error ? 400 : 200);
    }
    return new Response('Not found', { status: 404 });
  },
};

// 情侶碼 → 小島
export class Registry {
  constructor(state) { this.state = state; }
  async fetch(req) {
    const p = new URL(req.url).pathname, b = await req.json().catch(() => ({})), S = this.state.storage;
    if (p === '/new') {
      let code; for (let i = 0; i < 20; i++) { code = rnd(6); if (!(await S.get('c:' + code))) break; }
      const exp = Date.now() + PAIR_DAYS * 864e5; await S.put('c:' + code, { island: b.island, exp });
      return json({ code, exp });
    }
    if (p === '/vapid') { let v = await S.get('vapid'); if (!v) { v = await newVapid(); await S.put('vapid', v); } return json(v); } // 推播金鑰：只在伺服器裡
    if (p === '/look') { const v = await S.get('c:' + b.code); return json(v && v.exp > Date.now() ? { island: v.island } : {}); }
    if (p === '/take') {
      const v = await S.get('c:' + b.code); if (!v || v.exp < Date.now()) { if (v) await S.delete('c:' + b.code); return json({}); }
      await S.delete('c:' + b.code); return json({ island: v.island });
    }
    return json({ error: 'no' }, 404);
  }
}

const send = (s, o) => { try { s.ws.send(JSON.stringify(o)); } catch (_) {} };

export class Island {
  constructor(state, env) {
    this.state = state; this.env = env; this.sessions = new Map(); this.seq = 0;
    state.blockConcurrencyWhile(async () => {
      this.meta = (await state.storage.get('meta')) || null;
      this.save = (await state.storage.get('save')) || {};
      this.clock = (await state.storage.get('clock')) || { tod: 9, day: 1, at: Date.now() };
      this.book = (await state.storage.get('book')) || [];
      this.chat = (await state.storage.get('chat')) || []; // 兩位島主之間的聊天（最新 300 則）
    });
  }
  now() { // 現在的遊戲時間
    let { tod, day, at } = this.clock; tod += (Date.now() - at) / HOUR_MS;
    while (tod >= 24) { tod -= 24; day++; } return { tod, day, at: Date.now() };
  }
  persist(k) { return this.state.storage.put(k, this[k]); }
  others(s) { return [...this.sessions.values()].filter(x => x !== s && x.ready); }
  bcast(o, except) { for (const s of this.sessions.values()) if (s !== except && s.ready) send(s, o); }
  info(s) { return { id: s.id, role: s.role, name: s.name, look: s.look, pos: s.pos || null }; }
  ownerView() { return { guest: this.meta.guest, locked: !!this.meta.locked, paired: !!(this.meta.keys[0] && this.meta.keys[1]), pair: this.meta.pair && this.meta.pair.exp > Date.now() ? this.meta.pair.code : '', book: this.book.slice(0, 50) }; }

  async fetch(req) {
    const url = new URL(req.url);
    if (req.headers.get('Upgrade') === 'websocket') return this.join(url);
    const b = await req.json().catch(() => ({}));
    if (url.pathname === '/init') {
      if (this.meta) return json({ error: 'exists' });
      const key = rnd(32), role = b.role ? 1 : 0, keys = [null, null]; keys[role] = await hash(key);
      this.meta = { island: b.island, keys, guest: rnd(6), locked: false, pair: null, created: Date.now() };
      this.save = cleanSave(b.save, true); const sd = b.save || {};
      this.clock = { tod: num(sd.tod, 0, 23.99) || 9, day: int(sd.day, 1, 99999) || 1, at: Date.now() };
      await Promise.all([this.persist('meta'), this.persist('save'), this.persist('clock')]);
      return json({ key, role });
    }
    if (!this.meta) return json({ error: '找不到這座小島' });
    if (url.pathname === '/setpair') { this.meta.pair = { code: b.code, exp: b.exp }; await this.persist('meta'); return json({ ok: 1 }); }
    if (url.pathname === '/pair') {
      if (this.meta.pair?.code !== b.code) return json({ error: '情侶碼不對或已經過期了' });
      // 已經有兩位島主：這是「重新登入碼」，讓那位島主在新的手機（或主畫面的小島）登入，原本的身分、名字、回憶都不變
      if (this.meta.keys[0] && this.meta.keys[1]) {
        const role = this.meta.pair.role; if (role !== 0 && role !== 1) return json({ error: '這座小島已經有兩位島主了' });
        const key = rnd(32), more = this.meta.more || { 0: [], 1: [] }; more[role] = [await hash(key), ...(more[role] || [])].slice(0, 5); this.meta.more = more; this.meta.pair = null; await this.persist('meta');
        this.ownersSend({ t: 'owner', owner: this.ownerView() }); return json({ key, role, relogin: 1 });
      }
      const role = this.meta.keys[0] ? 1 : 0;
      const key = rnd(32); this.meta.keys[role] = await hash(key); this.meta.pair = null; await this.persist('meta');
      this.bcast({ t: 'paired' }); this.ownersSend({ t: 'owner', owner: this.ownerView() });
      return json({ key, role });
    }
    if (url.pathname === '/owner') { const n = this.save.names || ['', '']; const re = this.meta.pair?.role; return json({ names: n, paired: !!(this.meta.keys[0] && this.meta.keys[1]), relogin: re === 0 || re === 1 ? re : null }); }
    if (url.pathname === '/peek') {
      if (b.guest !== this.meta.guest) return json({ error: '這個訪客連結已經失效了，請島主重新分享' });
      const guests = [...this.sessions.values()].filter(s => s.role === 'g').length;
      return json({ names: this.save.names || ['', ''], looks: this.save.looks || null, locked: !!this.meta.locked, full: guests >= MAX_GUESTS });
    }
    return json({ error: 'no' }, 404);
  }

  async join(url) {
    this.origin = url.origin.replace(/^ws/, 'http'); // 推播時說明是誰送的
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    server.accept();
    const fail = (code, why) => { server.close(code, why); return new Response(null, { status: 101, webSocket: client }); };
    if (!this.meta) return fail(4004, '找不到這座小島');
    let role = null; const key = url.searchParams.get('key'), guest = url.searchParams.get('guest');
    if (key) { const h = await hash(key); role = this.meta.keys.indexOf(h); if (role < 0) role = [0, 1].find(r => (this.meta.more?.[r] || []).includes(h)) ?? -1; if (role < 0) return fail(4004, '鑰匙不對'); }
    else if (guest) {
      if (guest !== this.meta.guest) return fail(4004, '訪客連結已經失效了');
      if (this.meta.locked) return fail(4003, '小島目前鎖起來了');
      if ([...this.sessions.values()].filter(s => s.role === 'g').length >= MAX_GUESTS) return fail(4005, '小島上的朋友已經滿了（最多 4 位）');
      role = 'g';
    } else return fail(4004, '缺少鑰匙');
    // 同一位島主從另一支手機登入：舊的那個斷線
    if (role !== 'g') for (const s of this.sessions.values()) if (s.role === role) { try { s.ws.close(4002, '你在另一支手機登入了'); } catch (_) {} this.sessions.delete(s.ws); }
    const s = { ws: server, id: 'p' + (++this.seq), role, name: '', look: null, pos: null, ready: false, last: {} };
    this.sessions.set(server, s);
    server.addEventListener('message', e => this.onMsg(s, e.data));
    const bye = () => { if (!this.sessions.has(server)) return; this.sessions.delete(server); if (s.ready) this.bcast({ t: 'leave', id: s.id, role: s.role, name: s.name }); };
    server.addEventListener('close', bye); server.addEventListener('error', bye);
    return new Response(null, { status: 101, webSocket: client });
  }

  gap(s, k, ms) { const now = Date.now(); if (now - (s.last[k] || 0) < ms) return true; s.last[k] = now; return false; }

  async onMsg(s, raw) {
    if (typeof raw !== 'string' || raw.length > 250000) return;
    let m; try { m = JSON.parse(raw); } catch (_) { return; }
    const owner = s.role === 0 || s.role === 1;
    if (m.t === 'hi') {
      if (s.ready) return;
      if (s.role === 'g') { const r = checkName(m.name); s.name = r.ok && r.text ? r.text : '朋友'; s.look = cleanLook(m.look); }
      else { s.name = (this.save.names || [])[s.role] || ''; s.look = (this.save.looks || [])[s.role] || null; }
      s.ready = true;
      send(s, { t: 'welcome', id: s.id, role: s.role, save: owner ? this.save : { ...this.save, qa: undefined }, clock: this.now(), peers: this.others(s).map(x => this.info(x)), owner: owner ? this.ownerView() : null, chat: owner ? { list: this.chat.slice(-80), read: this.meta.read || {} } : null });
      this.bcast({ t: 'join', p: this.info(s) }, s);
      if (s.role === 'g') { this.addMemo({ icon: '🎈', text: `${s.name} 來島上玩` }); }
      return;
    }
    if (!s.ready) return;
    switch (m.t) {
      case 'pos': {
        const p = { x: num(m.x, -60, 90), z: num(m.z, -270, 60), ry: num(m.ry, -100, 100), y: m.y == null ? null : num(m.y, -40, 10), sc: m.sc === 'in' ? 'in' : 'out',
          pose: ['stand', 'sit', 'lie', 'swing', 'recline', 'floor', 'crouch', 'hold', 'ride', 'swim'].includes(m.pose) ? m.pose : 'stand', mv: m.mv ? 1 : 0, act: String(m.act || '').slice(0, 16), hand: String(m.hand || '').slice(0, 8), fl: m.fl ? 1 : 0, tilt: num(m.tilt, -1, 1) };
        s.pos = p; this.bcast({ t: 'pos', id: s.id, ...p }, s); break;
      }
      case 'emo': if (this.gap(s, 'emo', 300)) return; this.bcast({ t: 'emo', id: s.id, k: String(m.k || '').slice(0, 12), d: num(m.d, 0.3, 8) }, s); break;
      case 'fx': if (this.gap(s, 'fx', 150)) return; this.bcast({ t: 'fx', id: s.id, k: String(m.k || '').slice(0, 12), a: m.a == null ? null : num(m.a, -1e6, 1e6) }, s); break;
      case 'boat': if (this.gap(s, 'boat', 120)) return; this.bcast({ t: 'boat', x: num(m.x, -80, 80), z: num(m.z, -80, 80), ry: num(m.ry, -100, 100), home: m.home ? 1 : 0 }, s); break;
      case 'diveboat': if (this.gap(s, 'diveboat', 40)) return; this.bcast({ t: 'diveboat', id: s.id, k: num(m.k, 0, 1), back: m.back ? 1 : 0 }, s); break; /* 潛水船開到哪：岸上的另一半也看得到船在動 */
      case 'item': this.bcast({ t: 'item', id: s.id, k: String(m.k || '').slice(0, 12) }, s); break;
      case 'say': { // 朋友之間的一句話（40 字內，過濾）
        if (this.gap(s, 'say', 1200)) return send(s, { t: 'err', why: 'slow' }); const r = checkChat(m.text); if (!r.ok) return send(s, { t: 'err', why: r.why });
        this.bcast({ t: 'say', id: s.id, text: r.text });
        if (owner) { // 島主說出來的話也記進兩個人的聊天紀錄（標成「說出來」）
          const msg = { id: rnd(8), by: s.role, k: 't', v: r.text, ts: Date.now(), ch: 'say' };
          this.chat.push(msg); if (this.chat.length > 300) this.chat = this.chat.slice(-300); await this.persist('chat');
          for (const x of this.sessions.values()) if (x.ready && (x.role === 0 || x.role === 1)) send(x, { t: 'chat', m: msg });
        }
        break;
      }
      case 'love': case 'loveok': { // 情侶互動：只有島主之間
        if (!owner || this.gap(s, 'love', 400)) return; const to = [...this.sessions.values()].find(x => x.id === m.to && (x.role === 0 || x.role === 1)); if (!to) return;
        send(to, { t: m.t, from: s.id, k: String(m.k || '').slice(0, 12), ok: m.ok ? 1 : 0 }); break;
      }
      case 'save': {
        if (!owner || !m.keys || typeof m.keys !== 'object') return;
        const keys = cleanSave(m.keys); if (!Object.keys(keys).length) return;
        if (keys.npc) keys.npc = mergeNpc(this.save.npc, keys.npc);
        Object.assign(this.save, keys); await this.persist('save');
        if (keys.names) for (const x of this.sessions.values()) if (x.role === 0 || x.role === 1) x.name = this.save.names[x.role];
        if (keys.looks) for (const x of this.sessions.values()) if (x.role === 0 || x.role === 1) x.look = this.save.looks[x.role];
        this.bcast({ t: 'save', keys }, s); break;
      }
      case 'qa': { // 回答今天的問題（也可以改答案）；h：幫對方的答案按愛心
        if (!owner || this.gap(s, 'qa', 800)) return send(s, { t: 'err', why: 'slow' });
        const d = String(m.d || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
        const QA = this.save.qa || (this.save.qa = {}), e = QA[d] || (QA[d] = { q: int(m.q, 0, 999), a: ['', ''], ts: [0, 0], h: [0, 0] });
        const had = [!!e.a[0], !!e.a[1]];
        if (typeof m.a === 'string') { const t = m.a.replace(/\s+$/g, '').slice(0, 140); if (!t.trim()) return; e.a[s.role] = t; e.ts[s.role] = Date.now(); }
        if (m.h != null) e.h[s.role] = m.h ? 1 : 0;
        const keep = Object.keys(QA).sort().slice(-120); for (const k of Object.keys(QA)) if (!keep.includes(k)) delete QA[k];
        await this.persist('save');
        for (const x of this.sessions.values()) if (x.ready && (x.role === 0 || x.role === 1)) send(x, { t: 'save', keys: { qa: { [d]: e } }, qa: 1 });
        const to = 1 - s.role; if (typeof m.a === 'string' && !had[s.role] && ![...this.sessions.values()].some(x => x.ready && x.role === to)) {
          const name = (this.save.names || [])[s.role] || '另一半';
          await this.push(to, had[to] ? { title: `💌 ${name} 也回答了`, body: '兩個人都答完了，快去看看對方怎麼說', tag: 'qa', go: 'qa' } : { title: `💌 ${name} 回答了今天的問題`, body: '換你回答，就看得到彼此的答案', tag: 'qa', go: 'qa' });
        }
        break;
      }
      case 'addlove': if (!owner) return; this.save.love = int((this.save.love || 0) + int(m.n, 0, 30), 0, 1e7); await this.persist('save'); this.bcast({ t: 'save', keys: { love: this.save.love } }); break;
      case 'memo': if (!owner) return; await this.addMemo({ icon: String(m.icon || '').slice(0, 4), text: String(m.text || '').slice(0, 80), d: String(m.d || '').slice(0, 12), day: int(m.day, 1, 99999), by: s.role, go: /^[a-z]{2,8}(:[0-9-]{4,12})?$/.test(String(m.go || '')) ? m.go : '' }, s); break;
      // 推播：這支手機的訂閱（on = false 取消）
      case 'pushsub': {
        if (!owner || this.gap(s, 'pushsub', 2000)) return; const P = this.meta.push || { 0: [], 1: [] }, mine = (P[s.role] || []).filter(x => x.endpoint !== m.sub?.endpoint);
        if (m.on && okSub(m.sub)) mine.unshift({ endpoint: m.sub.endpoint, keys: { p256dh: m.sub.keys.p256dh, auth: m.sub.keys.auth } });
        P[s.role] = mine.slice(0, 3); this.meta.push = P; await this.persist('meta'); send(s, { t: 'pushok', on: !!(m.on && okSub(m.sub)) }); break;
      }
      // 聊天：只有兩位島主之間；文字 200 字內或貼圖；對方不在線上就推播
      case 'chat': {
        if (!owner || this.gap(s, 'chat', 350)) return send(s, { t: 'err', why: 'slow' });
        const k = m.k === 's' ? 's' : 't', v = k === 's' ? String(m.v || '') : String(m.v || '').replace(/\s+$/g, '').slice(0, 200);
        if (!v.trim() || (k === 's' && !/^[a-z0-9_]{1,16}$/.test(v))) return;
        const msg = { id: rnd(8), by: s.role, k, v, ts: Date.now(), ch: 'w', cid: String(m.cid || '').slice(0, 12) }; // 聊天室和悄悄話：只有兩位島主看得到
        this.chat.push(msg); if (this.chat.length > 300) this.chat = this.chat.slice(-300); await this.persist('chat');
        for (const x of this.sessions.values()) if (x.ready && (x.role === 0 || x.role === 1)) send(x, { t: 'chat', m: msg });
        if (m.w) for (const x of this.sessions.values()) if (x.ready && x.role === 'g') send(x, { t: 'say', id: s.id, text: '……', mute: 1 }); // 朋友只看到在講悄悄話
        const to = 1 - s.role; if (![...this.sessions.values()].some(x => x.ready && x.role === to)) {
          const name = (this.save.names || [])[s.role] || '另一半';
          await this.push(to, { title: `💬 ${name}`, body: k === 's' ? '傳了一張貼圖' : v.slice(0, 80), tag: 'chat', go: 'chat' });
        }
        break;
      }
      case 'chatread': { // 已讀到哪一則
        if (!owner) return; this.meta.read = this.meta.read || {}; const ts = num(m.ts, 0, 1e14); if (ts <= (this.meta.read[s.role] || 0)) return;
        this.meta.read[s.role] = ts; await this.persist('meta');
        for (const x of this.sessions.values()) if (x.ready && x.role === 1 - s.role) send(x, { t: 'chatread', role: s.role, ts }); break;
      }
      case 'typing': if (!owner || this.gap(s, 'typing', 1500)) return; for (const x of this.sessions.values()) if (x.ready && x.role === 1 - s.role) send(x, { t: 'typing', role: s.role }); break;
      // 想你、留便利貼：另一半在線上就直接告訴他，不在就推播到他手機
      case 'nudge': {
        if (!owner) return; const k = ['note', 'qa', 'letter'].includes(m.k) ? m.k : 'miss'; if (this.gap(s, 'nudge-' + k, k === 'miss' ? 15000 : k === 'qa' ? 600000 : 5000)) return send(s, { t: 'err', why: 'slow' });
        const to = 1 - s.role, name = (this.save.names || [])[s.role] || '另一半', text = String(m.text || '').slice(0, 60);
        const on = [...this.sessions.values()].filter(x => x.ready && x.role === to);
        if (on.length) { on.forEach(x => send(x, { t: 'nudge', k, from: s.role, text })); return send(s, { t: 'nudged', k, live: 1 }); }
        const n = await this.push(to, k === 'miss' ? { title: '💗 我們的小島', body: `${name} 想你了`, tag: 'miss', go: 'chat' } : k === 'qa' ? { title: '💌 今天的問題等你回答', body: `${name} 想看你的答案`, tag: 'qa', go: 'qa' } : k === 'letter' ? { title: `💌 ${name} 寄了一封信給你`, body: '打開小島，到信箱看看', tag: 'letter', go: 'mail' } : { title: '📝 冰箱上多了一張便利貼', body: `${name}：「${text}」`, tag: 'note', go: 'notes' });
        send(s, { t: 'nudged', k, live: 0, pushed: n }); break;
      }
      case 'tod': if (!owner) return; this.clock = { tod: num(m.tod, 0, 23.999), day: int(m.day, 1, 99999), at: Date.now() }; await this.persist('clock'); this.bcast({ t: 'clock', clock: this.clock }, s); break;
      case 'book': { // 訪客留言簿
        if (this.gap(s, 'book', 20000)) return send(s, { t: 'err', why: 'slow' }); const r = checkChat(m.text); if (!r.ok) return send(s, { t: 'err', why: r.why });
        const e = { n: s.name || '朋友', text: r.text, at: Date.now() }; this.book.unshift(e); this.book.length = Math.min(this.book.length, 100); await this.persist('book');
        for (const x of this.sessions.values()) if (x.role !== 'g' || x === s) send(x, { t: 'book', e });
        if (s.role === 'g') await this.addMemo({ icon: '📝', text: `${s.name} 在留言簿寫：「${r.text}」` });
        break;
      }
      case 'kick': { if (!owner) return; const x = [...this.sessions.values()].find(y => y.id === m.id && y.role === 'g'); if (x) { try { x.ws.close(4001, '島主請你先離開了'); } catch (_) {} } break; }
      case 'lock': if (!owner) return; this.meta.locked = !!m.on; await this.persist('meta'); this.ownersSend({ t: 'owner', owner: this.ownerView() }); break;
      case 'newguest': if (!owner) return; this.meta.guest = rnd(6); await this.persist('meta'); this.ownersSend({ t: 'owner', owner: this.ownerView() }); break;
      case 'newpair': {
        if (!owner) return; const paired = !!(this.meta.keys[0] && this.meta.keys[1]);
        const reg = this.env.REGISTRY.get(this.env.REGISTRY.idFromName('registry'));
        const p = await (await reg.fetch('https://x/new', { method: 'POST', body: JSON.stringify({ island: this.meta.island }) })).json();
        this.meta.pair = { code: p.code, exp: p.exp, role: paired ? 1 - s.role : null }; /* 已配對：給另一半重新登入用 */ await this.persist('meta'); this.ownersSend({ t: 'owner', owner: this.ownerView() }); break;
      }
    }
  }
  ownersSend(o) { for (const x of this.sessions.values()) if (x.ready && (x.role === 0 || x.role === 1)) send(x, o); }
  // 推播給某位島主的所有手機；回傳送出幾則
  async push(role, payload) {
    const subs = this.meta.push?.[role] || []; if (!subs.length) return 0;
    if (!this.vapid) this.vapid = await (await this.env.REGISTRY.get(this.env.REGISTRY.idFromName('registry')).fetch('https://x/vapid', { method: 'POST', body: '{}' })).json();
    let n = 0, gone = [];
    for (const sub of subs) { try { const r = await sendPush(sub, payload, this.vapid, this.origin || 'https://our-island.workers.dev'); if (r === 'ok') n++; if (r === 'gone') gone.push(sub.endpoint); } catch (e) {} }
    if (gone.length) { this.meta.push[role] = subs.filter(x => !gone.includes(x.endpoint)); await this.persist('meta'); }
    return n;
  }
  async addMemo(e, except) {
    const d = new Date(Date.now() + 8 * 3600e3); const memo = { d: e.d || `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`, day: e.day || this.now().day, icon: e.icon || '💗', text: e.text, ts: Date.now(), by: e.by ?? null, ...(e.go ? { go: e.go } : {}) }; /* go：在回憶本點下去會到哪裡 */
    this.save.diary = [memo, ...(this.save.diary || [])].slice(0, 300); await this.persist('save');
    for (const x of this.sessions.values()) if (x !== except && x.ready && (x.role === 0 || x.role === 1)) send(x, { t: 'memo', m: memo });
  }
}
