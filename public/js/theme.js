// Ranglar chizilishidan oldin kunduzgi/tungi rejimni aniqlaymiz
(function () {
  var tg = window.Telegram && window.Telegram.WebApp;
  function apply() {
    var inTg = tg && tg.platform && tg.platform !== 'unknown';
    var dark = inTg ? tg.colorScheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    var bg = dark ? '#11162e' : '#f3f5fa';
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.content = bg;
    if (inTg) try { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); if (tg.isVersionAtLeast('7.10')) tg.setBottomBarColor(bg); } catch (e) { /* eski Telegram */ }
  }
  apply();
  if (tg && tg.onEvent) tg.onEvent('themeChanged', apply);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
})();
