/* 11/19 앱 안 브라우저(카카오톡·인스타그램·라인 등)로 열리면 폰 기본 브라우저(사파리·크롬)로 넘김
   - 카카오톡: kakaotalk://web/openExternal?url= (카카오 공식 문서엔 없음, 개발자들이 쓰는 방식 — 안 되면 아래 안내 줄이 남음)
   - 라인: ?openExternalBrowser=1
   - 안드로이드 그 밖의 앱: intent:// 로 기본 브라우저 열기
   - 아이폰 그 밖의 앱(인스타그램 등): 코드로 못 넘김 → 위에 'Safari로 열기' 안내 줄 */
(function () {
  var ua = navigator.userAgent || '', url = location.href;
  var ios = /iPhone|iPad|iPod/i.test(ua), android = /Android/i.test(ua);
  var kakao = /KAKAOTALK/i.test(ua), line = /\bLine\//i.test(ua);
  var inapp = kakao || line || /Instagram|FBAN|FBAV|FB_IAB|NAVER\(inapp|DaumApps|everytimeApp|BAND\/|Snapchat|Twitter|TikTok|musical_ly|Whale\/.*inapp|; wv\)/i.test(ua);
  if (!inapp) return;
  try { if (sessionStorage.getItem('vz-ext-tried') === url) { banner(); return; } sessionStorage.setItem('vz-ext-tried', url); } catch (e) {}
  if (kakao) { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(url); }
  else if (line) { if (!/[?&]openExternalBrowser=1/.test(location.search)) { var lu = new URL(url); lu.searchParams.set('openExternalBrowser', '1'); location.replace(lu.href); } }   // 11/29 베타2 q15: 예전엔 주소 끝(# 뒤)에 붙여 결과·공유 링크(#r-·#g=)가 깨짐 → ? 자리에
  else if (android) { var u = new URL(url); location.href = 'intent://' + u.host + u.pathname + u.search + u.hash + '#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=' + encodeURIComponent(url) + ';end'; }
  setTimeout(banner, 1200);   // 넘어가지 못했으면 안내
  function banner() {
    if (document.getElementById('vzExt')) return;
    try { if (sessionStorage.getItem('vz-ext-x')) return; } catch (e) {}   // 11/29 베타2 q14: 한 번 닫으면 다른 페이지에서도 다시 안 띄움
    var go = function () {
      var b = document.createElement('div'); b.id = 'vzExt';
      b.setAttribute('style', 'position:fixed;left:12px;right:12px;top:calc(10px + env(safe-area-inset-top,0px));z-index:2147483000;background:#16171A;color:#fff;border-radius:10px;padding:11px 14px;font:600 13px/1.45 system-ui,sans-serif;display:flex;gap:10px;align-items:center;box-shadow:0 8px 24px -10px rgba(0,0,0,.5)');
      // 11/29 베타 2차: 외국어판(LINE·인스타 안)에서도 한국어로만 나오던 안내 → 주소 언어 폴더로 고름
      var lg = (location.pathname.match(/^\/(?:gaboja\/)?(en|ja|zh-hans|zh-hant)(?:\/|$)/) || [])[1] || 'ko';
      var T = {
        ko: ['오른쪽 위 <b>···</b> 또는 공유 버튼 → <b>Safari로 열기</b>를 누르면 더 잘 보여요', '오른쪽 위 <b>⋮</b> → <b>다른 브라우저로 열기</b>를 누르면 더 잘 보여요', '닫기'],
        en: ['Tap <b>···</b> or Share at the top right → <b>Open in Safari</b> for the best view', 'Tap <b>⋮</b> at the top right → <b>Open in browser</b> for the best view', 'Close'],
        ja: ['右上の <b>···</b> または共有ボタン → <b>Safariで開く</b> にすると見やすくなります', '右上の <b>⋮</b> → <b>ブラウザで開く</b> にすると見やすくなります', '閉じる'],
        'zh-hans': ['点右上角 <b>···</b> 或分享按钮 → <b>在 Safari 中打开</b>，显示效果更好', '点右上角 <b>⋮</b> → <b>在浏览器中打开</b>，显示效果更好', '关闭'],
        'zh-hant': ['點右上角 <b>···</b> 或分享按鈕 → <b>用 Safari 開啟</b>，顯示效果更好', '點右上角 <b>⋮</b> → <b>用瀏覽器開啟</b>，顯示效果更好', '關閉']
      }[lg];
      b.innerHTML = '<span style="flex:1">' + (ios ? T[0] : T[1]) + '</span><button style="all:unset;cursor:pointer;opacity:.7;font-size:18px;padding:0 4px" aria-label="' + T[2] + '">×</button>';
      b.querySelector('button').onclick = function () { b.remove(); try { sessionStorage.setItem('vz-ext-x', '1'); } catch (e) {} };
      document.body.appendChild(b);
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
})();
