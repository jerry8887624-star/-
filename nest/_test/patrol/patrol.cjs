/* 自動巡島機器人：像玩家一樣走遍整座小島，每個活動都進去玩一次，最後列出問題清單（先列清單、不自動修）。
   用法（在 nest/ 底下）：
     node _test/patrol/patrol.cjs                    全島巡一圈（白天、單人、用走的）
     node _test/patrol/patrol.cjs --tod=21           晚上
     node _test/patrol/patrol.cjs --only=fishing,lemon   只巡這幾個地點
     node _test/patrol/patrol.cjs --fast             不用走的、直接傳送過去（快很多，只測活動本身）
     node _test/patrol/patrol.cjs --duo              兩支手機一起玩（需要本機 wrangler，會自己開）
     node _test/patrol/patrol.cjs --seed=1234        指定亂數種子（同一個種子每次的情況都一樣，回報 bug 時附上）
   結果：_test/patrol/out/<時間>/report.html（問題清單＋每個地點的截圖）、report.json
   規則：每一項檢查都是「證據」，不是「它說好了」——畫面有在動（frame 數增加）、沒有錯誤訊息、人真的走到了、離開後真的可以自由走動。 */
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), http = require('http');

const ARG = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const SEED = +(ARG.seed || Math.floor(Math.random() * 1e6)), TOD = +(ARG.tod || 11), FAST = !!ARG.fast, DUO = !!ARG.duo;
const ONLY = ARG.only ? String(ARG.only).split(',') : null;
const ROOT = path.resolve(__dirname, '../../..'), NEST = path.resolve(__dirname, '../..');
const OUT = path.join(__dirname, 'out', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + (DUO ? '-duo' : '') + `-t${TOD}`);
fs.mkdirSync(OUT, { recursive: true });
const W = ms => new Promise(r => setTimeout(r, ms)), log = (...a) => console.log(...a);

/* 不測的地點：換場景的門、會改到存檔裡重要東西的（送出、購買）只截圖不按 */
const SKIP = ['door', 'exit'];
const QUIET = ['ball']; /* 反應是畫面上的動作、不跳提示（踢球：球會飛出去） */
const NO_PRESS = ['wardrobe', 'mailbox', 'fridge', 'santa', 'tree', 'gh', 'puzzle'];
const ONE_USE = ['bike', 'desk', 'guitarIn']; const ONE_ACT = { guitarIn: 'guitar' }; /* 只能一個人用：雙人模式時第 2 位要讓出來（跳「正在用」提示、不進活動） */
const LONG_EXIT = ['dive', 'snorkel', 'kayak', 'sup', 'raft', 'swim', 'horse', 'cups', 'wheel', 'carousel']; /* 水上、騎馬、遊樂設施：離開要先回到岸上／下馬／到站，給比較久 */
const FAR_M = 60; /* 路線超過這麼多公尺才算太遠（用路線長度判斷，不用秒數：測試用的瀏覽器畫面張數很低，走路會比真的手機慢很多） */

/* ---------- 本機伺服器：沒開就自己開 ---------- */
const up = url => new Promise(r => { const q = http.get(url, s => { s.resume(); r(s.statusCode < 500); }); q.on('error', () => r(false)); q.setTimeout(2000, () => { q.destroy(); r(false); }); });
const kids = [];
async function ensure(url, cmd, args, cwd) {
  if (await up(url)) return;
  log('啟動', cmd, args.join(' ')); const k = spawn(cmd, args, { cwd, stdio: 'ignore', detached: false }); kids.push(k);
  for (let i = 0; i < 90; i++) { await W(1000); if (await up(url)) return; } throw new Error('伺服器沒有起來：' + url);
}
process.on('exit', () => kids.forEach(k => { try { k.kill(); } catch {} }));

/* ---------- 每支手機一開始就裝上：固定亂數、計算畫面張數、收集錯誤與提示 ---------- */
function initScript(seed) {
  let a = seed >>> 0; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  window.__pt = { frames: 0, errs: [], toasts: [] };
  const tick = () => { window.__pt.frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  addEventListener('error', e => window.__pt.errs.push(String(e.message || e)));
  addEventListener('unhandledrejection', e => window.__pt.errs.push('promise: ' + String(e.reason?.message || e.reason)));
  addEventListener('DOMContentLoaded', () => { const t = document.querySelector('#toast'); if (t) new MutationObserver(() => { const s = t.textContent.trim(), now = performance.now(); if (s && !(window.__pt.lastT === s && now - window.__pt.lastAt < 400)) window.__pt.toasts.push(s); window.__pt.lastT = s; window.__pt.lastAt = now; }) /* 同一句話連續出現兩次也要記（例如連關兩盞燈），只濾掉同一次更新觸發的重複 */.observe(t, { childList: true, characterData: true, subtree: true }); });
}
const SAVE = { started: true, tut: 9, names: ['巡島A', '巡島B'], rt: 1, born: 300, playDays: 40, love: 4000, coins: 3000, qaSeen: 'x', surpriseSeen: 'x', freeTip: 1, low: true, pantry: { 雞蛋: 4, 牛奶: 2, 草莓: 4, 番茄: 2, 小丑魚: 2, 檸檬: 1 } };

async function newPhone(b, url, save) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage();
  p.on('pageerror', e => p.__errs.push(e.message)); p.__errs = [];
  p.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) p.__errs.push('console: ' + m.text().slice(0, 200)); });
  await p.addInitScript(initScript, SEED);
  if (save) await p.addInitScript(s => { if (!localStorage.getItem('nest.save')) localStorage.setItem('nest.save', JSON.stringify(s)); localStorage.setItem('nest.ver', '"9.9.9"'); }, save);
  await p.goto(url); await p.waitForFunction(() => !document.querySelector('#start-btn')?.disabled, null, { timeout: 240000 });
  return p;
}
const closeDlg = p => p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));

/* 這支手機現在的狀況（一次問完） */
const probe = p => p.evaluate(() => {
  const N = window.__nest, m = N.me(), q = N.you(), A = N.act();
  return { frames: window.__pt.frames, x: m.x, z: m.z, pose: m.av.pose, walkIn: !!m.walkIn, path: !!m.path, act: A?.id || null, canStand: N.scn() === 'out' || N.scn() === 'in' ? N.canStand(m.x, m.z) : true, scene: N.scn(),
    you: q && !q.ghost ? { x: q.x, z: q.z, pose: q.av.pose } : null, dlg: !!document.querySelector('dialog[open]'), dlgTitle: document.querySelector('dialog[open] h2, dialog[open] .dlg-title')?.textContent?.trim() || '',
    btns: [...document.querySelectorAll('#ap-btns button')].map(b => ({ t: b.textContent.trim(), dis: b.disabled })), msg: document.querySelector('#ap-msg')?.textContent || '' };
});

/* ---------- 一個地點：走過去 → 活動開始 → 每個按鈕按一次 → 離開 → 確認可以自由走動 ---------- */
async function visit(P, s, rep) {
  const r = { id: s.id, name: s.name, icon: s.icon, issues: [], shots: [], how: '', walkSec: 0 };
  const issue = (sev, what, ev) => r.issues.push({ sev, what, ev });
  const errs0 = P.map(p => p.__errs.length), t0 = Date.now();
  const shot = async (p, tag) => { const f = `${s.id}-${tag}.png`; await p.screenshot({ path: path.join(OUT, f) }); r.shots.push(f); };
  const A = P[0];
  await Promise.all(P.map(p => closeDlg(p)));
  /* 走過去：真的用點地點標籤的方式（跟玩家一樣用尋路走），不同場景、或 --fast 才用傳送 */
  const plan = await A.evaluate(({ id, fast }) => { const N = window.__nest, s = N.SP.find(x => x.id === id); if (!s) return 'gone'; if (s.hide?.()) return 'hidden';
    if (fast || s.sc !== N.scn()) { N.teleportTo(s); return 'teleport'; }
    const p = s.pos?.() || s, m = N.me(), P = N.findPath(m.x, m.z, p.x, p.z); if (!P) return 'nopath';
    let L = 0, x = m.x, z = m.z; for (const [a, b] of P) { L += Math.hypot(a - x, b - z); x = a; z = b; } window.__pt.pathM = Math.round(L); window.__pt.t0 = window.__pt.toasts.length; s.el.click(); return 'walk'; }, { id: s.id, fast: FAST });
  r.how = plan; if (plan === 'walk') { r.pathM = await A.evaluate(() => window.__pt.pathM); await W(600); r.goNow = await A.evaluate(() => !document.querySelector('#go-now')?.hidden); }
  if (plan === 'gone' || plan === 'hidden') { r.skip = plan === 'hidden' ? '現在沒有顯示（條件不符）' : '找不到'; return r; }
  if (plan === 'nopath') { issue('high', '走不到這個地點（尋路找不到路）', await probe(A)); await shot(A, 'nopath'); await A.evaluate(id => window.__nest.teleportTo(window.__nest.SP.find(x => x.id === id)), s.id); }
  if (DUO) await Promise.all(P.slice(1).map(p => p.evaluate(id => { const N = window.__nest, s = N.SP.find(x => x.id === id); if (s && !s.hide?.()) N.teleportTo(s); }, s.id)));
  /* 等活動開始；走路途中每 4 秒檢查有沒有卡住 */
  let last = await probe(A), still = 0, started = false, idle = 0;
  for (let i = 0; i < 300; i++) {
    await W(1000); const n = await probe(A);
    if (n.act || n.dlg) { started = true; break; }
    /* 到了、沒有開活動也沒有對話框：一按就完成的小動作（開燈、澆花、沖腳…），要有提示訊息才算有反應 */
    if (!n.path && !n.walkIn && i > 1 && (++idle) >= 3) { const sp = await A.evaluate(id => { const N = window.__nest, s = N.SP.find(x => x.id === id), p = s.pos?.() || s, m = N.me(); return { d: Math.hypot(m.x - p.x, m.z - p.z), r: s.r || 2.2, toasts: window.__pt.toasts.slice(window.__pt.t0 || 0) }; }, s.id);
      if (sp.d < sp.r + 1.5) { r.kind = 'instant'; r.walkSec = Math.round((Date.now() - t0) / 1000); if (!sp.toasts.length && !QUIET.includes(s.id)) issue('mid', '走到了，但按下去沒有任何反應（沒有活動、對話框或提示）', n); else r.note = sp.toasts.slice(-1)[0]; await shot(A, 'instant'); await finish(); return r; }
      if (plan === 'walk') { issue('high', `停在離地點 ${sp.d.toFixed(1)} 公尺的地方，沒有走到`, n); await shot(A, 'short'); break; } }
    if (n.path) idle = 0;
    if (plan === 'walk' && n.path) { const d = Math.hypot(n.x - last.x, n.z - last.z); still = d < 0.15 ? still + 1 : 0; if (still >= 5) { issue('high', '走到一半卡住（5 秒沒有前進）', n); await shot(A, 'stuck'); break; } }
    if (plan === 'walk' && !n.path && !n.act && i > 2) { const t = await A.evaluate(() => window.__pt.toasts.slice(-1)[0] || ''); if (/走不過去/.test(t)) { issue('high', '顯示「走不過去」', { ...n, toast: t }); break; } }
    last = n;
  }
  r.walkSec = Math.round((Date.now() - t0) / 1000);
  if (!started) { issue('high', '等了很久活動都沒有開始', await probe(A)); await shot(A, 'nostart'); await A.evaluate(() => { const N = window.__nest; if (N.act()) document.querySelector('#ap-close')?.click(); }); return r; }
  if (plan === 'walk' && r.pathM > FAR_M && !r.goNow) issue('mid', `從上一個地點走過來要 ${r.pathM} 公尺，卻沒有出現「⚡ 直接過去」按鈕`, null); /* 遠的路有「直接過去」可以按就不算問題 */
  /* 對話框型的地點（信箱、菜園…）：截圖、關掉 */
  const first = await probe(A);
  if (first.dlg && !first.act) { await shot(A, 'dialog'); await closeDlg(A); r.kind = 'dialog'; await finish(); return r; }
  /* 等走進位置（walkIn）結束 */
  /* 有在動就繼續等（雙人模式兩支手機同時用軟體繪圖，一秒可能只有一張畫面，走進位置會很慢）；5 秒完全沒移動、或等超過 2 分鐘才算沒站定 */
  { let last = null, still = 0; for (let t = 0; ; t += 0.7) { const ns = await Promise.all(P.map(probe)); if (ns.every(n => !n.walkIn)) break;
    const pos = ns.map(n => n.x.toFixed(2) + ',' + n.z.toFixed(2)).join('|'); still = pos === last ? still + 0.7 : 0; last = pos;
    if (still > 5 || t > 120) { issue('mid', still > 5 ? '走進活動位置時卡住（5 秒沒移動）' : '走進活動位置超過 2 分鐘還沒站定', ns[0]); break; } await W(700); } }
  await W(1200);
  /* 畫面張數：3 秒完全沒有新畫面才是當掉；很少（每秒不到 3 張）是測試環境太慢，記下來但不算遊戲的問題 */
  const f1 = (await probe(A)).frames; await W(3000); const f2 = (await probe(A)).frames;
  if (f2 === f1) issue('high', '畫面沒有在動（3 秒內沒有新的畫面）', { f1, f2 }); else if (f2 - f1 < 9) r.slow = Math.round((f2 - f1) / 3);
  const ns = await Promise.all(P.map(probe));
  ns.forEach((n, k) => { if (DUO && k === 1 && ONE_USE.includes(s.id)) { if (n.act === (ONE_ACT[s.id] || s.id)) issue('high', '只能一個人用的東西，兩個人同時在用', n); return; } if (!n.act) issue('high', `${DUO ? `手機${'AB'[k]}：` : ''}活動沒有開始`, n); });
  /* 兩個人疊在一起（雙人位置用陣列順序分配的老問題） */
  ns.forEach((n, k) => { if (n.you && Math.hypot(n.x - n.you.x, n.z - n.you.z) < 0.3) issue('high', `${DUO ? `手機${'AB'[k]}：` : ''}兩個人疊在同一個位置`, { me: [n.x, n.z], you: n.you }); });
  /* 兩支手機看到的位置要一樣：A 的自己 ＝ B 看到的另一半 */
  if (DUO && ns[0].act && ns[1].act) { await W(1500); const [a, b2] = await Promise.all(P.map(probe)); if (b2.you && Math.hypot(a.x - b2.you.x, a.z - b2.you.z) > 0.6) issue('high', '兩支手機看到的位置不一樣', { A自己: [a.x, a.z], B看到A: [b2.you.x, b2.you.z] }); }
  await shot(A, 'in'); if (DUO) await shot(P[1], 'in-B');
  /* 每個按鈕按一次（會花錢、送出去的地點只截圖不按） */
  if (!NO_PRESS.includes(s.id)) {
    const labels = ns[0].btns.filter(b => !b.dis).map(b => b.t).slice(0, 5);
    for (const t of labels) {
      const ok = await A.evaluate(t => { const b = [...document.querySelectorAll('#ap-btns button')].find(x => x.textContent.trim() === t && !x.disabled); if (!b) return false; b.click(); return true; }, t);
      if (!ok) continue; await W(1800);
      const n = await probe(A); if (n.dlg) { await shot(A, 'btn-dlg'); await closeDlg(A); }
      if (!n.act && !n.dlg) break; /* 這個按鈕結束了活動（例如吃完、玩完） */
    }
    await shot(A, 'after');
  }
  await finish(); return r;

  /* 離開：按「離開」→ 活動要結束 → 人要站在可以站的地方 → 走得動 */
  async function finish() {
    await Promise.all(P.map(p => closeDlg(p)));
    await Promise.all(P.map(p => p.evaluate(() => { if (window.__nest.act()) document.querySelector('#ap-close')?.click(); })));
    const lim = LONG_EXIT.includes(s.id) ? 45 : 12; let ended = false;
    for (let i = 0; i < lim; i++) { await W(1000); const n = await probe(A); if (!n.act) { ended = true; break; } }
    if (!ended) { issue('high', `按「離開」${lim} 秒後活動還沒結束`, await probe(A)); await shot(A, 'noexit'); await A.evaluate(() => window.__nest.act() && document.querySelector('#ap-close')?.click()); await W(3000); }
    await W(1500); const n = await probe(A);
    if (!n.canStand) issue('high', '離開後站在不能站的地方（卡在東西裡）', n);
    if (n.pose !== 'stand') issue('mid', `離開後姿勢是「${n.pose}」不是站著`, n);
    /* 走得動：往四個方向試走 1 公尺 */
    const moved = await A.evaluate(async () => { const N = window.__nest, m = N.me(), x0 = m.x, z0 = m.z;
      for (const [dx, dz] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) { if (!N.canStand(x0 + dx, z0 + dz)) continue; m.path = { x: x0 + dx, z: z0 + dz, pts: [[x0 + dx, z0 + dz]], i: 0 }; await new Promise(r => setTimeout(r, 1800)); if (Math.hypot(m.x - x0, m.z - z0) > 0.3) return true; }
      return false; });
    if (!moved) issue('high', '離開後走不動（四個方向都試過）', n);
    P.forEach((p, k) => { const e = p.__errs.slice(errs0[k]); if (e.length) issue('high', `${DUO ? `手機${'AB'[k]}：` : ''}出現程式錯誤`, e.slice(0, 5)); });
  }
}

/* ---------- 主程式 ---------- */
(async () => {
  await ensure('http://127.0.0.1:8765/nest/index.html', 'python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1'], ROOT);
  if (DUO) await ensure('http://127.0.0.1:8787/', 'npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8787'], path.join(NEST, 'worker'));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let P;
  if (!DUO) { const p = await newPhone(b, `http://127.0.0.1:8765/nest/index.html?tod=${TOD}`, SAVE); await p.evaluate(() => document.querySelector('#start-btn').click()); await W(4000); await closeDlg(p); P = [p]; }
  else {
    const base = `http://127.0.0.1:8787/?tod=${TOD}`;
    const A = await newPhone(b, base, null); await A.fill('#name0', '巡島A'); await A.click('#start-btn'); await W(1500); await A.click('#coach-skip').catch(() => {});
    await A.click('#btn-net'); await W(600); await A.click('#net-create'); await A.waitForFunction(() => window.__nest.MP.owner?.pair, null, { timeout: 30000 });
    const code = await A.evaluate(() => window.__nest.MP.owner.pair); await closeDlg(A);
    const B = await newPhone(b, base + '&pair=' + code, null);
    /* B 加入：填名字、按「加入小島」，再確認 A 真的看到另一半上線；沒成功就重試，三次都不行就停下來（不要拿一個人的結果冒充雙人巡島） */
    let joined = false;
    for (let t = 0; t < 3 && !joined; t++) {
      await B.evaluate(() => { const i = document.querySelector('#name0'); if (i) { i.value = '巡島B'; i.dispatchEvent(new Event('input', { bubbles: true })); } const s = document.querySelector('#start-btn'); if (s && s.offsetParent) s.click(); });
      joined = await A.waitForFunction(() => { const q = window.__nest.you(); return !!(q && !q.ghost); }, null, { timeout: 45000 }).then(() => true, () => false);
      if (!joined) log(`B 還沒加入，第 ${t + 1} 次重試`);
    }
    if (!joined) { await B.screenshot({ path: path.join(OUT, 'join-fail-B.png') }).catch(() => {}); throw new Error('B 沒有加入小島（A 看不到另一半），雙人巡島停止'); }
    await W(3000); await B.click('#coach-skip').catch(() => {}); await Promise.all([closeDlg(A), closeDlg(B)]);
    await A.evaluate(s => { const N = window.__nest; Object.assign(N.st, { coins: s.coins, pantry: s.pantry }); }, SAVE);
    P = [A, B];
  }
  const all = await P[0].evaluate(() => window.__nest.SP.map(s => ({ id: s.id, name: s.name, icon: s.icon, sc: s.sc })));
  /* 先巡室外再巡室內（少換幾次場景）；同一區的地點按距離串起來，像玩家一樣一站一站走 */
  const list = all.filter(s => !SKIP.includes(s.id) && (!ONLY || ONLY.includes(s.id))).sort((a, b) => (a.sc === 'in') - (b.sc === 'in'));
  log(`巡島開始：${list.length} 個地點，種子 ${SEED}，時間 ${TOD} 點，${DUO ? '兩支手機' : '一支手機'}，${FAST ? '傳送' : '用走的'}`);
  const rep = [];
  for (const s of list) {
    let r; try { r = await visit(P, s, rep); } catch (e) { r = { id: s.id, name: s.name, icon: s.icon, issues: [{ sev: 'high', what: '巡島程式自己出錯（這個地點沒巡完）', ev: String(e.message).slice(0, 300) }], shots: [] }; await Promise.all(P.map(p => p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); if (window.__nest.act()) document.querySelector('#ap-close')?.click(); }).catch(() => {}))); await W(3000); }
    rep.push(r); log(`${r.icon} ${r.name}：${r.skip ? '略過（' + r.skip + '）' : r.issues.length ? r.issues.map(i => i.what).join('；') : 'OK'}${r.walkSec ? `（${r.how} ${r.walkSec}s）` : ''}`);
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ seed: SEED, tod: TOD, duo: DUO, fast: FAST, spots: rep }, null, 1));
  }
  writeHtml(rep); await b.close();
  const n = rep.reduce((t, r) => t + r.issues.length, 0); log(`\n巡完了：${rep.length} 個地點，${n} 個問題。報告：${path.join(OUT, 'report.html')}`); { const sl = rep.filter(r => r.slow != null); if (sl.length) log(`（測試環境畫面很慢的地點 ${sl.length} 個，每秒約 ${Math.min(...sl.map(r => r.slow))}～${Math.max(...sl.map(r => r.slow))} 張：走位、動畫相關的結果可能不準，要在真的手機上確認）`); } process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

function writeHtml(rep) {
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const bad = rep.filter(r => r.issues.length), sev = { high: '🔴 嚴重', mid: '🟠 注意' };
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>巡島報告</title>
<style>body{font-family:system-ui,'PingFang TC',sans-serif;margin:0 auto;max-width:1100px;padding:16px;background:#fff8f2;color:#4a3440}h1{margin:.2em 0}.meta{color:#8a7480}
.issue{background:#fff;border-radius:12px;padding:10px 14px;margin:8px 0;box-shadow:0 2px 8px rgba(120,40,70,.08)}.issue b{display:block}pre{white-space:pre-wrap;font-size:11px;color:#8a7480;margin:4px 0 0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}.card{background:#fff;border-radius:12px;padding:8px;font-size:13px}.card img{width:100%;border-radius:8px}.ok{color:#3a9a5a}.ng{color:#d0405a}</style>
<h1>🏝️ 巡島報告</h1><p class="meta">種子 ${SEED} · ${TOD} 點 · ${DUO ? '兩支手機' : '一支手機'} · ${FAST ? '傳送' : '用走的'} · ${rep.length} 個地點 · ${bad.length} 個地點有問題</p>
<h2>問題清單（先看清單，再決定要修哪些）</h2>${bad.length ? bad.map(r => r.issues.map(i => `<div class="issue"><b>${sev[i.sev] || i.sev}　${r.icon} ${esc(r.name)}：${esc(i.what)}</b>${i.ev ? `<pre>${esc(JSON.stringify(i.ev))}</pre>` : ''}${r.shots.filter(f => /stuck|nostart|noexit|nopath/.test(f)).map(f => `<img src="${f}" width="200">`).join('')}</div>`).join('')).join('') : '<p class="ok">沒有發現問題 🎉</p>'}
<h2>每個地點</h2><div class="grid">${rep.map(r => `<div class="card"><b>${r.icon} ${esc(r.name)}</b> <span class="${r.issues.length ? 'ng' : 'ok'}">${r.skip ? '略過' : r.issues.length ? r.issues.length + ' 個問題' : 'OK'}</span><br><small>${esc(r.how || '')} ${r.walkSec ? r.walkSec + 's' : ''}</small>${r.shots.filter(f => /-in\.png|dialog/.test(f)).slice(0, 1).map(f => `<img src="${f}" loading="lazy">`).join('')}</div>`).join('')}</div>`;
  fs.writeFileSync(path.join(OUT, 'report.html'), html);
}
