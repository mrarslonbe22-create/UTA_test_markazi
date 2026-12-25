// Ranglar chizilishidan oldin kunduzgi/tungi rejimni aniqlaymiz. Foydalanuvchi tanlagan bo'lsa o'shasi, bo'lmasa Telegramniki.
(function () {
  var tg = window.Telegram && window.Telegram.WebApp, KEY = 'uta_theme';
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function apply() {
    var inTg = tg && tg.platform && tg.platform !== 'unknown', s = saved();
    var dark = s ? s === 'dark' : inTg ? tg.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    var bg = dark ? '#0b1020' : '#f4f1ea', bar = dark ? '#141b33' : '#ffffff';
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.content = bg;
    if (inTg) try { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); if (tg.isVersionAtLeast('7.10')) tg.setBottomBarColor(bar); } catch (e) { /* eski Telegram */ }
  }
  window.utaTheme = function () {
    try { localStorage.setItem(KEY, document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); } catch (e) { /* xotira yopiq */ }
    apply(); return document.documentElement.dataset.theme;
  };
  apply();
  if (tg && tg.onEvent) tg.onEvent('themeChanged', apply);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
})();
