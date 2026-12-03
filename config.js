// 現場教育ナビ 接続設定
// Publishable key は公開前提の鍵（権限はDBのRLSで守る）。Secret key は絶対に入れないこと。
window.GENBA_CONFIG = {
  supabaseUrl: 'https://jtopdoncveqlbnicsezc.supabase.co',
  supabaseAnonKey: 'sb_publishable_iWznAzbUTCWP3Uq-WLMAwQ_XhkUEbzs',
  dbSchema: 'genba',
  photoBucket: 'genba-photos',
  loginEmailDomain: 'genba-navi.local'
};
