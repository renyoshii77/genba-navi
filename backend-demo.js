// =====================================================================
// デモ用バックエンド（端末内 localStorage に保存・架空データ）
// 本番は backend-supabase.js を使い、権限はサーバー（RLS・RPC）で強制される。
// このファイルは同じルールを端末内で再現した「試作確認用」。
// =====================================================================
(function () {
  const KEY = 'genba-navi-qa-demo-v4', SKEY = 'genba-navi-qa-demo-session';
  const iso = (d = 0) => new Date(Date.now() - d * 864e5).toISOString();
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const STAFF = ['answerer', 'admin'];
  const mem = {};
  const ls = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return mem[k] ?? null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { mem[k] = v; } },
    del: (k) => { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } },
  };

  function seed() {
    const db = { seq: {}, users: [], categories: [], inquiries: [], answers: [], reads: [], attachments: [], votes: [], feedback: [], audit_logs: [] };
    const id = (t) => (db.seq[t] = (db.seq[t] || 0) + 1);
    const U = (key, login_id, name, role, active = true) => db.users.push({ id: 'u-' + key, login_id, name, role, active });
    U('w001', 'yamada', '山田 太郎', 'worker'); U('w002', 'sato', '佐藤 花子', 'worker'); U('w003', 'suzuki', '鈴木 一郎', 'worker'); U('w004', 'ito', '伊藤 美咲', 'worker');
    U('t001', 'tanaka', '田中 教子', 'answerer'); U('a001', 'kanri', '管理 次郎', 'admin');
    U('w005', 'kobayashi', '小林 健', 'worker', false); db.users[db.users.length - 1].created_at = iso(1);   // 新規登録して承認待ちの例
    // 工程（質問の分類）
    ["一般", "新ライン", "瓶カートナー", "瓶全般", "その他"].forEach((name, i) => db.categories.push({ id: id('categories'), name, sort: i + 1 }));
    // 瓶グループで集めた「わからないこと」一覧（すべて回答待ち・登録者は管理者）
    const QS = [[1, "誤記の書き方"], [1, "作業室清掃記録の書き方\n（補足：長期の期間も）"], [1, "機器清掃記録の書き方\n（補足：長期の期間も）"], [1, "収率の入力方法"], [1, "日常点検記録の書き方"], [1, "製造出来高伝票の書き方"], [1, "カートナー作業記録の発行方法"], [1, "カートナー作業記録の書き方"], [1, "資材準備ステータスの書き方"], [1, "追加入出庫伝票の書き方"], [2, "機械立ち上げ：瓶洗浄\n（補足：あれば便利）"], [2, "機械立ち上げ：包装"], [2, "機械立ち上げ：充填"], [2, "品種切替：ラベラー\n（補足：画面操作だけでも\n（他は機械設定表見ればわかるため））"], [2, "品種切替：瓶洗浄"], [2, "品種切替：カートナー"], [2, "品種切替：系外排出"], [2, "品種切替：オートチェッカー"], [2, "品種切替：充填"], [2, "瓶洗浄 不要PKの扱い方"], [2, "日常点検(ラベル機） 印のつけ方\n（補足：線と点の違いなど）"], [2, "作業終了時のスマホ写真送信内容"], [2, "包装側の再加工手順"], [2, "充填側の再加工手順"], [2, "リョウシンJV錠９３錠の外箱・PK入数と検体数\n（補足：あれば便利）"], [2, "クラシエ６０錠の外箱・PK入数と検体数"], [2, "クラシエ１２０錠の外箱・PK入数と検体数"], [2, "クラシエ２４０錠の外箱・PK入数と検体数"], [3, "機械立ち上げ：カートナー\n（補足：あれば便利）"], [3, "品種切替：カートナー\n（補足：画面操作だけでも）"], [3, "品種切替：オートチェッカー"], [3, "品種切替：印字カメラ"], [3, "PCの操作方法\n（補足：次の日の準備）"], [3, "異常停止時の用紙の書き方\n（補足：下線部正しい名称で）"], [3, "作業終了時のスマホ写真送信内容"], [3, "再加工手順"], [3, "メジコン（シオノギ全般？）添付文書準備束数\n（補足：2025/07/17瓶グループLINK\n大きいケース：４束\n小さいケース：２束 で統一）"], [4, "カートナー：メルト温度の確認方法"], [4, "カートナー：メルトタイマー設定方法"], [4, "印字検査カメラ：文字の辞書登録方法"], [4, "瓶NGラベルの正しい貼り方"], [4, "インクジェット洗浄方法\n（補足：この部分には液をかけない等）"], [4, "専用タローの内訳\n（補足：白１～１５は１階CR，白１６～３０は１階SCR\nオレンジは１～２０錠剤運搬用）"]];
    QS.forEach(([cat, body], i) => {
      const t = new Date(Date.now() - (QS.length - i) * 60000).toISOString();
      db.inquiries.push({ id: id('inquiries'), user_id: 'u-a001', category_id: cat, body, status: 'open', created_at: t, updated_at: t });
    });
    // 補足欄に答えが書いてあった2件は、その内容で回答済みにしておく（デモ用）
    [['メジコン', '2025/07/17 瓶グループLINKより：大きいケースは4束、小さいケースは2束で統一です。', false, ['u-w001', 'u-w002']],
     ['専用タロー', '白1〜15は1階CR、白16〜30は1階SCR。オレンジ1〜20は錠剤運搬用です。', true, ['u-w003']]].forEach(([key, ans, must, readBy]) => {
      const q = db.inquiries.find((x) => x.body.startsWith(key)); if (!q) return;
      const aid = id('answers'); const t = new Date(Date.now() - 3600e3).toISOString();
      db.answers.push({ id: aid, inquiry_id: q.id, version: 1, kind: 'answer', body: ans, author_id: 'u-a001', created_at: t });
      Object.assign(q, { status: 'answered', must_read: must, updated_at: t });
      readBy.forEach((u) => db.reads.push({ user_id: u, answer_id: aid, read_at: t }));
    });
    return db;
  }

  let db; let meId = null;
  try { db = JSON.parse(ls.get(KEY)) || seed(); } catch (e) { db = seed(); }
  ['attachments', 'votes', 'feedback', 'fbmsgs'].forEach((k) => { db[k] = db[k] || []; });
  db.inquiries.forEach((q) => { q.hidden = !!q.hidden; q.must_read = !!q.must_read; q.hidden_reason = q.hidden_reason || null; });
  db.users.forEach((u) => { u.must_change_pw = !!u.must_change_pw; });
  const save = () => {
    const s = JSON.stringify(db);
    if (s.length > 4.5e6) throw new Error('この端末のデモ保存容量がいっぱいです。デモデータを初期化してください');
    ls.set(KEY, s);
  };
  save();
  const nid = (t) => (db.seq[t] = (db.seq[t] || 0) + 1);
  const me = () => db.users.find((u) => u.id === meId && u.active) || null;
  const isStaff = () => STAFF.includes(me()?.role);
  const needLogin = () => { if (!me()) throw new Error('ログインしてください'); };
  const needStaff = () => { needLogin(); if (!isStaff()) throw new Error('権限がありません'); };
  const needAdmin = () => { needLogin(); if (me().role !== 'admin') throw new Error('権限がありません'); };
  const audit = (table, row_id, action, old_data, new_data) => db.audit_logs.push({ id: nid('audit_logs'), at: iso(), actor: meId, actor_name: me()?.name || null, table_name: table, row_id: String(row_id), action, old_data: old_data && clone(old_data), new_data: new_data && clone(new_data) });
  const ins = (t, row) => { db[t].push(row); audit(t, row.id ?? row.answer_id, 'INSERT', null, row); return row; };
  const upd = (t, row, patch) => { const old = clone(row); Object.assign(row, patch); audit(t, row.id, 'UPDATE', old, row); };
  const canSeeQ = (q) => !!q && (isStaff() || q.user_id === meId || (['open', 'answered'].includes(q.status) && !q.hidden));
  const canSeeA = (a) => { if (!a) return false; if (isStaff()) return true; const q = db.inquiries.find((x) => x.id === a.inquiry_id); return !!q && (q.user_id === meId || (q.status === 'answered' && !q.hidden && a.kind === 'answer')); };
  const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  const latest = (qid) => db.answers.filter((a) => a.inquiry_id === qid).sort((a, b) => b.version - a.version)[0];

  window.DemoBackend = {
    mode: 'demo',
    async init() { meId = ls.get(SKEY); if (!me()) meId = null; },
    async session() { return me() ? clone(me()) : null; },
    async login(code, pw) {
      const u = db.users.find((x) => x.login_id === String(code).trim().toLowerCase());
      if (!u || pw !== (u.password || 'demo1234')) throw new Error('ログインIDまたはパスワードが違います');
      if (!u.active) throw new Error('管理者の承認待ちか、無効になっています。管理者に確認してください');
      meId = u.id; ls.set(SKEY, u.id); return clone(u);
    },
    async logout() { meId = null; ls.del(SKEY); },
    async resetDemo() { db = seed(); save(); meId = null; ls.del(SKEY); },
    demoAccounts() { return clone(db.users.filter((u) => u.active && !u.password)); },

    async listCategories() { needLogin(); return clone([...db.categories].sort((a, b) => a.sort - b.sort)); },
    async addCategory(name) {
      needStaff(); const n = String(name || '').trim().replace(/\s+/g, ' ');
      if (!n) throw new Error('工程名を入力してください');
      if (db.categories.some((c) => c.name === n)) throw new Error('同じ名前の工程があります');
      const c = ins('categories', { id: nid('categories'), name: n, sort: db.categories.length + 1 }); save(); return clone(c);
    },
    async listUsers() { needLogin(); return clone(isStaff() ? db.users : [me()]); },
    async updateUser(id, { name, role, active }) {
      needAdmin(); if (id === meId && (role !== 'admin' || !active)) throw new Error('自分自身の権限変更・無効化はできません');
      if (!name?.trim()) throw new Error('氏名を入力してください');
      const u = db.users.find((x) => x.id === id); if (!u) throw new Error('ユーザーが見つかりません');
      upd('users', u, { name: name.trim(), role, active, updated_at: iso() }); save();
    },
    // 新規登録（本人がIDを決める）→ 管理者の承認待ち
    async signUp({ login_id, name, password }) {
      const id = String(login_id || '').trim().toLowerCase();
      if (!/^[a-z0-9_-]{3,20}$/.test(id)) throw new Error('ログインIDは半角英数字・_・- の3〜20文字です');
      if (!String(name || '').trim()) throw new Error('名前を入力してください');
      if (String(password || '').length < 8) throw new Error('パスワードは8文字以上にしてください');
      if (db.users.some((u) => u.login_id === id)) throw new Error('このログインIDは使われています。別のIDにしてください');
      const first = !db.users.length;
      const t = iso(); db.users.push({ id: 'u-' + Date.now().toString(36), login_id: id, name: String(name).trim(), role: first ? 'admin' : 'worker', active: first, password, created_at: t, updated_at: t });
      audit('users', id, 'INSERT', null, { login_id: id, name, active: first }); save();
      return { active: first };
    },

    async listInquiries() { needLogin(); return clone(db.inquiries.filter(canSeeQ)); },
    async listAnswers() {
      needLogin();
      return clone(db.answers.filter((a) => {
        if (isStaff()) return true;
        return canSeeA(a);
      }));
    },
    async listReads() { needLogin(); return clone(db.reads.filter((r) => isStaff() || r.user_id === meId)); },
    async createInquiry({ category_id, body }) {
      needLogin(); if (!category_id) throw new Error('工程を選んでください'); if (!body?.trim()) throw new Error('質問内容を入力してください');
      const q = ins('inquiries', { id: nid('inquiries'), user_id: meId, category_id, body: body.trim(), status: 'open', created_at: iso(), updated_at: iso() });
      save(); return q.id;
    },
    async respond(inquiry_id, body, kind) {
      needStaff(); if (!body?.trim()) throw new Error('回答を入力してください');
      const q = db.inquiries.find((x) => x.id === inquiry_id); if (!q) throw new Error('質問が見つかりません');
      const version = (latest(inquiry_id)?.version || 0) + 1;
      ins('answers', { id: nid('answers'), inquiry_id, version, kind, body: body.trim(), author_id: meId, created_at: iso() });
      const aid = db.answers[db.answers.length - 1].id;
      upd('inquiries', q, { status: kind === 'answer' ? 'answered' : 'referred', updated_at: iso() }); save();
      return aid;
    },
    async markRead(answer_id) {
      needLogin(); const a = db.answers.find((x) => x.id === answer_id);
      const q = a && db.inquiries.find((x) => x.id === a.inquiry_id);
      if (!a || a.kind !== 'answer' || q.status !== 'answered' || q.hidden || latest(q.id).id !== a.id) throw new Error('最新の回答のみ確認できます');
      if (!db.reads.some((r) => r.user_id === meId && r.answer_id === answer_id)) ins('reads', { user_id: meId, answer_id, read_at: iso() });
      save();
    },
    // 写真（デモでは縮小済み画像をそのまま端末に保存）
    async listAttachments() {
      needLogin();
      return clone(db.attachments.filter((t) => canSeeQ(db.inquiries.find((q) => q.id === t.inquiry_id)) && (t.answer_id == null || canSeeA(db.answers.find((a) => a.id === t.answer_id)))));
    },
    async addPhotos(inquiry_id, answer_id, blobs = [], keepPaths = []) {
      needLogin();
      const q = db.inquiries.find((x) => x.id === inquiry_id); if (!q) throw new Error('質問が見つかりません');
      if (answer_id == null ? !(q.user_id === meId || isStaff()) : !isStaff()) throw new Error('権限がありません');
      const count = () => db.attachments.filter((t) => t.inquiry_id === inquiry_id && (t.answer_id ?? null) === (answer_id ?? null)).length;
      if (count() + blobs.length + keepPaths.length > 10) throw new Error('写真は10枚までです');
      const backup = clone(db);
      try {
        for (const path of keepPaths) ins('attachments', { id: nid('attachments'), inquiry_id, answer_id: answer_id ?? null, path, created_by: meId, created_at: iso() });
        for (const b of blobs) ins('attachments', { id: nid('attachments'), inquiry_id, answer_id: answer_id ?? null, path: await toDataUrl(b), created_by: meId, created_at: iso() });
        save();
      } catch (e) { db = backup; throw e; }
    },
    async photoUrls(paths) { return Object.fromEntries(paths.map((p) => [p, p])); },

    // 同じく知りたい
    async listVotes() { needLogin(); return clone(db.votes.filter((v) => canSeeQ(db.inquiries.find((q) => q.id === v.inquiry_id)))); },
    async toggleVote(inquiry_id) {
      needLogin(); const q = db.inquiries.find((x) => x.id === inquiry_id);
      const i = db.votes.findIndex((v) => v.user_id === meId && v.inquiry_id === inquiry_id);
      if (i >= 0) { const [v] = db.votes.splice(i, 1); audit('votes', inquiry_id, 'DELETE', v, null); }
      else { if (!q || !['open', 'answered'].includes(q.status) || q.hidden) throw new Error('この質問には押せません'); ins('votes', { user_id: meId, inquiry_id, created_at: iso() }); }
      save();
    },

    // まだよくわからない
    async listFeedback() { needLogin(); return clone(db.feedback.filter((f) => isStaff() || f.user_id === meId)); },
    async sendFeedback(answer_id, comment) {
      needLogin(); const a = db.answers.find((x) => x.id === answer_id); const q = a && db.inquiries.find((x) => x.id === a.inquiry_id);
      if (!a || a.kind !== 'answer' || q.status !== 'answered' || q.hidden || latest(q.id).id !== a.id) throw new Error('最新の回答にのみ送れます');
      if (db.feedback.some((f) => f.user_id === meId && f.answer_id === answer_id)) throw new Error('この回答には送信済みです');
      ins('feedback', { id: nid('feedback'), answer_id, user_id: meId, comment: String(comment || '').trim() || null, created_at: iso() }); save();
    },
    // 「まだよくわからない」のやりとり
    async listFeedbackMessages() {
      needLogin(); const mine = new Set(db.feedback.filter((f) => f.user_id === meId).map((f) => f.id));
      return clone(db.fbmsgs.filter((m) => isStaff() || mine.has(m.feedback_id)));
    },
    async sendFeedbackMessage(feedback_id, body) {
      needLogin(); const f = db.feedback.find((x) => x.id === feedback_id); if (!f) throw new Error('見つかりません');
      if (!isStaff() && f.user_id !== meId) throw new Error('権限がありません');
      if (!String(body || '').trim()) throw new Error('内容を入力してください');
      ins('fbmsgs', { id: nid('fbmsgs'), feedback_id, author_id: meId, body: String(body).trim(), created_at: iso() }); save();
    },
    // 質問の修正・取り消し・非表示・必読
    async editInquiry(id, body, category_id) {
      needLogin(); const q = db.inquiries.find((x) => x.id === id); if (!q) throw new Error('質問が見つかりません');
      if (!isStaff()) { if (q.user_id !== meId) throw new Error('権限がありません'); if (q.status !== 'open') throw new Error('回答が付いた質問は、回答者だけが修正できます'); }
      if (!String(body || '').trim()) throw new Error('質問内容を入力してください');
      upd('inquiries', q, { body: String(body).trim(), category_id: category_id || q.category_id, updated_at: iso() }); save();
    },
    async withdrawInquiry(id) {
      needLogin(); const q = db.inquiries.find((x) => x.id === id);
      if (!q || q.user_id !== meId || q.status !== 'open') throw new Error('取り消せるのは、回答前の自分の質問だけです');
      upd('inquiries', q, { status: 'withdrawn', updated_at: iso() }); save();
    },
    async setInquiryFlags(id, { hidden = null, must_read = null, reason = null }) {
      needStaff(); const q = db.inquiries.find((x) => x.id === id); if (!q) throw new Error('質問が見つかりません');
      if (hidden === true && !String(reason || '').trim()) throw new Error('非表示にする理由を入力してください');
      const p = { updated_at: iso() };
      if (hidden !== null) { p.hidden = hidden; p.hidden_reason = hidden ? String(reason).trim() : null; }
      if (must_read !== null) p.must_read = must_read;
      upd('inquiries', q, p); save();
    },
    async deleteInquiry(id) {
      needAdmin(); const q = db.inquiries.find((x) => x.id === id); if (!q) throw new Error('質問が見つかりません');
      const aids = db.answers.filter((a) => a.inquiry_id === id).map((a) => a.id);
      const rm = (t, f) => { db[t].filter(f).forEach((r) => audit(t, r.id ?? r.answer_id ?? r.inquiry_id, 'DELETE', r, null)); db[t] = db[t].filter((r) => !f(r)); };
      const fids = db.feedback.filter((f) => aids.includes(f.answer_id)).map((f) => f.id);
      rm('fbmsgs', (m) => fids.includes(m.feedback_id));
      rm('reads', (r) => aids.includes(r.answer_id)); rm('feedback', (r) => aids.includes(r.answer_id));
      rm('attachments', (t) => t.inquiry_id === id); rm('answers', (a) => a.inquiry_id === id);
      rm('votes', (v) => v.inquiry_id === id); rm('inquiries', (x) => x.id === id);
      save();
    },
    // パスワード
    async resetPassword(user_id, password) {
      needAdmin(); if (String(password || '').length < 8) throw new Error('パスワードは8文字以上にしてください');
      const u = db.users.find((x) => x.id === user_id); if (!u) throw new Error('ユーザーが見つかりません');
      u.password = password; upd('users', u, { must_change_pw: true, updated_at: iso() }); save();
    },
    async changePassword(current, next) {
      needLogin(); const u = me();
      if (current !== (u.password || 'demo1234')) throw new Error('今のパスワードが違います');
      if (String(next || '').length < 8) throw new Error('新しいパスワードは8文字以上にしてください');
      u.password = next; upd('users', u, { must_change_pw: false }); save(); return clone(u);
    },
    async listAudit() { needAdmin(); return clone([...db.audit_logs].reverse().slice(0, 300)); },
  };
})();
