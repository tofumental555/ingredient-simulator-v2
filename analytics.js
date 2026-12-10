/* ===== アクセス解析（Google アナリティクス4）=====
   使い方：下の GA_MEASUREMENT_ID を、GA4の「測定ID」（G- から始まる文字列）に書き換えるだけです。
   書き換えるまでは、何も読み込まず、何も送信しません。
   送るのは、ページの閲覧と「最適化を実行した」などの操作の回数だけです。
   保存したポケモン・備蓄・実績などの中身は、送りません（この端末のブラウザ内にだけ保存されます）。 */
var GA_MEASUREMENT_ID = "G-4K2MS7S88Y";

(function () {
  window.trackEvent = function () {};   // 設定前・ブラウザの「トラッキング拒否」のときは、何もしない
  var id = GA_MEASUREMENT_ID;
  if (!/^G-[A-Z0-9]{6,14}$/.test(id) || /^G-X+$/.test(id)) return;
  if (navigator.doNotTrack === "1" || window.doNotTrack === "1") return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  var s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
  document.head.appendChild(s);
  window.gtag("js", new Date());
  window.gtag("config", id);
  window.trackEvent = function (name, params) {
    try { window.gtag("event", name, params || {}); } catch (e) { /* 何もしない */ }
  };
})();
