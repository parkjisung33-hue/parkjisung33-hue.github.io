/* 11/30 계정·로그인 시트 — 가이드북(index)·테스트(start) 같이 씀 (동우님 보드 D1~D6: 카카오 · 구글 · 이메일 링크, 비밀번호 저장 X)
   - 서버 = 같은 주소 /auth/*(server/worker.js '계정·로그인' 절). 스위치 AUTH_ON이 꺼져 있거나 vztr.app이 아니면 on = false → 아무것도 안 보임
   - 쓰는 법: VZTR_AUTH.ready.then(s => s.on, s.user) · VZTR_AUTH.open({ next, why }) 로그인 시트 · VZTR_AUTH.account() 내 계정 시트
   - 로그인하고 돌아오면(#login=kakao|google|mail) 이 기기 가이드북(vztr-cloud의 id·열쇠)을 계정에 자동으로 붙임(보드 D4) → document 'vztr-auth' 이벤트
   - 글은 이 파일 안 언어표(alert.js와 같은 방식, data-noi18n) · 카카오·구글 버튼 = 각 사 로그인 버튼 디자인 가이드(카카오 #FEE500·검정 말풍선 / 구글 흰 바탕·G 로고) */
(() => {
  const lg = () => window.VZTR_LANG || 'ko', LIVE = /^(www\.)?vztr\.app$/.test(location.hostname);
  const LS = {
    ko: { ing: '보내는 중…', age: '만 14세 이상이에요', ageN: '만 14세 이상만 로그인할 수 있어요.', h: '로그인', s: '여행 파트너와 일정을 같이 짜고, 어디서든 열어 봐요.', k: '카카오 로그인', g: 'Google 계정으로 로그인', or: '또는 이메일로', ph: '이메일 주소', mg: '로그인 링크 받기',
      sent: '메일을 보냈어요. 15분 안에 메일 속 버튼을 눌러 주세요.', bad: '이메일 주소를 확인해 주세요.', day: '오늘 메일이 몰렸어요. 카카오나 구글로 로그인해 주세요.', lim: '이 주소로 오늘 너무 많이 보냈어요. 내일 다시 해 주세요.', err: '보내지 못했어요. 잠시 뒤 다시 해 주세요.',
      note: '이름·프로필 사진·고유 ID만 받고, 이메일은 저장 안 해요.', pv: '처리방침', close: '닫기',
      me: '내 계정', via: { kakao: '카카오로 로그인됨', google: 'Google로 로그인됨', mail: '이메일로 로그인됨' }, plans: '내 일정', none: '아직 계정에 붙은 일정이 없어요.', open: '열기', out: '로그아웃', del: '계정 지우기',
      delQ: '계정을 지울까요? 내가 만든 가이드북도 서버에서 지워져요. 되돌릴 수 없어요.', delY: '지우기', delN: '그대로 두기', delOk: '계정을 지웠어요.', outOk: '로그아웃했어요.',
      okIn: { kakao: '카카오로 로그인했어요', google: 'Google로 로그인했어요', mail: '이메일로 로그인했어요' }, hint: '링크는 15분 동안 한 번만 쓸 수 있어요.', failLink: '링크가 만료됐거나 이미 쓴 링크예요. 새 링크를 받아 주세요.', fail: '로그인하지 못했어요. 다시 해 주세요.', claimed: '이 기기 일정 {n}개를 계정에 붙였어요', role: { own: '내가 만듦', edit: '같이 고침' } },
    en: { ing: 'Sending…', age: 'I’m 14 or older', ageN: 'You must be 14 or older to sign in.', h: 'Sign in', s: 'Plan with your travel buddy, open it anywhere.', k: 'Login with Kakao', g: 'Sign in with Google', or: 'or with email', ph: 'Email address', mg: 'Email me a sign-in link',
      sent: 'Check your inbox and tap the button within 15 minutes.', bad: 'Check your email address.', day: 'Too many emails today. Please sign in with Kakao or Google.', lim: 'Too many links to this address today. Try again tomorrow.', err: 'Couldn’t send. Please try again shortly.',
      note: 'We get your name, photo and an ID only. Emails aren’t stored.', pv: 'Privacy', close: 'Close',
      me: 'My account', via: { kakao: 'Signed in with Kakao', google: 'Signed in with Google', mail: 'Signed in with email' }, plans: 'My trips', none: 'No trips on your account yet.', open: 'Open', out: 'Sign out', del: 'Delete account',
      delQ: 'Delete your account? Guidebooks you made are deleted from our server too. This can’t be undone.', delY: 'Delete', delN: 'Keep it', delOk: 'Account deleted.', outOk: 'Signed out.',
      okIn: { kakao: 'Signed in with Kakao', google: 'Signed in with Google', mail: 'Signed in with email' }, hint: 'Links work once and expire in 15 minutes.', failLink: 'That link has expired or was already used. Please get a new one.', fail: 'Couldn’t sign you in. Please try again.', claimed: 'Added {n} trips from this device to your account', role: { own: 'Mine', edit: 'Shared' } },
    ja: { ing: '送信中…', age: '14歳以上です', ageN: 'ログインできるのは14歳以上の方のみです。', h: 'ログイン', s: '旅の仲間と旅程を作り、どこでも開けます。', k: 'カカオでログイン', g: 'Google でログイン', or: 'またはメールで', ph: 'メールアドレス', mg: 'ログインリンクを受け取る',
      sent: 'メールを送りました。15分以内にメールのボタンを押してください。', bad: 'メールアドレスをご確認ください。', day: '本日はメールが混み合っています。カカオかGoogleでログインしてください。', lim: 'このアドレスへの送信が本日上限に達しました。明日もう一度お試しください。', err: '送信できませんでした。しばらくしてからもう一度お試しください。',
      note: '名前・プロフィール写真・IDのみ受け取り、メールは保存しません。', pv: 'プライバシー', close: '閉じる',
      me: 'マイアカウント', via: { kakao: 'カカオでログイン中', google: 'Googleでログイン中', mail: 'メールでログイン中' }, plans: 'マイ旅程', none: 'アカウントに登録された旅程はまだありません。', open: '開く', out: 'ログアウト', del: 'アカウントを削除',
      delQ: 'アカウントを削除しますか？作成したガイドブックもサーバーから削除されます。元に戻せません。', delY: '削除する', delN: 'やめる', delOk: 'アカウントを削除しました。', outOk: 'ログアウトしました。',
      okIn: { kakao: 'カカオでログインしました', google: 'Googleでログインしました', mail: 'メールでログインしました' }, hint: 'リンクは15分間、1回だけ使えます。', failLink: 'リンクの有効期限が切れたか、すでに使われています。新しいリンクを受け取ってください。', fail: 'ログインできませんでした。もう一度お試しください。', claimed: 'この端末の旅程{n}件をアカウントに登録しました', role: { own: '自分で作成', edit: '共同編集' } },
    'zh-hans': { ing: '发送中…', age: '我已年满14岁', ageN: '年满14岁才能登录。', h: '登录', s: '和旅伴一起排行程，随时随地打开。', k: 'Kakao 登录', g: '使用 Google 登录', or: '或用邮箱', ph: '邮箱地址', mg: '发送登录链接',
      sent: '邮件已发送，请在15分钟内点击邮件里的按钮。', bad: '请检查邮箱地址。', day: '今天邮件太多了，请用 Kakao 或 Google 登录。', lim: '今天给这个邮箱发得太多了，请明天再试。', err: '没能发送，请稍后再试。',
      note: '只接收名字、头像和 ID，不保存邮箱。', pv: '隐私政策', close: '关闭',
      me: '我的账号', via: { kakao: '已用 Kakao 登录', google: '已用 Google 登录', mail: '已用邮箱登录' }, plans: '我的行程', none: '账号里还没有行程。', open: '打开', out: '退出登录', del: '删除账号',
      delQ: '要删除账号吗？你创建的指南也会从服务器删除，无法恢复。', delY: '删除', delN: '保留', delOk: '账号已删除。', outOk: '已退出登录。',
      okIn: { kakao: '已用 Kakao 登录', google: '已用 Google 登录', mail: '已用邮箱登录' }, hint: '链接15分钟内有效，只能使用一次。', failLink: '链接已过期或已被使用，请重新获取。', fail: '没能登录，请再试一次。', claimed: '已把这台设备上的 {n} 个行程加入账号', role: { own: '我创建的', edit: '共同编辑' } },
    'zh-hant': { ing: '寄送中…', age: '我已年滿14歲', ageN: '年滿14歲才能登入。', h: '登入', s: '和旅伴一起排行程，隨時隨地打開。', k: 'Kakao 登入', g: '使用 Google 登入', or: '或用電子郵件', ph: '電子郵件地址', mg: '寄送登入連結',
      sent: '信已寄出，請在15分鐘內按下信中的按鈕。', bad: '請確認電子郵件地址。', day: '今天寄信量太多了，請用 Kakao 或 Google 登入。', lim: '今天寄到這個信箱的次數太多了，請明天再試。', err: '沒能寄出，請稍後再試。',
      note: '只接收名字、大頭貼和 ID，不保存電子郵件。', pv: '隱私權政策', close: '關閉',
      me: '我的帳號', via: { kakao: '已用 Kakao 登入', google: '已用 Google 登入', mail: '已用電子郵件登入' }, plans: '我的行程', none: '帳號裡還沒有行程。', open: '開啟', out: '登出', del: '刪除帳號',
      delQ: '要刪除帳號嗎？你建立的指南也會從伺服器刪除，無法復原。', delY: '刪除', delN: '保留', delOk: '帳號已刪除。', outOk: '已登出。',
      okIn: { kakao: '已用 Kakao 登入', google: '已用 Google 登入', mail: '已用電子郵件登入' }, hint: '連結15分鐘內有效，只能使用一次。', failLink: '連結已過期或已被使用，請重新取得。', fail: '沒能登入，請再試一次。', claimed: '已把這台裝置上的 {n} 個行程加入帳號', role: { own: '我建立的', edit: '共同編輯' } } };
  const T = () => LS[lg()] || LS.en;
  const KAKAO_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#000" d="M12 3.6c-5 0-9 3.2-9 7.1 0 2.5 1.6 4.7 4.1 5.9l-1 3.7c-.1.3.3.6.6.4l4.4-2.9c.3 0 .6.1.9.1 5 0 9-3.2 9-7.2S17 3.6 12 3.6z"/></svg>';
  const G_IC = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
  const CSS = `.vzasc{position:fixed;inset:0;z-index:2147482980;background:rgba(10,12,16,.38);opacity:0;transition:opacity .22s}.vzasc.on{opacity:1}
.vzash{--a-bg:#FFFFFF;--a-ink:#16171A;--a-sub:#6B6E75;--a-in:#F2F2F4;--a-inS:#F2F2F4;--a-btn:#16171A;--a-btx:#FFFFFF;--a-sec:#ECECEF;--a-err:#D2463C;--a-line:rgba(22,23,26,.09);
position:fixed;left:50%;bottom:0;z-index:2147482981;width:min(100%,460px);max-height:92vh;overflow:auto;box-sizing:border-box;transform:translate(-50%,104%);transition:transform .28s cubic-bezier(.2,.8,.2,1);background:var(--a-bg);color:var(--a-ink);border-radius:24px 24px 0 0;padding:26px 22px calc(26px + env(safe-area-inset-bottom,0px));font-family:var(--kr,system-ui,sans-serif);text-align:left;box-shadow:0 -8px 30px rgba(0,0,0,.12)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .vzash{--a-bg:#222327;--a-ink:#ECEEF1;--a-sub:#8A9099;--a-in:rgba(255,255,255,.08);--a-inS:#343538;--a-btn:#ECEEF1;--a-btx:#16171A;--a-sec:rgba(255,255,255,.09);--a-err:#FF8A80;--a-line:rgba(255,255,255,.08)}}
:root[data-theme="dark"] .vzash{--a-bg:#222327;--a-ink:#ECEEF1;--a-sub:#8A9099;--a-in:rgba(255,255,255,.08);--a-inS:#343538;--a-btn:#ECEEF1;--a-btx:#16171A;--a-sec:rgba(255,255,255,.09);--a-err:#FF8A80;--a-line:rgba(255,255,255,.08)}
@media (min-width:760px){.vzash{bottom:50%;border-radius:24px;transform:translate(-50%,50%) scale(.98);opacity:0;transition:opacity .2s,transform .2s;padding-bottom:26px}.vzash.on{transform:translate(-50%,50%)!important;opacity:1}}
.vzash.on{transform:translate(-50%,0)}
.vzash h2{margin:0;font:700 21px/1.3 var(--krb,var(--kr,system-ui,sans-serif));letter-spacing:-.03em}
.vzash .s{margin:6px 0 18px;font:500 14px/1.45 var(--kr,system-ui,sans-serif);color:var(--a-sub)}
.vzash .ob{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:52px;border-radius:12px;border:0;font:600 16px/1 var(--kr,system-ui,sans-serif);cursor:pointer;text-decoration:none;box-sizing:border-box}
.vzash .ob svg{width:20px;height:20px;flex:none}
.vzash .ob.k{background:#FEE500;color:rgba(0,0,0,.85)}.vzash .ob.gg{background:#FFFFFF;color:#1F1F1F;border:1px solid #747775;margin-top:8px}
.vzash .or{display:flex;align-items:center;gap:10px;margin:18px 0 12px;color:var(--a-sub);font:500 13px/1 var(--kr,system-ui,sans-serif)}.vzash .or::before,.vzash .or::after{content:"";flex:1;height:1px;background:var(--a-line)}
.vzash input[type=email]{width:100%;box-sizing:border-box;height:52px;border-radius:12px;border:0;background:var(--a-in);color:var(--a-ink);padding:0 16px;font:500 16px var(--kr,system-ui,sans-serif);outline:none}
.vzash input[type=email]:focus-visible{box-shadow:0 0 0 2px var(--a-sub)}.vzash input.bad{box-shadow:0 0 0 2px var(--a-err)}
.vzash input[type=email]:-webkit-autofill{-webkit-box-shadow:inset 0 0 0 60px var(--a-inS);box-shadow:inset 0 0 0 60px var(--a-inS);-webkit-text-fill-color:var(--a-ink);caret-color:var(--a-ink);transition:background-color 99999s}
.vzash input[type=email]:-webkit-autofill:focus-visible{-webkit-box-shadow:inset 0 0 0 60px var(--a-inS),0 0 0 2px var(--a-sub);box-shadow:inset 0 0 0 60px var(--a-inS),0 0 0 2px var(--a-sub)}
.vzash input[type=email]:autofill{box-shadow:inset 0 0 0 60px var(--a-inS);-webkit-text-fill-color:var(--a-ink)}
.vzash .go{display:block;width:100%;margin-top:8px;height:52px;border:0;border-radius:12px;background:var(--a-sec);color:var(--a-ink);font:700 15px/1 var(--kr,system-ui,sans-serif);cursor:pointer}
.vzash .go.pri{background:var(--a-btn);color:var(--a-btx)}.vzash .go:disabled{opacity:.5;cursor:default}
.vzash .hint{margin:8px 0 0;font:500 12px/1.4 var(--kr,system-ui,sans-serif);color:var(--a-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.vzash .msg{margin:6px 0 0;min-height:1.2em;font:500 13px/1.45 var(--kr,system-ui,sans-serif);color:var(--a-err)}.vzash .msg.ok{color:var(--a-sub)}
.vzash .note{margin:14px 0 0;font:500 12px/1.5 var(--kr,system-ui,sans-serif);color:var(--a-sub)}.vzash .note a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.vzash .x{position:absolute;right:12px;top:12px;width:40px;height:40px;border:0;background:none;color:var(--a-sub);cursor:pointer;border-radius:50%;font-size:22px;line-height:1}
.vzash .pl{list-style:none;margin:8px 0 18px;padding:0;display:flex;flex-direction:column;gap:6px}
.vzash .pl a{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:12px;background:var(--a-in);color:inherit;text-decoration:none}
.vzash .pl b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 15px/1.3 var(--kr,system-ui,sans-serif)}.vzash .pl small{color:var(--a-sub);font-size:12px;white-space:nowrap}
.vzash .age{display:flex;gap:10px;align-items:center;margin:0 0 14px;font:600 14px/1.4 var(--kr,system-ui,sans-serif);cursor:pointer}.vzash .age input{width:20px;height:20px;accent-color:var(--a-btn);margin:0}
.vzash .ob[aria-disabled="true"],.vzash .go.need{opacity:.45}
.vzash .lb{font:700 13px/1 var(--kr,system-ui,sans-serif);color:var(--a-sub);margin:0}
.vzash .row{display:flex;gap:8px}.vzash .row .go{flex:1}
.vzash .go:focus-visible,.vzash .ob:focus-visible,.vzash .pl a:focus-visible,.vzash .x:focus-visible{outline:2px solid var(--a-sub);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.vzasc,.vzash{transition:none}}`;
  const RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const dir = () => (lg() === 'ko' ? '/' : '/' + lg() + '/');
  const here = () => location.pathname + location.search + location.hash.replace(/(^#|&)login=[a-z-]+/, '$1').replace(/^#&?$/, '');   // 지금 화면(로그인 표시는 뺌) — 서버 safeNext가 우리 사이트 경로만 받음
  let S = { on: false, user: null, g: 0, m: 0 }, sc = null, sh = null, last = null, hideT = 0;
  const say = m => { try { if (typeof window.toast === 'function') window.toast(m); } catch (_) {} };
  const inertEls = () => [...document.body.children].filter(x => x !== sc && x !== sh && x.tagName !== 'SCRIPT');
  function build() {
    if (sh) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    sc = document.createElement('div'); sc.className = 'vzasc'; sc.hidden = true;
    sh = document.createElement('div'); sh.className = 'vzash'; sh.hidden = true; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-labelledby', 'vzaH'); sh.setAttribute('data-noi18n', '');
    document.body.append(sc, sh); sc.addEventListener('click', close);
    document.addEventListener('keydown', e => { if (!sh || sh.hidden || !sh.classList.contains('on')) return; if (e.key === 'Escape') close();
      if (e.key === 'Tab') { const f = [...sh.querySelectorAll('button:not([disabled]),input,a[href]')].filter(x => x.offsetParent); const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } });
  }
  function show(html, focusSel) {
    build(); clearTimeout(hideT); last = last || document.activeElement;
    sh.innerHTML = `<button type="button" class="x" id="vzaX" aria-label="${T().close}">×</button>` + html; sh.querySelector('#vzaX').onclick = close;
    inertEls().forEach(x => { x.inert = true; }); sc.hidden = sh.hidden = false; void sh.offsetWidth; sc.classList.add('on'); sh.classList.add('on');
    setTimeout(() => { const f = sh.querySelector(focusSel || 'h2'); if (f) { if (!f.hasAttribute('tabindex') && f.tagName === 'H2') f.tabIndex = -1; f.focus({ preventScroll: true }); } }, 280);
  }
  function close() {
    if (!sh || sh.hidden) return; sc.classList.remove('on'); sh.classList.remove('on'); inertEls().forEach(x => { x.inert = false; });
    hideT = setTimeout(() => { sc.hidden = sh.hidden = true; }, 300); if (last && last.focus) last.focus({ preventScroll: true }); last = null;
  }
  function open(o) {   // o = { next: '/trip'(돌아올 곳), why: 위 설명을 바꿀 때 }
    o = o || {}; if (!S.on) return false;
    const L = T(), nx = encodeURIComponent(o.next || here());   // 11/30 동우님: 로그인 뒤 = 보던 그 화면(주소·#까지) 그대로
    show(`<h2 id="vzaH">${L.h}</h2><p class="s">${esc(o.why || L.s)}</p>
      <label class="age"><input type="checkbox" id="vzaAge">${L.age}</label>
      <a class="ob k" href="/auth/kakao?next=${nx}">${KAKAO_IC}<span>${L.k}</span></a>
      ${S.g ? `<a class="ob gg" href="/auth/google?next=${nx}">${G_IC}<span>${L.g}</span></a>` : ''}
      ${S.m ? `<div class="or">${L.or}</div><form id="vzaF" novalidate><input type="email" id="vzaE" autocomplete="email" inputmode="email" placeholder="${L.ph}" aria-label="${L.ph}" maxlength="120"><button type="submit" class="go" id="vzaGo">${L.mg}</button><p class="hint">${L.hint}</p><p class="msg" id="vzaM" aria-live="polite"></p></form>` : ''}
      <p class="note">${L.note} <a href="${lg() === 'ko' ? '/privacy' : '/privacy#' + lg()}" target="_blank" rel="noopener">${L.pv}</a></p>`);
    /* 만 14세 미만은 계정을 만들 수 없음(개인정보보호법 22조의2 — 법정대리인 동의 절차를 두지 않음) → 체크해야 로그인 버튼이 움직임 */
    const AG = sh.querySelector('#vzaAge'), obs = [...sh.querySelectorAll('.ob')], need = () => { const ok = AG.checked; obs.forEach(b => b.setAttribute('aria-disabled', String(!ok))); const g = sh.querySelector('#vzaGo'); if (g) g.classList.toggle('need', !ok); };
    obs.forEach(b => b.addEventListener('click', e => { if (!AG.checked) { e.preventDefault(); const M = sh.querySelector('#vzaM') || sh.querySelector('.note'); if (M && M.id === 'vzaM') M.textContent = L.ageN; else say(L.ageN); AG.focus(); } }));
    AG.addEventListener('change', () => { need(); const M = sh.querySelector('#vzaM'); if (M && M.textContent === L.ageN) M.textContent = ''; }); need();
    const F = sh.querySelector('#vzaF');
    if (F) F.onsubmit = async e => { e.preventDefault(); const E = sh.querySelector('#vzaE'), M = sh.querySelector('#vzaM'), G = sh.querySelector('#vzaGo'), v = E.value.trim();
      M.className = 'msg'; M.textContent = ''; if (!sh.querySelector('#vzaAge').checked) { M.textContent = L.ageN; return; } if (!RE.test(v)) { E.classList.add('bad'); M.textContent = L.bad; return; } E.classList.remove('bad'); G.disabled = true; G.textContent = L.ing;   // 12/2: 누르자마자 '보내는 중…'
      try {   // 봇 방지 토큰(X-TS)은 ts.js가 /auth/mail POST에 붙임
        const j = await fetch('/auth/mail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: v, lang: lg(), next: decodeURIComponent(nx) }) }).then(r => r.json());
        G.textContent = L.mg; if (j.ok) { M.className = 'msg ok'; M.textContent = L.sent; } else { M.textContent = j.e === 'day' ? L.day : j.e === 'limit' ? L.lim : j.e === 'input' ? L.bad : L.err; G.disabled = false; }
      } catch (_) { G.textContent = L.mg; M.textContent = L.err; G.disabled = false; } };
    if (F) { const E0 = sh.querySelector('#vzaE'), warm = () => { try { window.VZTR_TS && window.VZTR_TS.warm(); } catch (_) {} }; E0.addEventListener('focus', warm, { once: true }); E0.addEventListener('input', warm, { once: true }); }   // 12/2 봇 방지 확인을 미리
    return true;
  }
  async function account() {
    if (!S.on) return; if (!S.user) { open(); return; }
    const L = T(); let list = [];
    try { list = ((await fetch('/auth/plans', { cache: 'no-store' }).then(r => r.json())).list) || []; } catch (_) {}
    const nm = p => p.ttl || p.title || '—';
    show(`<h2 id="vzaH">${L.me}</h2><p class="s">${S.user.nm ? esc(S.user.nm) + ' · ' : ''}${L.via[S.user.via] || ''}</p><p class="lb">${L.plans}</p>
      ${list.length ? `<ul class="pl">${list.map(p => `<li><a href="${dir()}trip#m=${esc(p.id)}"><b>${esc(nm(p))}</b><small>${esc(p.start || '')}${p.start ? ' · ' : ''}${L.role[p.role] || ''}</small></a></li>`).join('')}</ul>` : `<p class="s">${L.none}</p>`}
      <div class="row"><button type="button" class="go" id="vzaOut">${L.out}</button><button type="button" class="go" id="vzaDel">${L.del}</button></div><p class="msg" id="vzaM" aria-live="polite"></p>`);
    sh.querySelector('#vzaOut').onclick = () => { close(); logout(); };
    S.n = list.length; fire();
    sh.querySelector('#vzaDel').onclick = () => {   // 되돌릴 수 없는 일 = 시트 안에서 한 번 더 묻기
      const row = sh.querySelector('.row'); row.outerHTML = `<p class="s" id="vzaQ">${L.delQ}</p><div class="row"><button type="button" class="go" id="vzaN">${L.delN}</button><button type="button" class="go pri" id="vzaY">${L.delY}</button></div>`;
      sh.querySelector('#vzaN').onclick = () => account(); sh.querySelector('#vzaN').focus();
      sh.querySelector('#vzaY').onclick = async e => { e.target.disabled = true; let j = {}; try { j = await fetch('/auth/del', { method: 'POST' }).then(r => r.json()); } catch (_) {}
        if (j.ok) { S.user = null; try { localStorage.removeItem('vztr-claim'); } catch (_) {} close(); say(L.delOk); fire(); } else { sh.querySelector('#vzaM').textContent = L.err; e.target.disabled = false; } }; };
  }
  const fire = () => { try { document.dispatchEvent(new CustomEvent('vztr-auth', { detail: S })); } catch (_) {} };
  async function logout() { try { await fetch('/auth/out', { method: 'POST' }); } catch (_) {} S.user = null; S.n = null; say(T().outOk); fire(); }
  async function claimLocal() {   // 보드 D4: 로그인하면 이 기기 가이드북을 계정에 자동으로 (한 번 붙인 id는 다시 안 보냄)
    let cl = {}, done = []; try { cl = JSON.parse(localStorage.getItem('vztr-cloud')) || {}; done = JSON.parse(localStorage.getItem('vztr-claim')) || []; } catch (_) {}
    const items = Object.values(cl).filter(m => m && m.id && m.key && !done.includes(m.id)).map(m => ({ id: m.id, key: m.key })).slice(0, 20);
    if (!items.length) return 0;
    try { const j = await fetch('/auth/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) }).then(r => r.json());
      if (j.ok) { try { localStorage.setItem('vztr-claim', JSON.stringify(done.concat(items.map(x => x.id)).slice(-200))); } catch (_) {} return j.n || 0; } } catch (_) {}
    return 0;
  }
  const ready = (async () => {
    if (!LIVE) return S;
    try { const j = await fetch('/auth/me', { cache: 'no-store' }).then(r => r.json()); S = { on: !!j.on, user: j.user || null, g: j.g || 0, m: j.m || 0 }; } catch (_) {}
    const hm = location.hash.match(/(?:^#|&)login=([a-z-]+)/);
    if (hm) { try { history.replaceState(null, '', location.pathname + location.search + location.hash.replace(/(^#|&)login=[a-z-]+/, '$1').replace(/^#&?$/, '')); } catch (_) {}
      const L = T(); if (/^fail/.test(hm[1]) || !S.user) setTimeout(() => say(hm[1] === 'fail-link' ? L.failLink : L.fail) /* 12/2 링크 1회·15분 안내와 짝 */, 600); else setTimeout(() => say(L.okIn[hm[1]] || L.okIn.mail), 600); }
    if (S.on && S.user) { const n = await claimLocal(); if (n) setTimeout(() => say(T().claimed.replace('{n}', n)), hm ? 2400 : 600); }
    if (S.on && S.user) { try { S.n = (((await fetch('/auth/plans', { cache: 'no-store' }).then(r => r.json())).list) || []).length; } catch (_) {} }   // 메뉴 계정 칸 '내 일정 N개'
    fire(); return S;
  })();
  window.VZTR_AUTH = { ready, open, account, close, here, logout, get state() { return S; }, claim: claimLocal };
})();
