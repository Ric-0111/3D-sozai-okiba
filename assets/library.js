// 鍵・フォルダの一覧・検索・ダウンロード。中身はすべて暗号化してあり、パスワードで開く。ページは data-dir のフォルダを開き、#モデルID で3Dを開く
{
const $ = id => document.getElementById(id), { root, v } = document.body.dataset;
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const mb = n => (n < 1e5 ? Math.round(n / 1e3) + ' KB' : (n / 1e6).toFixed(1) + ' MB'), KEEP = '3d-okiba-key-2', TITLE = '3D素材置き場';
const LOCK = '<svg viewBox="0 0 24 28" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" d="M6 13V8a6 6 0 0 1 12 0v5"/><rect x="2" y="12" width="20" height="15" rx="3" fill="currentColor"/></svg>';
let S, key = null, lock, cur, seen = null, scroll = 0, here = false;
const dirOf = id => S.dirs.find(d => d.id === id), kids = id => S.dirs.filter(d => d.up === id);
const count = L => L.reduce((n, i) => n + (i.pieces ? i.pieces.length : 1), 0);      // まとめ素材は中の数で数える
const inside = id => count(S.items.filter(i => i.dir === id)) + kids(id).reduce((n, d) => n + inside(d.id), 0);
const path = id => { const p = []; for (let d = dirOf(id); d; d = dirOf(d.up)) p.unshift(d); return p; };
const link = d => root + (d ? d.path : '');

// ---------------------------------------------------------------- 読み込みと鍵。どのファイルも AES-GCM(先頭12バイトが IV)
const json = async p => { const r = await fetch(`${root}${p}?v=${v}`); if (!r.ok) throw Error(p); return r.json(); };
const unseal = async (b, k) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, k, b.subarray(12)));
const unzip = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
window.loadFile = async (url, { gz, show, k = key, cache = 'default' } = {}) => {
  url = url.replace(/^@(\d)\//, '../3D-sozai-okiba-$1/');      // @2/ は2つ目の倉庫
  let r; for (let i = 0; ; i++) { r = await fetch(root + url, { cache }).catch(() => null); if (r && r.ok) break; if (i > 2 || (r && r.status < 500)) throw Error(url); await new Promise(f => setTimeout(f, 700 * (i + 1))); }      // 配信側の一時的な失敗は少し待って読み直す
  const all = +r.headers.get('content-length'), c = []; let n = 0;
  if (r.body) { const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; c.push(value); n += value.length; if (show && all) show(Math.min(100, Math.round(n / all * 100))); } } else c.push(await r.arrayBuffer());
  const b = await unseal(new Uint8Array(await new Blob(c).arrayBuffer()), k); return gz ? unzip(b) : b;
};
async function enter(raw) {                                  // 合っていれば一覧が開く
  const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); S = JSON.parse(new TextDecoder().decode(await loadFile(lock.index, { gz: true, k, cache: 'no-cache' }))); key = k; window.siteData = S;
}
async function unlock(word) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(word), 'PBKDF2', false, ['deriveBits']), salt = Uint8Array.from(lock.salt.match(/../g), h => parseInt(h, 16));
  const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: lock.rounds }, base, 256)); await enter(raw);
  try { localStorage.setItem(KEEP, JSON.stringify([...raw])); } catch { /* 保存できない設定なら、ページごとに入力してもらう */ }
}
const wrong = e => e.name === 'OperationError';
function gate() {                                             // サイト全体の入口。1回開けば、このブラウザでは次から出ない
  const f = el('form', 'gate'), k = el('span', 'key'), box = el('div'), side = el('section'), l = el('label', '', 'パスワードを入力してください'), i = el('input'), b = el('button', '', '開く'), p = el('p'), sl = el('label', 'peek'), sc = el('input'); k.innerHTML = LOCK;
  l.htmlFor = i.id = 'pw'; i.type = 'password'; i.autocomplete = 'current-password'; i.autocapitalize = 'none'; i.spellcheck = false; i.required = true; sc.type = 'checkbox'; sc.onchange = () => i.type = sc.checked ? 'text' : 'password'; sl.append(sc, '入力した文字を表示する'); p.setAttribute('role', 'alert'); box.append(i, b); side.append(l, box, sl, p); f.append(k, side);
  f.onsubmit = async e => {
    e.preventDefault(); if (b.disabled) return; b.disabled = true; b.textContent = '確認中'; p.textContent = '';
    try { await unlock(i.value.normalize('NFKC').trim()); start(); } catch (e) { p.textContent = wrong(e) ? 'パスワードが違います。大文字と小文字も確かめてください。' : '読み込めませんでした。通信を確かめて、もう一度押してください。'; b.disabled = false; b.textContent = '開く'; i.select(); }
  };
  $('ttl').textContent = TITLE; $('body').replaceChildren(f); i.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- 画像とダウンロード
const pics = new Map();
const pic = (id, big) => { const k = id + (big ? '+' : ''); if (!pics.has(k)) pics.set(k, loadFile((big ? S.thumbs : S.small)[id]).then(b => URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })), e => { pics.delete(k); throw e; })); return pics.get(k); };
let size = 's'; try { const n = localStorage.getItem('3d-okiba-size'); if ('sml'.includes(n || '-')) size = n; } catch { /* 保存できない設定なら毎回「小」 */ }
const eye = new IntersectionObserver(L => { for (const { target: e, isIntersecting: on } of L) if (on) { eye.unobserve(e); pic(e.dataset.id, e.dataset.big).then(s => e.src = s, () => {}); } }, { rootMargin: '600px' });      // 近づいた画像だけ読む
function img(id, big) { const e = el('img'); e.alt = ''; e.width = 320; e.height = 240; e.dataset.id = id; if (big) e.dataset.big = 1; eye.observe(e); return e; }
// 1点ずつのZIPをつないで、1つのZIPにする(圧縮したまま写す)
const crc = b => { let c = -1; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
function join(Z, note) {
  const out = [], dir = [], seen = new Set(), T = new TextDecoder(); let at = 0, n = 0;
  const add = (body, c) => { new DataView(c.buffer, c.byteOffset).setUint32(42, at, true); out.push(body); dir.push(c); at += body.length; n++; };
  for (const b of Z) {
    const d = new DataView(b.buffer, b.byteOffset, b.length); let e = b.length - 22; while (d.getUint32(e, true) !== 0x06054b50) e--;
    for (let i = d.getUint16(e + 10, true), p = d.getUint32(e + 16, true); i--;) {
      const nl = d.getUint16(p + 28, true), L = 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true), name = T.decode(b.subarray(p + 46, p + 46 + nl)), o = d.getUint32(p + 42, true);
      if (name !== '説明.txt' && !seen.has(name)) { seen.add(name); add(b.subarray(o, o + 30 + d.getUint16(o + 26, true) + d.getUint16(o + 28, true) + d.getUint32(p + 20, true)), b.slice(p, p + L)); } p += L;
    }
  }
  const E = new TextEncoder(), t = E.encode('\ufeff' + note), name = E.encode('説明.txt'), h = new Uint8Array(30 + name.length + t.length), c = new Uint8Array(46 + name.length), H = new DataView(h.buffer), C = new DataView(c.buffer), k = crc(t);
  H.setUint32(0, 0x04034b50, true); C.setUint32(0, 0x02014b50, true); C.setUint16(4, 20, true);
  for (const [v, s] of [[H, 4], [C, 6]]) { v.setUint16(s, 20, true); v.setUint16(s + 2, 0x800, true); v.setUint16(s + 8, 0x5C21, true); v.setUint32(s + 10, k, true); v.setUint32(s + 14, t.length, true); v.setUint32(s + 18, t.length, true); v.setUint16(s + 22, name.length, true); }
  h.set(name, 30); h.set(t, 30 + name.length); c.set(name, 46); add(h, c);
  const end = new Uint8Array(22), V = new DataView(end.buffer), size = dir.reduce((s, x) => s + x.length, 0); V.setUint32(0, 0x06054b50, true); V.setUint16(8, n, true); V.setUint16(10, n, true); V.setUint32(12, size, true); V.setUint32(16, at, true);
  return new Blob([...out, ...dir, end], { type: 'application/zip' });
}
window.zipOf = async (it, show = () => {}) => {              // 1つのファイルならそのまま、まとめ素材なら全部読んでつなぐ
  if (!it.pieces) return new Blob([await loadFile(it.url, { show })], { type: 'application/zip' });
  const Z = [], Q = it.pieces.map((p, i) => [p, i]); let n = 0;
  await Promise.all(Array(6).fill().map(async () => { for (let q; (q = Q.shift());) { Z[q[1]] = await loadFile(q[0].url); show(Math.round(++n / it.pieces.length * 100)); } })); return join(Z, it.note);
};
let noteT; function note(t) { for (const n of [$('note'), $('vnote')]) { n.textContent = t; n.hidden = !t; } clearTimeout(noteT); if (t) noteT = setTimeout(() => note(''), 9000); }
const DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m-5-5 5 5 5-5M4 20h16"/></svg>';
function dl(it, mini) {
  const a = el('a', 'dl'), all = () => a.dataset.all ? 'まとめてダウンロード ' + mb(it.bytes) : 'ダウンロード', say = t => { a.setAttribute('aria-label', it.file + (t === all() ? 'をダウンロード' : ' ' + t)); if (mini && t === 'ダウンロード') a.innerHTML = DOWN; else a.textContent = mini ? t.replace('準備中 ', '').replace('保存する', '保存') : t; }; say(all()); if (mini) a.title = 'ダウンロード ' + mb(it.bytes); a.setAttribute('aria-label', it.file + 'をダウンロード'); a.download = it.file; a.href = '#'; a.onclick = async e => {
    if (a.dataset.ready) { say(all()); note(''); return; } e.preventDefault(); if (a.dataset.busy) return; a.dataset.busy = 1; note('');
    try { const b = await zipOf(it, p => say(`準備中 ${p}%`)); a.href = URL.createObjectURL(b); a.dataset.ready = 1; if (navigator.userActivation && !navigator.userActivation.isActive) { say('保存する'); note('準備ができました。「保存する」を押してください。'); } else { say(all()); a.click(); } }
    catch { note('ZIPを読み込めませんでした。通信を確かめて、もう一度押してください。'); say(all()); }
    delete a.dataset.busy;
  }; return a;
}

// ---------------------------------------------------------------- 一覧
const inAll = (id, up) => { for (let d = dirOf(id); d; d = dirOf(d.up)) if (d.id === up) return true; return false; };
function card(it, where) {
  const c = el('article', 'card'), big = size === 'l', P = path(it.dir).map(d => d.name).join(' / '), n = el('h3', '', it.name), box = el('div', 'box' + (it.views.length > 1 ? ' two' : ''));
  for (const v of it.views) { const p = el('button', 'pic'); p.setAttribute('aria-label', (v.label ? it.name.replace(/A?BとC$/, '') + v.label : it.name) + 'を3Dで見る'); p.title = it.name + (it.text ? '\n' + it.text : ''); p.onclick = () => go(v.id); p.append(img(v.id, big)); box.append(p); }
  if (it.pieces) { const m = el('a', 'more', it.pieces.length + '点'); m.href = link(dirOf(it.dir)) + '#set-' + it.views[0].id; m.title = '1点ずつ見る'; m.setAttribute('aria-label', `${it.name}を1点ずつ見る`); m.onclick = () => { if (it.dir === cur) $('q').value = ''; }; box.append(m); }
  box.append(dl(it, true)); c.append(box, n); if (where) c.append(el('p', '', P)); if (big) c.append(el('p', '', it.text), el('p', '', `${it.kinds.join('・').toUpperCase()}、${mb(it.bytes)}、${it.date}版`)); return c;
}
function one(p, it, where) {                                   // 1点ずつの素材
  const c = el('article', 'card'), b = el('button', 'pic'), box = el('div', 'box'); b.setAttribute('aria-label', p.name + 'を3Dで見る'); b.title = p.name; b.onclick = () => go(p.id); b.append(img(p.id)); box.append(b, dl(p, true)); c.append(box, el('h3', '', p.name));
  if (where) c.append(el('p', '', path(it.dir).map(d => d.name).join(' / ') + ' / ' + it.name)); if (size === 'l') c.append(el('p', '', 'OBJ、' + mb(p.bytes))); return c;
}
function sets(L) {                                            // フォルダの中。まとめ素材は見出しを付けて1点ずつ、ほかはそのまま並べる
  const R = []; let g = null;
  for (const i of L) {
    if (!i.pieces) { if (!g) R.push(g = el('div', 'grid')); g.append(card(i)); continue; }
    g = null; const h = el('div', 'set'), d = dl(i), a = el('button', 'all', '並べて3Dで見る'), G = el('div', 'grid'); h.id = 'set-' + i.views[0].id; d.className = 'dlall'; d.dataset.all = 1; d.textContent = 'まとめてダウンロード ' + mb(i.bytes); a.onclick = () => go(i.views[0].id);
    h.append(el('h3', '', i.name), el('small', '', i.pieces.length + '点'), a, d); G.append(...i.pieces.map(p => one(p, i))); R.push(h, G);
  } return R;
}
const grid = (L, where) => { const g = el('div', 'grid'); g.append(...L.map(i => card(i, where))); return g; };
function folder(d) {
  const a = el('a', 'dir'), r = el('div'); a.href = link(d); r.append(el('b', '', d.name), el('span', '', inside(d.id) + '点')); a.append(img(d.pic), r); return a;
}
function tree() {                                             // 開いている親フォルダの中だけ広げる
  const on = path(cur)[0], row = d => { const a = el('a', d && d.up !== 'top' ? 'in' : ''); a.href = link(d); if ((d ? d.id : 'top') === cur) a.setAttribute('aria-current', 'page'); a.append(el('i', 'ic'), d ? d.name : 'すべて'); a.append(el('span', '', d ? inside(d.id) : count(S.items))); return a; };
  $('tree').replaceChildren(row(null), ...S.dirs.filter(d => d.up === 'top' || (on && inAll(d.id, on.id))).map(row));
}
function shelf(d) {                                           // 見出しと素材。中にフォルダがあれば続けて並べる
  const B = $('body'), L = S.items.filter(i => i.dir === d.id), G = [...new Set(L.map(i => i.group))];
  if (d.id !== cur && L.length) { const h = el('h2'), a = el('a', '', d.name); a.href = link(d); h.append(a, el('small', '', (d.up !== cur && d.up !== 'top' ? dirOf(d.up).name + '、' : '') + count(L) + '点')); const s = el('section'); s.style.setProperty('--n', L.length); s.append(h, grid(L)); (B.lastChild && B.lastChild.className === 'flow' ? B.lastChild : B.appendChild(el('div', 'flow'))).append(s); }
  else for (const g of G) { if (g) B.append(el('h2', '', g)); B.append(...sets(L.filter(i => i.group === g))); }
  for (const k of kids(d.id)) shelf(k);
}
function list() {
  const q = $('q').value.trim().toLowerCase(), B = $('body'), d = dirOf(cur); B.replaceChildren(); $('crumb').replaceChildren(); note(''); B.dataset.size = size; for (const b of $('size').children) b.setAttribute('aria-pressed', b.dataset.n === size);
  if (q) {
    const W = q.split(/\s+/), L = S.items.filter(i => { const t = (i.name + ' ' + (i.pieces ? '' : i.text) + ' ' + i.file + ' ' + i.group + ' ' + path(i.dir).map(x => x.name).join(' ')).toLowerCase(); return W.every(w => t.includes(w)); }), O = S.items.flatMap(i => (i.pieces || []).filter(p => { const n = p.name.toLowerCase(), t = (i.name + ' ' + i.group + ' ' + path(i.dir).map(x => x.name).join(' ')).toLowerCase(); return W.some(w => n.includes(w)) && W.every(w => n.includes(w) || t.includes(w)); }).map(p => one(p, i, true))); $('ttl').textContent = `「${$('q').value.trim()}」 ${L.length + O.length}個`;
    if (L.length && O.length) B.append(el('h2', '', 'まとまり・場面')); if (L.length) B.append(grid(L, true)); if (O.length) { const g = el('div', 'grid'); g.append(...O); if (L.length) B.append(el('h2', '', '1点ずつ')); B.append(g); }
    if (!L.length && !O.length) B.append(el('p', '', '見つかりませんでした。短い言葉でも探してみてください。')); return;
  }
  $('ttl').textContent = d ? d.name : 'すべて';
  if (d) for (const [i, p] of [null, ...path(cur).slice(0, -1)].entries()) { const a = el('a', '', p ? p.name : 'すべて'); a.href = link(p); $('crumb').append(i ? ' / ' : '', a); }
  const K = kids(cur); if (K.length) { const g = el('div', 'dirs'); g.append(...K.map(folder)); B.append(g); }
  if (d) shelf(d); else for (const k of K) { const h = el('h2'), a = el('a', '', k.name), L = S.items.filter(i => inAll(i.dir, k.id)); a.href = link(k); h.append(a, el('small', '', count(L) + '点')); B.append(h, grid(L)); }
}
$('size').onclick = e => { const n = e.target.dataset.n; if (!n) return; size = n; try { localStorage.setItem('3d-okiba-size', n); } catch { /* なし */ } list(); };

// ---------------------------------------------------------------- 3Dの開け閉め
let redo = false;
window.onPick = i => { const it = S.items.find(x => x.views.some(v => v.id === seen.split('~')[0])), p = it && it.pieces && it.pieces.find(p => p.at.includes(i)), id = p ? p.id : it.views[0].id; if (id === seen) return; history.replaceState(null, '', '#' + id); redo = true; route(); $('pick').focus({ preventScroll: true }); };      // 3D表示の中で選び直したら、名前とダウンロードも合わせる
function go(id) { here = true; location.hash = id; }
function route() {
  if (!key) return;
  const h = decodeURIComponent(location.hash.slice(1)), [base] = h.split('~'), it = S.items.find(i => i.views.some(v => v.id === base)), pc = it && (it.pieces || []).find(p => p.id === h);
  if (it) {
    if (seen === h) return; if (!seen) scroll = scrollY; seen = h; const w = it.views.find(v => v.id === base); $('vname').textContent = pc ? pc.name : w.label ? it.name.replace(/A?BとC$/, '') + w.label : it.name;
    const a = dl(pc || it); a.id = 'vdl'; a.className = ''; $('vdl').replaceWith(a); $('vw').hidden = false; $('lib').inert = true; document.body.style.overflow = 'hidden'; note(''); if (!redo) window.openViewer(base, pc ? pc.at : []); redo = false; $('back').focus({ preventScroll: true }); return;
  }
  if (h.startsWith('set-') && !seen) { const t = $(h); if (t) t.scrollIntoView(); }
  if (seen) { seen = null; here = false; $('vw').hidden = true; $('lib').inert = false; document.body.style.overflow = ''; window.closeViewer(); scrollTo(0, scroll); }
}
$('back').onclick = () => { if (here) history.back(); else { history.replaceState(null, '', location.pathname); route(); } };
$('q').oninput = () => list(); addEventListener('hashchange', route); addEventListener('keydown', e => { if (e.key === 'Escape' && seen) $('back').click(); });

function start() {
  const d = S.dirs.find(d => d.path === document.body.dataset.dir); cur = d ? d.id : 'top'; document.title = (d ? d.name + ' | ' : '') + TITLE; document.body.classList.remove('shut'); tree(); list(); route();
}
const ready = new Promise(r => addEventListener('DOMContentLoaded', r));
(async () => {
  try {
    lock = await json('data/lock.json'); let k = null; try { k = JSON.parse(localStorage.getItem(KEEP)); } catch { /* なし */ }
    if (k) try { await enter(new Uint8Array(k)); } catch (e) { if (!wrong(e)) throw e; try { localStorage.removeItem(KEEP); } catch { /* なし */ } }
    await ready; if (key) start(); else gate();
  } catch (e) { console.error(e); await ready; $('ttl').textContent = '読み込めませんでした'; $('body').textContent = '通信を確かめて、ページを開き直してください。'; }
})();
}
