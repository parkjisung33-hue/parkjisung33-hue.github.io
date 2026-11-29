/* 12/25 정식 오픈 알림 신청 시트 — 첫 페이지(landing.html)와 가이드북(index.html) 같이 씀 (11/29 베타 2차 동우님 보드 3·4번)
   - 11/26 2주차(동우님 보드 q6 L1 · q7 확인 메일): 이메일만 받음 · 동의 두 칸 · 서버 /alert(D1)
   - 11/29 보드 3번: 가이드북 메뉴에서 첫 페이지로 넘어가지 않고 그 자리에서 시트
   - 11/29 보드 4번: 두 번째 칸(오픈 알림 메일) = '선택' 표기. 단 체크해야 신청 버튼이 켜짐(알림 메일을 보내는 게 신청의 목적)
   - 쓰는 법: VZTR_ALERT.open() · VZTR_ALERT.text().b(버튼 글) · VZTR_ALERT.on = 오픈 전이면 true · 신청 끝나면 document에 'vztr-alert-done' 이벤트
   - 모양: 아래 CSS를 한 번 넣음(첫 페이지는 자기 변수 --kr·--ac를 씀, 가이드북은 같은 이름 변수가 없으면 기본값) */
(() => {
  const OPEN = Date.UTC(2026, 11, 24, 15), lg = () => window.VZTR_LANG || 'ko', isEN = () => lg() !== 'ko';   // 2026-12-25 00:00 KST부터 숨김
  const LS = { en: { b: 'Get notified when we launch Dec 25 ›', h: 'Launch alert for Dec 25', s: 'We’ll send you one email on the day we open.', ph: 'Email address',
      a1: 'Consent to collect and use personal information', a1s: 'Email address · to send the launch alert · deleted within 7 days after sending', a1n: 'Without consent we can’t send the alert. ', pv: 'Privacy policy',
      a2: 'Receive the launch alert email (advertising)', a2s: 'One email about the VZTR launch · unsubscribe from the link in the email', a2n: 'Check this to get the alert email.', go: 'Notify me', req: 'Required', opt: 'Optional', bad: 'Check your email address.', err: 'Couldn’t sign you up. Please try again shortly.', off: 'Sign-up works on vztr.app only.',
      ok: 'You’re on the list', okS: 'We sent a confirmation email. See you on December 25.', close: 'Close' },
    ko: { b: '12월 25일 정식 오픈 알림 받기 ›', h: '12월 25일 정식 오픈 알림', s: '문을 여는 날 메일 한 통만 보내 드려요.', ph: '이메일 주소',
      a1: '개인정보 수집·이용 동의', a1s: '이메일 주소 · 오픈 알림 발송 · 보낸 뒤 7일 안에 삭제', a1n: '동의하지 않으면 알림을 받을 수 없어요. ', pv: '처리방침 보기',
      a2: '오픈 알림(광고성 정보) 메일 받기', a2s: 'VZTR 정식 오픈 소식 1통 · 수신 거부는 메일 아래 링크로', a2n: '체크해야 알림 메일을 보낼 수 있어요.', go: '알림 받기', req: '필수', opt: '선택', bad: '이메일 주소를 확인해 주세요.', err: '신청하지 못했어요. 잠시 후 다시 시도해 주세요.', off: '신청은 vztr.app에서만 돼요.',
      ok: '신청됐어요', okS: '확인 메일을 보냈어요. 12월 25일에 만나요.', close: '닫기' },
    ja: { b: '12月25日の正式オープン通知を受け取る ›', h: '12月25日 正式オープンのお知らせ', s: 'オープン当日に、メールを1通だけお送りします。', ph: 'メールアドレス',
      a1: '個人情報の収集・利用への同意', a1s: 'メールアドレス · オープンのお知らせ送信 · 送信後7日以内に削除', a1n: '同意いただけない場合、お知らせは届きません。', pv: 'プライバシーポリシーを見る',
      a2: 'オープンのお知らせ（広告）メールを受け取る', a2s: 'VZTR正式オープンのお知らせ1通 · 配信停止はメール下部のリンクから', a2n: 'チェックするとお知らせメールをお送りできます。', go: 'お知らせを受け取る', req: '必須', opt: '任意', bad: 'メールアドレスをご確認ください。', err: '申し込めませんでした。しばらくしてからもう一度お試しください。', off: 'お申し込みはvztr.appでのみできます。',
      ok: 'お申し込みが完了しました', okS: '確認メールをお送りしました。12月25日にお会いしましょう。', close: '閉じる' },
    'zh-hans': { b: '12月25日正式上线，提醒我 ›', h: '12月25日正式上线提醒', s: '上线当天只发一封邮件。', ph: '邮箱地址',
      a1: '同意收集和使用个人信息', a1s: '邮箱地址 · 用于发送上线提醒 · 发送后7天内删除', a1n: '不同意就无法收到提醒。', pv: '查看隐私政策',
      a2: '接收上线提醒邮件（广告信息）', a2s: 'VZTR正式上线消息1封 · 可通过邮件底部链接退订', a2n: '勾选后才能发送提醒邮件。', go: '提醒我', req: '必选', opt: '可选', bad: '请检查邮箱地址。', err: '没能提交，请稍后再试。', off: '只能在vztr.app提交。',
      ok: '已登记', okS: '确认邮件已发送。12月25日见。', close: '关闭' },
    'zh-hant': { b: '12月25日正式上線，提醒我 ›', h: '12月25日正式上線提醒', s: '上線當天只寄一封信。', ph: '電子郵件地址',
      a1: '同意蒐集及使用個人資料', a1s: '電子郵件地址 · 用於寄送上線提醒 · 寄出後7天內刪除', a1n: '不同意就無法收到提醒。', pv: '查看隱私權政策',
      a2: '接收上線提醒信（廣告資訊）', a2s: 'VZTR正式上線消息1封 · 可從信件底部連結取消訂閱', a2n: '勾選後才能寄送提醒信。', go: '提醒我', req: '必填', opt: '選填', bad: '請確認電子郵件地址。', err: '沒能送出，請稍後再試。', off: '只能在vztr.app送出。',
      ok: '已登記', okS: '確認信已寄出。12月25日見。', close: '關閉' } };
  const LSof = () => LS[lg()] || (isEN() ? LS.en : LS.ko);
  const CSS = `.alsc{position:fixed;inset:0;z-index:2147482990;background:rgba(10,12,16,.38);opacity:0;transition:opacity .22s}.alsc.on{opacity:1}
.alsh{--al-bg:#FFFFFF;--al-ink:#16171A;--al-sub:#6B6E75;--al-in:#F2F2F4;--al-btn:#16171A;--al-btx:#FFFFFF;--al-off:#ECECEF;--al-offtx:#A3A6AD;--al-err:#D2463C;--al-ac:var(--ac,#1F5FE0);
position:fixed;left:50%;bottom:0;z-index:2147482991;width:min(100%,460px);box-sizing:border-box;transform:translate(-50%,104%);transition:transform .28s cubic-bezier(.2,.8,.2,1);background:var(--al-bg);color:var(--al-ink);border-radius:24px 24px 0 0;padding:26px 22px calc(26px + env(safe-area-inset-bottom,0px));font-family:var(--kr,system-ui,sans-serif);text-align:left;box-shadow:0 -8px 30px rgba(0,0,0,.12)}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .alsh{--al-bg:#1E1A26;--al-ink:#F2F1F7;--al-sub:#A29DB6;--al-in:rgba(255,255,255,.08);--al-btn:#F2F1F7;--al-btx:#0E0C15;--al-off:rgba(255,255,255,.08);--al-offtx:#6E6880;--al-err:#FF8A80;--al-ac:var(--ac,#8AB0FF)}}
:root[data-theme="dark"] .alsh{--al-bg:#1E1A26;--al-ink:#F2F1F7;--al-sub:#A29DB6;--al-in:rgba(255,255,255,.08);--al-btn:#F2F1F7;--al-btx:#0E0C15;--al-off:rgba(255,255,255,.08);--al-offtx:#6E6880;--al-err:#FF8A80;--al-ac:var(--ac,#8AB0FF)}
html.pc .alsh{bottom:50%;border-radius:24px;transform:translate(-50%,50%) scale(.98);opacity:0;transition:opacity .2s,transform .2s;padding-bottom:26px}
.alsh.on{transform:translate(-50%,0)}html.pc .alsh.on{transform:translate(-50%,50%);opacity:1}
.alsh h2{margin:0;font:700 21px/1.3 var(--krb,var(--kr,system-ui,sans-serif));letter-spacing:-.03em}
.alsh .s{margin:6px 0 18px;font:500 14px/1.45 var(--kr,system-ui,sans-serif);color:var(--al-sub)}
.alsh input[type=email]{width:100%;box-sizing:border-box;height:52px;border-radius:12px;border:0;background:var(--al-in);color:var(--al-ink);padding:0 16px;font:500 16px var(--kr,system-ui,sans-serif);outline:none}
.alsh input[type=email]:focus-visible{box-shadow:0 0 0 2px var(--al-ac)}.alsh input[type=email].bad{box-shadow:0 0 0 2px var(--al-err)}
.alsh .ag{display:flex;gap:10px;align-items:flex-start;margin-top:14px;font:600 14px/1.4 var(--kr,system-ui,sans-serif);cursor:pointer;position:relative}
.alsh .ag input{position:absolute;opacity:0;width:1px;height:1px}
.alsh .ag .ck{flex:none;width:22px;height:22px;border-radius:6px;background:var(--al-off);display:grid;place-items:center;margin-top:-1px}
.alsh .ag .ck svg{width:14px;height:14px;stroke:transparent;fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.alsh .ag input:checked+.ck{background:var(--al-btn)}.alsh .ag input:checked+.ck svg{stroke:var(--al-btx)}.alsh .ag input:focus-visible+.ck{box-shadow:0 0 0 2px var(--al-ac)}
.alsh .ag em{font-style:normal;color:var(--al-ac);margin-right:4px}.alsh .ag em.op{color:var(--al-sub)}
.alsh .ag small{display:block;font:500 12.5px/1.5 var(--kr,system-ui,sans-serif);color:var(--al-sub);margin-top:3px}.alsh .ag small a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.alsh .go{display:block;width:100%;margin-top:20px;height:54px;border:0;border-radius:12px;background:var(--al-btn);color:var(--al-btx);font:700 16px/1 var(--krb,var(--kr,system-ui,sans-serif));cursor:pointer}
.alsh .go:disabled{background:var(--al-off);color:var(--al-offtx);cursor:default}
.alsh .msg{margin:12px 0 0;min-height:1.2em;font:500 13px/1.45 var(--kr,system-ui,sans-serif);color:var(--al-err);text-align:center}
.alsh .x{position:absolute;right:12px;top:12px;width:40px;height:40px;border:0;background:none;color:var(--al-sub);cursor:pointer;border-radius:50%;font-size:22px;line-height:1}
.alsh .done{text-align:center;padding:18px 0 6px}.alsh .done b{display:block;font:700 20px/1.35 var(--krb,var(--kr,system-ui,sans-serif));margin-bottom:8px}.alsh .done span{color:var(--al-sub);font-size:14px;line-height:1.5}
@media (prefers-reduced-motion:reduce){.alsc,.alsh{transition:none}}`;
  const RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
  const ck = '<span class="ck" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-8.5"/></svg></span>';
  let sc = null, sh = null, L = LSof(), mkLang = '', done = false, last = null, hideT = 0, E, A1, A2, GO, M;
  const $ = id => document.getElementById(id);
  const valid = () => RE.test(E.value.trim()) && A1.checked && A2.checked, upd = () => { GO.disabled = !valid(); };
  const inertEls = () => [...document.body.children].filter(x => x !== sc && x !== sh && x.tagName !== 'SCRIPT');
  function build() {
    if (sh) return;
    const st = document.createElement('style'); st.id = 'alCss'; st.textContent = CSS; document.head.appendChild(st);
    sc = document.createElement('div'); sc.className = 'alsc'; sc.hidden = true;
    sh = document.createElement('div'); sh.className = 'alsh'; sh.hidden = true; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-labelledby', 'alH'); sh.setAttribute('data-noi18n', '');
    document.body.append(sc, sh); sc.addEventListener('click', close);
    document.addEventListener('keydown', e => { if (sh.hidden || !sh.classList.contains('on')) return; if (e.key === 'Escape') close();
      if (e.key === 'Tab') { const f = [...sh.querySelectorAll('button:not([disabled]),input,a[href]')].filter(x => x.offsetParent); const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } });
  }
  function mk() {
    L = LSof(); mkLang = lg();
    const priv = 'privacy' + (isEN() ? '#' + mkLang : '');   // 같은 폴더 기준(/en/ · /en/trip → /en/privacy = 처리방침 한 페이지, 주소 언어 폴더로 언어 고름)
    const PV = ((window.VZTR_LEGAL || {}).v || {}).privacy || '';
    sh.dataset.pv = PV;
    sh.innerHTML = `<button type="button" class="x" id="alX" aria-label="${L.close}">×</button><form id="alF" novalidate><h2 id="alH">${L.h}</h2><p class="s">${L.s}</p>
      <input type="email" id="alE" name="email" autocomplete="email" inputmode="email" placeholder="${L.ph}" aria-label="${L.ph}" maxlength="120" required>
      <label class="ag"><input type="checkbox" id="alA1">${ck}<div><em>${L.req}</em>${L.a1}<small>${L.a1s}<br>${L.a1n}<a href="${priv}" target="_blank" rel="noopener">${L.pv}</a></small></div></label>
      <label class="ag"><input type="checkbox" id="alA2">${ck}<div><em class="op">${L.opt}</em>${L.a2}<small>${L.a2s}<br>${L.a2n}</small></div></label>
      <button type="submit" class="go" id="alGo" disabled>${L.go}</button><p class="msg" id="alM" aria-live="polite"></p></form>`;
    E = $('alE'); A1 = $('alA1'); A2 = $('alA2'); GO = $('alGo'); M = $('alM');
    [E, A1, A2].forEach(el => el.addEventListener('input', () => { E.classList.remove('bad'); M.textContent = ''; upd(); }));
    $('alX').addEventListener('click', close); $('alF').addEventListener('submit', submit);
  }
  function open() {
    build(); if (!done && mkLang !== lg()) mk(); clearTimeout(hideT); last = document.activeElement;
    inertEls().forEach(x => { x.inert = true; }); sc.hidden = sh.hidden = false; void sh.offsetWidth; sc.classList.add('on'); sh.classList.add('on');
    setTimeout(() => { if (E && E.isConnected) E.focus({ preventScroll: true }); }, 280);
  }
  function close() {
    if (!sh || sh.hidden) return; sc.classList.remove('on'); sh.classList.remove('on'); inertEls().forEach(x => { x.inert = false; });
    hideT = setTimeout(() => { sc.hidden = sh.hidden = true; }, 300); if (last && last.focus) last.focus({ preventScroll: true });
  }
  async function submit(e) {
    e.preventDefault();
    if (!RE.test(E.value.trim())) { E.classList.add('bad'); M.textContent = L.bad; return; }
    if (!valid()) return;
    if (!/^(www\.)?vztr\.app$/.test(location.hostname)) { M.textContent = L.off; return; }   // 미리보기·검수(localhost)는 실제 신청 안 함
    GO.disabled = true; M.className = 'msg'; M.textContent = '';
    try {
      const r = await fetch('/alert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: E.value.trim(), lang: mkLang, pv: sh.dataset.pv || '', ok: 1 }) }), j = await r.json();
      if (!j.ok) throw new Error(j.e || 'x');
      if (window.vztrHit) vztrHit('alert');
      $('alF').innerHTML = `<div class="done" tabindex="-1" id="alOk"><b>${L.ok}</b><span>${L.okS}</span></div>`; $('alOk').focus(); done = true;
      document.dispatchEvent(new CustomEvent('vztr-alert-done'));
    } catch (err) { M.textContent = String(err && err.message) === 'input' ? L.bad : L.err; upd(); }
  }
  window.VZTR_ALERT = { on: Date.now() < OPEN, open, close, text: LSof };
})();
