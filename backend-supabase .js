// =====================================================================
// 本番用バックエンド（Supabase：PostgreSQL + 認証）
// 権限チェックはすべて DB 側（RLS ポリシーと RPC 関数）で行われる。
// =====================================================================
(function () {
  const cfg = window.GENBA_CONFIG || {};
  let sb = null, me = null;
  const PHOTO_BUCKET = cfg.photoBucket || 'genba-photos';
  const msg = (e) => {
    const m = e?.message || String(e);
    if (/Invalid login credentials/i.test(m)) return 'ログインIDまたはパスワードが違います';
    if (/already registered|already been registered/i.test(m)) return 'このログインIDは使われています。別のIDにしてください';
    if (/Signups not allowed/i.test(m)) return '現在、新規登録は受け付けていません。管理者に確認してください';
    if (/Password should be/i.test(m)) return 'パスワードは8文字以上にしてください';
    if (/profiles_login_id_check|Database error saving new user/i.test(m)) return 'ログインIDは半角英数字・_・- の3〜20文字です';
    if (/row-level security|permission denied/i.test(m)) return '権限がありません';
    if (/duplicate key/i.test(m)) return '既に登録されています';
    if (/Failed to fetch|NetworkError/i.test(m)) return '通信できません。電波状況を確認してください';
    return m;
  };
  const chk = (r) => { if (r.error) throw new Error(msg(r.error)); return r.data; };
  async function loadMe(uid) {
    const p = chk(await sb.from('profiles').select('*').eq('id', uid).maybeSingle());
    if (!p || !p.active) { await sb.auth.signOut(); me = null; throw new Error('管理者の承認待ちか、無効になっています。管理者に確認してください'); }
    return (me = p);
  }

  window.SupabaseBackend = {
    mode: 'supabase',
    async init() {
      // Supabase の部品は同じサイト内の supabase.js から読む（外部サイトより速く、2回目以降はスマホに保存される）
      if (!window.supabase?.createClient) {
        await new Promise((ok) => { const s = document.createElement('script'); s.src = 'supabase.js?v=2.120.0'; s.onload = ok; s.onerror = ok; document.head.appendChild(s); });
      }
      const { createClient } = window.supabase?.createClient ? window.supabase : await import('https://esm.sh/@supabase/supabase-js@2');
      sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, storageKey: 'genba-navi-auth' }, db: { schema: cfg.dbSchema || 'genba' } });
      const { data } = await sb.auth.getSession();
      if (data.session) { try { await loadMe(data.session.user.id); } catch (e) { me = null; } }
    },
    async session() { return me; },
    async login(code, pw) {
      const r = await sb.auth.signInWithPassword({ email: `${String(code).trim().toLowerCase()}@${cfg.loginEmailDomain}`, password: pw });
      if (r.error) throw new Error(msg(r.error));
      return loadMe(r.data.user.id);
    },
    async logout() { await sb.auth.signOut(); me = null; },
    demoAccounts() { return []; },

    async listCategories() { return chk(await sb.from('categories').select('*').order('sort').order('id')); },
    async addCategory(name) { return chk(await sb.from('categories').insert({ name: String(name).trim().replace(/\s+/g, ' '), sort: 50 }).select().single()); },
    async listUsers() { return chk(await sb.from('profiles').select('*').order('login_id')); },
    async updateUser(id, { name, role, active }) { chk(await sb.rpc('admin_update_user', { p_id: id, p_name: name, p_role: role, p_active: active })); },
    async signUp({ login_id, name, password }) {
      const id = String(login_id || '').trim().toLowerCase();
      if (!/^[a-z0-9_-]{3,20}$/.test(id)) throw new Error('ログインIDは半角英数字・_・- の3〜20文字です');
      if (!String(name || '').trim()) throw new Error('名前を入力してください');
      if (String(password || '').length < 8) throw new Error('パスワードは8文字以上にしてください');
      const r = await sb.auth.signUp({ email: `${id}@${cfg.loginEmailDomain}`, password, options: { data: { name: String(name).trim() } } });
      if (r.error) throw new Error(msg(r.error));
      let active = false;
      if (r.data.session) {
        const p = (await sb.from('profiles').select('active').eq('id', r.data.user.id).maybeSingle()).data;
        active = !!p?.active;
        if (active) me = (await sb.from('profiles').select('*').eq('id', r.data.user.id).single()).data;
        else await sb.auth.signOut();
      }
      return { active };
    },

    async listInquiries() { return chk(await sb.from('inquiries').select('*').order('created_at', { ascending: false })); },
    async listAnswers() { return chk(await sb.from('answers').select('*').order('version')); },
    async listReads() { return chk(await sb.from('answer_reads').select('*')); },
    async createInquiry({ category_id, body }) {
      return chk(await sb.from('inquiries').insert({ user_id: me.id, category_id, body: body.trim(), status: 'open' }).select('id').single()).id;
    },
    async respond(inquiry_id, body, kind) { return chk(await sb.rpc('respond', { p_inquiry_id: inquiry_id, p_body: body, p_kind: kind })); },
    async listAttachments() { return chk(await sb.from('attachments').select('*').order('id')); },
    async addPhotos(inquiry_id, answer_id, blobs = [], keepPaths = []) {
      const rows = keepPaths.map((path) => ({ inquiry_id, answer_id: answer_id ?? null, path, created_by: me.id }));
      for (const b of blobs) {
        const path = `${me.id}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.jpg`;
        chk(await sb.storage.from(PHOTO_BUCKET).upload(path, b, { contentType: 'image/jpeg', upsert: false }));
        rows.push({ inquiry_id, answer_id: answer_id ?? null, path, created_by: me.id });
      }
      if (rows.length) chk(await sb.from('attachments').insert(rows));
    },
    async photoUrls(paths) {
      if (!paths.length) return {};
      const r = await sb.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
      return Object.fromEntries((r.data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
    },
    async listVotes() { return chk(await sb.from('inquiry_votes').select('*')); },
    async toggleVote(inquiry_id) {
      const mine = chk(await sb.from('inquiry_votes').select('inquiry_id').eq('user_id', me.id).eq('inquiry_id', inquiry_id));
      if (mine.length) chk(await sb.from('inquiry_votes').delete().eq('user_id', me.id).eq('inquiry_id', inquiry_id));
      else chk(await sb.from('inquiry_votes').insert({ user_id: me.id, inquiry_id }));
    },
    async listFeedbackMessages() { return chk(await sb.from('feedback_messages').select('*').order('id')); },
    async sendFeedbackMessage(feedback_id, body) { chk(await sb.from('feedback_messages').insert({ feedback_id, author_id: me.id, body: String(body || '').trim() })); },
    async listFeedback() { return chk(await sb.from('answer_feedback').select('*')); },
    async sendFeedback(answer_id, comment) { chk(await sb.from('answer_feedback').insert({ answer_id, user_id: me.id, comment: String(comment || '').trim() || null })); },
    async markRead(answer_id) { chk(await sb.from('answer_reads').upsert({ user_id: me.id, answer_id }, { onConflict: 'user_id,answer_id', ignoreDuplicates: true })); },
    async editInquiry(id, body, category_id) { chk(await sb.rpc('edit_inquiry', { p_id: id, p_body: body, p_category_id: category_id || null })); },
    async withdrawInquiry(id) { chk(await sb.rpc('withdraw_inquiry', { p_id: id })); },
    async setInquiryFlags(id, { hidden = null, must_read = null, reason = null }) {
      chk(await sb.rpc('set_inquiry_flags', { p_id: id, p_hidden: hidden, p_must_read: must_read, p_reason: reason }));
    },
    async deleteInquiry(id) {
      const paths = chk(await sb.rpc('admin_delete_inquiry', { p_id: id })) || [];
      const list = paths.map((p) => (typeof p === 'string' ? p : Object.values(p)[0])).filter(Boolean);
      if (list.length) await sb.storage.from(PHOTO_BUCKET).remove(list);   // 写真ファイルの削除（失敗しても質問は消えている）
    },
    async resetPassword(user_id, password) { chk(await sb.rpc('admin_reset_password', { p_user_id: user_id, p_password: password })); },
    async changePassword(current, next) {
      if (String(next || '').length < 8) throw new Error('新しいパスワードは8文字以上にしてください');
      const check = await sb.auth.signInWithPassword({ email: `${me.login_id}@${cfg.loginEmailDomain}`, password: current });
      if (check.error) throw new Error('今のパスワードが違います');
      const r = await sb.auth.updateUser({ password: next });
      if (r.error) throw new Error(msg(r.error));
      chk(await sb.rpc('clear_must_change_pw'));
      return loadMe(me.id);
    },
    async listAudit() { return chk(await sb.from('audit_logs').select('*').order('at', { ascending: false }).limit(300)); },
  };
})();
