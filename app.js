// =====================================================================
// 現場教育ナビ（Q&A共有版）画面ロジック
// わからないことを質問 → 回答者が答える → 全員が読んで「理解しました」
// =====================================================================
const CFG = window.GENBA_CONFIG || {};
const API = CFG.supabaseUrl && CFG.supabaseAnonKey ? window.SupabaseBackend : window.DemoBackend;
const ROLE = { worker: '作業者', answerer: '回答者', admin: '管理者' };
const STAFF = ['answerer', 'admin'];
const ST = { open: ['未回答', 'ng'], answered: ['回答済み', 'ok'], referred: ['範囲外・確認先を案内', 'gray'], withdrawn: ['取り消し済み', 'gray'] };

let ME = null;
const S = {};
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const fd = (s) => { const d = new Date(s); return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`; };
const fdt = (s) => { const d = new Date(s); return `${fd(s)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const isStaff = () => STAFF.includes(ME?.role);
const isAdmin = () => ME?.role === 'admin';
const cName = (id) => S.cats?.find((c) => c.id === id)?.name || '—';
// 作業者は他の人の名前を見られない（DBの権限）。見えない人は回答者・管理者なので「回答者」と表示
const uName = (id) => S.users?.find((u) => u.id === id)?.name || (id === ME?.id ? ME.name : '回答者');
const badge = (t, c = 'gray') => `<span class="badge ${c}">${h(t)}</span>`;
const view = () => $('#view');
const EMERGENCY = '<div class="notice emergency" role="alert"><b>⚠ 緊急の異常はアプリに投稿しないでください</b><br>設備をただちに止めて、上長へ報告してください。このアプリは急ぎでない「わからないこと」の共有用です。</div>';

// ---------- 共通UI ----------
function toast(text, type = 'ok') {
  $$('.toast').forEach((t) => t.remove());
  const t = document.createElement('div'); t.className = `toast ${type}`; t.setAttribute('role', 'status');
  t.textContent = (type === 'ok' ? '✓ ' : '⚠ ') + text; document.body.appendChild(t);
  setTimeout(() => t.remove(), type === 'ok' ? 2500 : 4500);
}
function askText(title, label, ok = '送信', placeholder = '') {
  return new Promise((resolve) => {
    const m = document.createElement('div'); m.className = 'modal-bg';
    m.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${h(title)}</h3><label class="lbl">${h(label)}<textarea rows="4" placeholder="${h(placeholder)}"></textarea></label><div class="row2"><button class="btn" data-v="0">キャンセル</button><button class="btn primary" data-v="1">${h(ok)}</button></div></div>`;
    document.body.appendChild(m);
    $$('[data-v]', m).forEach((b) => b.onclick = () => { const v = $('textarea', m).value; m.remove(); resolve(b.dataset.v === '1' ? v : null); });
    $('textarea', m).focus();
  });
}
function info(title, body = '') {
  return new Promise((resolve) => {
    const m = document.createElement('div'); m.className = 'modal-bg';
    m.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${h(title)}</h3><div class="mb">${body}</div><button class="btn primary">OK</button></div>`;
    document.body.appendChild(m); const b = $('button', m); b.onclick = () => { m.remove(); resolve(); }; b.focus();
  });
}
function ask(title, body = '', ok = '実行する', danger = false) {
  return new Promise((resolve) => {
    const m = document.createElement('div'); m.className = 'modal-bg';
    m.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${h(title)}</h3>${body ? `<p>${body}</p>` : ''}<div class="row2"><button class="btn" data-v="0">キャンセル</button><button class="btn ${danger ? 'danger' : 'primary'}" data-v="1">${h(ok)}</button></div></div>`;
    document.body.appendChild(m);
    $$('[data-v]', m).forEach((b) => b.onclick = () => { m.remove(); resolve(b.dataset.v === '1'); });
    $('[data-v="1"]', m).focus();
  });
}
async function run(fn, okMsg) {
  try { const r = await fn(); dirty = true; if (okMsg) toast(okMsg); return r ?? true; }
  catch (e) { console.error(e); toast(e.message || '処理に失敗しました', 'ng'); return undefined; }
}
const guard = (ok) => { if (!ok) view().innerHTML = '<div class="card"><p class="ng-text">この画面を表示する権限がありません。</p></div>'; return ok; };

// ---------- データ ----------
// 読み込んだデータは少しの間使い回す（画面を切り替えるたびに全部を取りに行かない）
let loadedAt = 0, dirty = true;
const CACHE_MS = 60 * 1000;
const needReload = () => dirty || Date.now() - loadedAt > CACHE_MS;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - loadedAt > 15000) dirty = true; });
async function reload() {
  if (typeof API.listFeedbackMessages !== 'function') throw new Error('backend-supabase.js が古いままです。GitHubのファイルを差し替えてください');
  const timeout = new Promise((_, ng) => setTimeout(() => ng(new Error('通信に時間がかかっています。電波を確認して再読み込みしてください')), 20000));
  const [cats, users, inq, ans, reads, atts, votes, fb, fbm] = await Promise.race([timeout, Promise.all([API.listCategories(), API.listUsers(), API.listInquiries(), API.listAnswers(), API.listReads(),
    API.listAttachments(), API.listVotes(), API.listFeedback(),
    API.listFeedbackMessages().catch((e) => { throw new Error('「まだよくわからない」の返信用の表が読めません。SQLの 07_feedback_reply.sql の実行と、Exposed tables の genba.feedback_messages のチェックを確認してください（' + e.message + '）'); })])]);
  Object.assign(S, { cats, users, inq, ans, reads, atts, votes, fb, fbm });
  loadedAt = Date.now(); dirty = false;
}
const voteN = (qid) => S.votes.filter((v) => v.inquiry_id === qid).length;
const fbOf = (a) => S.fb.filter((f) => f.answer_id === a.id);
// 「まだよくわからない」のやりとり：最初のコメント＋返信を時系列で
const threadOf = (f) => [...(f.comment ? [{ author_id: f.user_id, body: f.comment, created_at: f.created_at }] : []), ...S.fbm.filter((m) => m.feedback_id === f.id)]
  .sort((x, y) => new Date(x.created_at) - new Date(y.created_at));
const lastBy = (f) => { const t = threadOf(f); return t.length ? t[t.length - 1].author_id : f.user_id; };
// 回答者の返信待ち（最後の発言が本人）＝公開中の最新の回答に付いたもの
const awaitingReply = () => S.inq.flatMap((q) => { const a = publicAns(q); return a ? fbOf(a).filter((f) => lastBy(f) === f.user_id).map((f) => ({ q, f })) : []; });
// 自分あての返信（最後の発言が回答者で、まだ「理解しました」を押していない）
const repliesForMe = () => S.inq.flatMap((q) => { const a = publicAns(q); return a && !hasRead(ME.id, a) ? fbOf(a).filter((f) => f.user_id === ME.id && lastBy(f) !== ME.id).map((f) => ({ q, f })) : []; });
const threadHtml = (f, viewerIsOwner) => `<div class="thread">${threadOf(f).map((m) => {
  const self = m.author_id === ME.id; const who = self ? 'あなた' : m.author_id === f.user_id ? uName(f.user_id) : S.users.some((u) => u.id === m.author_id) ? uName(m.author_id) + '（回答者）' : '回答者';
  return `<div class="msg ${self ? 'me' : ''}"><div class="small muted">${h(who)}・${fdt(m.created_at)}</div><div class="pre">${h(m.body)}</div></div>`; }).join('') || '<p class="small muted">（コメントなし）</p>'}
  <form class="reply" data-fid="${f.id}"><textarea name="body" rows="2" placeholder="${viewerIsOwner ? 'まだ分からないところや、追加で聞きたいこと' : 'この人への返信（本人にだけ届きます）'}"></textarea><button class="btn sm primary">${viewerIsOwner ? '送る' : '返信する'}</button></form></div>`;
const photosOf = (qid, aid = null) => S.atts.filter((t) => t.inquiry_id === qid && (t.answer_id ?? null) === aid);

// ---------- 写真 ----------
const MAX_PHOTOS = 10;
// スマホの写真を長辺1280pxのJPEGに縮小（位置情報などの撮影情報は消える）
function compressImage(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('画像ファイルを選んでください'));
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob((b) => b ? resolve(b) : reject(new Error('画像を変換できませんでした')), 'image/jpeg', 0.75);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('この画像は読み込めません（HEICの場合は「互換性優先」で撮影してください）')); };
    img.src = url;
  });
}
// 写真の選択欄。items: [{blob, url}] or [{path, url}]（既存）
function photoPicker(el, existing = []) {
  const items = existing.map((x) => ({ ...x }));
  const draw = () => {
    el.innerHTML = `<div class="thumbs">${items.map((p, i) => `<div class="thumb"><img src="${h(p.url)}" alt="添付写真${i + 1}"><button type="button" class="rm" data-i="${i}" aria-label="写真${i + 1}を外す">×</button></div>`).join('')}</div>
      ${items.length < MAX_PHOTOS ? `<label class="btn photo-add">📷 写真を追加（あと${MAX_PHOTOS - items.length}枚）<input type="file" accept="image/*" multiple hidden></label>` : '<p class="small muted">写真は${MAX_PHOTOS}枚までです</p>'}
      <p class="small muted">製品名・ロット番号・書類・人の顔が写らないようにしてください。</p>`;
    $$('.rm', el).forEach((b) => b.onclick = () => { const [x] = items.splice(Number(b.dataset.i), 1); if (x.blob) URL.revokeObjectURL(x.url); draw(); });
    const inp = $('input[type=file]', el);
    if (inp) inp.onchange = async () => {
      const files = [...inp.files].slice(0, MAX_PHOTOS - items.length);
      if (inp.files.length > files.length) toast(`写真は${MAX_PHOTOS}枚までです`, 'ng');
      for (const f of files) { try { const blob = await compressImage(f); items.push({ blob, url: URL.createObjectURL(blob) }); } catch (e) { toast(e.message, 'ng'); } }
      draw();
    };
  };
  draw();
  return { blobs: () => items.filter((x) => x.blob).map((x) => x.blob), keep: () => items.filter((x) => x.path).map((x) => x.path), count: () => items.length };
}
async function photoUrls(list) { return list.length ? API.photoUrls(list.map((t) => t.path)) : {}; }
const gallery = (list, urls) => list.length ? `<div class="thumbs mt">${list.map((t, i) => urls[t.path] ? `<button type="button" class="thumb zoom" data-src="${h(urls[t.path])}"><img src="${h(urls[t.path])}" alt="写真${i + 1}" loading="lazy"></button>` : '<div class="thumb muted small">表示できません</div>').join('')}</div>` : '';
function bindZoom() {
  $$('.zoom').forEach((b) => b.onclick = () => {
    const m = document.createElement('div'); m.className = 'lightbox'; m.innerHTML = `<img src="${h(b.dataset.src)}" alt="拡大写真"><button class="btn">閉じる</button>`;
    m.onclick = () => m.remove(); document.body.appendChild(m);
  });
}

// ---------- 似ている質問（文字の2文字組の重なりで判定） ----------
const bigrams = (s) => { const t = String(s).replace(/[\s、。？！?!「」（）()・,.]/g, ''); const set = new Set(); for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2)); return set; };
function similar(text, limit = 3) {
  const A = bigrams(text); if (A.size < 3) return [];
  return S.inq.filter((q) => q.status !== 'referred').map((q) => {
    const B = bigrams(q.body + (publicAns(q)?.body || '').slice(0, 40)); let n = 0; A.forEach((x) => { if (B.has(x)) n++; });
    return { q, score: n / Math.min(A.size, bigrams(q.body).size || 1) };
  }).filter((x) => x.score >= 0.3).sort((x, y) => y.score - x.score).slice(0, limit).map((x) => x.q);
}
const latestAns = (qid) => S.ans.filter((a) => a.inquiry_id === qid).sort((a, b) => b.version - a.version)[0] || null;
const publicAns = (q) => { const a = latestAns(q.id); return q.status === 'answered' && !q.hidden && a?.kind === 'answer' ? a : null; };
const hasRead = (uid, a) => S.reads.some((r) => r.user_id === uid && r.answer_id === a.id);
const unreadForMe = () => S.inq.filter((q) => { const a = publicAns(q); return a && a.author_id !== ME.id && !hasRead(ME.id, a); });
// 確認対象：有効なユーザーのうち、その回答を書いた人以外
const targets = (a) => S.users.filter((u) => u.active && u.id !== a.author_id);

// ---------- ルーティング ----------
const routes = {};
const go = (p) => { if (location.hash === '#' + p) render(); else location.hash = p; };
async function render() {
  if (!ME) return renderLogin();
  let [, name, param] = (location.hash || '#/home').split('/');
  if (ME.must_change_pw && name !== 'password') { name = 'password'; param = 'force'; }
  renderNav(name || 'home');
  const fresh = !needReload();
  if (!fresh) view().innerHTML = '<div class="loading">読み込み中…</div>';
  try { if (!fresh) await reload(); renderNav(name || 'home'); await (routes[name] || routes.home)(param); }
  catch (e) { console.error(e); view().innerHTML = `<div class="card"><p class="ng-text">⚠ 読み込みに失敗しました：${h(e.message)}</p><button class="btn" onclick="render()">再読み込み</button></div>`; }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', render);
const ICON = { home: '<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>', qa: '<path d="M4 4h16v12H8l-4 4z"/>', new: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8 M8 12h8"/>', admin: '<path d="M4 20V10 M10 20V4 M16 20v-7 M22 20H2"/>' };
function renderNav(active) {
  const items = [['home', 'ホーム'], ['qa', 'Q&A'], ['new', '質問する'], ...(isStaff() ? [['admin', '管理']] : [])];
  const cur = { q: 'qa', reads: 'admin', users: 'admin', cats: 'admin', audit: 'admin', export: 'admin', chorei: 'home', password: 'home' }[active] || active;
  const unread = unreadCount();
  $('#nav').innerHTML = items.map(([k, l]) => `<a href="#/${k}" class="${cur === k ? 'on' : ''}" ${cur === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg><span>${l}${k === 'qa' && unread ? ` <b class="dot">${unread}</b>` : ''}</span></a>`).join('');
  $('#nav').hidden = false;
  // 今いるタブをもう一度押したら、最新に読み直す
  $$('#nav a').forEach((l) => l.onclick = () => { if (l.classList.contains('on')) { dirty = true; if (location.hash === l.getAttribute('href')) { render(); return false; } } });
  $('#who').innerHTML = `${h(ME.name)} ${badge(ROLE[ME.role], 'role')} <button class="linkbtn" id="logout">ログアウト</button>`;
  $('#logout').onclick = async () => { if (await ask('ログアウトしますか？', '', 'ログアウト')) { await API.logout(); ME = null; location.hash = ''; render(); } };
}
const unreadCount = () => (S.inq ? unreadForMe().length : 0);

// 承認待ち＝一度も承認・変更されていない無効ユーザー（無効化した人とは区別）
const isPending = (u) => !u.active && (!u.updated_at || u.updated_at === u.created_at);

// ---------- ログイン・新規登録 ----------
const ID_RULE = '半角英数字・_（アンダーバー）・-（ハイフン）で3〜20文字';
function renderLogin(mode = 'login') {
  dirty = true; Object.keys(S).forEach((k) => delete S[k]);   // 前の人のデータを残さない
  $('#nav').hidden = true; $('#who').innerHTML = '';
  const demo = API.mode === 'demo';
  if (mode === 'signup') {
    view().innerHTML = `<div class="login"><h1>新規登録</h1>
      <form id="sf" class="card" autocomplete="on">
        <label class="lbl">名前 <span class="req">必須</span><input name="name" required autocomplete="name" placeholder="例：山田 太郎"><span class="small muted">回答者・管理者に表示されます</span></label>
        <label class="lbl">ログインID <span class="req">必須</span><input name="id" required autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="username" inputmode="email" maxlength="20" placeholder="例：yamada_t"><span class="small muted">${ID_RULE}。自分で決めて、忘れないようにしてください</span></label>
        <label class="lbl">パスワード <span class="req">必須</span><input name="pw" type="password" required minlength="8" autocomplete="new-password"><span class="small muted">8文字以上</span></label>
        <label class="lbl">パスワード（確認）<input name="pw2" type="password" required autocomplete="new-password"></label>
        <button class="btn primary big">登録する</button><p id="serr" class="ng-text" role="alert"></p>
        <p class="small muted">登録後、管理者が承認すると使えるようになります。</p>
      </form>
      <button class="btn" id="tologin">ログイン画面にもどる</button></div>`;
    const f = $('#sf');
    f.id.oninput = () => { const v = f.id.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''); if (v !== f.id.value) f.id.value = v; };
    f.onsubmit = async (e) => {
      e.preventDefault(); $('#serr').textContent = '';
      if (f.pw.value !== f.pw2.value) { $('#serr').textContent = '⚠ パスワード（確認）が一致しません'; return; }
      const btn = $('button.primary', f); btn.disabled = true; btn.textContent = '登録中…';
      try {
        const r = await API.signUp({ login_id: f.id.value, name: f.name.value, password: f.pw.value });
        if (r.active) { toast('登録しました（最初の登録者なので管理者になりました）'); ME = await API.session(); if (!ME) ME = await API.login(f.id.value, f.pw.value); location.hash = '#/home'; render(); return; }
        view().innerHTML = `<div class="login"><div class="card"><h2>登録しました</h2><p>ログインID：<b>${h(f.id.value)}</b></p>
          <p>管理者が承認すると使えるようになります。承認されたら、ログイン画面から入ってください。</p></div><button class="btn primary big" id="tologin">ログイン画面へ</button></div>`;
        $('#tologin').onclick = () => renderLogin();
      } catch (err) { $('#serr').textContent = '⚠ ' + err.message; btn.disabled = false; btn.textContent = '登録する'; }
    };
    $('#tologin').onclick = () => renderLogin();
    return;
  }
  view().innerHTML = `<div class="login"><h1>現場教育ナビ</h1><p class="muted">わからないことを聞いて、みんなで共通認識に</p>
    ${demo ? '<div class="notice warn"><b>デモモード</b>：データはこの端末内だけに保存されます。</div>' : ''}
    <form id="lf" class="card"><label class="lbl">ログインID<input name="code" required autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="username" inputmode="email"></label>
      <label class="lbl">パスワード<input name="pw" type="password" required autocomplete="current-password"></label>
      <button class="btn primary big">ログイン</button><p id="lerr" class="ng-text" role="alert"></p></form>
    <button class="btn" id="tosignup">はじめての人：新規登録</button>
    ${demo ? `<div class="card mt"><h3>デモ用アカウント（タップでログイン）</h3><p class="muted small">パスワードはすべて demo1234</p>
      <div class="stack">${API.demoAccounts().map((u) => `<button class="btn" data-code="${h(u.login_id)}">${h(u.login_id)}　${h(u.name)}　${badge(ROLE[u.role], 'role')}</button>`).join('')}</div>
      <button class="linkbtn mt" id="reset">デモデータを初期状態に戻す</button></div>` : ''}</div>`;
  const login = async (c, p) => { try { ME = await API.login(c, p); location.hash = '#/home'; render(); } catch (e) { $('#lerr').textContent = '⚠ ' + e.message; } };
  $('#lf').onsubmit = (e) => { e.preventDefault(); login(e.target.code.value, e.target.pw.value); };
  $('#tosignup').onclick = () => renderLogin('signup');
  $$('[data-code]').forEach((b) => b.onclick = () => login(b.dataset.code, 'demo1234'));
  if ($('#reset')) $('#reset').onclick = async () => { if (await ask('デモデータを初期化しますか？', '登録した内容はすべて消えます。', '初期化する', true)) { await API.resetDemo(); toast('初期化しました'); renderLogin(); } };
}

// ---------- ホーム ----------
const qItem = (q, extra = '') => {
  const a = publicAns(q); const unread = a && a.author_id !== ME.id && !hasRead(ME.id, a);
  const v = voteN(q.id), ph = S.atts.some((t) => t.inquiry_id === q.id);
  return `<a class="li" href="#/q/${q.id}"><span>${q.must_read && a ? '📌 ' : ''}${h(q.body.length > 55 ? q.body.slice(0, 55) + '…' : q.body)}<br><small class="muted">${h(cName(q.category_id))}・${fd(q.created_at)}${ph ? '・📷' : ''}${v ? `・🙋同じく知りたい ${v}人` : ''}${a && a.version > 1 ? '・回答更新あり' : ''}${extra}</small></span>
    ${q.hidden ? badge('非表示', 'gray') : unread ? badge(q.must_read ? '必読・未読' : '未読', q.must_read ? 'ng' : 'warn') : q.status === 'answered' && a ? badge(a.author_id === ME.id ? '回答済み' : '理解済み', 'ok') : badge(ST[q.status][0], ST[q.status][1])}</a>`;
};
routes.home = async () => {
  const unreadAll = unreadForMe();
  const replies = repliesForMe();
  const must = unreadAll.filter((q) => q.must_read), unread = unreadAll.filter((q) => !q.must_read);
  const mine = S.inq.filter((q) => q.user_id === ME.id).slice(0, 5);
  const open = S.inq.filter((q) => q.status === 'open');
  const unclear = isStaff() ? awaitingReply() : [];
  const low = isStaff() ? S.inq.filter((q) => publicAns(q)).map((q) => { const a = publicAns(q); const t = targets(a); return { q, n: t.filter((u) => hasRead(u.id, a)).length, all: t.length }; }).filter((x) => x.n < x.all) : [];
  const waiting = isAdmin() ? S.users.filter(isPending).length : 0;
  view().innerHTML = `
  <h2>${h(ME.name)}さん</h2>
  ${waiting ? `<a class="notice warn" style="display:block;text-decoration:none;color:inherit" href="#/users">👥 新規登録の<b>承認待ちが${waiting}人</b>います ›</a>` : ''}
  ${isStaff() ? `<div class="grid2"><a class="tile" href="#/qa" data-tab="open"><b>${open.length}<small>件</small></b><span>未回答の質問</span></a>
    <a class="tile" href="#/reads"><b>${low.length}<small>件</small></b><span>全員が理解済みでない回答</span></a>
    <a class="tile" href="#/qa" data-tab="unclear"><b>${unclear.length}<small>件</small></b><span>「よくわからない」の返信待ち</span></a></div>` : ''}
  ${replies.length ? `<section class="card must"><h3>💬 回答者から返信があります ${badge(replies.length + '件', 'ng')}</h3><div class="list">${replies.map(({ q }) => `<a class="li" href="#/q/${q.id}"><span>${h(q.body.length > 50 ? q.body.slice(0, 50) + '…' : q.body)}</span>${badge('返信あり', 'ng')}</a>`).join('')}</div></section>` : ''}
  ${must.length ? `<section class="card must"><h3>📌 全員必読 ${badge(must.length + '件', 'ng')}</h3><p class="small">大事な回答です。必ず読んで「理解しました」を押してください。</p><div class="list">${must.map((q) => qItem(q)).join('')}</div></section>` : ''}
  <section class="card"><h3>まだ読んでいない回答 ${unread.length ? badge(unread.length + '件', 'warn') : ''}</h3>
    ${unread.length ? `<p class="small muted">読んだら「理解しました」を押してください。</p><div class="list">${unread.map((q) => qItem(q)).join('')}</div>` : must.length ? '<p class="muted small">必読以外はすべて読みました</p>' : '<p class="ok-text">✓ すべて読みました</p>'}</section>
  <section class="card"><h3>自分の質問</h3>${mine.length ? `<div class="list">${mine.map((q) => qItem(q)).join('')}</div>` : '<p class="muted">まだありません</p>'}</section>
  ${S.inq.some((q) => q.status === 'open' && !q.hidden && q.user_id !== ME.id) ? `<section class="card"><h3>回答待ちの質問</h3><p class="small muted">同じ疑問があれば「🙋同じく知りたい」を押してください。</p><div class="list">${S.inq.filter((q) => q.status === 'open' && !q.hidden && q.user_id !== ME.id).sort((x, y) => voteN(y.id) - voteN(x.id)).slice(0, 3).map((q) => qItem(q)).join('')}</div></section>` : ''}
  <div class="grid2"><a class="btn big primary" href="#/new">＋ 質問する</a><a class="btn big" href="#/qa">Q&A一覧</a></div>
  <div class="grid2"><a class="btn" href="#/chorei">📋 朝礼用の一覧</a><a class="btn" href="#/password">🔑 パスワード変更</a></div>
  <p class="small muted">質問した人の名前は、ほかの作業者には表示されません。</p>`;
  $$('[data-tab]').forEach((a) => a.onclick = () => { qaState.tab = a.dataset.tab; });
};

// ---------- Q&A一覧 ----------
const qaState = { tab: 'all', cat: 0, q: '' };
routes.qa = async () => {
  const tabs = [['all', 'みんなのQ&A'], ['unread', '未読'], ['open', '回答待ち'], ['mine', '自分の質問'], ...(isStaff() ? [['unclear', 'よくわからない'], ['hidden', '非表示']] : [])];
  if (!tabs.some(([k]) => k === qaState.tab)) qaState.tab = 'all';
  const draw = () => {
    const kw = qaState.q.trim().toLowerCase();
    let list = S.inq;
    if (qaState.tab === 'all') list = list.filter((q) => publicAns(q) || (q.status === 'open' && !q.hidden));   // 回答済み＋回答待ち（みんなに見えるもの全部）
    if (qaState.tab === 'unread') list = unreadForMe();
    if (qaState.tab === 'mine') list = list.filter((q) => q.user_id === ME.id);
    if (qaState.tab === 'open') list = list.filter((q) => q.status === 'open' && !q.hidden);
    if (qaState.tab === 'hidden') list = list.filter((q) => q.hidden);
    if (qaState.tab === 'unclear') list = list.filter((q) => publicAns(q) && fbOf(publicAns(q)).length);
    if (qaState.cat) list = list.filter((q) => q.category_id === qaState.cat);
    if (kw) list = list.filter((q) => (q.body + ' ' + (latestAns(q.id)?.body || '') + ' ' + cName(q.category_id)).toLowerCase().includes(kw));
    list = [...list].sort((a, b) => qaState.tab === 'all' ? (!!publicAns(b) - !!publicAns(a)) || new Date(b.updated_at) - new Date(a.updated_at) : qaState.tab === 'open' ? voteN(b.id) - voteN(a.id) || new Date(a.created_at) - new Date(b.created_at) : new Date(b.updated_at) - new Date(a.updated_at));
    $('#ql').innerHTML = list.length ? list.map((q) => qItem(q)).join('') : '<p class="muted">該当する質問はありません</p>';
  };
  view().innerHTML = `<div class="head"><h2>Q&A</h2><span class="row-btns"><a class="btn" href="#/chorei">📋 朝礼用</a><a class="btn primary" href="#/new">＋ 質問</a></span></div>
  <input class="search" id="kw" type="search" placeholder="キーワードで検索（質問・回答）" value="${h(qaState.q)}">
  <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${qaState.tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
  <div class="chips">${[{ id: 0, name: 'すべての工程' }, ...S.cats].map((c) => `<button class="chip ${qaState.cat === c.id ? 'on' : ''}" data-c="${c.id}">${h(c.name)}</button>`).join('')}</div>
  <div class="list card" id="ql"></div>`;
  $('#kw').oninput = (e) => { qaState.q = e.target.value; draw(); };
  $$('.tab').forEach((b) => b.onclick = () => { qaState.tab = b.dataset.t; $$('.tab').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
  $$('.chip').forEach((b) => b.onclick = () => { qaState.cat = Number(b.dataset.c); $$('.chip').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
  draw();
};

// ---------- 質問する ----------
const qDraft = { cat: '', body: '' };   // 似ている質問を見に行っても入力が消えないように保持
routes.new = async () => {
  view().innerHTML = `<h2>質問する</h2>${EMERGENCY}
  <form id="qf" class="card">
    <label class="lbl">工程 <span class="req">必須</span><select name="cat" required><option value="">選んでください</option>${S.cats.map((c) => `<option value="${c.id}" ${String(c.id) === qDraft.cat ? 'selected' : ''}>${h(c.name)}</option>`).join('')}</select></label>
    <label class="lbl">わからないこと <span class="req">必須</span><textarea name="body" rows="6" required placeholder="例：品種切替のとき、◯◯はどこまで確認すればいいですか？">${h(qDraft.body)}</textarea></label>
    <div id="sim"></div>
    <div class="lbl">写真（任意）</div><div id="pp"></div>
    <p class="small muted">・回答待ちの間も、質問はみんなに見えます（名前は出ません）。<br>・社外秘の数値や製品名は書かないでください。</p>
    <button class="btn primary big">送信する</button></form>`;
  const f = $('#qf'); const pp = photoPicker($('#pp'));
  let timer;
  const showSim = () => {
    if (!$('#sim') || !document.body.contains(f)) return;   // 画面が切り替わっていたら何もしない
    const list = similar(f.body.value);
    $('#sim').innerHTML = list.length ? `<div class="notice warn"><b>似ている質問があります</b>（同じなら回答を見るか「同じく知りたい」を押してね）<div class="list">${list.map((q) => qItem(q)).join('')}</div></div>` : '';
  };
  f.body.oninput = () => { qDraft.body = f.body.value; clearTimeout(timer); timer = setTimeout(showSim, 300); };
  f.cat.onchange = () => { qDraft.cat = f.cat.value; };
  showSim();
  f.onsubmit = async (e) => {
    e.preventDefault(); const btn = $('button.primary', f); btn.disabled = true; btn.textContent = '送信中…';
    const id = await run(() => API.createInquiry({ category_id: Number(f.cat.value), body: f.body.value }));
    if (id === undefined) { btn.disabled = false; btn.textContent = '送信する'; return; }
    if (pp.count() && !(await run(() => API.addPhotos(id, null, pp.blobs())))) toast('質問は送信しましたが、写真の保存に失敗しました', 'ng');
    else toast('質問を送信しました');
    qDraft.cat = ''; qDraft.body = '';
    go('/q/' + id);
  };
};

// ---------- 質問の詳細・回答 ----------
routes.q = async (id) => {
  const q = S.inq.find((x) => x.id === Number(id));
  if (!q) { view().innerHTML = '<a class="back" href="#/qa">‹ Q&A</a><div class="card">質問が見つかりません（権限がないか、非公開になっています）</div>'; return; }
  const cur = latestAns(q.id); const pub = publicAns(q);
  const history = S.ans.filter((a) => a.inquiry_id === q.id).sort((a, b) => b.version - a.version);
  const qPhotos = photosOf(q.id), aPhotos = cur ? photosOf(q.id, cur.id) : [];
  const urls = await photoUrls([...qPhotos, ...aPhotos]);
  // 表示する回答：非表示中でも質問者と回答者以上には見せる（理解しました等のボタンは公開中のみ）
  const vis = pub || (q.status === 'answered' && cur?.kind === 'answer' && (isStaff() || q.user_id === ME.id) ? cur : null);
  const mine = pub && pub.author_id === ME.id;
  const read = pub && hasRead(ME.id, pub);
  const myFb = pub && fbOf(pub).find((f) => f.user_id === ME.id);
  const tg = pub ? targets(pub) : [];
  const done = tg.filter((u) => hasRead(u.id, pub)), notYet = tg.filter((u) => !hasRead(u.id, pub));
  const voted = S.votes.some((v) => v.inquiry_id === q.id && v.user_id === ME.id), vn = voteN(q.id);
  const canVote = ['open', 'answered'].includes(q.status) && !q.hidden && q.user_id !== ME.id;
  const isOwner = q.user_id === ME.id;
  const canEditQ = isStaff() || (isOwner && q.status === 'open');
  view().innerHTML = `<a class="back" href="#/qa">‹ Q&A</a>
  ${q.hidden ? `<div class="notice ng"><b>非表示中</b>（質問者と回答者にだけ見えています）<br>理由：${h(q.hidden_reason || '')}</div>` : ''}
  ${q.status === 'withdrawn' ? '<div class="notice gray">この質問は取り消されています。</div>' : ''}
  ${q.must_read && vis ? '<div class="notice must small"><b>📌 全員必読の回答です</b></div>' : ''}
  <div class="card"><div class="head"><span class="small muted">${h(cName(q.category_id))}</span>${badge(ST[q.status][0], ST[q.status][1])}</div>
    <h3>Q. ${h(q.body)}</h3>${gallery(qPhotos, urls)}
    <div class="small muted mt">${fdt(q.created_at)}${isStaff() || q.user_id === ME.id ? '・質問者：' + h(uName(q.user_id)) : ''}</div>
    ${canEditQ || isStaff() ? `<div class="qtools">
      ${canEditQ ? '<button class="btn sm" id="editq">✏️ 質問を修正</button>' : ''}
      ${isOwner && q.status === 'open' ? '<button class="btn sm" id="withdraw">取り消す</button>' : ''}
      ${isStaff() ? `<button class="btn sm" id="hide">${q.hidden ? '👁 表示に戻す' : '🙈 非表示にする'}</button>` : ''}
      ${isStaff() && vis ? `<button class="btn sm" id="must">${q.must_read ? '📌 必読を外す' : '📌 全員必読にする'}</button>` : ''}
      ${isAdmin() ? '<button class="btn sm del" id="delq">🗑 削除</button>' : ''}</div>
      <form id="eqf" class="mt" hidden><label class="lbl">工程<select name="cat">${S.cats.map((c) => `<option value="${c.id}" ${c.id === q.category_id ? 'selected' : ''}>${h(c.name)}</option>`).join('')}</select></label>
        <label class="lbl">質問内容<textarea name="body" rows="5">${h(q.body)}</textarea></label>
        ${isStaff() && !isOwner ? '<p class="small muted">社外秘の内容を消す・分かりやすく直すなどに使ってください。修正前の文は操作履歴に残ります。</p>' : ''}
        <div class="row2"><button class="btn" type="button" id="eqcancel">やめる</button><button class="btn primary">保存する</button></div></form>` : ''}
    ${canVote ? `<button class="btn vote ${voted ? 'on' : ''}" id="vote" aria-pressed="${voted}">🙋 同じく知りたい ${vn ? `<b>${vn}人</b>` : ''}${voted ? '（押しています）' : ''}</button>` : vn ? `<p class="small">🙋 同じく知りたい：${vn}人</p>` : ''}</div>
  ${vis ? `<div class="card answer"><h3>A. 回答${vis.version > 1 ? ` ${badge('更新 第' + vis.version + '版', 'warn')}` : ''}</h3><div class="pre">${h(vis.body)}</div>${gallery(aPhotos, urls)}
      <div class="small muted mt">回答：${h(uName(vis.author_id))}・${fdt(vis.created_at)}</div></div>
    ${!pub ? '<p class="small muted">非表示中のため、「理解しました」は押せません。</p>' : mine ? '<div class="notice gray">あなたが書いた回答です</div>'
      : `${read ? '<div class="notice ok">✓ 理解しました（記録済み）</div>' : '<button class="btn primary big" id="read">読んで理解しました</button>'}
         ${myFb ? `<div class="card fbcard"><h3>🤔 回答者とのやりとり ${lastBy(myFb) !== ME.id ? badge('返信あり', 'ng') : badge('返信待ち', 'gray')}</h3>
             <p class="small muted">あなたと回答者だけが見られます。分かったら上の「読んで理解しました」を押してください。</p>${threadHtml(myFb, true)}</div>`
           : !read ? '<button class="btn mt" id="unclear">🤔 まだよくわからない</button><p class="small muted">わかったつもりで終わらせず、わからなければ遠慮なく押してください。書いた内容は回答者にだけ届き、返信がもらえます。</p>' : ''}`}`
    : cur?.kind === 'referral' ? `<div class="card"><h3>回答範囲外のご案内</h3><div class="pre">${h(cur.body)}</div>${gallery(aPhotos, urls)}<div class="small muted mt">${h(uName(cur.author_id))}・${fdt(cur.created_at)}</div></div>`
    : '<div class="notice gray">まだ回答はありません。回答されたらホームに表示されます。</div>'}
  ${isStaff() && pub ? `<div class="card"><h3>理解した人 ${done.length}／${tg.length}人</h3>
    <div class="bar" role="img" aria-label="${tg.length}人中${done.length}人"><span style="width:${tg.length ? done.length * 100 / tg.length : 0}%"></span></div>
    ${notYet.length ? `<p class="small"><b>まだの人：</b>${notYet.map((u) => h(u.name)).join('、')}</p>` : '<p class="ok-text small">全員が理解済みです</p>'}
    ${fbOf(pub).length ? `<h3 class="mt">🤔 まだよくわからない ${fbOf(pub).length}人</h3>${fbOf(pub).map((f) => `<details class="fbitem" ${lastBy(f) === f.user_id ? 'open' : ''}><summary><b>${h(uName(f.user_id))}</b> ${hasRead(f.user_id, pub) ? badge('理解済み', 'ok') : lastBy(f) === f.user_id ? badge('返信待ち', 'ng') : badge('返信済み', 'gray')}</summary>${threadHtml(f, false)}</details>`).join('')}
      <p class="small muted">回答を書き足して公開し直すと、全員にもう一度読んでもらえます。</p>` : ''}</div>` : ''}
  ${isStaff() ? `<form class="card" id="af"><h3>${cur ? '回答を修正・やり直す' : '回答する'}</h3>
    ${pub ? '<p class="small warn-text">修正すると新しい版になり、全員にもう一度「理解しました」を押してもらいます。</p>' : ''}
    <textarea name="body" rows="6" placeholder="自分が答えられる範囲で。根拠も一言そえると伝わりやすいです">${h(cur?.body || '')}</textarea>
    <div class="lbl mt">写真（任意・正しいやり方の写真など）</div><div id="app"></div>
    <div class="stack mt"><button class="btn primary" type="submit">回答して全員に公開</button>
      <button class="btn" type="button" id="refer">答えられない（確認先を案内）</button></div>
    <p class="small muted">「確認先を案内」にすると、この質問は質問者と回答者だけに表示され、みんなのQ&Aから外れます。</p></form>
    ${history.length > 1 ? `<details class="card"><summary>回答の履歴（${history.length}件）</summary>${history.map((a) => `<div class="note"><b>第${a.version}版</b> ${a.kind === 'referral' ? badge('確認先の案内', 'gray') : ''} <span class="small muted">${h(uName(a.author_id))}・${fdt(a.created_at)}</span><div class="pre small">${h(a.body)}</div></div>`).join('')}</details>` : ''}` : ''}`;
  bindZoom();
  if ($('#editq')) $('#editq').onclick = () => { $('#eqf').hidden = false; $('#eqf').body.focus(); };
  if ($('#eqcancel')) $('#eqcancel').onclick = () => { $('#eqf').hidden = true; };
  if ($('#eqf')) $('#eqf').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target;
    if (!(await ask('質問を修正しますか？', '', '保存する'))) return;
    if (await run(() => API.editInquiry(q.id, f.body.value, Number(f.cat.value)), '修正しました')) render();
  };
  if ($('#withdraw')) $('#withdraw').onclick = async () => {
    if (!(await ask('この質問を取り消しますか？', 'みんなのQ&Aから消えます（元に戻せません）。', '取り消す', true))) return;
    if (await run(() => API.withdrawInquiry(q.id), '取り消しました')) render();
  };
  if ($('#hide')) $('#hide').onclick = async () => {
    if (q.hidden) { if (await ask('表示に戻しますか？', 'みんなのQ&Aに再び表示されます。', '表示に戻す') && await run(() => API.setInquiryFlags(q.id, { hidden: false }), '表示に戻しました')) render(); return; }
    const r = await askText('非表示にする', '理由（必須・質問者にも表示されます）', '非表示にする', '例：製品名が入っているため、修正してから戻します');
    if (r === null) return;
    if (await run(() => API.setInquiryFlags(q.id, { hidden: true, reason: r }), '非表示にしました')) render();
  };
  if ($('#delq')) $('#delq').onclick = async () => {
    const n = S.ans.filter((x) => x.inquiry_id === q.id).length;
    if (!(await ask('この質問を完全に削除しますか？', `「${h(q.body.slice(0, 40))}${q.body.length > 40 ? '…' : ''}」<br>${n ? `回答（${n}件）・` : ''}写真・既読の記録もまとめて消えます。<b>元に戻せません。</b><br><span class="small">見えなくするだけなら「非表示にする」を使ってください。</span>`, '削除する', true))) return;
    if (await run(() => API.deleteInquiry(q.id), '削除しました')) go('/qa');
  };
  if ($('#must')) $('#must').onclick = async () => {
    const on = !q.must_read;
    if (!(await ask(on ? '全員必読にしますか？' : '必読を外しますか？', on ? 'まだ読んでいない人のホームの一番上に表示されます。' : '', on ? '必読にする' : '外す'))) return;
    if (await run(() => API.setInquiryFlags(q.id, { must_read: on }), on ? '全員必読にしました' : '必読を外しました')) render();
  };
  if ($('#vote')) $('#vote').onclick = async () => { if (await run(() => API.toggleVote(q.id), voted ? '取り消しました' : '「同じく知りたい」を押しました')) render(); };
  $$('form.reply').forEach((f) => f.onsubmit = async (e) => {
    e.preventDefault(); const body = f.body.value;
    if (!body.trim()) return toast('内容を入力してください', 'ng');
    if (await run(() => API.sendFeedbackMessage(Number(f.dataset.fid), body), '送りました')) render();
  });
  if ($('#read')) $('#read').onclick = async () => { if (await run(() => API.markRead(pub.id), '理解しました、を記録しました')) render(); };
  if ($('#unclear')) $('#unclear').onclick = async () => {
    const c = await askText('まだよくわからない', 'どこがわからないか、一言書いてください', '送信する', '例：「原因を確認」は誰がするのか');
    if (c === null) return;
    if (!c.trim()) { toast('どこがわからないか一言書いてください（回答者が返信しやすくなります）', 'ng'); return; }
    if (await run(() => API.sendFeedback(pub.id, c), '回答者に伝えました')) render();
  };
  if ($('#af')) {
    const ap = photoPicker($('#app'), aPhotos.filter((t) => urls[t.path]).map((t) => ({ path: t.path, url: urls[t.path] })));
    const send = async (kind) => {
      const body = $('#af').body.value;
      if (!body.trim()) return toast('回答を入力してください', 'ng');
      const msg = kind === 'answer' ? (pub ? '新しい版として公開し、全員に再確認をお願いします。' : '全員に公開されます。') : '質問者だけに表示されます。';
      if (!(await ask(kind === 'answer' ? '回答を公開しますか？' : '確認先を案内しますか？', msg, kind === 'answer' ? '公開する' : '案内する'))) return;
      const aid = await run(() => API.respond(q.id, body, kind));
      if (aid === undefined) return;
      if (ap.count() && !(await run(() => API.addPhotos(q.id, aid, ap.blobs(), ap.keep())))) toast('回答は保存しましたが、写真の保存に失敗しました', 'ng');
      else toast(kind === 'answer' ? '公開しました' : '案内しました');
      render();
    };
    $('#af').onsubmit = (e) => { e.preventDefault(); send('answer'); };
    $('#refer').onclick = () => send('referral');
  }
};

// ---------- パスワード変更 ----------
routes.password = async (param) => {
  const forced = ME.must_change_pw;
  view().innerHTML = `${forced ? '' : '<a class="back" href="#/home">‹ ホーム</a>'}<h2>パスワード変更</h2>
  ${forced ? '<div class="notice warn">管理者がパスワードを再発行しました。<b>自分だけが知っている新しいパスワード</b>に変更してください。</div>' : ''}
  <form id="pf" class="card">
    <label class="lbl">${forced ? '管理者から聞いたパスワード' : '今のパスワード'}<input name="cur" type="password" required autocomplete="current-password"></label>
    <label class="lbl">新しいパスワード（8文字以上）<input name="pw" type="password" required minlength="8" autocomplete="new-password"></label>
    <label class="lbl">新しいパスワード（確認）<input name="pw2" type="password" required autocomplete="new-password"></label>
    <button class="btn primary big">変更する</button></form>
  <p class="small muted">ログインID：<b>${h(ME.login_id)}</b>（IDは変更できません）</p>`;
  $('#pf').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target;
    if (f.pw.value !== f.pw2.value) return toast('新しいパスワード（確認）が一致しません', 'ng');
    if (f.pw.value === f.cur.value) return toast('今と違うパスワードにしてください', 'ng');
    const u = await run(() => API.changePassword(f.cur.value, f.pw.value), 'パスワードを変更しました');
    if (u) { ME = u; go('/home'); }
  };
};

// ---------- 管理 ----------
routes.admin = async () => {
  if (!guard(isStaff())) return;
  const tiles = [['reads', '👀', '理解状況の一覧', '回答ごとに誰が読んだか'], ['qa', '❓', '未回答の質問', `${S.inq.filter((q) => q.status === 'open').length}件`], ['cats', '🏭', '工程の追加', ''],
    ...(isAdmin() ? [['users', '👥', 'ユーザー・権限', S.users.some(isPending) ? `承認待ち ${S.users.filter(isPending).length}人` : ''], ['audit', '🕒', '操作履歴', '監査ログ'], ['export', '📥', 'Excelに出力', 'Q&A・理解状況']] : []),
    ['chorei', '📋', '朝礼用の一覧', '新しい回答をまとめて表示'], ['password', '🔑', 'パスワード変更', '']];
  view().innerHTML = `<h2>管理</h2><div class="grid2">${tiles.map(([k, i, t, s]) => `<a class="tile" href="#/${k}" ${k === 'qa' ? 'data-tab="open"' : ''}><span class="ico">${i}</span><b class="t">${t}</b><span>${s}</span></a>`).join('')}</div>`;
  $$('[data-tab]').forEach((a) => a.onclick = () => { qaState.tab = 'open'; });
};
routes.reads = async () => {
  if (!guard(isStaff())) return;
  const rows = S.inq.filter((q) => publicAns(q)).map((q) => { const a = publicAns(q); const t = targets(a); const n = t.filter((u) => hasRead(u.id, a)).length; return { q, a, n, all: t.length }; })
    .sort((x, y) => x.n / (x.all || 1) - y.n / (y.all || 1));
  const users = S.users.filter((u) => u.active);
  const perUser = users.map((u) => { const own = rows.filter((r) => r.a.author_id !== u.id); return { u, n: own.filter((r) => hasRead(u.id, r.a)).length, all: own.length }; });
  view().innerHTML = `<a class="back" href="#/admin">‹ 管理</a><h2>理解状況の一覧</h2>
  <div class="card"><h3>回答ごと（低い順）</h3><div class="list">${rows.map((r) => `<a class="li" href="#/q/${r.q.id}"><span>${h(r.q.body.slice(0, 40))}${r.q.body.length > 40 ? '…' : ''}<br><small class="muted">${h(cName(r.q.category_id))}${r.a.version > 1 ? '・第' + r.a.version + '版' : ''}</small></span><span class="stack-r">${badge(`${r.n}/${r.all}人`, r.n === r.all ? 'ok' : r.n * 2 < r.all ? 'ng' : 'warn')}${fbOf(r.a).length ? badge(`🤔${fbOf(r.a).length}`, 'warn') : ''}</span></a>`).join('') || '<p class="muted">公開中の回答はありません</p>'}</div></div>
  <div class="card"><h3>人ごと</h3><table class="tbl"><tr><th>氏名</th><th>理解済み</th><th>未読</th></tr>${perUser.map((x) => `<tr><td>${h(x.u.name)}</td><td>${x.n}/${x.all}</td><td>${x.all - x.n ? `<span class="warn-text">${x.all - x.n}件</span>` : '<span class="ok-text">なし</span>'}</td></tr>`).join('')}</table></div>`;
};
routes.cats = async () => {
  if (!guard(isStaff())) return;
  view().innerHTML = `<a class="back" href="#/admin">‹ 管理</a><h2>工程の追加</h2>
  <div class="card"><p class="small muted">質問するときに選ぶ工程です。</p><ul>${S.cats.map((c) => `<li>${h(c.name)}</li>`).join('')}</ul></div>
  <form class="card" id="cf"><label class="lbl">工程名<input name="n" required placeholder="例：ラベル貼付"></label><button class="btn primary">追加する</button></form>`;
  $('#cf').onsubmit = async (e) => { e.preventDefault(); if (await run(() => API.addCategory(e.target.n.value), '追加しました')) render(); };
};
routes.users = async () => {
  if (!guard(isAdmin())) return;
  const pending = S.users.filter(isPending);
  const userForm = (u) => `<form class="card uf" data-id="${h(u.id)}"><div class="head"><span><b>${h(u.name)}</b> <span class="muted small">ID：${h(u.login_id)}</span></span>${u.active ? '' : badge('使えない状態', 'gray')}</div>
    <label class="lbl">名前<input name="name" value="${h(u.name)}"></label>
    <label class="lbl">権限<select name="role">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}" ${k === u.role ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> 使える（ログインできる）</label><button class="btn">変更を保存</button>
    ${u.id !== ME.id && u.active ? `<button type="button" class="linkbtn mt" data-reset="${h(u.id)}">🔑 パスワードを再発行（忘れたとき）</button>` : ''}${u.must_change_pw ? ' ' + badge('仮パスワード発行中', 'warn') : ''}</form>`;
  view().innerHTML = `<a class="back" href="#/admin">‹ 管理</a><h2>ユーザー・権限</h2>
  <p class="small muted">新しい人は、ログイン画面の「新規登録」で自分でIDを決めて登録します。ここで承認すると使えるようになります。</p>
  ${pending.length ? `<section class="card pending"><h3>承認待ち ${badge(pending.length + '人', 'warn')}</h3>${pending.map((u) => `<div class="li"><span><b>${h(u.name)}</b><br><small class="muted">ID：${h(u.login_id)}${u.created_at ? '・' + fdt(u.created_at) + ' 登録' : ''}</small></span>
      <span class="stack-r"><button class="btn primary sm" data-ok="${h(u.id)}">承認</button></span></div>`).join('')}
    <p class="small muted">知らない人の登録は承認しないでください（承認しなければ何も見られません）。</p></section>` : ''}
  <h3>登録済みのユーザー</h3>
  ${S.users.filter((u) => !pending.includes(u)).map(userForm).join('')}
  ${pending.length ? `<details class="card"><summary>承認待ちの人の権限を先に変える</summary>${pending.map(userForm).join('')}</details>` : ''}`;
  $$('[data-ok]').forEach((b) => b.onclick = async () => {
    const u = S.users.find((x) => x.id === b.dataset.ok);
    if (!(await ask(`${u.name}さんを承認しますか？`, `ID：${h(u.login_id)}<br>作業者として使えるようになります（権限はあとで変更できます）。`, '承認する'))) return;
    if (await run(() => API.updateUser(u.id, { name: u.name, role: u.role, active: true }), '承認しました')) render();
  });
  $$('[data-reset]').forEach((b) => b.onclick = async () => {
    const u = S.users.find((x) => x.id === b.dataset.reset);
    if (!(await ask(`${u.name}さんのパスワードを再発行しますか？`, '今のパスワードは使えなくなります。仮パスワードを本人に直接伝えてください。', '再発行する'))) return;
    const abc = 'abcdefghjkmnpqrstuvwxyz', num = '23456789', rnd = (set, n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => set[x % set.length]).join('');
    const temp = rnd(abc, 4) + rnd(num, 4);
    if (await run(() => API.resetPassword(u.id, temp))) {
      await info('仮パスワードを発行しました', `<p>${h(u.name)}さん（ID：<b>${h(u.login_id)}</b>）</p><p class="temp-pw">${temp}</p><p class="small">この画面を閉じると二度と表示されません。本人に直接伝えてください（LINE等に残さないのが安全です）。次にログインしたとき、本人が新しいパスワードに変更します。</p>`);
      render();
    }
  });
  $$('.uf').forEach((f) => f.onsubmit = async (e) => {
    e.preventDefault(); const v = { name: f.name.value, role: f.role.value, active: f.active.checked };
    if (!(await ask('ユーザー情報を変更しますか？', `${h(v.name)}：${ROLE[v.role]}${v.active ? '' : '（使えない状態）'}`, '変更する'))) return;
    if (await run(() => API.updateUser(f.dataset.id, v), '変更しました')) render();
  });
};
const TBL = { profiles: 'ユーザー', users: 'ユーザー', categories: '工程', inquiries: '質問', answers: '回答', answer_reads: '理解しました', reads: '理解しました' };
routes.audit = async () => {
  if (!guard(isAdmin())) return;
  const logs = await API.listAudit();
  view().innerHTML = `<a class="back" href="#/admin">‹ 管理</a><h2>操作履歴</h2><p class="small muted">最新300件。誰が・いつ・何をしたかの記録です（削除・書き換え不可）。</p>
  ${logs.map((l) => `<details class="card"><summary><span class="small">${fdt(l.at)}</span>　<b>${h(l.actor_name || '（システム）')}</b>　${h(TBL[l.table_name] || l.table_name)}　${badge({ INSERT: '登録', UPDATE: '変更', DELETE: '削除' }[l.action] || l.action, l.action === 'UPDATE' ? 'warn' : 'role')}</summary>
    ${l.old_data ? `<div class="small"><b>変更前</b><pre>${h(JSON.stringify(l.old_data, null, 1))}</pre></div>` : ''}<div class="small"><b>${l.old_data ? '変更後' : '内容'}</b><pre>${h(JSON.stringify(l.new_data, null, 1))}</pre></div></details>`).join('') || '<p class="muted">記録なし</p>'}`;
};

// ---------- 朝礼用の一覧 ----------
const choreiState = { days: 7, big: false };
routes.chorei = async () => {
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (choreiState.days - 1));
  const list = S.inq.map((q) => ({ q, a: publicAns(q) })).filter((x) => x.a && new Date(x.a.created_at) >= start)
    .sort((x, y) => (y.q.must_read - x.q.must_read) || new Date(x.a.created_at) - new Date(y.a.created_at));
  const periods = [[1, '今日'], [7, '1週間'], [14, '2週間'], [30, '1か月']];
  view().innerHTML = `<a class="back" href="#/home">‹ ホーム</a><h2>朝礼用の一覧</h2>
  <div class="chips">${periods.map(([d, l]) => `<button class="chip ${choreiState.days === d ? 'on' : ''}" data-d="${d}">${l}</button>`).join('')}</div>
  <label class="check"><input type="checkbox" id="big" ${choreiState.big ? 'checked' : ''}> 文字を大きくする（読み上げ・画面共有用）</label>
  <p class="small muted">${fd(start)} 以降に公開・更新された回答：<b>${list.length}件</b>（必読が先頭）</p>
  <div class="${choreiState.big ? 'chorei big' : 'chorei'}">${list.length ? list.map(({ q, a }, i) => {
    const t = targets(a), n = t.filter((u) => hasRead(u.id, a)).length, ph = photosOf(q.id).length + photosOf(q.id, a.id).length;
    return `<article class="card"><div class="head"><span class="small muted">${i + 1}．${h(cName(q.category_id))}${a.version > 1 ? '・回答更新' : ''}${ph ? '・📷写真あり' : ''}</span>${q.must_read ? badge('📌必読', 'ng') : ''}</div>
      <p class="cq">Q. ${h(q.body)}</p><div class="ca pre">A. ${h(a.body)}</div>
      ${isStaff() ? `<p class="small muted">理解した人 ${n}／${t.length}人</p>` : ''}<a class="small" href="#/q/${q.id}">アプリで開く ›</a></article>`;
  }).join('') : '<div class="card muted">この期間に公開された回答はありません</div>'}</div>
  <div class="notice gray small">読み上げたあと、各自アプリで「理解しました」を押してもらってください。</div>`;
  $$('[data-d]').forEach((b) => b.onclick = () => { choreiState.days = Number(b.dataset.d); render(); });
  $('#big').onchange = (e) => { choreiState.big = e.target.checked; $('.chorei').classList.toggle('big', choreiState.big); };
};

// ---------- Excel出力 ----------
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if ([...document.scripts].some((s) => s.src === src)) return resolve();
    const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Excel作成用の部品を読み込めませんでした（通信を確認してください）'));
    document.head.appendChild(s);
  });
}
routes.export = async () => {
  if (!guard(isAdmin())) return;
  view().innerHTML = `<a class="back" href="#/admin">‹ 管理</a><h2>Excelに出力</h2>
  <div class="card"><p>次の3つのシートが入ったExcelファイルを作ります。</p><ul>
    <li><b>Q&A一覧</b>：質問・回答・状態・同じく知りたい・理解した人数など</li>
    <li><b>理解状況</b>：人ごと×回答ごとの「理解しました」（○）</li>
    <li><b>まだよくわからない</b>：誰が・どの回答の・どこが分からないか</li></ul>
    <p class="small muted">名前が入るので、取り扱いに注意してください。定期的に出力しておくとバックアップ代わりにもなります。</p>
    <button class="btn primary big" id="xl">📥 Excelファイルを作る</button>
    <p class="small muted mt">※ Claude のプレビュー画面ではダウンロードできません。GitHub で公開したアプリで使ってください。</p></div>`;
  $('#xl').onclick = async () => {
    const r = await run(async () => {
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
      const X = window.XLSX; const wb = X.utils.book_new();
      const qs = [...S.inq].sort((a, b) => a.id - b.id);
      const rows1 = qs.map((q) => {
        const a = latestAns(q.id); const pub = publicAns(q); const t = pub ? targets(pub) : [];
        return { 'No.': q.id, '工程': cName(q.category_id), '質問': q.body, '状態': ST[q.status][0], '非表示': q.hidden ? '非表示（' + (q.hidden_reason || '') + '）' : '', '必読': q.must_read ? '必読' : '',
          '同じく知りたい': voteN(q.id), '回答': a ? a.body : '', '回答の種類': a ? (a.kind === 'answer' ? '回答' : '確認先の案内') : '', '回答者': a ? uName(a.author_id) : '',
          '回答日時': a ? fdt(a.created_at) : '', '回答の版': a ? a.version : '', '理解した人数': pub ? t.filter((u) => hasRead(u.id, pub)).length : '', '対象人数': pub ? t.length : '',
          'まだよくわからない': pub ? fbOf(pub).length : '', '質問日時': fdt(q.created_at), '質問者': uName(q.user_id) };
      });
      const ws1 = X.utils.json_to_sheet(rows1);
      ws1['!cols'] = [6, 12, 50, 12, 16, 6, 8, 60, 10, 12, 16, 8, 10, 8, 10, 16, 12].map((w) => ({ wch: w }));
      X.utils.book_append_sheet(wb, ws1, 'Q&A一覧');
      const pubs = qs.filter((q) => publicAns(q));
      const users = S.users.filter((u) => u.active);
      const head = ['名前', 'ログインID', '理解済み', '未読', ...pubs.map((q) => `No.${q.id} ${q.body.replace(/\s+/g, ' ').slice(0, 15)}`)];
      const rows2 = users.map((u) => {
        const cells = pubs.map((q) => { const a = publicAns(q); return a.author_id === u.id ? '回答者' : hasRead(u.id, a) ? '○' : fbOf(a).some((f) => f.user_id === u.id) ? '？' : ''; });
        return [u.name, u.login_id, cells.filter((c) => c === '○').length, cells.filter((c) => c === '' || c === '？').length, ...cells];
      });
      const ws2 = X.utils.aoa_to_sheet([head, ...rows2, [], ['○＝理解しました　？＝まだよくわからない　空欄＝未読']]);
      ws2['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 8 }, { wch: 6 }, ...pubs.map(() => ({ wch: 14 }))];
      X.utils.book_append_sheet(wb, ws2, '理解状況');
      const rows3 = S.fb.map((f) => { const a = S.ans.find((x) => x.id === f.answer_id); const q = a && S.inq.find((x) => x.id === a.inquiry_id);
        return { '質問No.': q?.id ?? '', '質問': q?.body ?? '', '回答の版': a?.version ?? '', '名前': uName(f.user_id), 'わからないところ': f.comment || '', '日時': fdt(f.created_at),
          'やりとり': S.fbm.filter((m) => m.feedback_id === f.id).map((m) => `[${fdt(m.created_at)} ${uName(m.author_id)}] ${m.body}`).join('\n'),
          '理解しました': a && hasRead(f.user_id, a) ? '○' : '' }; });
      const ws3 = X.utils.json_to_sheet(rows3.length ? rows3 : [{ '質問No.': '', '質問': '（まだありません）' }]);
      ws3['!cols'] = [8, 50, 8, 12, 50, 16, 60, 10].map((w) => ({ wch: w }));
      X.utils.book_append_sheet(wb, ws3, 'まだよくわからない');
      const d = new Date(); const name = `現場教育ナビ_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.xlsx`;
      X.writeFile(wb, name); return name;
    });
    if (r) toast(`${r} を作成しました`);
  };
};

// ---------- 起動 ----------
(async () => {
  $('#mode').textContent = 'デモ'; $('#mode').hidden = API.mode !== 'demo';
  try { await API.init(); ME = await API.session(); }
  catch (e) { console.error(e); view().innerHTML = `<div class="card"><p class="ng-text">⚠ 接続できません：${h(e.message)}</p></div>`; return; }
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
