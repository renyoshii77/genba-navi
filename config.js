// 現場教育ナビ 接続設定
// ・supabaseUrl / supabaseAnonKey が空のとき → デモモード（端末内に保存・架空データ）
// ・両方入れると → Supabase（クラウドDB・個人ログイン・サーバー側権限制御）で動作
// anon key は公開前提の鍵です（権限はDBのRLSで守る）。service_role key は絶対に入れないこと。
window.GENBA_CONFIG = {
  supabaseUrl: '',          // 例: 'https://xxxxxxxx.supabase.co'
  supabaseAnonKey: '',      // Publishable key（例: 'sb_publishable_...'）。Secret key は絶対に入れない
  dbSchema: 'genba',            // 現場教育ナビ専用の区画（ほかのアプリと同居するため）
  photoBucket: 'genba-photos',  // 写真の保存場所
  loginEmailDomain: 'genba-navi.local' // 内部では「ログインID@この値」で認証する（変更しないこと）
};
