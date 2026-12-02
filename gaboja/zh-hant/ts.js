/* 11/29 출시 전 점검(동우님 보드 S1 = 네 곳에 넣기): 봇 방지 — Cloudflare Turnstile(무료, 안 보이는 방식).
   가이드북 저장(POST /plan) · 메일 보내기(/send) · 출시 알림 신청(/alert) · 신청서(/intake) 요청에만 토큰(X-TS 헤더)을 붙임.
   페이지 코드는 그대로 — 여기서 fetch를 감싸서 그 네 주소의 POST에만 붙인다(alert.js 등 새 코드도 자동으로 적용).
   서버(worker.js tsOk)가 구글이 아니라 Cloudflare에 확인. 비밀키는 Worker 비밀값 TS_SECRET(tools/turnstile_secret.txt, git 제외).
   안 붙이는 곳: vztr.app·larchive.page 밖(localhost 검수 등 — 서버도 안 봄) · 사이트키 없음 · 토큰을 8초 안에 못 받으면 그냥 보냄(서버가 판단) */
(function () {
  var SITEKEY = '0x4AAAAAAGYKkUm8Kv90wzj1';   // ← Turnstile 위젯 'VZTR' 사이트키(공개용). 비어 있으면 이 파일은 아무것도 안 함
  if (!SITEKEY || !window.fetch || !/^(www\.)?(vztr\.app|larchive\.page)$/.test(location.hostname)) return;
  var PATHS = /^\/(plan|send|alert|intake|auth\/mail)$/, HOSTS = /^(www\.)?vztr\.app$|^vztr-api\.d-chive33-a29\.workers\.dev$/;
  var box = null, wid = null, ready = null, waiting = [];
  function load() {
    if (ready) return ready;
    ready = new Promise(function (ok) {
      window.vztrTsLoad = function () { ok(true); };
      var s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=vztrTsLoad'; s.async = true;
      s.onerror = function () { ok(false); };
      document.head.appendChild(s);
    });
    return ready;
  }
  function token() {
    return load().then(function (on) {
      if (!on || !window.turnstile) return '';
      return new Promise(function (ok) {
        var done = false, fin = function (t) { if (!done) { done = true; ok(t || ''); } };
        setTimeout(function () { fin(''); }, 8000);
        try {
          if (!box) { box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden'; document.body.appendChild(box); }
          if (wid == null) wid = window.turnstile.render(box, { sitekey: SITEKEY, execution: 'execute', appearance: 'interaction-only', callback: function (t) { var w = waiting; waiting = []; w.forEach(function (f) { f(t); }); }, 'error-callback': function () { var w = waiting; waiting = []; w.forEach(function (f) { f(''); }); } });
          else window.turnstile.reset(wid);   // 토큰은 한 번만 쓸 수 있음 → 요청마다 새로
          waiting.push(fin); window.turnstile.execute(wid);
        } catch (e) { fin(''); }
      });
    });
  }
  var f0 = window.fetch.bind(window);
  window.fetch = function (input, init) {
    try {
      var m = ((init && init.method) || (input && input.method) || 'GET').toUpperCase(), u = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (m === 'POST' && PATHS.test(u.pathname) && (HOSTS.test(u.hostname) || u.host === location.host)) {
        var pp = pre; pre = null;   // 미리 받아 둔 토큰(warm)이 있으면 그것부터 — 한 번만 쓰고, 4분 넘었으면 새로
        return (pp ? pp.then(function (x) { return x.t && Date.now() - x.at < 240000 ? x.t : token(); }) : token()).then(function (t) {
          if (!t) return f0(input, init);
          var o = Object.assign({}, init || {}), h = new Headers((init && init.headers) || (input && input.headers) || {});
          h.set('X-TS', t); o.headers = h;
          return f0(input, o);
        });
      }
    } catch (e) {}
    return f0(input, init);
  };
  /* 12/2 동우님 '메일 보냈어요가 늦게 뜸': 이메일 칸을 누르면(=보낼 뜻이 분명할 때) 확인을 미리 받아 둠 → 버튼 누른 뒤 기다림이 줄어듦 */
  var pre = null;
  window.VZTR_TS = { warm: function () { if (!pre) pre = token().then(function (t) { return { t: t, at: Date.now() }; }); } };
  // 미리 불러 두지 않음 — 저장·신청을 실제로 누른 사람만 Cloudflare 확인 스크립트를 받음(처리방침 '봇 방지' 문구 필요)
})();
