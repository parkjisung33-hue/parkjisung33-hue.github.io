/* 가보자 일정 조립 엔진 v9 (2026-11-24 동선 최적화: 장소 좌표로 이동 시간 · 조각 안 순서 · 중간 날 하루 순서 다시 줄 세우기 · 식당 가까운 곳으로 바꾸기 · 빈 시간 구경거리 · must 둘레 — README 11/24 절) / v8 (2026-11-13 오후: 시·군·구 출발 input.sgg = 집→공항·국내 차 출발점 / 차 출발 미입력 = 09:00(오는 날 15:00)로 표시 / 시각 미입력 = days[].tbd(시각 숨김) · 차 = 탑승권 카드 틀(fly+ride:'car', 출발만 입력 → 도착 계산, 시간대별 표 car.d) · 일정 pid 유지 / v6: 차 이동 시간 CAR_POLICY·표 연결 / v5 수정: 식사 중복 방지·이른 귀국·자정 넘김·휴무 closed_nth/날짜·숙소 미인식 안내·(추정) / v4 국내 흐름 — 기차·국내선·차·집에서 바로 / v3 도시 설정, v1 오사카·교토 시범)
   데이터 = gen-data.js (tools/build_gen_data.py가 장소 DB places.json · 조각 pieces.json · 동네 이동 시간에서 만듦)
   입력: 유형 코드(LSRP 등) + 여행 정보(날짜·박·비행기·출발지·취향·피할 것)
   규칙 = 만드는 규칙 v1(문서/여행앱/2026-11-11_가보자_만드는규칙_v1.md)의 시범판:
   ① 날 뼈대: 첫날 = 집 → 공항(출발 2시간 전) → 도착 → 숙소 짐 / 마지막 날 = 체크아웃 → 공항(2시간 전) → 집
   ② 하루 조각 수: 알차게(F) = 오전·오후·저녁 이후 3조각 / 여유롭게(R) = 오전·오후 2조각 + 숙소 휴식
   ③ 조각 고르기: 묶음(로컬·핫플 × 구경·즐기기) 맞는 것 > 취향 칩 > 피할 것 빼기, 같은 유형이라도 날짜에 따라 조금씩 다르게
   ④ 검사: 그 요일 휴무 · 영업시간(도착이 열기 전이면 45분까지 기다림, 닫기 전 못 끝내면 다른 조각)
   ⑤ 계획형(J) = 시각 하나 / 즉흥형(P) = 같은 시간대 다른 후보 하나를 '또는'으로
   ⑥ 식사: 그 동네에서 그 시각에 여는 식당(DB) → 없으면 '현장 선택' */
/* E1 (2026-11-14) 선택 입력 4개 — 없으면 결과가 예전과 완전히 같음:
     must { [dayIndex 0부터]: [placeId] } 그날 우선 배치(그날 자동 조각 대신 들어감, 영업시간·동선 규칙 그대로, 못 넣으면 그날 메모 '못 넣은 곳') · ban [placeId] 전체 제외 ·
     tagW { 태그: 가중치 } 취향 점수에 더함(조각·채움) · blank true = 뼈대(공항·이동·숙소·체크인/아웃)만 두고 관광·식당은 비움, days[].area = 그날 동네 */
(function () {
  const D = window.GABOJA_DATA;
  if (!D) return;
  const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], WDK = ['일', '월', '화', '수', '목', '금', '토'];
  const TMC = new Map(); const toMin = t => { let v = TMC.get(t); if (v === undefined) { const [h, m] = t.split(':').map(Number); v = h * 60 + m; TMC.set(t, v); } return v; };
  // 분 → 'HH:MM'. 24:00 넘으면 '01:40(다음 날)' (index.html의 toMin이 '(다음 날)'을 다시 +1440으로 읽음)
  const toT = m => { m = Math.max(0, Math.round(m)); const nx = m >= 1440; m %= 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + (nx ? '(다음 날)' : ''); };
  // 출발 a → 도착 b (둘 다 'HH:MM'): 도착이 더 이르면 다음 날로 보고 +1440
  const spanEnd = (a, b) => { const x = toMin(a), y = toMin(b); return y < x ? y + 1440 : y; };
  // 11/13: 5분 올림 제거 — 이동·도착 시각은 데이터의 실제 분(8분 등) 그대로. (r5는 이제 정수로만 맞춤)
  const r5 = m => Math.round(m);
  // 11/14 #24: 60분 넘으면 'N시간 M분' (앱 전체 같은 표기)
  const mnTx = m => { m = Math.round(m); return m >= 60 ? Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : '') : m + '분'; };
  // 차(운전) 이동 시간 정책 (2026-11-13) — 값은 전부 여기 한 곳. 시간 = 기준분(경로 엔진 표 car_times.json) × 혼잡 배수 + 버퍼
  // 근거 구분: [근거] = 확인한 자료가 있는 부분, [추정] = 아키 추정(출처 없음, 바꿔도 됨)
  /* 11/20 W5 F1 한국 공항 도착(외국인) — 시간 출처: AREX 직통 43분·일반 59분(인천 T1 → 서울역, 한국관광공사 english.visitkorea.or.kr 140654) ·
     홍대 = 공항철도 일반 약 1시간(Visit Seoul english.visitseoul.net/airport-to-seoul) · 서울역 → 동네 = 기존 국내 표(modes.train.toBase 서울역) + 갈아타기 5분 [추정 합산] ·
     김포·김해 → 동네 = 기존 국내선 표(modes.air.toBase 김포·김해) · 입국 심사·짐 = 60분 [추정, 공식 평균 없음] · 인천 T2는 공항철도 +7분(미반영) */
  const INBOUND = {
    ICN: { dest: 'sel', ap: { name: '인천', q: '인천국제공항', say: '입국 심사 → 짐 찾기 → 공항철도(AREX) 표지판', out: ['11:00', '11:00'], back: ['18:00', '18:00'] },
      toBase: tr => { const S = (tr.toBase || {})['서울역'] || {}, o = {}; Object.keys(S).forEach(k => { o[k] = S[k][0] ? [59 + 5 + S[k][0], '공항철도 + ' + S[k][1]] : [59, '공항철도']; }); o['sel-hongdae'] = [60, '공항철도']; return o; } },
    GMP: { dest: 'sel', ap: { name: '김포', q: '김포국제공항', say: '입국 심사 → 짐 찾기 → 지하철 표지판', out: ['11:00', '11:00'], back: ['18:00', '18:00'] },
      toBase: (tr, air) => ({ ...((air.toBase || {})['김포'] || {}) }) },
    CJU: { dest: 'jej', ap: { name: '제주', q: '제주국제공항', say: '입국 심사 → 짐 찾기 → 택시·버스 표지판', out: ['11:00', '11:00'], back: ['18:00', '18:00'] },   // 11/24 영어판 도시 넓힘: 국제선 있는 공항만(제주·대구)
      toBase: (tr, air) => ({ ...((air.toBase || {})['제주'] || {}) }) },
    TAE: { dest: 'dgu', ap: { name: '대구', q: '대구국제공항', say: '입국 심사 → 짐 찾기 → 택시 표지판', out: ['11:00', '11:00'], back: ['18:00', '18:00'] },
      toBase: (tr, air) => ({ ...((air.toBase || {})['대구'] || {}) }) },
    PUS: { dest: 'bsn', ap: { name: '김해', q: '김해국제공항', say: '입국 심사 → 짐 찾기 → 경전철 표지판', out: ['11:00', '11:00'], back: ['18:00', '18:00'] },
      toBase: (tr, air) => ({ ...((air.toBase || {})['김해'] || {}) }) },
  };
  /* 12/7 W5 방한 탑승권(동우님 '전 세계 어디든 → 한국도 한국→일본처럼 자세하게, 돌아가는 탑승권도'): 세계 공항 표 = tools/build_wap.py가 채움(이름 출처는 그 파일)
     [IATA] = [시간대(IANA), 나라, 짧은 이름 ko·en·ja·zh-hant·zh-hans, 정식 이름 ko·en·ja·zh-hant·zh-hans, 도시 ko·en·ja·zh-hant·zh-hans] — 엔진·화면은 짧은 ko(사전이 번역), 시작 화면 공항 찾기는 전부 */
  const WAP = /*WAP*/{"AKL":["Pacific/Auckland","NZ","오클랜드","Auckland","オークランド","奧克蘭","奥克兰","오클랜드 국제공항","Auckland Airport","オークランド国際空港","奧克蘭機場","奥克兰机场","오클랜드","Auckland","オークランド","奧克蘭","奥克兰"],"AMS":["Europe/Amsterdam","NL","암스테르담","Amsterdam","アムステルダム","阿姆斯特丹","阿姆斯特丹","스히폴 국제공항","Amsterdam Schiphol Airport","アムステルダム・スキポール空港","阿姆斯特丹史基浦機場","阿姆斯特丹史基浦机场","암스테르담","Amsterdam","アムステルダム","阿姆斯特丹","阿姆斯特丹"],"AOJ":["Asia/Tokyo","JP","아오모리","Aomori","青森","青森","青森","아오모리 공항","Aomori Airport","青森空港","青森機場","青森机场","아오모리","Aomori","青森","青森","青森"],"ATL":["America/New_York","US","애틀랜타","Atlanta","アトランタ","亞特蘭大","亚特兰大","하츠필드 잭슨 애틀랜타 국제공항","Hartsfield–Jackson Atlanta International Airport","ハーツフィールド・ジャクソン・アトランタ国際空港","哈茨菲爾德－傑克遜亞特蘭大國際機場","哈茨菲尔德-杰克逊亚特兰大国际机场","애틀랜타","Atlanta","アトランタ","亞特蘭大","亚特兰大"],"BCN":["Europe/Madrid","ES","바르셀로나","Barcelona","バルセロナ","巴塞隆納","巴塞罗那","바르셀로나 엘프라트 공항","Josep Tarradellas Airport Barcelona-El Prat","バルセロナ＝エル・プラット空港","何塞普·塔拉德利亞斯巴塞隆納-埃爾普拉特機場","何塞普·塔拉德利亚斯巴塞罗那-埃尔普拉特机场","바르셀로나","Barcelona","バルセロナ","巴塞隆納","巴塞罗那"],"BKI":["Asia/Kuching","MY","코타키나발루","Kota Kinabalu","コタキナバル","亞庇","亚庇","코타키나발루 국제공항","Kota Kinabalu International Airport","コタキナバル国際空港","亞庇國際機場","亚庇国际机场","코타키나발루","Kota Kinabalu","コタキナバル","亞庇","亚庇"],"BKK":["Asia/Bangkok","TH","방콕","Bangkok","バンコク","曼谷","曼谷","수완나품 국제공항","Suvarnabhumi Airport","スワンナプーム国際空港","蘇凡納布機場","素万那普机场","방콕","Bangkok","バンコク","曼谷","曼谷"],"BNE":["Australia/Brisbane","AU","브리즈번","Brisbane","ブリスベン","布里斯本","布里斯班","브리즈번 공항","Brisbane Airport","ブリスベン空港","布里斯班機場","布里斯班机场","브리즈번","Brisbane","ブリスベン","布里斯本","布里斯班"],"BOS":["America/New_York","US","보스턴","Boston","ボストン","波士頓","波士顿","로건 국제공항","Logan International Airport","ジェネラル・エドワード・ローレンス・ローガン国際空港","愛德華·勞倫斯·洛根將軍國際機場","爱德华·劳伦斯·洛根将军国际机场","보스턴","Boston","ボストン","波士頓","波士顿"],"CAN":["Asia/Shanghai","CN","광저우","Guangzhou","広州","廣州","广州","광저우 바이윈 국제공항","Guangzhou Baiyun International Airport","広州白雲国際空港","廣州白雲國際機場","广州白云国际机场","광저우","Guangzhou","広州","廣州","广州"],"CDG":["Europe/Paris","FR","파리","Paris","パリ","巴黎","巴黎","파리 샤를 드 골 공항","Paris-Charles de Gaulle Airport","パリ＝シャルル・ド・ゴール空港","巴黎夏爾·戴高樂機場","巴黎夏尔·戴高乐机场","파리","Paris","パリ","巴黎","巴黎"],"CEB":["Asia/Manila","PH","세부","Cebu","セブ","宿霧","宿务","막탄 세부 국제공항","Mactan–Cebu International Airport","マクタン・セブ国際空港","麥克坦－宿霧國際機場","麦克坦-宿务国际机场","세부","Cebu","セブ","宿霧","宿务"],"CGK":["Asia/Jakarta","ID","자카르타","Jakarta","ジャカルタ","雅加達","雅加达","수카르노 하타 국제공항","Soekarno Hatta International Airport","スカルノ・ハッタ国際空港","蘇加諾－哈達國際機場","苏加诺-哈达国际机场","자카르타","Jakarta","ジャカルタ","雅加達","雅加达"],"CRK":["Asia/Manila","PH","클라크","Clark","クラーク","克拉克","克拉克","디오스다도 마카파갈 국제공항","Clark International Airport","クラーク国際空港","克拉克國際機場","克拉克国际机场","마닐라","Manila","マニラ","馬尼拉","马尼拉"],"CTS":["Asia/Tokyo","JP","신치토세","New Chitose","新千歳","新千歲","新千岁","신치토세 공항","New Chitose Airport","新千歳空港","新千歲機場","新千岁机场","삿포로","Sapporo","札幌","札幌","札幌"],"CTU":["Asia/Shanghai","CN","솽류","Shuangliu","双流","雙流","双流","청두 솽류 국제공항","Chengdu Shuangliu International Airport","成都双流国際空港","成都雙流國際機場","成都双流国际机场","청두","Chengdu","成都","成都","成都"],"CXR":["Asia/Ho_Chi_Minh","VN","냐짱","Nha Trang","ニャチャン","芽莊","芽庄","깜라인 국제공항","Cam Ranh International Airport","カムラン国際空港","金蘭國際機場","金兰国际机场","깜라인","Cam Ranh","カムラン","金蘭","金兰"],"DAD":["Asia/Ho_Chi_Minh","VN","다낭","Da Nang","ダナン","峴港","岘港","다낭 국제공항","Da Nang International Airport","ダナン国際空港","峴港國際機場","岘港国际机场","다낭","Da Nang","ダナン","峴港","岘港"],"DEL":["Asia/Kolkata","IN","델리","Delhi","デリー","德里","德里","인디라 간디 국제공항","Indira Gandhi International Airport","インディラ・ガンディー国際空港","英迪拉·甘地國際機場","英迪拉·甘地国际机场","델리","Delhi","デリー","德里","德里"],"DFW":["America/Chicago","US","댈러스","Dallas","ダラス","達拉斯","达拉斯","댈러스 포트워스 국제공항","Dallas/Fort Worth International Airport","ダラス・フォートワース国際空港","達拉斯─沃斯堡國際機場","达拉斯/沃思堡国际机场","댈러스","Dallas","ダラス","達拉斯","达拉斯"],"DLC":["Asia/Shanghai","CN","다롄","Dalian","大連","大連","大连","다롄 저우수이쯔 국제공항","Dalian Zhoushuizi International Airport","大連周水子国際空港","大連周水子國際機場","大连周水子国际机场","다롄","Dalian","大連","大連","大连"],"DMK":["Asia/Bangkok","TH","돈므앙","Don Mueang","ドンムアン","廊曼","廊曼","돈므앙 국제공항","Don Mueang International Airport","ドンムアン空港","廊曼國際機場","廊曼国际机场","방콕","Bangkok","バンコク","曼谷","曼谷"],"DOH":["Asia/Qatar","QA","도하","Doha","ドーハ","杜哈","多哈","뉴도하 국제공항","Hamad International Airport","ハマド国際空港","哈馬德國際機場","哈马德国际机场","도하","Doha","ドーハ","杜哈","多哈"],"DPS":["Asia/Makassar","ID","발리","Bali","バリ","峇里","巴厘","응우라라이 공항","I Gusti Ngurah Rai International Airport","ングラ・ライ国際空港","伍拉·賴國際機場","伍拉·赖国际机场","덴파사르","Denpasar","デンパサール","丹帕沙","登巴萨"],"DXB":["Asia/Dubai","AE","두바이","Dubai","ドバイ","杜拜","迪拜","두바이 국제공항","Dubai International Airport","ドバイ国際空港","杜拜國際機場","迪拜国际机场","두바이","Dubai","ドバイ","杜拜","迪拜"],"EWR":["America/New_York","US","뉴어크","Newark","ニューアーク","紐華克","纽瓦克","뉴어크 리버티 국제공항","Newark Liberty International Airport","ニューアーク・リバティー国際空港","紐華克自由國際機場","纽华克自由国际机场","뉴욕","New York","ニューヨーク","紐約","纽约"],"FCO":["Europe/Rome","IT","로마","Rome","ローマ","羅馬","罗马","레오나르도 다 빈치 국제공항","Roma Fiumicino Airport","フィウミチーノ空港","羅馬-菲烏米奇諾機場","罗马-菲乌米奇诺机场","로마","Rome","ローマ","羅馬","罗马"],"FRA":["Europe/Berlin","DE","프랑크푸르트","Frankfurt","フランクフルト","法蘭克福","法兰克福","프랑크푸르트 공항","Frankfurt Airport","フランクフルト空港","法蘭克福機場","法兰克福机场","프랑크푸르트","Frankfurt","フランクフルト","法蘭克福","法兰克福"],"FSZ":["Asia/Tokyo","JP","시즈오카","Shizuoka","静岡","靜岡","静冈","시즈오카 공항","Shizuoka Airport","静岡空港","靜岡機場","静冈机场","시즈오카","Shizuoka","静岡","靜岡","静冈"],"FUK":["Asia/Tokyo","JP","후쿠오카","Fukuoka","福岡","福岡","福冈","후쿠오카 공항","Fukuoka Airport","福岡空港","福岡機場","福冈机场","후쿠오카","Fukuoka","福岡","福岡","福冈"],"GUM":["Pacific/Guam","US","괌","Guam","グアム","關島","关岛","안토니오 비 원 팻 국제공항","Antonio B. Won Pat International Airport","グアム国際空港","安東尼奧·汪帕特國際機場","安东尼奥·汪帕特国际机场","괌","Guam","グアム","關島","关岛"],"HAN":["Asia/Ho_Chi_Minh","VN","하노이","Hanoi","ハノイ","河內","河内","노이바이 국제공항","Noi Bai International Airport","ノイバイ国際空港","內排國際機場","内排国际机场","하노이","Hanoi","ハノイ","河內","河内"],"HEL":["Europe/Helsinki","FI","헬싱키","Helsinki","ヘルシンキ","赫爾辛基","赫尔辛基","헬싱키 공항","Helsinki Airport","ヘルシンキ・ヴァンター国際空港","赫爾辛基-萬塔機場","赫尔辛基-万塔机场","헬싱키","Helsinki","ヘルシンキ","赫爾辛基","赫尔辛基"],"HGH":["Asia/Shanghai","CN","항저우","Hangzhou","杭州","杭州","杭州","항저우 샤오산 국제공항","Hangzhou Xiaoshan International Airport","杭州蕭山国際空港","杭州蕭山國際機場","杭州萧山国际机场","항저우","Hangzhou","杭州","杭州","杭州"],"HIJ":["Asia/Tokyo","JP","히로시마","Hiroshima","広島","廣島","广岛","히로시마 공항","Hiroshima Airport","広島空港","廣島機場","广岛机场","히로시마","Hiroshima","広島","廣島","广岛"],"HKG":["Asia/Hong_Kong","CN","홍콩","Hong Kong","香港","香港","香港","홍콩 국제공항","Hong Kong International Airport","香港国際空港","香港國際機場","香港国际机场","홍콩","Hong Kong","香港","香港","香港"],"HND":["Asia/Tokyo","JP","하네다","Haneda","羽田","羽田","羽田","도쿄 국제공항","Tokyo International Airport","東京国際空港","羽田機場","东京国际机场","도쿄","Tokyo","東京","東京","东京"],"HNL":["Pacific/Honolulu","US","호놀룰루","Honolulu","ホノルル","檀香山","火奴鲁鲁","호놀룰루 국제공항","Daniel K. Inouye International Airport","ホノルル国際空港","丹尼爾·K·井上國際機場","丹尼尔·K·井上国际机场","호놀룰루","Honolulu","ホノルル","檀香山","火奴鲁鲁"],"IAD":["America/New_York","US","워싱턴","Washington","ワシントン","華盛頓","华盛顿","워싱턴 덜레스 국제공항","Washington Dulles International Airport","ワシントン・ダレス国際空港","華盛頓杜勒斯國際機場","华盛顿杜勒斯国际机场","워싱턴 D.C.","Washington, D.C.","ワシントンD.C.","華盛頓","华盛顿"],"IST":["Europe/Istanbul","TR","이스탄불","Istanbul","イスタンブール","伊斯坦堡","伊斯坦布尔","이스탄불 공항","Istanbul Airport","イスタンブール空港","伊斯坦堡機場","伊斯坦布尔机场","이스탄불","Istanbul","イスタンブール","伊斯坦堡","伊斯坦布尔"],"JFK":["America/New_York","US","뉴욕","New York","ニューヨーク","紐約","纽约","존 F. 케네디 국제공항","John F. Kennedy International Airport","ジョン・F・ケネディ国際空港","約翰·甘迺迪國際機場","约翰·肯尼迪国际机场","뉴욕","New York","ニューヨーク","紐約","纽约"],"KHH":["Asia/Taipei","TW","가오슝","Kaohsiung","高雄","高雄","高雄","가오슝 국제공항","Kaohsiung International Airport","高雄国際空港","高雄國際機場","高雄国际机场","가오슝","Kaohsiung","高雄","高雄","高雄"],"KIJ":["Asia/Tokyo","JP","니가타","Niigata","新潟","新潟","新潟","니가타 공항","Niigata Airport","新潟空港","新潟機場","新潟机场","니가타","Niigata","新潟","新潟","新潟"],"KIX":["Asia/Tokyo","JP","간사이","Kansai","関西","關西","关西","간사이 국제공항","Kansai International Airport","関西国際空港","關西國際機場","关西国际机场","오사카","Osaka","大阪","大阪","大阪"],"KKJ":["Asia/Tokyo","JP","기타큐슈","Kitakyushu","北九州","北九州","北九州","기타큐슈 공항","Kitakyushu Airport","北九州空港","北九州機場","北九州机场","기타큐슈","Kitakyushu","北九州","北九州","北九州"],"KMI":["Asia/Tokyo","JP","미야자키","Miyazaki","宮崎","宮崎","宫崎","미야자키 공항","Miyazaki Airport","宮崎空港","宮崎機場","宫崎机场","미야자키","Miyazaki","宮崎","宮崎","宫崎"],"KMJ":["Asia/Tokyo","JP","구마모토","Kumamoto","熊本","熊本","熊本","구마모토 공항","Kumamoto Airport","熊本空港","熊本機場","熊本机场","구마모토","Kumamoto","熊本","熊本","熊本"],"KMQ":["Asia/Tokyo","JP","고마쓰","Komatsu","小松","小松","小松","고마쓰 공항","Komatsu Airport","小松飛行場","小松機場","小松机场","가나자와","Kanazawa","金沢","金澤","金泽"],"KOJ":["Asia/Tokyo","JP","가고시마","Kagoshima","鹿児島","鹿兒島","鹿儿岛","가고시마 공항","Kagoshima Airport","鹿児島空港","鹿兒島機場","鹿儿岛机场","가고시마","Kagoshima","鹿児島","鹿兒島","鹿儿岛"],"KTI":["Asia/Phnom_Penh","KH","프놈펜","Phnom Penh","プノンペン","金邊","金边","테초 국제공항","Phnom Penh Techo International Airport","新プノンペン国際空港","德崇國際機場","德崇国际机场","프놈펜","Phnom Penh","プノンペン","金邊","金边"],"KUL":["Asia/Kuala_Lumpur","MY","쿠알라룸푸르","Kuala Lumpur","クアラルンプール","吉隆坡","吉隆坡","쿠알라룸푸르 국제공항","Kuala Lumpur International Airport","クアラルンプール国際空港","吉隆坡國際機場","吉隆坡国际机场","쿠알라룸푸르","Kuala Lumpur","クアラルンプール","吉隆坡","吉隆坡"],"LAS":["America/Los_Angeles","US","라스베이거스","Las Vegas","ラスベガス","拉斯維加斯","拉斯维加斯","매캐런 국제공항","Harry Reid International Airport","ハリー・リード国際空港","哈里·瑞德國際機場","哈里·里德国际机场","라스베이거스","Las Vegas","ラスベガス","拉斯維加斯","拉斯维加斯"],"LAX":["America/Los_Angeles","US","로스앤젤레스","Los Angeles","ロサンゼルス","洛杉磯","洛杉矶","로스앤젤레스 국제공항","Los Angeles International Airport","ロサンゼルス国際空港","洛杉磯國際機場","洛杉矶国际机场","로스앤젤레스","Los Angeles","ロサンゼルス","洛杉磯","洛杉矶"],"LHR":["Europe/London","GB","런던","London","ロンドン","倫敦","伦敦","런던 히드로 공항","London Heathrow Airport","ロンドン・ヒースロー空港","希斯洛機場","希斯路机场","런던","London","ロンドン","倫敦","伦敦"],"MAD":["Europe/Madrid","ES","마드리드","Madrid","マドリード","馬德里","马德里","마드리드 바라하스 국제공항","Madrid-Barajas Airport","アドルフォ・スアレス・マドリード＝バラハス空港","阿道弗·蘇亞雷斯馬德里-巴拉哈斯機場","阿道弗·苏亚雷斯马德里-巴拉哈斯机场","마드리드","Madrid","マドリード","馬德里","马德里"],"MEL":["Australia/Melbourne","AU","멜버른","Melbourne","メルボルン","墨爾本","墨尔本","멜버른 공항","Melbourne Airport","メルボルン空港","墨爾本機場","墨尔本机场","멜버른","Melbourne","メルボルン","墨爾本","墨尔本"],"MFM":["Asia/Macau","CN","마카오","Macau","マカオ","澳門","澳门","마카오 국제공항","Macau International Airport","マカオ国際空港","澳門國際機場","澳门国际机场","마카오","Macau","マカオ","澳門","澳门"],"MNL":["Asia/Manila","PH","마닐라","Manila","マニラ","馬尼拉","马尼拉","니노이 아키노 국제공항","Ninoy Aquino International Airport","ニノイ・アキノ国際空港","尼諾伊·阿基諾國際機場","尼诺伊·阿基诺国际机场","마닐라","Manila","マニラ","馬尼拉","马尼拉"],"MUC":["Europe/Berlin","DE","뮌헨","Munich","ミュンヘン","慕尼黑","慕尼黑","뮌헨 국제공항","Munich Airport","ミュンヘン空港","慕尼黑機場","慕尼黑机场","뮌헨","Munich","ミュンヘン","慕尼黑","慕尼黑"],"MYJ":["Asia/Tokyo","JP","마쓰야마","Matsuyama","松山","松山","松山","마쓰야마 공항","Matsuyama Airport","松山空港","松山機場","松山机场","마쓰야마","Matsuyama","松山","松山","松山"],"NGO":["Asia/Tokyo","JP","나고야","Nagoya","名古屋","名古屋","名古屋","중부국제공항 센트레어","Chubu Centrair International Airport","中部国際空港","中部國際機場","中部国际机场","나고야","Nagoya","名古屋","名古屋","名古屋"],"NGS":["Asia/Tokyo","JP","나가사키","Nagasaki","長崎","長崎","长崎","나가사키 공항","Nagasaki Airport","長崎空港","長崎機場","长崎机场","나가사키","Nagasaki","長崎","長崎","长崎"],"NRT":["Asia/Tokyo","JP","나리타","Narita","成田","成田","成田","나리타 국제공항","Narita International Airport","成田国際空港","成田國際機場","成田国际机场","도쿄","Tokyo","東京","東京","东京"],"OIT":["Asia/Tokyo","JP","오이타","Oita","大分","大分","大分","오이타 공항","Oita Airport","大分空港","大分機場","大分机场","오이타","Oita","大分","大分","大分"],"OKA":["Asia/Tokyo","JP","나하","Naha","那覇","那霸","那霸","나하 공항","Naha Airport","那覇空港","那霸機場","那霸机场","오키나와","Okinawa","沖縄","沖繩","冲绳"],"OKJ":["Asia/Tokyo","JP","오카야마","Okayama","岡山","岡山","冈山","오카야마 공항","Okayama Airport","岡山空港","岡山機場","冈山机场","오카야마","Okayama","岡山","岡山","冈山"],"ORD":["America/Chicago","US","시카고","Chicago","シカゴ","芝加哥","芝加哥","오헤어 국제공항","O'Hare International Airport","シカゴ・オヘア国際空港","歐海爾國際機場","芝加哥奥黑尔国际机场","시카고","Chicago","シカゴ","芝加哥","芝加哥"],"PEK":["Asia/Shanghai","CN","베이징","Beijing","北京首都","北京首都","北京首都","베이징 서우두 국제공항","Beijing Capital International Airport","北京首都国際空港","北京首都國際機場","北京首都国际机场","베이징","Beijing","北京","北京","北京"],"PKX":["Asia/Shanghai","CN","다싱","Daxing","大興","大興","大兴","베이징 다싱 국제공항","Beijing Daxing International Airport","北京大興国際空港","北京大興國際機場","北京大兴国际机场","베이징","Beijing","北京","北京","北京"],"PQC":["Asia/Ho_Chi_Minh","VN","푸꾸옥","Phu Quoc","フーコック","富國","富国","푸꾸옥 국제공항","Phu Quoc International Airport","フーコック国際空港","富國國際機場","富国国际机场","푸꾸옥","Phu Quoc","フーコック","富國","富国"],"PVG":["Asia/Shanghai","CN","푸둥","Pudong","浦東","浦東","浦东","상하이 푸동 국제공항","Shanghai Pudong International Airport","上海浦東国際空港","上海浦東國際機場","上海浦东国际机场","상하이","Shanghai","上海","上海","上海"],"RMQ":["Asia/Taipei","TW","타이중","Taichung","台中","臺中","台中","타이중 공항","Taichung International Airport","台中空港","臺中清泉崗機場","台中清泉岗机场","타이중","Taichung","台中","臺中","台中"],"SDJ":["Asia/Tokyo","JP","센다이","Sendai","仙台","仙台","仙台","센다이 공항","Sendai Airport","仙台空港","仙台機場","仙台机场","센다이","Sendai","仙台","仙台","仙台"],"SEA":["America/Los_Angeles","US","시애틀","Seattle","シアトル","西雅圖","西雅图","시애틀 터코마 국제공항","Seattle–Tacoma International Airport","シアトル・タコマ国際空港","西雅圖 塔科馬國際機場","西雅图-塔科马国际机场","시애틀","Seattle","シアトル","西雅圖","西雅图"],"SFO":["America/Los_Angeles","US","샌프란시스코","San Francisco","サンフランシスコ","舊金山","旧金山","샌프란시스코 국제공항","San Francisco International Airport","サンフランシスコ国際空港","舊金山國際機場","旧金山国际机场","샌프란시스코","San Francisco","サンフランシスコ","舊金山","旧金山"],"SGN":["Asia/Ho_Chi_Minh","VN","호찌민","Ho Chi Minh","ホーチミン","胡志明","胡志明","떤선녓 국제공항","Tan Son Nhat International Airport","タンソンニャット国際空港","新山一國際機場","新山一国际机场","호찌민","Ho Chi Minh","ホーチミン","胡志明","胡志明"],"SHA":["Asia/Shanghai","CN","훙차오","Hongqiao","虹橋","虹橋","虹桥","상하이 훙차오 국제공항","Shanghai Hongqiao International Airport","上海虹橋国際空港","上海虹橋國際機場","上海虹桥国际机场","상하이","Shanghai","上海","上海","上海"],"SHE":["Asia/Shanghai","CN","선양","Shenyang","瀋陽","瀋陽","沈阳","선양 타오셴 국제공항","Shenyang Taoxian International Airport","瀋陽桃仙国際空港","瀋陽桃仙國際機場","沈阳桃仙国际机场","선양","Shenyang","瀋陽","瀋陽","沈阳"],"SIN":["Asia/Singapore","SG","싱가포르","Singapore","シンガポール","新加坡","新加坡","싱가포르 창이 국제공항","Singapore Changi Airport","シンガポール・チャンギ国際空港","新加坡樟宜機場","新加坡樟宜机场","싱가포르","Singapore","シンガポール","新加坡","新加坡"],"SPN":["Pacific/Saipan","US","사이판","Saipan","サイパン","塞班","塞班","사이판 국제공항","Saipan International Airport","サイパン国際空港","塞班國際機場","塞班国际机场","사이판","Saipan","サイパン","塞班","塞班"],"SYD":["Australia/Sydney","AU","시드니","Sydney","シドニー","雪梨","悉尼","시드니 공항","Sydney Airport","シドニー国際空港","雪梨機場","悉尼机场","시드니","Sydney","シドニー","雪梨","悉尼"],"SZX":["Asia/Shanghai","CN","선전","Shenzhen","深圳","深圳","深圳","선전 바오안 국제공항","Shenzhen Bao'an International Airport","深圳宝安国際空港","深圳寶安國際機場","深圳宝安国际机场","선전","Shenzhen","深圳","深圳","深圳"],"TAK":["Asia/Tokyo","JP","다카마쓰","Takamatsu","高松","高松","高松","다카마쓰 공항","Takamatsu Airport","高松空港","高松機場","高松机场","다카마쓰","Takamatsu","高松","高松","高松"],"TAO":["Asia/Shanghai","CN","칭다오","Qingdao","青島","青島","青岛","칭다오 자오둥 국제공항","Qingdao Jiaodong International Airport","青島膠東国際空港","青島膠東國際機場","青岛胶东国际机场","칭다오","Qingdao","青島","青島","青岛"],"TFU":["Asia/Shanghai","CN","톈푸","Tianfu","天府","天府","天府","청두 톈푸 국제공항","Chengdu Tianfu International Airport","成都天府国際空港","成都天府國際機場","成都天府国际机场","청두","Chengdu","成都","成都","成都"],"TOY":["Asia/Tokyo","JP","도야마","Toyama","富山","富山","富山","도야마 공항","Toyama Airport","富山空港","富山機場","富山机场","도야마","Toyama","富山","富山","富山"],"TPE":["Asia/Taipei","TW","타오위안","Taoyuan","桃園","桃園","桃园","타이완 타오위안 국제공항","Taoyuan International Airport","台湾桃園国際空港","臺灣桃園國際機場","台湾桃园国际机场","타이베이","Taipei","台北","臺北","台北"],"TSA":["Asia/Taipei","TW","쑹산","Songshan","松山","松山","松山","타이베이 쑹산 공항","Taipei Songshan Airport","台北松山空港","臺北松山機場","台北松山机场","타이베이","Taipei","台北","臺北","台北"],"UBN":["Asia/Ulaanbaatar","MN","울란바타르","Ulaanbaatar","ウランバートル","烏蘭巴托","乌兰巴托","칭기즈 칸 국제공항","Chinggis Khaan International Airport","新ウランバートル国際空港","成吉思汗國際機場","成吉思汗国际机场","울란바타르","Ulaanbaatar","ウランバートル","烏蘭巴托","乌兰巴托"],"UKB":["Asia/Tokyo","JP","고베","Kobe","神戸","神戶","神户","고베 공항","Kobe Airport","神戸空港","神戶機場","神户机场","고베","Kobe","神戸","神戶","神户"],"VIE":["Europe/Vienna","AT","빈","Vienna","ウィーン","維也納","维也纳","빈 국제공항","Wien-Schwechat Airport","ウィーン国際空港","維也納國際機場","维也纳国际机场","빈","Vienna","ウィーン","維也納","维也纳"],"WEH":["Asia/Shanghai","CN","웨이하이","Weihai","威海","威海","威海","웨이하이 공항","Weihai Dashuipo International Airport","威海大水泊空港","威海大水泊國際機場","威海大水泊国际机场","웨이하이","Weihai","威海","威海","威海"],"XIY":["Asia/Shanghai","CN","시안","Xi'an","西安","西安","西安","시안 셴양 국제공항","Xi'an Xianyang International Airport","西安咸陽国際空港","西安咸陽國際機場","西安咸阳国际机场","시안","Xi'an","西安","西安","西安"],"YNJ":["Asia/Shanghai","CN","옌지","Yanji","延吉","延吉","延吉","옌지 차오양촨 공항","Yanji Chaoyangchuan Airport","延吉朝陽川空港","延吉朝陽川機場","延吉朝阳川国际机场","옌지","Yanji","延吉","延吉","延吉"],"YVR":["America/Vancouver","CA","밴쿠버","Vancouver","バンクーバー","溫哥華","温哥华","밴쿠버 국제공항","Vancouver International Airport","バンクーバー国際空港","溫哥華國際機場","温哥华国际机场","밴쿠버","Vancouver","バンクーバー","溫哥華","温哥华"],"YYZ":["America/Toronto","CA","토론토","Toronto","トロント","多倫多","多伦多","토론토 피어슨 국제공항","Toronto Pearson International Airport","トロント・ピアソン国際空港","多倫多皮爾遜國際機場","多伦多皮尔逊国际机场","토론토","Toronto","トロント","多倫多","多伦多"],"ZRH":["Europe/Zurich","CH","취리히","Zurich","チューリッヒ","蘇黎世","苏黎世","취리히 공항","Zurich Airport","チューリッヒ空港","蘇黎世機場","苏黎世机场","취리히","Zurich","チューリッヒ","蘇黎世","苏黎世"]}/*WAP_END*/;
  // 시간대 UTC 차(분) — 그날 정오 기준(서머타임 반영) · 모르면 null
  const TZO = {}, tzOff = (tz, d) => { if (!tz) return null; const k = tz + '|' + d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); if (k in TZO) return TZO[k]; let v = null;
    try { const u = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12), p = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(u)).forEach(x => { p[x.type] = +x.value; }); v = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - u) / 60000); } catch (e) { v = null; }
    return TZO[k] = v; };
  // 시차 넣은 비행 시간(분) — a·b = 출발·도착 현지 시각(분), oa·ob = 출발·도착 UTC 차. 24시간 안 비행만
  const flyMin = (a, b, oa, ob) => { let m = ((b - ob) - (a - oa)) % 1440; if (m <= 0) m += 1440; return m; };
  /* 12/3 q11(가상 베타 2차: 23:35 인천 도착인데 공항철도 1시간 그대로) — 공항 나서는 시각(도착 + 1시간)이 시내 가는 막차 뒤면 알림.
     공식으로 확인한 막차만 시각을 씀(2026-12-03 조사): 인천 T1 공항철도 평일 마지막 23:56(airportrailroad.com 시간표) · 나리타 스카이라이너 T1 23:00(keisei.co.jp).
     나머지 공항은 막차 시각 미확인 → 23:00 넘어 나서면 '막차 시각 확인'만. 심야버스 노선 이름 = 인천공항 공식 안내(N6000·N6002·N6701·N6703, 시각표 미확인) */
  const LAST_RAIL = { ICN: { t: 23 * 60 + 56, w: '공항철도', alt: '심야버스(N6000·N6002 등)·택시', nb: 1 }, NRT: { t: 23 * 60, w: '스카이라이너', soft: 1 },   // 나리타는 스카이라이너 뒤에도 다른 열차가 있을 수 있음(공식 미확인) → 알림만, 이동 줄은 그대로
    /* 12/3 공항 8곳 공식 시각표 조사(평일) — 확인된 것만. 김해(경전철 페이지 2020년)·제주(출처끼리 다름)·대구(시각표 없음)는 미확인 → 일반 '막차 확인' 알림 */
    GMP: { t: 24 * 60 + 34, w: '공항철도', soft: 1 },   // 김포공항→서울역 일반열차 00:34(airportrailroad.com) · 5·9호선 미확인 → 알림만
    KIX: { t: 23 * 60 + 9, w: 'JR 간쿠 쾌속', soft: 1 },   // JR 오사카 방면 23:09(2026-10-03 개정, jr-odekake) · 난카이는 더 늦을 수 있음(23:55, 행선 판독 못 함) → 알림만
    HND: { t: 24 * 60 + 10, w: '게이큐·모노레일', alt: '심야버스(신주쿠·이케부쿠로)·택시', nb: 1 },   // 3터미널 게이큐 0:08(2026-11-24 개정)·모노레일 0:10(2025-03판), 심야버스 0:20~2:20(tokyo-haneda.com)
    FUK: { t: 23 * 60 + 21, w: '국내선 가는 연락버스', alt2: '시내 직행버스 막차 확인', soft: 1 },   // 국제선→국내선(지하철역) 무료 연락버스 23:21(fukuoka-airport.jp, 방향 표기 없음) → 알림만
    CTS: { t: 23 * 60 + 21, w: 'JR 쾌속 에어포트', alt: '택시' } };   // 신치토세→삿포로 23:21 매일(jrhokkaidonorikae.com) · 버스 22:55가 더 이름
  const lateArr = (apK, exit) => {   // exit = 공항 나서는 시각(분, 자정 넘으면 1440+)
    const e = exit % 1440, late = exit >= 1440 || e >= 23 * 60 || e < 5 * 60; if (!late) return null;
    const L = LAST_RAIL[apK], ex = exit < 1440 && e >= 5 * 60 ? e : e + 1440;
    const lt = L ? L.t % 1440 : 0, hhmm = String(Math.floor(lt / 60)).padStart(2, '0') + ':' + String(lt % 60).padStart(2, '0');
    if (L && ex > L.t) return L.soft ? { lv: 'amber', t: L.w + ' 막차(' + hhmm + ') 뒤에 나와요 · ' + (L.alt2 || '다른 열차 막차 확인') + ' · 없으면 택시' } : { lv: 'red', t: L.w + ' 막차(' + hhmm + ') 뒤에 나와요 · ' + L.alt + ' 확인', miss: true, nb: !!L.nb };
    return { lv: 'amber', t: '밤늦게 공항을 나와요 · 시내 가는 막차 시각 먼저 확인 · 놓치면 택시·심야버스' };
  };
  const CAR_POLICY = {
    // 혼잡 배수 [추정] — 참고 수치: 서울 2025 평균 속도 퇴근 18~20시 19.8 · 휴일 평균 23.9km/h (서울시 자료 인용 보도, heraldk 2026-03-13). 자유 흐름 대비 배수는 한국·일본 모두 근거 못 구함
    metro: { peak: 1.3, day: 1.15, night: 1.0, weekend: 1.2 },   // 대도시 안: 평일 07–10·17–20시 peak / 평일 10–17시 day / 그 밖 night / 주말 10–19시 weekend
    hwy: { weekday: 1.1, rush: 1.25 },                           // 도시 간(고속) 구간: 평소 1.1 / 금 16시~ · 토 오전 · 일 오후 rush
    metroKm: 100,                                                // 기준 거리가 이보다 짧으면 대도시 안(metro), 길면 도시 간(hwy)으로 봄 [추정]
    winter: { dests: ['spk'], months: [12, 1, 2, 3], mult: 1.2 }, // 홋카이도 겨울 눈길 [추정] — 속도 저하 수치 못 구함. 지금은 국내만 차 구간이 있어 쓰이지 않음
    restEvery: 120, restMin: 15,                                  // 2시간 운전마다 휴식 15분 [근거: 한국도로공사 권고(기사 인용, 공식 원문 미확인) · 사업용 2시간당 15분] — 운전자 기준
    parkMin: 10,                                                  // 숙소 도착 뒤 주차·도보 [추정]. 공항 도착 규칙은 기존(공항 2시간 전 등) 그대로
    airBuf: 15,                                                   // 집↔공항 차 이동의 주차·터미널 걷기 여유 [추정] (시·군·구 출발일 때만)
  };
  /* 11/26 동우님 폰 확인 — 하루 일정 현실성 규칙 R1~R5 (값은 전부 여기 한 곳)
     피드백: 경주에서 10시에 대구갈비 → 12:31 또 분식(배불러 못 먹음) · 아침엔 아침 메뉴 · 카페 연속은 별로 · 소품샵은 짧게 · 하루에 다 못 갈 양 넣지 말 것
     근거 구분: [근거] = 확인한 자료 · [판단] = 아키 판단(바꿔도 됨)
     R1 식당 간격 180분 — [근거: 식사 간격 3~4시간은 영양 자료, 확정 연구 아님] 3시간은 그 하한. 대상 = kind 'restaurant'만(bar·market·cafe 제외), 식사 칸·조각 속 일반 장소 모두
     R2 11:00 전 식당은 아침 메뉴만 — [판단] 판별 = MORN_INC/MORN_EXC 정규식(장소 이름·한 줄·메뉴·태그. 식당 태그 대부분이 '맛집'이라 이름·메뉴 글자로 봄). 없으면 11:00 이후 점심으로 미룸
     R3 카페 — 바로 다음 카페 금지(사이 이동만 있어도) · 같은 날 두 곳이면 180분 간격 · 하루 상한 = '카페' 좋아요 있으면 2·없으면 1 [판단] · 두 곳 이상 본 오후로 두는 쪽 약한 가중치(cafePref)
     R4 머무는 시간 상한 — 카페 60 [근거: 일본 2023 설문 최다 구간 30~60분] · 옷·빈티지 45 · 그 밖 소품·서점 등 30 [판단] · 큰 매장(백화점·몰·돈키호테 등)·식당·명소·박물관은 그대로. 데이터 st가 더 작으면 그대로
     R5 하루 장소 수 상한(중간 날, 식사·카페 포함, 이동·숙소 제외) — 알차게(F) 9 · 여유롭게(R) 7 [판단]. 직접 고른 곳(must)은 넘겨도 넣음 */
  const DAYRULE = {
    restGapMin: 180,                                  // R1 식당 → 식당 (앞 끝 → 다음 시작)
    morningBefore: 690,                               // R2 이 시각(11:30) 전 시작 식당은 아침 메뉴만 (11/28 가상 베타 G1: 11:00~11:10 점심이 '너무 이르다' 4명 — 11:00 → 11:30)
    foodGapMin: 90,                                   // 11/28 G1 R1b 식당·먹거리 거리/시장/술집 골목 사이(앞 끝 → 다음 시작) — 식당끼리는 위 180분 그대로 [판단: 두 끼가 1시간 안에 몰린다는 지적 4건]
    dinnerEarliest: 1050, dinnerLatest: 1110, mealGapMax: 270,   // 11/28 G1 저녁 시각 = 점심 끝 + 4시간 30분(17:30 ~ 18:30 사이) [판단: 점심~저녁 5~6.5시간 비는 지적]
    cafeGapMin: 180, cafeMaxLike: 2, cafeMaxNone: 1,   // R3
    stayCafe: 60, stayFashion: 45, stayOtherShop: 30,  // R4
    capF: 9, capR: 7,                                 // R5
    moveCheckin: 960,                                 // 11/29 E1 옮기는 날 체크인 목표 16:00 [판단: 보통 체크인 15:00 + 오후 구경 한 곳] — 짐만 맡겼으면 이 시각쯤 돌아와 체크인
  };
  const MVCI = DAYRULE.moveCheckin;
  const MORN_EXC = /회(?!전)|횟집|해산물|고기|갈비|구이|야키니쿠|焼肉|징기스칸|모츠나베|라멘|라면|술집|이자카야|야키토리|스시|초밥|오마카세|코스|카이센동|생선|장어|우설|카츠|쿠시카츠|샤브|삼겹|곱창|바베큐|BBQ|술|밤/;
  const MORN_INC = /브런치|빵|베이커리|죽|국밥|해장|토스트|샌드위치|모닝|카페|우동|소바|오니기리|주먹밥|팬케이크|와플|커피|스콘|도넛|크루아상|크로와상|베이글|샐러드|설렁탕|곰탕|순두부|백반|도시락|케이크|쌀국수|유바|오반자이|디저트/;
  const morningOK = p => { const x = [p.n, p.sh, p.say, p.mu, p.sig, (p.tg || []).join(' ')].join(' '); return !MORN_EXC.test(x) && MORN_INC.test(x); };
  const BIG_SHOP = /백화점|쇼핑몰|아울렛|아웃렛|파르코|PARCO|시티|돈키호테|로프트|핸즈|면세|몰|센터|플라자|타워|ドン・キホーテ|LOFT|ロフト/;
  const bigShop = p => BIG_SHOP.test([p.n, p.sh, (p.tg || []).join(' ')].join(' '));
  /* 11/26 동우님 폰 확인 (2차) R6 끼니 창 · R7 같은 음식 금지 — 경주: 점심 11:00 → 15:10 고깃집(끼니 아님) → 저녁 갈비, 어색
     R6 [판단] kind 'restaurant' 방문은 끼니 창에서만, 창마다 하루 1곳: 아침(11:00 전 · 아침 메뉴) · 점심 11:00~14:30 시작 · 저녁 17:00~21:00 시작. bar·market·cafe 제외. 끼니 칸이 아닌 조각 속 식당이 창 안이면 그 끼니로 셈(끼니 칸은 건너뜀)
     R7 [판단] 같은 날 두 식당이 '맛집'·한식 같은 넓은 태그 말고 같은 태그(고기·해산물·라멘·국밥…)거나 둘 다 이름에 MEAT_RE → 두 번째는 다른 식당(조각은 실패 처리, 끼니 칸은 다른 식당을 먼저 고르고 없으면 허용 — 끼니는 비우지 않음) */
  const MEALWIN = { lunchFrom: 660, lunchTo: 870, dinnerFrom: 1050, dinnerTo: 1260 };   // 11/28 G1: 저녁 창 17:00 → 17:30부터 (route_check '저녁 시각' 17:00대 48건·점심~저녁 간격 지적과 같은 기준)
  const mealWin = s => s < MEALWIN.lunchFrom ? 0 : s <= MEALWIN.lunchTo ? 1 : s >= MEALWIN.dinnerFrom && s <= MEALWIN.dinnerTo ? 2 : -1;   // 0 아침 · 1 점심 · 2 저녁 · -1 창 밖
  const FOOD_GENERIC = new Set(['맛집', '한식', '일식', '양식', '중식', '카페', '휴식', '사진 명소', '전시·문화', '술집·밤', '쇼핑']);
  const MEAT_RE = /갈비|고기|숯불|야키니쿠|焼肉|징기스칸/;
  const sameFood = (a, b) => (a.tg || []).some(t => !FOOD_GENERIC.has(t) && (b.tg || []).includes(t)) || (MEAT_RE.test([a.n, a.sh, a.mu].join(' ')) && MEAT_RE.test([b.n, b.sh, b.mu].join(' ')));
  /* 11/28 G1 R1b 먹는 곳 = 식당(r) + 먹거리 거리·시장·술집 골목(f: kind street·market·bar에 '맛집'·'야타이' 꼬리표가 있고 한 줄 설명이 먹거리·술집 골목류) — 에비스 요코초·종로3가 포차·시장 같은 곳은 끼니 구실을 함.
     r끼리는 R1(180분) 그대로 · f가 낀 쌍은 foodGapMin(90분). 상점가·번화가(쇼핑 골목)는 f가 아님 */
  const FOODST = /요코초|横丁|포장마차|포차|야타이|술집|이자카야|먹거리|시장|맛집 ?(동네|거리|골목)|떡볶이타운|통닭거리|펍|주점|다찌|막걸리|먹자|양조|브루어리|다치노미|낮술/;
  const foodX = p => !p ? '' : p.kind === 'restaurant' ? 'r' : ['street', 'market', 'bar'].includes(p.kind) && (p.tg || []).some(t => t === '맛집' || t === '야타이') && FOODST.test([p.n, p.say, p.say2].join(' ')) ? 'f' : '';
  const foodGap = (a, b) => a === 'r' && b === 'r' ? DAYRULE.restGapMin : DAYRULE.foodGapMin;
  /* 11/29 E2: 저녁 뒤 2차(19:00 이후 술집·술집 골목·야타이)는 '먹는 곳 간격' 90분 대신 20분 — 밤엔 술 한잔 취향이 저녁 바로 뒤 술집 골목에 막혀 하루도 안 들어가던 것(교토 폰토초 등) [판단] */
  const drinkP = p => !!p && p.kind !== 'restaurant' && (p.kind === 'bar' || (p.tg || []).includes('술집·밤') || (p.tg || []).includes('야타이'));
  const fGapOf = (p, s, fa, fb) => fa === 'r' && fb === 'r' ? DAYRULE.restGapMin : drinkP(p) && s >= 1140 ? 20 : DAYRULE.foodGapMin;
  /* 11/28 G6 체인 = 이름 첫 단어가 같고(2글자↑) 서로 다른 동네 장소가 2곳 이상인 것 — 도시·동네 이름·음식 이름 같은 첫 단어는 체인이 아님(GEO). 값 = 같은 체인 장소 id 목록 */
  const GEO = new Set(['도쿄', '오사카', '교토', '삿포로', '서울', '부산', '고베', '나라', '후쿠오카', '제주', '경주', '강릉', '전주', '여수', '수원', '속초', '통영', '대구', '인천', '오타루', '난바', '도톤보리', '카페', '더', '원조', '찻집', '스시', '우동', '카레', '킷사', '깃사', '커피샤', '징기스칸', '모츠나베', '오코노미야키', '야키토리', '마루야마', '홋카이도', '가모강', '하카타', '시부야', '긴자', '니혼바시', '아키하바라', '후쿠오카시', '나가타', '이모네']);
  Object.values(D.clName || {}).forEach(v => String(v).split(/[·,()\s]/).forEach(w => { if (w.length >= 2) GEO.add(w); }));
  const BRAND = (() => { const g = {}, m = {};
    const P0 = D.places;
    Object.keys(P0).forEach(id => { const p = P0[id]; if (p.kind === 'hub') return; const t = String(p.n).replace(/\(.*?\)/g, ' ').trim().split(/\s+/)[0]; if (t.length < 2 || GEO.has(t)) return; (g[t] = g[t] || []).push(id); });
    Object.keys(g).forEach(t => { const ids = g[t]; if (ids.length < 2 || new Set(ids.map(id => P0[id].cl || P0[id].city)).size < 2) return; ids.forEach(id => { m[id] = ids; }); });
    return m; })();
  const stayCap = (p, stay) => p.kind === 'cafe' ? Math.min(stay, DAYRULE.stayCafe)
    : p.kind === 'shop' && !bigShop(p) ? Math.min(stay, (p.tg || []).includes('옷·빈티지') ? DAYRULE.stayFashion : DAYRULE.stayOtherShop) : stay;
  // 출발 시각(분)·날짜·거리·도시로 혼잡 배수
  function carMult(km, dep, date, dest) {
    const wd = date.getDay(), h = (dep % 1440) / 60, P = CAR_POLICY; let m;
    if (km >= P.metroKm) m = (wd === 5 && h >= 16) || (wd === 6 && h < 12) || (wd === 0 && h >= 12) ? P.hwy.rush : P.hwy.weekday;
    else if (wd >= 1 && wd <= 5) m = (h >= 7 && h < 10) || (h >= 17 && h < 20) ? P.metro.peak : h >= 10 && h < 17 ? P.metro.day : P.metro.night;
    else m = h >= 10 && h < 19 ? P.metro.weekend : P.metro.night;
    if (P.winter.dests.includes(dest) && P.winter.months.includes(date.getMonth() + 1)) m *= P.winter.mult;
    return m;
  }
  // 차 구간 표 한 쌍 / 점: 키 'a>b'. a·b 중 'sgg:서울 마포구'(시·군·구 출발) 가 있으면 D.sgg 표에서, 아니면 D.car.pairs
  const sggOf = k => (k && k.indexOf('sgg:') === 0 ? k.slice(4) : null);
  function pairOf(key) {
    const [a, b] = String(key).split('>'), sa = sggOf(a), sb = sggOf(b);
    if (sa || sb) { const s = D.sgg && D.sgg[sa || sb], o = s && s.t[sa ? b : a]; return o ? { min: o[0], km: o[1] } : null; }
    return (D.car && D.car.pairs && D.car.pairs[key]) || null;
  }
  function pointOf(k) {
    const s = sggOf(k); if (s) return D.sgg && D.sgg[s] ? [s, D.sgg[s].p[0], D.sgg[s].p[1]] : null;
    return (D.car && D.car.points && D.car.points[k]) || null;
  }
  const PL = D.places, PC = D.pieces; const ENT = {}; Object.entries(PL).forEach(e => { (ENT[e[1].city] = ENT[e[1].city] || []).push(e); });
  const cl = id => (PL[id] && PL[id].cl) || '';
  let EST = null; const isEst = (a, b) => !!a && !!b && a !== b && (EST || (EST = new Set(D.est || []))).has(a < b ? a + '|' + b : b + '|' + a);
  const estTx = (a, b) => isEst(a, b) ? ' (추정)' : '';
  function mins(a, b) {
    if (!a || !b || a === b) return a === b ? 8 : 30;
    const k1 = a + '|' + b, k2 = b + '|' + a;
    return D.areas[k1] || D.areas[k2] || (D.cityOf[a] === D.cityOf[b] ? 30 : 55);
  }
  /* 11/24 동선 최적화 — 장소 사이 실제 거리(장소 DB 좌표 ll)로 이동 시간 [추정]
     길 = 직선거리 × 1.3(도심 우회 계수 [추정]) · 걷기 4.5km/h [추정] · 걸어서 1.6km(약 28분) 이하이고 대중교통보다 빠르면 걷기('많이 걷기 빼기' = 0.9km)
     대중교통 = 동네 사이 표(areas, 조사값)가 있으면 그 값 · 없거나 같은 동네 안이면 도시별 맞춤(기본분 + 분/km — areas 표를 동네 중심점 거리로 최소제곱, 표 12쌍 미만 도시는 일본·한국 전체 값)
     좌표가 없으면 예전 그대로(같은 동네 걸어서 10분 · 표 · 30/55분). 동네 중심점 = 그 동네 장소 좌표의 중앙값(숙소 위치 대신 씀) */
  const hv = (a, b) => { const r = Math.PI / 180, dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r, x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  const CEN = {}, JPC = new Set(['오사카', '교토', '도쿄', '후쿠오카', '삿포로', '나라', '고베']), FIT = {};
  (() => {
    const L = {}, med = a => { a = a.slice().sort((x, y) => x - y); return a[a.length >> 1]; };
    Object.values(D.places).forEach(p => { if (p.ll && p.cl && p.kind !== 'hub') (L[p.cl] = L[p.cl] || []).push(p.ll); });
    Object.keys(L).forEach(k => { CEN[k] = [med(L[k].map(x => x[0])), med(L[k].map(x => x[1]))]; });
    const by = {}; Object.keys(D.areas || {}).forEach(k => { const [a, b] = k.split('|'), c = D.cityOf[a]; if (CEN[a] && CEN[b] && c && c === D.cityOf[b]) (by[c] = by[c] || []).push([hv(CEN[a], CEN[b]), D.areas[k]]); });
    const lsq = P => { const n = P.length; let sx = 0, sy = 0, sxx = 0, sxy = 0; P.forEach(([x, y]) => { sx += x; sy += y; sxx += x * x; sxy += x * y; }); const b = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1); return [Math.min(25, Math.max(6, (sy - b * sx) / n)), Math.min(4, Math.max(0.8, b))]; };
    const jp = [], kr = []; Object.keys(by).forEach(c => (JPC.has(c) ? jp : kr).push(...by[c]));
    FIT._jp = jp.length ? lsq(jp) : [10, 2.5]; FIT._kr = kr.length ? lsq(kr) : [10, 1.6];
    Object.keys(by).forEach(c => { FIT[c] = by[c].length >= 12 ? lsq(by[c]) : FIT[JPC.has(c) ? '_jp' : '_kr']; });
  })();
  const ptOf = x => (D.places[x] && D.places[x].ll) || CEN[x] || null, clOf = x => (D.places[x] ? D.places[x].cl || '' : x || '');
  // 순열(원래 순서가 맨 앞). 5개 넘으면 원래 순서만
  function perms(a) { if (a.length < 2 || a.length > 5) return [a]; const out = []; const go = (pre, rest) => { if (!rest.length) { out.push(pre); return; } rest.forEach((x, k) => go(pre.concat([x]), rest.slice(0, k).concat(rest.slice(k + 1)))); }; go([], a); return out; }
  const LEGC = new Map();
  // a·b = 장소 id 또는 동네 키 → { m 분, walk 걷기?, est 추정?, cross 동네가 바뀜?, km 걷는 거리 }
  function legOf(a, b, wkMax) {
    if (!a || !b || a === b) return { m: 0, walk: 1, est: false, cross: false, km: 0 };
    let m1 = LEGC.get(wkMax); if (!m1) LEGC.set(wkMax, m1 = new Map()); let m2 = m1.get(a); if (!m2) m1.set(a, m2 = new Map()); let r = m2.get(b); if (r) return r;
    const ca = clOf(a), cb = clOf(b), pa = ptOf(a), pb = ptOf(b);
    if (!pa || !pb) r = ca === cb ? { m: 10, walk: 1, est: false, cross: false, km: 0.75 } : { m: mins(ca, cb), walk: 0, est: isEst(ca, cb), cross: true, km: 0.6 };
    else {
      const d = hv(pa, pb), wk = Math.max(3, Math.round(d * 1.3 / 4.5 * 60)), c = D.places[a] ? D.places[a].city : D.cityOf[a];
      const tb = ca !== cb ? D.areas[ca + '|' + cb] || D.areas[cb + '|' + ca] : 0, f = FIT[c] || FIT[JPC.has(c) ? '_jp' : '_kr'];
      const tr = tb || (ca !== cb && D.cityOf[ca] !== D.cityOf[cb] ? 55 : Math.round(f[0] + f[1] * d));
      r = d * 1.3 <= wkMax && wk <= tr ? { m: wk, walk: 1, est: false, cross: ca !== cb, km: d * 1.3 } : { m: tr, walk: 0, est: tb ? isEst(ca, cb) : true, cross: ca !== cb, km: 0.6 };
    }
    m2.set(b, r); return r;
  }
  // 날짜에 따라 다른 결과가 나오게 하는 고정 난수
  function rng(seed) { let h = 2166136261; for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000; }; }

  // 시간대 제약 (11/13): 밤에만 의미 있는 곳('night') · 아침에만 되는 곳('morning'). 식당은 영업시간 경고만(제약 없음).
  //  night = 술집(bar) · 이름·한 줄·태그에 야경/일루미네이션/야시장/포장마차/야타이/이자카야 · 영업이 17:00 이후에만 시작 · 밤 전용 조각(slots=[night])의 구경거리(sight·street·event)
  //  morning = 영업이 14:00 안에 끝남 (예: 시장 09:00–14:00). 앱이 17:30 전 = night, 12:00 이후 = morning 이면 옮김·추가를 막음
  const TW_NIGHT = /야경|일루미네이션|야시장|포장마차|야타이|이자카야/;
  const TWC = [new WeakMap(), new WeakMap()];
  function twOf(p, nightPiece) { const W = TWC[nightPiece ? 1 : 0]; let v = W.get(p); if (v === undefined) { v = twOf0(p, nightPiece); W.set(p, v); } return v; }
  function twOf0(p, nightPiece) {
    if (p.kind === 'restaurant' || p.kind === 'hub') return '';
    const o = p.h && p.h.o && p.h.o.length && !/^거리/.test(p.oTx || '') ? p.h.o : null;
    if (p.kind === 'bar' || TW_NIGHT.test([p.n, p.say || '', (p.tg || []).join(' ')].join(' '))) return 'night';
    if (o && o.every(([a]) => toMin(a) >= 1020)) return 'night';
    if (nightPiece && ['sight', 'street', 'event'].includes(p.kind)) return 'night';
    if (o && o.every(([, b]) => toMin(b) <= 840)) return 'morning';
    return '';
  }
  /* 11/28 G4 일몰 — 그날 일몰 시각(분) = NOAA 일몰 식(위도·경도: 그 도시 장소 좌표 중앙값 · 시간대 UTC+9 = 한국·일본 같음 · 대기 굴절 포함 90.833°) [계산식, 정확도 ±몇 분].
     낮에만 가는 야외(자연·산책 꼬리표 · 이름이 공원·해변·폭포·산·궁·신사 …)는 일몰 15분 전까지 시작 — 야경·일루미네이션·전망대·타워(NIGHT_OK)와 밤 조각(twOf 'night')은 예외 */
  const CLL = {};
  const cityLL = c => { if (CLL[c]) return CLL[c]; const a = [], b = []; Object.values(D.places).forEach(p => { if (p.city === c && p.ll && p.kind !== 'hub') { a.push(p.ll[0]); b.push(p.ll[1]); } }); const med = x => { x.sort((m, n) => m - n); return x[x.length >> 1]; }; return (CLL[c] = a.length ? [med(a), med(b)] : [36, 135]); };
  const SUNC = {};   // 11/28 R2: 날짜+도시별 일몰 캐시
  function sunsetMin(date, c) {
    const key = date.getFullYear() + '-' + date.getMonth() + '-' + date.getDate() + c; if (SUNC[key] != null) return SUNC[key];
    return (SUNC[key] = sunsetCalc(date, c));
  }
  function sunsetCalc(date, c) {
    const rad = Math.PI / 180, n = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 864e5), g = 2 * Math.PI / 365 * (n - 1), [lat, lon] = cityLL(c);
    const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const cs = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec), ha = Math.acos(Math.max(-1, Math.min(1, cs))) / rad;
    return 720 - 4 * (lon - ha) - eqt + 540;
  }
  const OUT_RE = /공원|해변|해수욕장|폭포|오름|산$|봉$|정원|호수|숲|올레|둘레길|계곡|해안|운하|강변|광장|언덕|신사|신궁|사찰|궁$|성$|마을|동물원|식물원|산책로|등대|샘$|泉|山/;
  const NIGHT_OK = /야경|일루미네이션|전망|타워|스카이|라이트|조명|불빛|야시장|야간|밤|월지|바$|라운지/;
  const open24 = p => !p.h || !p.h.o || !p.h.o.length || p.h.o.every(([a, b]) => toMin(a) <= 0 && toMin(b) >= 1439);   // 영업시간 없음·24시간 = 문 없는 곳
  const OUTC = new WeakMap();   // 11/28 R2: 장소별 결과 캐시 (정규식·문자열 합치기 반복 줄임)
  const outDay = p => { if (!p) return false; let v = OUTC.get(p); if (v === undefined) { v = outDay0(p); OUTC.set(p, v); } return v; };
  const outDay0 = p => !!p && ['sight', 'street', 'event'].includes(p.kind) && !NIGHT_OK.test([p.n, p.sh, p.say].join(' ')) && ((p.tg || []).includes('자연·산책') || OUT_RE.test(String(p.sh || p.n).replace(/\(.*?\)/g, '')) || /암$|바위|쉼터|물$/.test(String(p.sh || p.n)) || (p.kind === 'sight' && open24(p) && !(p.tg || []).includes('전시·문화')));
  const darkAt = (p, s, date) => outDay(p) && s >= sunsetMin(date, p.city) - 15;
  // 장소가 그 날·그 시각에 되는지: {ok, start(기다린 뒤 시작), why}
  function openAt(p, date, t, stay) {
    const wd = WD[date.getDay()], md = String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0'), ymd = date.getFullYear() + '-' + md;
    if (p.sea && !p.sea.some(([a, b]) => a <= b ? md >= a && md <= b : md >= a || md <= b)) return { ok: false, why: '기간 아님' };
    if (p.mday && !p.mday.includes(date.getDate())) return { ok: false, why: '장 서는 날 아님' };
    const h = p.h; if (!h) return { ok: true, start: t, unknown: true };
    if ((h.x || []).includes(wd)) return { ok: false, why: WDK[date.getDay()] + '요일 휴무' };
    // 매월 n번째 요일 휴무 (cn = [[요일, n]])
    for (const [w, n] of h.cn || []) if (w === wd && Math.ceil(date.getDate() / 7) === n) return { ok: false, why: '매월 ' + n + '번째 ' + WDK[date.getDay()] + '요일 휴무' };
    // 휴무일: 'MM-DD'는 매년, 'YYYY-MM-DD'는 그 해 그날만 ('..'로 기간)
    for (const c of h.cd || []) { const [a, b] = c.split('..'), v = a.length > 5 ? ymd : md; if (b ? (a <= b ? v >= a && v <= b : v >= a || v <= b) : v === a) return { ok: false, why: '휴무일' }; }
    if (p.ss) {   // 11/29 T 공연: 회차 시작 시각에만 · 도착(t) 뒤 60분 안 회차 · 끝 = 시작 + 머무는 시간
      for (const st of (p.ss[wd] || p.ss.all || [])) { const S = toMin(st); if (S >= t && S - t <= 60) return { ok: true, start: S, end: S + stay, waited: S > t, opensAt: null, ran: [st, toT(S + stay)] }; }
      return { ok: false, why: '공연 시각 아님' };
    }
    const winter = [11, 0, 1].includes(date.getMonth());
    const mo = date.getMonth() + 1, byM = h.m && Object.keys(h.m).find(k => { const [a, b] = k.split('-').map(Number); return a <= b ? mo >= a && mo <= b : mo >= a || mo <= b; });
    const ranges = (h.w && h.w[wd]) || (byM && h.m[byM]) || (winter && h.wi) || h.o; if (!ranges || !ranges.length) return { ok: true, start: t, unknown: true };
    for (const [o, c] of ranges) {
      const O = toMin(o); let C = toMin(c); if (C <= O) C += 1440;   // 12/2 리뷰: 자정 넘는 영업(19:00–02:00)·24시간(같은 시각)
      let last = h.le ? toMin(h.le) : C; if (last < O) last += 1440;
      let s = t; if (s < O) { if (O - s > 45) continue; s = O; }
      if (s > last) continue;
      if (s + Math.min(stay, 30) > C) continue;
      return { ok: true, start: s, end: Math.min(s + stay, C), waited: s > t, opensAt: s === O && s > t ? o : null, ran: [o, c] };
    }
    return { ok: false, why: '영업시간 밖' };
  }

  // 11/19 I48: 옆 도시만 갈 때 숙소 동네·공항→숙소 이동 (gen-data cfg에 없는 값이라 여기 둠)
  //   [추정] 간사이공항→교토역 하루카 80분: JR West 공식 페이지엔 분 수가 없음(직통·운임만), 비공식 75~80분 → 긴 쪽. 가와라마치 = +20분(교토역↔가와라마치 areas 표 값)
  const SIDE_ONLY = {
    kix: { bases: [{ key: 'kyo-station', name: '교토역', re: '' }, { key: 'kyo-center', name: '가와라마치', re: '가와라마치|기온|시조|산조|河原町|祇園|四条' }],
      toBase: { KIX: { 'kyo-station': [80, 'JR 특급 하루카'], 'kyo-center': [100, 'JR 하루카 + 지하철·버스'] } }, say: { KIX: '입국 심사 → JR 표지판 · 하루카 타는 곳' } }
  };
  /* 11/22 동우님 #4: 숙소 글자 → 숙소 동네(클러스터) 키. 동네 이름·줄임말·일본어 > DB 장소 이름 > 기준 동네(bases) 정규식. 못 찾으면 '' */
  /* 11/25 동우님 피드백: 숙소를 주소·지도 링크로 넣으면 좌표(stayLL) → 그 도시 장소 중 가장 가까운 곳의 동네(5km 안). 글자 맞추기보다 먼저 */
  function nearCl(C, ll) {
    if (!ll || !isFinite(ll[0]) || !isFinite(ll[1])) return '';
    let best = '', bd = 5;
    Object.values(PL).forEach(p => { if (!p.cl || !p.ll || p.kind === 'hub' || (p.city !== C.main && p.city !== C.side)) return;
      const dy = (p.ll[0] - ll[0]) * 111, dx = (p.ll[1] - ll[1]) * 111 * Math.cos(ll[0] * Math.PI / 180), d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = p.cl; } });
    return best;
  }
  function stayHome(C, stayRaw, matchB, ll) {
    const nc = nearCl(C, ll); if (nc) return nc;
    if (!stayRaw) return '';
    const CLS = [...new Set(Object.values(PL).filter(p => p.city === C.main || p.city === C.side).map(p => p.cl).filter(Boolean))];
    const AKA = { 'osk-minami': '도톤보리|신사이바시|닛폰바시|難波|心斎橋|Namba', 'osk-kita': '오사카역|梅田|Umeda', 'osk-tennoji': '아베노|신세카이|天王寺', 'osk-bay': '유니버설|USJ|베이 에리어', 'kyo-center': '시조|기온|가라스마|河原町|祇園|四条', 'kyo-station': '京都駅', 'kyo-arashiyama': '嵐山', 'kyo-fushimi': '伏見',
      'tyo-akiba': '아키바|秋葉原|Akihabara', 'tyo-shimokita': '시모키타|下北沢', 'tyo-asakusa': '浅草|Asakusa', 'tyo-ueno': '上野|Ueno', 'tyo-ginza': '니혼바시|유라쿠초|마루노우치|銀座|東京駅|Ginza', 'tyo-shinjuku': '新宿|Shinjuku', 'tyo-shibuya': '에비스|渋谷|Shibuya', 'tyo-harajuku': '오모테산도|原宿', 'tyo-ikebukuro': '池袋', 'tyo-shinagawa': '品川', 'tyo-bay': 'お台場|도요스',
      'fuk-hakata': '하카타|博多', 'fuk-tenjin': '다이묘|天神', 'fuk-nakasu': '캐널시티|中洲', 'spk-station': '札幌駅', 'spk-susukino': 'すすきの|스스키노', 'spk-odori': '大通',
      'sel-hongdae': '연남|합정|신촌|망원', 'sel-euljiro': '명동|을지로|충무로', 'sel-jongno': '인사동|북촌|광화문|익선동|삼청', 'sel-namsan': '서울역|용산|후암', 'sel-itaewon': '한남|해방촌', 'sel-gangnam': '신사|압구정|역삼|삼성|청담|논현', 'sel-dongdaemun': '혜화|대학로|동대문', 'sel-jamsil': '롯데월드|석촌', 'bsn-haeundae': '해운대|송정|마린시티', 'bsn-gwangalli': '광안|민락|수영', 'bsn-seomyeon': '전포|부전', 'bsn-nampo': '광복|자갈치|중앙동', 'bsn-station': '초량' };   // 11/22 #4: 흔히 쓰는 줄임말·일본어
    const clHit = k => (D.clName[k] || '').split('·').some(w => (w = w.trim()).length >= 2 && stayRaw.includes(w)) || (AKA[k] && new RegExp(AKA[k], 'i').test(stayRaw));
    const plHit = stayRaw.length >= 2 ? Object.values(PL).find(p => (p.city === C.main || p.city === C.side) && p.cl && p.kind !== 'hub' && ((p.n && p.n.length >= 3 && (stayRaw.includes(p.n) || p.n.includes(stayRaw) && stayRaw.length >= 3)) || (p.l && p.l.length >= 3 && stayRaw.includes(p.l)))) : null;
    return CLS.find(clHit) || (plHit && plHit.cl) || (matchB && matchB.key) || '';
  }
  function stayArea(dest, raw, ll) {   // 시작 화면 숙소 칸 아래 '○○에서 출발해요' (엔진과 같은 규칙) · ll = 숙소 좌표(주소·지도 링크로 넣었을 때)
    const C = D.cfg && D.cfg[dest]; raw = String(raw || '').trim(); if (!C || !raw) return '';
    const mb = C.bases.find(b => b.re && new RegExp(b.re).test(raw)) || C.bases.find(b => raw.includes(b.name.split('·')[0].trim()));
    const k = stayHome(C, raw, mb, ll); return k ? D.clName[k] || '' : '';
  }
  /* 11/25 영어판 한국 여러 도시(서울 → 부산 → 대구 등) · 공항 없는 도시(경주·강릉 등 = 인천 도착 → 기차): 도시 사이 = 기차.
     표 = 한국 도시 설정 modes.train을 한데 모은 그래프 — regions(역 ↔ 역 소요 분, 조사값) · toBase(역 → 숙소 동네). 역의 도시 = toBase 동네의 도시
     기차 탈 때마다 역에서 20분(표·타는 곳 [추정], cfg train.pre와 같음) · 내려서 10분 [추정] · 같은 도시 역 ↔ 역 = 두 역의 toBase 합(가장 짧은 동네 경유, 대략)
     열차 시각표는 없음 → 기차 시각은 대략(그날 메모로 알림) */
  const KRC = { '서울': 'sel', '부산': 'bsn', '대구': 'dgu', '경주': 'gyj', '강릉': 'gng', '전주': 'jnj', '여수': 'ysu', '수원': 'swn', '속초': 'sch', '통영': 'tyg' };   // 11/25 수원 = TAGO 직통(서울·용산·부산 등) · 속초·통영 = 버스(D.krBus)
  const RAIL = (() => {
    const E = {}, STB = {}, CITY = {}, SC = {};
    const add = (a, b, m, line) => { if (!(m > 0)) return; const L = E[a] = E[a] || [], o = L.find(x => x.to === b); if (!o) L.push({ to: b, m, line }); else if (m < o.m) { o.m = m; o.line = line; } };
    Object.values(D.cfg || {}).forEach(c => { if (!c.domestic) return; const T = (c.modes || {}).train; if (!T) return;
      Object.values(T.regions || {}).forEach(L => [].concat(L).forEach(r => { const ln = String(r.line || '열차').replace(/\s*\(.*\)\s*/g, '').trim() || '열차'; add(r.from, r.to, r.min, ln); add(r.to, r.from, r.min, ln); }));
      Object.entries(T.toBase || {}).forEach(([st, o]) => Object.entries(o).forEach(([b, v]) => { (STB[st] = STB[st] || {})[b] = v; if (D.cityOf[b]) CITY[st] = D.cityOf[b]; })); });
    Object.values(D.cfg || {}).forEach(c => { if (c.domestic) (c.bases || []).forEach(b => { if (STB[b.name] && !STB[b.name][b.key]) STB[b.name][b.key] = [0, '같은 역']; }); });
    /* 11/25 TAGO 공식 시각표(D.krRail, tools/kr_rail_tago.py): 직통 구간 소요를 이 값으로 바꿈(방향별) · 편수 n → 기다림 벌점 pen(경로 고를 때만, 화면엔 안 씀)
       pen = min(60, 450 ÷ 하루 편수)분 [추정 규칙] — 하루 3편 강릉↔부전은 60분 · 75편 서울↔부산은 6분. 새 역(부전역)의 숙소 동네 = krRail.toBase */
    const KR = D.krRail; if (KR && Array.isArray(KR.pairs)) {
      Object.entries(KR.toBase || {}).forEach(([st, o]) => Object.entries(o).forEach(([b, v]) => { (STB[st] = STB[st] || {})[b] = v; if (D.cityOf[b]) CITY[st] = D.cityOf[b]; }));
      (KR.hubs || []).forEach(st => { STB[st] = STB[st] || {}; });   // 11/28 G10 환승 전용 역(오송 등): 숙소 동네 없이 그래프 노드로만
      KR.pairs.forEach(r => { if (!(r.min > 0) || !STB[r.from] || !STB[r.to]) return; const L = E[r.from] = E[r.from] || [], o = L.find(x => x.to === r.to), v = { to: r.to, m: r.min, line: r.line || '열차', pen: Math.min(60, Math.round(450 / Math.max(1, r.n || 1))) };
        if (o) Object.assign(o, v); else L.push(v); }); }
    /* 11/25 버스(D.krBus): 터미널도 같은 그래프의 '역'으로 — 소요 = TAGO 고속·시외버스, 터미널 → 숙소 동네 = 택시 (대략). 버스 구간 = bus:1 (가이드북은 기차표와 같은 카드에 버스 아이콘) */
    const KB = D.krBus, TERM = {}; if (KB && Array.isArray(KB.edges)) {
      Object.entries(KB.toBase || {}).forEach(([st, o]) => { TERM[st] = (KB.short || {})[st] || st.replace(/(고속|시외|종합)?버스터미널$|터미널$/, ''); Object.entries(o).forEach(([b, v]) => { (STB[st] = STB[st] || {})[b] = v; if (D.cityOf[b]) CITY[st] = D.cityOf[b]; }); });
      KB.edges.forEach(r => { if (!(r.min > 0) || !STB[r.from] || !STB[r.to]) return; (E[r.from] = E[r.from] || []).push({ to: r.to, m: r.min, line: r.line || '버스', bus: 1, pen: Math.min(60, Math.round(450 / Math.max(1, r.n || 1))) }); }); }
    Object.keys(STB).forEach(st => { const k = Object.keys(STB[st]).find(b => STB[st][b][0] <= 5); if (k) SC[st] = k; });
    return { E, STB, CITY, SC, TERM };
  })();
  function make(input) {
    const type =/^[LH][SE][FR][JP]$/.test(input.type || '') ? input.type : 'LSRP';
    const G = type.slice(0, 2), F = type[2] === 'F', J = type[3] === 'J';
    const DT = input.daytrip === true || input.nights === 0;   // 13b 당일치기(0박): 하루 안에 가고 오기, 숙소 없음
    const nights = DT ? 0 : Math.max(1, Math.min(6, input.nights || 3)), N = nights + 1;
    let start = input.start ? new Date(input.start + 'T00:00:00') : null, assumed = [];
    if (!start || isNaN(start)) { start = new Date(); start.setDate(start.getDate() + 21); while (start.getDay() !== 5) start.setDate(start.getDate() + 1); assumed.push('날짜 미정 → ' + (start.getMonth() + 1) + '/' + start.getDate() + '(금) 출발로 가정'); }
    const rand = rng(type + (input.start || '') + nights);
    const likes = new Set(input.likes || []), avoid = new Set(input.avoid || []);
    /* 11/22 3축 엔진: 테마 input.themes = ['kpop','kfood','kbeauty','anime'] → 그 꼬리표(조각 th · 장소 th) 먼저 · 레벨 input.level 1~5(방문 횟수) → 유명도 가중 LVK
       (Lv1 명소 쪽 +0.7 · Lv2 0 · Lv3 숨은 곳 쪽 −0.9 · Lv4+ −1.6, 로드맵 5절 비율은 가정값) · Lv2+ input.seen(지난 여행에서 간 장소 id) 은 뺌 */
    const THM = new Set(Array.isArray(input.themes) ? input.themes : []), thHit = th => !!th && th.some(x => THM.has(x));
    const LV = input.level ? Math.max(1, Math.min(5, parseInt(input.level, 10) || 1)) : 0, LVK = [0, 0.7, 0, -0.9, -1.6, -1.6][LV];
    const SEEN = new Set(LV >= 2 && Array.isArray(input.seen) ? input.seen : []);
    // 11/14 #15 A안 '빼 주세요' (옛 이름도 받음) · '@' 좋아함 규칙: @local 덜 알려진 곳 · @famous 유명한 곳 · @night 밤 조각
    /* 11/28 G2 취향 꼬리표 가중치 — 앱이 '현지인 동네 골목'을 [@local·잡화·소품·서점]으로 풀어 넘기는데, 잡화·소품·서점은 '쇼핑은 열정적으로'(쇼핑 꼬리표)를 안 골랐으면 약한 맛(0.8)만:
       사진가(골목·자연·야경)가 소품 가게 위주 일정을 받던 문제. 자연·산책·전시·문화(유적·미술관)는 주제 취향이라 3 */
    const likeW = t => (t === '잡화·소품' || t === '서점') && !likes.has('쇼핑') ? 0.8 : (t === '자연·산책' || t === '전시·문화') ? 3 : 2;
    /* 11/28 D1 동행·조건 input.cond = ['kids'(아이 동반) · 'senior'(어르신) · 'lowwalk'(걷기 적게) · 'stroller'(유모차)] — 없으면 아래 전부 꺼져 결과가 예전과 같음(난수도 안 씀).
       kids: 술집·밤 장소 빼고 아이 친화(동물원·과학관·공원·체험·캐릭터) 우선 · 밤 조각 없음 · 취침 21:00 · 하루 −1곳 / senior: 걷기 0.9km 상한 · 대중교통 한 번 45분 넘는 곳 안 감 · 늦은 시작(기상 09:00·출발 10:30) · 하루 휴식 1번 · 밤 조각 없음 · 하루 −1곳
       lowwalk·stroller: 걷기 0.9km 상한 · 걷기 많은 조각(walk high)·산·계단·오름·폭포·성·언덕·케이블 장소 감점. 근거 꼬리표가 데이터에 없어 장소 이름·종류·조각 walk 값으로 근사 */
    const COND = new Set(Array.isArray(input.cond) ? input.cond : []), CK = COND.has('kids'), CS = COND.has('senior'), CW = COND.has('lowwalk') || COND.has('stroller');
    const ADULT_RE = /술집|이자카야|포차|포장마차|요코초|横丁|주점|펍|바$|^바 |칵테일|나이트|클럽|양조|브루어리|다치노미|막걸리|야타이|골든가이|호피|노가리/, KID_RE = /동물원|수족관|아쿠아|과학관|체험|키즈|토이|놀이|테마파크|건담|포켓몬|지브리|애니|캐릭터|공원|식물원|박물관|미술관|랜드|파크|해변|해수욕장/, STEEP_RE = /산$|산 |봉$|오름|계단|언덕|폭포|케이블|로프웨이|등산|트레킹|둘레길|올레|성$|암$|전망대/;
    const adultP = p => !!p && (p.kind === 'bar' || (p.tg || []).includes('술집·밤') || ADULT_RE.test((p.kind === 'restaurant' ? [p.n, p.sh] : [p.n, p.sh, p.say]).join(' '))), kidP = p => !!p && KID_RE.test(String(p.sh || p.n)) && !adultP(p), steepP = p => !!p && (STEEP_RE.test(String(p.sh || p.n).replace(/\(.*?\)/g, '')) || (p.tg || []).includes('산'));
    const AV = { walk: avoid.has('많이 걷기') || avoid.has('많이 걷는 코스') || CW || CS, crowd: avoid.has('붐비는 관광지'), queue: avoid.has('줄 서는 맛집') || avoid.has('긴 줄'),
      raw: avoid.has('날것·회') || avoid.has('날것 (회·스시)'), early: avoid.has('이른 아침 일정') };
    const RAW = new Set(['스시', '카이센동', '해산물']), isRaw = tg => (tg || []).some(t => RAW.has(t));
    const busyFood = id => { const q = PL[id]; return !!q && q.kind === 'restaurant' && (q.fame || 0) >= 2; };
    // 11/24 동선: 장소 사이 이동(legOf) · 지금 서 있는 곳 POS(장소 id, 없으면 동네 키) — at(동네)과 같은 동네일 때만 믿음
    const leg = (a, b) => legOf(a, b, AV.walk ? 0.9 : 1.6);
    let POS = '', DAYIT = [], DAYMUST = [], AWAYD = false;
    // 오늘 이미 떠난 동네(지금 동네·숙소 동네 빼고) — 다시 들어가면 감점(한 동네는 몰아서)
    const leftNow = at => { const s = new Set(); let c = null; for (const x of DAYIT) if (x.pid && PL[x.pid]) { const cc = cl(x.pid); if (c && cc !== c) s.add(c); c = cc; } s.delete(at); s.delete(base); return s; };
    const posFrom = at => (POS && clOf(POS) === at ? POS : at);
    // 11/26 R1~R5 하루 규칙 도우미 (상수 = DAYRULE)
    const CAFE_MAX = likes.has('카페') ? DAYRULE.cafeMaxLike : DAYRULE.cafeMaxNone, PLACE_CAP0 = (F ? DAYRULE.capF : DAYRULE.capR) - (CK || CS ? (F ? 1 : 2) : 0);   // 11/28 D1 아이·어르신 하루 −1곳(여유형은 −2: 여유형 기본 7곳은 거리상 잘 안 차서 −1로는 안 줄었음)
    const SPARSE = new Set(); { const cc = {}; Object.values(PL).forEach(p => { if (p.kind !== 'hub' && p.kind !== 'restaurant') cc[p.city] = (cc[p.city] || 0) + 1; }); Object.keys(cc).forEach(c => { if (cc[c] < 60) SPARSE.add(c); }); }   // 11/28 회귀 보정: 장소 DB가 작은 도시(제주 34곳 등)는 빈 시간 채울 때 더 멀리·이동 더 늘어도 허용
    let NEARW = 1, RETC = null, OLDCL = '', CURSLOT = '', NIGHTRES = false;   // 11/29 E2 NIGHTRES = 밤 취향(술·야경)이면 낮 조각은 하루 장소 수에서 한 자리 남겨 둠
      // OLDCL = 11/29 E1 같은 도시 숙소 옮기는 날 옛 숙소 동네(짐 맡긴 뒤 되돌아가지 않게)   // RETC = 마지막 날 역 보관함 방식일 때 돌아올 곳(역 동네 키)   // 11/28 G8 마지막 날 '숙소 근처 우선' 배수(아래 날 루프에서)
    let PLACE_CAP = PLACE_CAP0;   // 11/28 G5: 도착일은 가볍게 — 날마다 바뀜(아래 날 루프 처음: 도착 첫날 알차게 5 · 여유롭게 4)
    const kOf = x => (x && x.pid && PL[x.pid] ? PL[x.pid].kind : '');
    const isStopX = x => !!(x && x.pid && PL[x.pid] && !x.fly && x.k !== 'm');
    // 줄 서기(시간 순) 전체를 보고 R1·R2·R3(연속·간격) 어긋남이 있으면 true. 항목 = {k,pid,s,e} (이동 k:'m'은 무시)
    const seqViol = list => {
      let pr = null, pc = null, prevNm = null, wu = 0, pf = null;
      for (const x of list) {
        if (!x || x.k === 'm' || x.s == null) continue;
        const kd = kOf(x), st = isStopX(x);
        if (st) { const fx = foodX(PL[x.pid]); if (fx) { if (pf && (fx === 'f' || pf.fx === 'f') && x.s - pf.e < fGapOf(PL[x.pid], x.s, pf.fx, fx)) return true; pf = { fx, e: x.e }; } }   // 11/28 G1 R1b
        if (kd === 'restaurant') {
          if (x.s < DAYRULE.morningBefore && !morningOK(PL[x.pid])) return true;
          if (pr && x.s - pr.e < DAYRULE.restGapMin) return true; pr = x;
          if (!DAYMUST.includes(x.pid)) { const w = mealWin(x.s); if (w < 0 || (wu >> w) & 1) return true; wu |= 1 << w; }   // R6 (직접 고른 식당은 예외 — 리뷰 11/26)
        }
        if (st && kd === 'cafe') { if (prevNm && kOf(prevNm) === 'cafe') return true; if (pc && x.s - pc.e < DAYRULE.cafeGapMin) return true; pc = x; }
        prevNm = x;
      }
      return false;
    };
    // 지금까지 그날 줄(DAYIT) + 이 조각에서 방금 넣은 줄(extra)에 이 장소(p, s~e)를 이어 붙이면 어긋나는 이유(없으면 '')
    const placeWhy = (p, s, e, extra, isMust) => {
      const list = DAYIT.concat(extra || []), kd = p.kind, fxp = foodX(p);
      if (fxp && list.some(x => isStopX(x) && foodX(PL[x.pid]) && (fxp === 'f' || foodX(PL[x.pid]) === 'f') && !(s >= x.e + fGapOf(p, s, 'f', fxp) || x.s >= e + DAYRULE.foodGapMin))) return '먹는 곳 간격 1시간 반 안';   // 11/28 G1 R1b
      if (kd === 'restaurant') {
        if (s < DAYRULE.morningBefore && !morningOK(p)) return '아침 메뉴 아님(11:30 전)';
        if (list.some(x => kOf(x) === 'restaurant' && isStopX(x) && !(s >= x.e + DAYRULE.restGapMin || x.s >= e + DAYRULE.restGapMin))) return '식당 간격 3시간 안';
        if (!isMust) {   // R6 끼니 창 · R7 같은 음식 (직접 고른 곳은 예외)
          const w = mealWin(s); if (w < 0) return '끼니 시간대 밖 식당';
          if (list.some(x => kOf(x) === 'restaurant' && isStopX(x) && mealWin(x.s) === w)) return '같은 끼니에 식당 두 곳';
          if (list.some(x => kOf(x) === 'restaurant' && isStopX(x) && sameFood(PL[x.pid], p))) return '같은 날 같은 음식';
        }
      }
      if (kd === 'cafe') {
        const cs = list.filter(x => isStopX(x) && kOf(x) === 'cafe');
        if (cs.length >= CAFE_MAX) return '하루 카페 상한';
        if (cs.some(x => !(s >= x.e + DAYRULE.cafeGapMin || x.s >= e + DAYRULE.cafeGapMin))) return '카페 간격 3시간 안';
        const nm = list.filter(x => x.k !== 'm'); if (nm.length && isStopX(nm[nm.length - 1]) && kOf(nm[nm.length - 1]) === 'cafe') return '카페 바로 다음 카페';
      }
      return '';
    };
    const dayStops = extra => DAYIT.concat(extra || []).filter(isStopX).length;
    // R3 약한 가중치: 오전 카페 감점 · 두 곳 이상 본 오후 카페 가점
    const cafePref = (n, slot) => !n ? 0 : (slot === 'am' ? -1.2 * n : slot === 'pm' && DAYIT.filter(isStopX).length >= 2 ? 0.8 : 0);
    const mvItem = (to, s, L, tail) => L.walk ? { k: 'm', s, e: s + L.m, mode: 'walk', n: '걸어서', mv: '걸어서 · 약 ' + mnTx(L.m), to: PL[to] ? PL[to].q : to, ...(L.cross ? { tc: clOf(to) } : {}) }
      : { k: 'm', s, e: s + L.m, mode: 'train', n: tail ? '이동' : '대중교통', mv: (tail ? '약 ' : '대중교통 · 약 ')   /* 11/24 동우님 보드 답 3: '전철·걷기' → '대중교통'(지하철 없는 도시도 있음) */ + mnTx(L.m) + (L.est ? ' (추정)' : ''), to: PL[to] ? PL[to].q : to, tc: clOf(to) };
    const tagW = input.tagW && typeof input.tagW === 'object' ? input.tagW : null, BLANK = input.blank === true;
    const banSet = new Set(Array.isArray(input.ban) ? input.ban : []);
    const AUTOM = new Set();   // 11/28 G2 자동 대표 명소 id (사용자가 고른 must 아님)
    const MUSTD = {}; if (input.must && typeof input.must === 'object') Object.keys(input.must).forEach(k => { const L = [].concat(input.must[k] || []).filter(id => typeof id === 'string' && !banSet.has(id)); if (L.length) MUSTD[k] = L.filter((id, j) => L.indexOf(id) === j); });
    // 비행기 (v2): 가는 편 fo · 오는 편 fb = { no 편명, dep 출발, arr 도착 }. 빈 칸은 보통 시각으로 가정 + 표시
    //   (옛 입력: flightTx 안의 시각 둘 = 가는 편)
    const hm = v => /^\d{1,2}:\d{2}$/.test(v || '') ? v.padStart(5, '0') : null;
    const tm = String(input.flightTx || '').match(/(\d{1,2}):(\d{2})/g);
    const fo = input.fo || {}, fb = input.fb || {};
    // 도시 설정 (gen-data.js의 cfg: 공항·숙소 동네·공항↔숙소 이동) — kix = 오사카·교토, tyo = 도쿄
    const C0 = (D.cfg || {})[input.dest] || (D.cfg || {}).kix;
    // 11/19 I48: 오사카·교토 묶음 안에서 고르기 input.part = 'main'(오사카만) · 'side'(교토만) · 없음(둘 다 = 기존과 같음)
    //   main = 옆 도시 가는 날 없음 / side = 숙소·공항 이동 기준을 옆 도시(SIDE_ONLY)로 바꾸고 모든 날을 옆 도시에서
    const PART = C0.side && (input.part === 'main' || (input.part === 'side' && SIDE_ONLY[input.dest || 'kix'])) ? input.part : '';
    const C1 = PART === 'main' ? { ...C0, side: null, label: C0.main } : PART === 'side' ? { ...C0, ...SIDE_ONLY[input.dest || 'kix'], airports: Object.fromEntries(Object.entries(C0.airports || {}).map(([k, a]) => [k, { ...a, say: (SIDE_ONLY[input.dest || 'kix'].say || {})[k] || a.say }])), main: C0.side, side: null, label: C0.side } : C0;
    /* 11/20 W5 외국인판(F1) input.inbound = 'ICN'|'GMP'|'PUS' (서울·부산만): 집 대신 한국 공항 도착에서 시작 → 마지막 날 공항 출국까지.
       국내 도시 설정을 해외 흐름(공항 → 숙소)으로 돌림. 공항 → 숙소 시간 = INBOUND (출처는 그 위 주석) */
    /* 11/24 동우님: 영어판(외국인) = 한국·일본 도시 전부 → 일본은 그 도시 공항(C1.airports) 도착에서 시작하는 같은 흐름(집·인천 없음) */
    /* 11/25 KRM = 영어판 한국 여러 도시(input.kx) — 도착 공항 도시와 숙소 도시가 달라도 됨(인천 도착 → 기차로 경주 등). 출국 공항 input.outbound(없으면 도착 공항) */
    const KRM = !!(input.kx && Array.isArray(input.kx.cities) && C1.domestic && INBOUND[input.inbound] && INBOUND[input.inbound].dest !== 'jej');
    const INB = KRM ? INBOUND[input.inbound] : input.inbound && (C1.domestic ? (INBOUND[input.inbound] && INBOUND[input.inbound].dest === (input.dest || '') ? INBOUND[input.inbound] : null) : (C1.airports && C1.airports[input.inbound] ? { jp: 1 } : null));
    const C = INB && !INB.jp ? { ...C1, domestic: false, airports: { [input.inbound]: INB.ap }, toBase: { [input.inbound]: INB.toBase(((KRM ? D.cfg[INB.dest] : C1).modes || {}).train || {}, ((KRM ? D.cfg[INB.dest] : C1).modes || {}).air || {}) } } : C1;
    const DOM = !!C.domestic;
    const RT = KRM && input.rt && typeof input.rt === 'object' ? input.rt : null;   // 11/25 실제 열차 시각(아래 realTrain)
    const OUTK = KRM && INBOUND[input.outbound] && INBOUND[input.outbound].dest !== 'jej' ? input.outbound : input.inbound, OAP = KRM ? INBOUND[OUTK].ap : null;   // 11/25 KRM 출국 공항
    /* 11/25 KRM 기차 경로 a → b (a·b = 숙소 동네 키 또는 'AP:ICN'): { m 총 분, segs: [{ t: 'loc'|'rail', m, how|line, from, to }] } — 가장 짧은 길(다익스트라, 위 RAIL 그래프)
       같은 도시면 기차 없이 한 줄(공항 = INBOUND toBase · 동네 사이 = mins) */
    const APT = {}, aptOf = code => APT[code] || (APT[code] = INBOUND[code] ? INBOUND[code].toBase(((D.cfg[INBOUND[code].dest] || {}).modes || {}).train || {}, ((D.cfg[INBOUND[code].dest] || {}).modes || {}).air || {}) : {});
    const isAPn = n => String(n).indexOf('AP:') === 0, cityOfN = n => isAPn(n) ? (D.cfg[(INBOUND[n.slice(3)] || {}).dest] || {}).main : D.cityOf[n];
    const hj = (a, b) => /^(지하철|전철)/.test(a) && /^(지하철|전철)/.test(b) ? '지하철' : a + ' + ' + b;   // 수단 이어 붙이기('지하철 + 전철' → '지하철')
    const locSt = (n, st) => {   // 동네·공항 n ↔ 역 st 시내 이동 [분, 수단] (그 역 도시 안)
      const S = RAIL.STB[st] || {}, T = isAPn(n) ? aptOf(n.slice(3)) : null; let best = null;
      Object.keys(S).forEach(b => { if (D.cityOf[b] !== RAIL.CITY[st]) return; let L;
        if (T) { if (!T[b]) return; L = [T[b][0] + S[b][0], S[b][0] ? hj(T[b][1], S[b][1]) : T[b][1]]; }
        else L = b === n ? [S[b][0], S[b][1]] : [S[b][0] + mins(b, n), hj(S[b][1], '전철')];
        if (!best || L[0] < best[0]) best = L; });
      return best;
    };
    const krRoute = (a, b) => {
      const ca = cityOfN(a), cb = cityOfN(b);
      if (ca && ca === cb) {
        let L; if (isAPn(a) || isAPn(b)) { const ap = isAPn(a) ? a : b, k = isAPn(a) ? b : a, T = aptOf(ap.slice(3)); L = T[k] ? T[k].slice() : null; if (!L) Object.keys(T).forEach(x => { const m = T[x][0] + mins(x, k); if (!L || m < L[0]) L = [m, T[x][1] + ' + 전철']; }); L = L || [60, '전철 (대략)']; }
        else L = [a === b ? 0 : mins(a, b), '전철'];
        return { m: L[0], segs: [{ t: 'loc', m: L[0], how: L[1], from: a, to: b }] };
      }
      const dist = { [a]: 0 }, prev = {}, Q = [a], done = new Set();
      const nb = n => { const o = [];
        if (n === a) { Object.keys(RAIL.STB).forEach(st => { if (RAIL.CITY[st] !== ca) return; const L = locSt(a, st); if (L) o.push([st, L[0], { t: 'loc', m: L[0], how: L[1] }]); }); return o; }
        (RAIL.E[n] || []).forEach(e => o.push([e.to, e.m + 20 + (e.pen || 0), { t: 'rail', m: e.m, line: e.line, pen: e.pen || 0, bus: e.bus || 0 }]));   // 11/25 pen = 편수 적은 구간 기다림 벌점(경로 고르기만)
        if (RAIL.CITY[n] === cb) { const L = locSt(b, n); if (L) o.push([b, L[0] + 10, { t: 'loc', m: L[0] + 10, how: L[1] }]); }
        Object.keys(RAIL.STB).forEach(st => { if (st === n || !RAIL.CITY[st] || !RAIL.STB[n] || RAIL.CITY[st] !== RAIL.CITY[n]) return; let m = null;
          Object.keys(RAIL.STB[n]).forEach(k => { const v = RAIL.STB[st][k]; if (v && D.cityOf[k] === RAIL.CITY[n] && (m == null || RAIL.STB[n][k][0] + v[0] < m)) m = RAIL.STB[n][k][0] + v[0]; });
          if (m != null) o.push([st, m + 10, { t: 'loc', m: m + 10, how: RAIL.TERM[st] || RAIL.TERM[n] ? '택시 (대략)' : '전철' }]); });   // 11/25 역 ↔ 터미널은 택시
        return o; };
      while (Q.length) {
        let qi = 0; Q.forEach((x, j) => { if (dist[x] < dist[Q[qi]]) qi = j; }); const n = Q.splice(qi, 1)[0]; if (n === b) break; done.add(n);
        nb(n).forEach(([to, c, seg]) => { if (done.has(to)) return; const d = dist[n] + c; if (dist[to] == null || d < dist[to]) { if (dist[to] == null) Q.push(to); dist[to] = d; prev[to] = { from: n, seg }; } });
      }
      if (dist[b] == null) return { m: 180, segs: [{ t: 'loc', m: 180, how: '기차·버스 (대략)', from: a, to: b }] };
      const segs = []; for (let n = b; n !== a; n = prev[n].from) segs.unshift({ ...prev[n].seg, from: prev[n].from, to: n });
      return { m: dist[b] - segs.reduce((x, g) => x + (g.pen || 0), 0), segs };   // 벌점은 빼고 실제 분
    };   // 국내(서울·부산): 비행기 대신 기차·국내선·차·집에서 바로
    // 시·군·구 출발 (input.sgg = '서울 마포구' 같은 키, 표 = gen-data sgg): 집→공항·국내 차 구간을 그 시·군·구 중심점 기준으로 계산. 표에 없으면 null = 기존 가정값
    const SG = input.sgg && D.sgg && D.sgg[input.sgg] ? { name: input.sgg, ...D.sgg[input.sgg] } : null; let sgUsed = false;
    // 집 ↔ 공항(code) 차 시간(분) = 기준분 × 혼잡 배수 + 휴게 + airBuf. t = 공항 도착 시각(fromHub=false, 집에서 출발) 또는 공항 출발 시각(fromHub=true, 집으로). 표에 없으면 null
    const homeCarMin = (code, t, date, fromHub) => {
      const T = SG && SG.t[code]; if (!T) return null; let m = T[0];
      for (let k = 0; k < 3; k++) { const lv = ((Math.round(fromHub ? t : t - m) % 1440) + 1440) % 1440, raw = T[0] * carMult(T[1], lv, date, ''); m = Math.round(raw + Math.floor(raw / CAR_POLICY.restEvery) * CAR_POLICY.restMin + CAR_POLICY.airBuf); }
      sgUsed = true; return m;
    };
    const DEPAP = { ICN: ['ICN', '인천', '인천공항', '인천국제공항'], GMP: ['GMP', '김포', '김포공항', '김포국제공항'], PUS: ['PUS', '김해', '김해공항', '김해국제공항'] }, DA = DEPAP[input.depAp] || DEPAP.ICN;   // 11/15 #5 출발 공항
    // 11/15 #6: 하루 제목 = 그날 장소 종류로 요약 ('오사카에서의 맛집 탐방') — 길어서 '…' 안 나오게. 장소가 없으면 원래 제목
    const TH = { restaurant: '맛집', bar: '맛집', market: '맛집', cafe: '카페', shop: '쇼핑', street: '산책', sight: '명소', museum: '명소', event: '명소' };
    const TW = { 맛집: '맛집 탐방', 카페: '카페 투어', 쇼핑: '쇼핑', 산책: '골목 산책', 명소: '명소 구경' };
    const ro = w => { const c = String(w).charCodeAt(String(w).length - 1) - 0xAC00; return c >= 0 && c % 28 && c % 28 !== 8 ? '으로' : '로'; };   // 11/25 '부산으로'·'서울로'
    const josa = w => { const c = w.charCodeAt(w.length - 1) - 0xAC00; return c >= 0 && c % 28 ? '과' : '와'; };
    /* 11/24 동우님 #9: 하루 제목 = 그날 실제로 가는 곳으로 구체적으로('니조 시장과 오도리 공원') — 위에 도시 이름이 이미 있어 도시는 빼고, 한 줄(13자 안)
       대표 장소 = 머무는 시간 × 유명도가 큰 곳(식당은 덜 셈) 두 곳. 이름이 길면 '마루야마 골목 산책'처럼 동네 + 그날 성격 */
    const nmS = p => String(p.sh || p.n).replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+(본점|본관|[^\s]{1,5}점)$/, '').replace(/\s+/g, ' ').trim();
    const MOOD = { 맛집: '맛집 투어', 카페: '카페 산책', 쇼핑: '쇼핑 산책', 산책: '골목 산책', 명소: '명소 산책' };
    const themeTitle = (t0, items, i, cityNm, taken) => {   // 11/28 G3: taken = 앞 날짜 제목(같은 제목 반복 금지) · 첫날 제목 = 시간 순 첫 장소 · 마지막 날 = 마지막 장소 · 동네 = 그날 가장 많이 간 동네
      const tm = v => typeof v === 'number' ? v : toMin(v || '0:00');
      const pl0 = items.filter(x => x.k !== 'm' && x.pid && PL[x.pid] && TH[PL[x.pid].kind]), pl1 = pl0.filter(x => x.k !== 'f' && !FOODK[PL[x.pid].kind]), pl = pl1.length ? pl1 : pl0;   // 제목 = 끼니보다 구경·산책 장소 먼저
      if (!pl.length) return t0.length > 13 ? t0.split(' — ')[0] : t0;
      const cnt = {}; pl.forEach(x => { const th = TH[PL[x.pid].kind]; cnt[th] = (cnt[th] || 0) + 1; });
      const cnt0 = {}; pl0.forEach(x => { const th = TH[PL[x.pid].kind]; cnt0[th] = (cnt0[th] || 0) + 1; });
      const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
      const sc = x => Math.max(30, tm(x.e) - tm(x.s)) * ((PL[x.pid].fame || 0) + 1.5) * (FOODK[PL[x.pid].kind] ? 0.6 : 1);
      const cn = String(cityNm || '').split('·')[0].trim(), noC = x => { if (!cn) return x; if (x.indexOf(cn + ' ') === 0 && x.length > cn.length + 2) x = x.slice(cn.length + 1); if (x.length > cn.length + 2 && x.slice(-cn.length - 1) === ' ' + cn) x = x.slice(0, -cn.length - 1); return x; };   // 도시 이름은 위에 있으니 '삿포로 TV탑' → 'TV탑'
      const hd = [...new Set(pl.slice().sort((a, b) => sc(b) - sc(a)).map(x => noC(nmS(PL[x.pid]))))];
      const chrono = [...new Set(pl.map(x => noC(nmS(PL[x.pid]))))];   // 시간 순 (가는 순서)
      const ordOf = (a, b) => chrono.indexOf(a) <= chrono.indexOf(b) ? [a, b] : [b, a];   // 제목 속 두 장소는 실제 가는 순서로
      const [n1, n2] = hd.length > 1 ? ordOf(hd[0], hd[1]) : [hd[0], undefined];
      const acnt = {}; pl.forEach(x => { const a = String(PL[x.pid].area || D.clName[PL[x.pid].cl] || '').split(/[·(]/)[0].trim(); if (a) acnt[a] = (acnt[a] || 0) + 1; });
      const ars = Object.keys(acnt).sort((a, b) => acnt[b] - acnt[a]), ar0 = ars[0] || '', mood = MOOD[top[0]] || '산책';   // 동네 = 그날 가장 많이 간 동네(예전: 첫 장소 동네)
      /* 11/29 E3 (가상 베타 2차 q04·q13·q15·q17·q18: '긴자 쇼핑 산책'인데 시부야) — '동네 + 성격' 제목은 그 동네가 그날 장소의 절반 이상일 때만. 아니면 실제 가는 순서대로 '첫 동네에서 마지막 동네까지' */
      const arOf = x => String(PL[x.pid].area || D.clName[PL[x.pid].cl] || '').split(/[·(]/)[0].trim(), ar = ar0 && acnt[ar0] * 2 >= pl.length ? ar0 : '';
      const arSeq = pl.map(arOf).filter(Boolean), arA = arSeq[0], arZ = arSeq[arSeq.length - 1], arR = !ar && arA && arZ && arA !== arZ ? arA + '에서 ' + arZ + '까지' : '', arR2 = !ar && arA && arZ && arA !== arZ ? arA + ' → ' + arZ : '';   // 길면 화살표(13자 안)
      const LWN = /^(신궁|신사|공원|타워|성|미술관|박물관|해변|해수욕장|폭포|온천|정원|전망대|시계탑|동물원|수족관|운하|호수)$/   /* '상점가·골목·시장'만 남으면 무슨 곳인지 모름 → 뺌 */, lw = x => { const w = String(x || '').split(' '); return w.length > 1 && LWN.test(w[w.length - 1]) ? w[w.length - 1] : ''; }, l2 = lw(n2);
      const mid = [n2 && n1 + '에서 ' + n2 + '까지', n2 && n1 + josa(n1) + ' ' + n2, l2 && n1 + josa(n1) + ' ' + l2, l2 && n1 + ' → ' + l2, ar && ar + ' ' + mood, arR, arR2];   // 이름만 덩그러니는 안 씀(영어판 틀로 못 옮김)
      const alt = [];   // 같은 제목 반복일 때 쓸 다른 후보(번역 틀은 위 것과 같은 모양만): 셋째 장소와 짝 · 두 번째 동네
      if (hd.length > 2) { const [a, b] = ordOf(hd[0], hd[2]), [c, d] = ordOf(hd[1], hd[2]); alt.push(b && a + '에서 ' + b + '까지', d && c + '에서 ' + d + '까지', b && a + josa(a) + ' ' + b, d && c + josa(c) + ' ' + d); }
      ars.slice(1, 3).forEach(a2 => { if (acnt[a2] * 2 >= pl.length) alt.push(a2 + ' ' + mood); });   // 11/29 E3: 절반 넘는 동네만
      Object.keys(cnt0).sort((a, b) => cnt0[b] - cnt0[a]).forEach(m => { if (ar && MOOD[m] && MOOD[m] !== mood) alt.push(ar + ' ' + MOOD[m]); });   // 같은 동네·다른 성격('개항장 카페 산책')
      const F1 = chrono.slice(0, 2), L1 = chrono.slice(-2).reverse();   // 첫날 = 도착해서 가는 첫 장소들 · 마지막 날 = 떠나기 전 마지막 장소들
      // 11/28 번역: 첫 단어만 줄인 이름('치이카와' 등)은 장소 사전에 없어 영어판에 한글로 남음 → 줄이지 않음(긴 이름이면 동네+종류 제목 '○○ 쇼핑 산책'으로)   // 이름이 길면 첫 단어만('시모키타자와 빈티지 골목' → '시모키타자와') — 가장 먼저 가는 곳을 제목에 쓰려고
      const C = DT || (i > 1 && i < N) ? mid.concat(alt) : i === 1 ? F1.flatMap(n => ['도착하자마자 ' + n, n + '부터 시작']).concat([ar && '도착, ' + ar + ' ' + mood]) : L1.flatMap(n => ['마지막으로 ' + n]).concat(['돌아가는 날']);
      const ok = x => x && x.length <= 13;
      return C.find(x => ok(x) && !(taken && taken.has(x))) || C.find(ok) || (ar && (ar + ' ' + mood).length <= 13 ? ar + ' ' + mood : arR && arR.length <= 13 ? arR : arR2 && arR2.length <= 13 ? arR2 : t0.split(' — ')[0]);
    };
    const homeTx = (hc, h) => '약 ' + mnTx(h) + (hc ? ' (차 기준, 추정)' : ' (가정)');
    // 11/20 문 앞 기준 (input.door — start.html이 서버 /door = 카카오 길찾기로 받아 넣음, 저장 안 함): 키 '허브>o|b' = { c: 차 분, p: 대중교통 분, pv: '공항버스 6002', early: 첫차 전일 수 있음 }
    // 공항 = 차 + 주차·걷기(airBuf) 기준, 대중교통은 옆에 같이 · 역 = 대중교통 기준(첫차 전이면 차). 없으면 예전처럼 시·군·구 표 / 가정
    const DOOR = input.door || {}; let doorUsed = false;
    const homeLeg = (code, t, date, back, rail) => {
      const d = DOOR[code + (back ? '>b' : '>o')], ptx = d && d.p ? (d.pv || '대중교통') + ' 약 ' + mnTx(d.p) : '';
      // 이동 줄은 한 줄(#15) → 기준 수단 하나만, 다른 수단은 alt(그날 안내 줄)
      if (d && d.p && (rail || !d.c) && !(d.early && d.c)) { doorUsed = true; return { m: d.p, tx: ptx, door: 1 }; }
      if (d && d.c) { doorUsed = true; const m = d.c + (rail ? 5 : CAR_POLICY.airBuf); return { m, tx: '차 약 ' + mnTx(m), door: 1, early: d.early, alt: !rail && ptx && !d.early ? '대중교통이면 ' + ptx : '' }; }
      const hc = rail ? null : homeCarMin(code, t, date, back), h = hc || homeMin; return { m: h, tx: homeTx(hc, h), sg: !!hc };
    };
    const stayRaw = String(input.stayTx || '').trim(), matchB = C.bases.find(b => b.re && new RegExp(b.re).test(stayRaw)) || (stayRaw && C.bases.find(b => stayRaw.includes(b.name.split('·')[0].trim())));
    /* 11/22 동우님 #4: 숙소에 적은 동네·장소(예: 아키하바라·호텔 이름 속 동네·DB 장소 이름) = 그 동네(클러스터)에서 매일 출발·복귀.
       공항·역·차 표는 기준 동네(bases)에만 있으니 표는 가장 가까운 기준 동네 + 동네 사이 시간으로 계산 */
    const HOME = stayHome(C, stayRaw, matchB, input.stayLL);
    const B = matchB || (HOME ? C.bases.slice().sort((a, b) => mins(a.key, HOME) - mins(b.key, HOME))[0] : null) || C.bases[0];
    let base = B.key; const calcName = HOME ? D.clName[HOME] || B.name : B.name;
    // 화면에 쓰는 숙소 이름: 목록에 있으면 동네 이름, 없으면 사용자가 적은 말 그대로(계산만 첫 동네 기준). 지도 검색어도 같은 말 (11/13)
    const ADDR = s => /[都道府県]\s|丁目|番地|[0-9０-９]+番|\d+(-\d+)+|[로길]\s?\d/.test(s);   // 11/25 주소로 넣은 숙소 = 화면 이름은 '○○ 숙소'(주소 전체 대신)
    const exact = input.stayKind === 'yes' && stayRaw;   // 리뷰: '정했어요'(숙소 이름)는 화면 이름·지도 검색어를 적은 그대로 — 계산만 동네(HOME)로
    const SNAME = String(input.stayName || '').trim().slice(0, 14);   // 11/26 동우님 폰 확인 #4·5: 주소·링크로 넣고 '가이드북에 나올 이름'을 적었으면 화면 이름은 그 이름(지도 검색어·계산은 그대로)
    let baseName = SNAME && stayRaw ? SNAME : exact ? (ADDR(stayRaw) ? calcName + ' 숙소' : stayRaw.slice(0, 14)) : HOME || !stayRaw ? calcName : stayRaw.slice(0, 14), BQ = exact ? stayRaw : HOME || !stayRaw ? (D.clQ[HOME || base] || calcName) : stayRaw;
    /* 11/23 간사이 여러 도시 (동우님: '하루는 오사카, 하루는 고베에서 잘 수도 있고 · 오사카 숙소에서 고베 당일치기도') — input.kx = { cities: ['오사카','고베',…], stays: [1박째 도시, 2박째 도시, …] }
       밤마다 그 도시 숙소 · 자는 도시가 바뀌는 날 = 체크아웃 → 짐 들고 이동 → 새 숙소에 짐 · 안 자는 도시 = 당일치기(중간 날에 나눠 넣음). kx 없으면 예전과 완전히 같음 */
    const KXC = KRM ? KRC : { '오사카': 'kix', '교토': 'kyo', '나라': 'nar', '고베': 'kob' };   // 11/25 KRM = 한국 도시(KRC) — 같은 규칙, 도시 사이·공항 이동만 기차 경로(krRoute)
    const KX = (KRM || (input.dest || 'kix') === 'kix') && input.kx && Array.isArray(input.kx.cities) ? (() => {
      const cities = input.kx.cities.filter(c => KXC[c]).filter((c, k, a) => a.indexOf(c) === k); if (!cities.length) return null;
      const info = {}; let hit = '';
      cities.forEach(c => {
        const cf = KRM ? D.cfg[KXC[c]] : c === '오사카' ? D.cfg.kix : c === '교토' ? { ...D.cfg.kix, ...SIDE_ONLY.kix } : D.cfg[KXC[c]]; if (!cf || !cf.bases) return;
        /* 11/28 D6 도시별 숙소 input.stays = [{city, name, ll, nights}] ('정했어요'+이름 있는 도시만) — 그 도시에서 자는 밤의 출발·귀가 기준 = 그 숙소(좌표 ll 우선, 없으면 이름으로 동네 맞춤 = 예전 stayTx와 같은 방식). 없는 도시는 예전 stayTx·stayLL */
        const SI = Array.isArray(input.stays) ? input.stays.find(s => s && s.city === c && String(s.name || '').trim()) : null, sRaw = SI ? String(SI.name).trim() : stayRaw, sLL = SI ? SI.ll : input.stayLL;
        const h = sRaw ? stayHome({ ...cf, main: c, side: null }, sRaw, null, sLL) : '';
        const b0 = h ? cf.bases.slice().sort((a, b) => mins(a.key, h) - mins(b.key, h))[0] : cf.bases[0];
        const tb = ((cf.toBase || {}).KIX || {})[b0.key] || [80, '전철 (대략)'], add = h && h !== b0.key ? mins(b0.key, h) : 0;
        if (h && !hit && !SI) hit = c;
        info[c] = { key: h || b0.key, name: h ? D.clName[h] || b0.name : b0.name, tb: add ? [tb[0] + add, tb[1] + ' + 전철'] : tb };
        if (SI) { info[c].shown = ADDR(sRaw) ? info[c].name + ' 숙소' : String(SI.label || sRaw).trim().slice(0, 14); info[c].q = sRaw; }   // 11/28 R2: 화면엔 사용자가 적은 원문(label), 판정·매칭은 sRaw · 화면 이름 = 적은 숙소 이름(주소면 '○○ 숙소')
      });
      const ok = cities.filter(c => info[c]); if (!ok.length) return null;
      const st = (Array.isArray(input.kx.stays) ? input.kx.stays : []).map(c => ok.includes(c) ? c : null), stays = [];
      for (let k = 0; k < nights; k++) stays.push(st[k] || (k ? stays[k - 1] : hit || ok[0]));
      const own = hit || stays[0] || ok[0];   // 리뷰: 숙소 이름을 적었으면(정했어요) 그 도시 숙소 = 적은 이름 그대로 — 동네를 못 찾으면 첫 밤 도시에 붙임(계산은 그 도시 중심)
      if (exact) info[own].shown = SNAME || (ADDR(stayRaw) ? info[own].name + ' 숙소' : stayRaw.slice(0, 14));   // 11/26: 주소로 넣으면 주소 전체 대신 '○○ 숙소'
      if (hit && nights && !stays.includes(hit)) assumed.push('숙소 칸 ‘' + stayRaw.slice(0, 14) + '’ = ' + hit + ' 숙소인데 ' + hit + '에서 자는 밤이 없어서 안 썼어요');   // 리뷰: 적은 숙소가 조용히 무시되지 않게
      let trips = DT ? [] : ok.filter(c => !stays.includes(c));
      if (KRM) trips = trips.filter(c => { const m = Math.min(...[...new Set(stays)].map(s => krRoute(info[s].key, info[c].key).m)); if (m <= 150) return true; assumed.push(c + ' 당일치기는 멀어서 뺐어요 · ' + c + '에서 자는 밤을 넣어 주세요'); return false; });   // 11/25 KRM: 기차 편도 2시간 반 넘는 당일치기는 안 짬
      return { cities: ok, info, stays, hit, trips };   // 리뷰: 당일치기(0박)는 첫 도시만 — 당일치기 넣을 날 안내 안 겹치게
    })() : null;
    const kxSet = c => { const x = KX.info[c]; base = x.key; baseName = x.shown || x.name; BQ = x.shown ? (x.q || stayRaw) : D.clQ[x.key] || x.name; return x; };   // 그날 숙소(도시)로 기준 바꿈
    /* 11/25 동우님: 한 도시 안에서 숙소가 중간에 바뀜(예: 오사카 3박 = 난바 2박 + 우메다 1박) — input.stay2 = { tx, ll, from: 두 번째 숙소에서 자는 첫 밤(2…nights) }.
       밤 k(1…nights)는 k ≥ from이면 두 번째 숙소 · 바뀌는 날(from일째) = 체크아웃 → 짐 들고 이동 → 새 숙소에 짐(간사이·한국 여러 도시 KX와 같은 모양). KX와 함께 쓰지 않음 */
    const SW = !KX && !DT && input.stay2 && nights >= 2 && String(input.stay2.tx || '').trim() ? (() => {
      const r2 = String(input.stay2.tx).trim(), m2 = C.bases.find(b => b.re && new RegExp(b.re).test(r2)) || C.bases.find(b => r2.includes(b.name.split('·')[0].trim()));
      const H2 = stayHome(C, r2, m2, input.stay2.ll), B2 = m2 || (H2 ? C.bases.slice().sort((a, b) => mins(a.key, H2) - mins(b.key, H2))[0] : null) || C.bases[0];
      const nm2 = H2 ? D.clName[H2] || B2.name : B2.name, from = Math.min(nights, Math.max(2, Math.round(+input.stay2.from) || nights));
      if (!H2) {   // 11/29 E1 (가상 베타 2차 q03: 경주 여행 두 번째 숙소 '전주한옥마을' → 경주 안 숙소로 계산 · 전주 짐 → 석굴암 → 밤 전주 체크인) — 다른 도시 이름·장소면 두 번째 숙소를 쓰지 않고 알림
        const oc = [...new Set(Object.values(D.cfg || {}).map(c => c.main).concat(Object.values(D.cfg || {}).map(c => c.side)).filter(Boolean))].find(c => c !== C.main && c !== C.side && r2.includes(c))
          || ((Object.values(PL).find(p => p.city !== C.main && p.city !== C.side && p.kind !== 'hub' && p.n && p.n.length >= 3 && (r2.includes(p.n) || p.n.includes(r2) && r2.length >= 3)) || {}).city)
          || (Object.keys(D.clName || {}).filter(k => D.cityOf[k] && D.cityOf[k] !== C.main && D.cityOf[k] !== C.side).map(k => [k, String(D.clName[k]).split('·').map(w => w.trim()).filter(w => w.length >= 2)]).filter(([k, ws]) => ws.some(w => r2.includes(w)) && !Object.keys(D.clName).some(k2 => (D.cityOf[k2] === C.main || D.cityOf[k2] === C.side) && String(D.clName[k2]).split('·').some(w => (w = w.trim()).length >= 2 && r2.includes(w)))).map(([k]) => D.cityOf[k])[0]);   // 11/29: 다른 도시 동네 이름(경주 여행에 '명동')도
        if (oc) { assumed.push('두 번째 숙소 ‘' + r2.slice(0, 20) + '’ → ' + oc + '의 숙소라 이번 일정엔 안 넣었어요'); return null; }
      }
      if (!H2) assumed.push('두 번째 숙소 ‘' + r2.slice(0, 20) + '’ → 목록에 없는 동네라 ' + nm2 + ' 기준으로 계산');
      return { from, A: { key: base, name: baseName, q: BQ }, B: { key: H2 || B2.key, bkey: B2.key, name: String(input.stay2.name || '').trim().slice(0, 14) || (ADDR(r2) ? nm2 + ' 숙소' : r2.slice(0, 14)), q: r2, calc: nm2 } };
    })() : null;
    const swSet = x => { base = x.key; baseName = x.name; BQ = x.q; return x; };
    const swOf = i => { if (!SW) return null; const wake = i === 1 ? null : (i - 1 >= SW.from ? 'B' : 'A'), sleep = i < N ? (i >= SW.from ? 'B' : 'A') : null;
      return { wake, sleep, home: i === 1 ? sleep || 'A' : wake, move: i > 1 && i < N && wake !== sleep }; };
    // 숙소 동네가 목록에 없으면 첫 동네로 계산 → 1일차 회색 주의에 알림 (아래 notes[1])
    const stayUnknown = stayRaw && !HOME && !(KX && KX.hit) ? '숙소 ‘' + stayRaw.slice(0, 20) + '’ → 목록에 없는 동네라 이동 시간은 ' + (KX ? '도시마다 중심 동네' : calcName) + ' 기준으로 계산' : '';
    if (stayUnknown) assumed.push(stayUnknown);
    else if (!stayRaw) assumed.push('숙소 미정 → ' + (KX ? '도시마다 중심 동네' : calcName) + ' 기준으로 계산');
    const fnoOut = String(fo.no || '').toUpperCase().slice(0, 8), fnoBack = String(fb.no || '').toUpperCase().slice(0, 8);
    const durK = m => (m >= 60 ? Math.floor(m / 60) + '시간' + (m % 60 ? ' ' + m % 60 + '분' : '') : m + '분');
    let apK = null, AP = null, TB = null, R = null, mode = 'intl', out, back, outOk, backOk, homeMin = 75; // 집 → 인천공항 (주소별 계산은 앱 단계, 지금은 가정)
    if (!DOM) {
      apK = C.airports[input.airport] ? input.airport : Object.keys(C.airports)[0]; AP = C.airports[apK];
      if (INB) { const a = hm(fo.arr) || AP.out[1], b = hm(fb.dep) || AP.back[0]; out = [a, a]; back = [b, b]; outOk = !!hm(fo.arr); backOk = !!hm(fb.dep);
        if (!outOk) assumed.push('도착 비행기 시각 미입력 → 시각 미정'); if (!backOk) assumed.push('출국 비행기 시각 미입력 → 시각 미정'); }
      else out = hm(fo.dep) && hm(fo.arr) ? [hm(fo.dep), hm(fo.arr)] : !input.fo && tm && tm.length >= 2 ? [tm[0].padStart(5, '0'), tm[1].padStart(5, '0')] : AP.out;
      if (!INB) { back = hm(fb.dep) && hm(fb.arr) ? [hm(fb.dep), hm(fb.arr)] : AP.back;
      outOk = !!(hm(fo.dep) && hm(fo.arr)) || (!input.fo && !!(tm && tm.length >= 2)); backOk = !!(hm(fb.dep) && hm(fb.arr));
      if (!outOk) assumed.push('가는 비행기 시각 미입력 → 시각 미정');
      if (!backOk) assumed.push('오는 비행기 시각 미입력 → 시각 미정'); }
      TB = (C.toBase[apK] || {})[base] || [60, '전철'];
    } else {
      // 출발 지역 × 교통수단 → 타는 곳·내리는 곳·소요 시간 (cfg.modes = domestic_moves_add.json 조사값)
      const M = C.modes || {}, regions = Object.keys(M.train && M.train.regions || {}).concat(Object.keys(M.car && M.car.regions || {})).concat(Object.keys(M.air && M.air.regions || {}));   // 11/23 도시추가: 비행기만 있는 도시(제주)·비행기만 있는 지역(대구←제주)도 출발 지역 인정
      let region = input.region; if (!region || !regions.concat((M.home || {}).regions || []).includes(region)) { region = '수도권'; if (!input.region) assumed.push('출발 지역 미입력 → 수도권 가정'); }
      const can = m => m === 'home' ? !!(M.home && (M.home.regions || []).includes(region)) : !!(M[m] && M[m].regions && M[m].regions[region] && [].concat(M[m].regions[region]).length);
      mode = can(input.mode) ? input.mode : ['home', 'train', 'air', 'car'].find(can) || 'car';
      if (input.mode && mode !== input.mode) assumed.push({ train: '기차', air: '비행기', car: '차', home: '집에서 바로' }[input.mode] + ' 노선 없음 → ' + { train: '기차', air: '비행기', car: '차', home: '집에서 바로' }[mode] + '로');
      if (mode === 'train' || mode === 'air') {
        const L = [].concat(M[mode].regions[region]), r = L[Math.min(L.length - 1, Math.max(0, input.line || 0))];
        R = { ...r, pre: M[mode].pre || (mode === 'air' ? 60 : 20), ex: mode === 'air' ? 20 : 10 };
        R.fromName = r.from + (mode === 'air' ? '공항' : ''); R.toName = r.to + (mode === 'air' ? '공항' : '');
        R.fc = mode === 'air' ? r.fcode : r.from.replace(/역$/, ''); R.tc = mode === 'air' ? r.tcode : r.to.replace(/역$/, '');
        R.lineTx = mode === 'air' ? '비행기' : r.line;
        const tb = ((M[mode].toBase || {})[r.to] || {})[base]; TB = tb ? [tb[0], tb[1]] : [40, '지하철·버스 (대략)'];
        homeMin = region === '수도권' ? 50 : 30;   // 집 → 역·공항 (가정). 국내선은 아래에서 시·군·구 표가 있으면 차 시간으로 바꿈
        out = hm(fo.dep) && hm(fo.arr) ? [hm(fo.dep), hm(fo.arr)] : r.out; back = hm(fb.dep) && hm(fb.arr) ? [hm(fb.dep), hm(fb.arr)] : r.back;
        outOk = !!(hm(fo.dep) && hm(fo.arr)); backOk = !!(hm(fb.dep) && hm(fb.arr));
        const w = mode === 'air' ? '비행기' : '열차';
        if (!outOk) assumed.push('가는 ' + w + ' 시각 미입력 → 시각 미정');
        if (!backOk) assumed.push('오는 ' + w + ' 시각 미입력 → 시각 미정');
        if (M[mode].preEst) assumed.push((mode === 'air' ? '공항' : '역') + ' 도착 = 출발 ' + mnTx(R.pre) + ' 전으로 가정');
        if (!tb) assumed.push(R.toName + ' → ' + baseName + ' 이동 시간은 대략값');
      } else if (mode === 'car') {
        // 차: 출발 시각만 받음 (도착 입력값이 와도 무시 → 도로 기준 표로 계산, 표에 없으면 4시간 가정). 출발 미입력 = 시각 미정(days[].tbd)
        const pt = (M.car.regions[region] || {}).pt, od = hm(fo.dep), bd = hm(fb.dep);
        const useSg = !!(SG && SG.t[base]), a0 = useSg ? 'sgg:' + SG.name : pt;   // 시·군·구 표가 있으면 지역 대표 역 대신 그 시·군·구에서 출발
        R = { carOutDep: od || '09:00', carBackDep: bd || '15:00', kOut: a0 + '>' + base, kBack: base + '>' + a0, dOut: !od, dBack: !bd }; outOk = !!od; backOk = !!bd;
        const okT = k => { const T = pairOf(k); return !!T && T.min > 0; };
        R.tabOut = !!a0 && okT(R.kOut); R.tabBack = !!a0 && okT(R.kBack); if (useSg && R.tabOut) sgUsed = true;
        // 차는 출발 시각을 안 넣어도 숨기지 않음: 가는 날 09:00 · 오는 날 15:00 출발로 계산해 보여 주고 앱에서 바꾸게 함 (비행기·열차만 '시각 미정')
        if (!od) assumed.push('차 출발 시각 미입력 → 09:00 출발로 계산');
        if (!bd) assumed.push('돌아오는 차 출발 시각 미입력 → 15:00 출발로 계산');
      } else { R = { min: (M.home && M.home.min) || 60 }; outOk = backOk = true; assumed.push('집 → 숙소 지하철 약 ' + mnTx(R.min) + ' 가정'); }
      R.region = region;
    }
    let carAdd = 0;   // 리뷰: 차 표는 기준 동네까지 → 숙소 동네까지 시내 이동을 더함(앱에서 출발 시각 바꿀 때 쓰는 표 car.d 에도)
    if (HOME && HOME !== base) { if (TB) TB = [TB[0] + mins(base, HOME), TB[1] + ' + 전철']; if (DOM && mode === 'car') carAdd = mins(base, HOME); base = HOME; } if (SW) SW.A.key = base;   // 11/25 첫 숙소 = 실제 동네   // 11/22 #4: 표 계산이 끝난 뒤 숙소 동네로
    if (DT && !backOk && out && back) {   // 당일치기: 오는 편 시각 미입력이면 가는 편 도착 6시간 뒤로 가정(순서만 쓰임)
      const oa = spanEnd(out[0], out[1]), bd0 = toMin(back[0]), bdu = spanEnd(back[0], back[1]) - bd0;
      const gap = DOM ? 360 : 480;   // 해외는 공항 수속(2시간 전)·공항 이동이 길어 8시간
      if (bd0 < oa + gap) { const nd = Math.min(toMin('21:30'), Math.ceil((oa + gap) / 30) * 30); back = [toT(nd), toT(nd + bdu)]; }
    }
    if (DT && R && R.dBack) R.carBackDep = '18:00';
    assumed.push('동네 사이 이동 시간은 대략값 · 길찾기 버튼으로 실제 시간 확인');
    // 차 구간 한 번: 출발 시각 leave(분)·날짜 → { dur(5분 단위 총 분), arr, drv(지도 링크용 점) }. 표에 없으면 null
    const carLeg = (key, leave, date) => {
      const T = pairOf(key); if (!T || !(T.min > 0)) return null;
      const raw = T.min * carMult(T.km || 999, leave, date, input.dest), rest = Math.floor(raw / CAR_POLICY.restEvery) * CAR_POLICY.restMin;
      const arr = r5(leave + raw + rest), [a, b] = key.split('>'), pa = pointOf(a), pb = pointOf(b);
      return { dur: Math.max(30, arr - leave), arr: Math.max(arr, leave + 30), rest: rest > 0, drv: pa && pb ? { a: pa, b: pb, kr: 1 } : null };
    };
    // 출발 시각(시)별 운전 시간 표 24칸 — 앱에서 출발 시각을 고치면 도착을 다시 계산하는 데 씀 (혼잡 배수가 정시 단위로 바뀌므로 시 단위면 정확)
    const carTable = (key, date) => { const d = [], rs = []; for (let h = 0; h < 24; h++) { const L = carLeg(key, h * 60, date); if (!L) return null; d.push(L.dur); rs.push(L.rest ? 1 : 0); } return { d, rs }; };
    const CAR_ASSUME = 240;   // 표에 없는 쌍: 4시간 가정 (내비로 확인)

    // 조각 점수
    const used = new Set(), usedPlaces = new Set(), usedAddRaw = usedPlaces.add.bind(usedPlaces);
    usedPlaces.add = id => { usedAddRaw(id); (BRAND[id] || []).forEach(usedAddRaw); return usedPlaces; };
    const usedDelRaw = usedPlaces.delete.bind(usedPlaces);
    const KEEP = new Set();   // 12/2 리뷰: 체인 형제를 풀 때 ban·아이 동반 막음·다른 must는 그대로 잠가 둠(전엔 같이 풀려 ban한 지점이 들어옴)
    usedPlaces.delete = id => { usedDelRaw(id); (BRAND[id] || []).forEach(x => { if (!KEEP.has(x)) usedDelRaw(x); }); return true; };   // 11/28 R2: 체인 형제 잠금도 add와 대칭으로 풂   // 11/28 G6: 같은 체인(이치란·유니클로·애니메이트…)은 여행 전체에서 한 곳만 — 한 곳을 쓰면 같은 체인 다른 지점도 '씀'으로
    banSet.forEach(id => { usedAddRaw(id); KEEP.add(id); });                                       // ban = 어디서도 안 씀
    if (CK) Object.keys(PL).forEach(id => { if (adultP(PL[id]) && !Object.keys(MUSTD).some(k => MUSTD[k].includes(id))) { usedAddRaw(id); KEEP.add(id); } });   // 11/28 D1 아이 동반: 술집·성인 장소는 어디서도 안 씀(직접 고른 must 제외)
    Object.keys(MUSTD).forEach(k => MUSTD[k].forEach(id => { usedPlaces.add(id); KEEP.add(id); })); // must = 다른 날·자동 조각이 먼저 쓰지 않게 잡아 둠 (그날에만 풀림)
    let mustQ = [];                                                             // 오늘 아직 못 넣은 must
    const mustWhy = {};
    const ate = { l: false, d: false };
    /* 11/24 동우님 #9: 하루 식사 상한 = 식당·술집 3번 + 카페(디저트) 2곳 — 맛집 유형이면 식당이 6곳씩 들어가던 것. fd = 그날 넣은 수(push에서 셈) */
    const FOODK = { restaurant: 1, bar: 1 }, fd = { m: 0, c: 0 };
    // 11/24 합침: fb20의 legTo·lastLL(실제 거리)은 동선 최적화의 leg()·legOf()로 하나만 씀
    // ate = 그날 점심·저녁을 이미 먹었는지 (하루 점심 1 · 저녁 1)
    // 조각 안 식당 단계(meal)를 시각으로 이름 붙임: 점심 11:00~14:30 · 저녁 17:30~21:00 · 브런치 09:30~11:00. 맞는 끼니가 이미 있거나 시간대 밖이면 '간식'(이름만).
    // dry=true면 고치지 않고 '간식으로 바뀔 개수'만 셈
    function settleMeals(items, dry) {
      const a = dry ? { l: ate.l, d: ate.d, b: ate.b } : ate; let clash = 0;
      for (const x of items) {
        if (!x.meal || x.meal === '간식' || !PL[x.pid]) continue;
        const s = x.s; let label = null;
        if (s >= 660 && s <= 870 && !a.l) { label = '점심'; a.l = true; }
        else if (s >= 1050 && s <= 1260 && !a.d) { label = '저녁'; a.d = true; }
        else if (s >= 570 && s < 660 && !a.l) { label = '브런치'; a.l = true; }
        if (label) { if (!dry) x.n = label + ' — ' + PL[x.pid].n; }
        else { clash++; if (!dry) { if (x.k === 'f') x.k = 'p'; x.n = PL[x.pid].n; } }
      }
      return clash;
    }
    function score(pc) {
      let s = 0;
      if (pc.fit.includes(G)) s += 6; else { if (pc.fit.some(f => f[0] === G[0])) s += 1.5; if (pc.fit.some(f => f[1] === G[1])) s += 1.5; }
      pc.tags.forEach(t => { if (likes.has(t)) s += likeW(t); if (tagW && tagW[t]) s += tagW[t]; });
      if (AV.walk && pc.walk === 'high') s -= 8;
      if (AV.crowd) s -= pc.fame * 1.2;
      if (AV.raw && (isRaw(pc.tags) || pc.steps.some(st => PL[st.place] && isRaw(PL[st.place].tg)))) s -= 8;
      if (AV.queue && pc.steps.some(st => busyFood(st.place))) s -= 4;
      if (likes.has('@local')) s -= pc.fame * 0.8;
      if (likes.has('@famous')) s += pc.fame * 0.8;
      if (likes.has('@night') && pc.slots.includes('night')) s += 2;
      if (CK && pc.steps.some(st => kidP(PL[st.place]))) s += 4;   // 11/28 D1
      if ((CW || CS) && pc.steps.some(st => steepP(PL[st.place]))) s -= 6;
      if (CS && pc.walk === 'high') s -= 4;
      if (!F && pc.walk === 'low') s += 1;
      if (G[0] === 'H') s += pc.fame * 0.6; else s -= pc.fame * 0.4;
      if (thHit(pc.th)) s += 9;   // 11/22 테마 조각 먼저
      s += pc.fame * LVK;          // 11/22 레벨
      return s + rand() * 2.2;
    }
    /* 11/22 동우님 #11: 동선 — 지금 있는 동네에서 먼 조각일수록 감점(30분 ≈ −3.8) + 오후·밤 조각은 숙소로 돌아가는 길도 감점.
       같은 동네 안이면 감점 0 → 가까운 곳끼리 이어지고, 하루에 도시를 가로질러 갔다 왔다 하지 않게 */
    /* 11/24: 동네 대신 장소 좌표로 — 지금 선 곳 → 조각 첫 장소 + 조각 안 이동(가장 짧은 순서) + 숙소로 돌아가는 길 + 오늘 아직 못 넣은 must(직접 고른 곳)에서 먼 만큼 */
    const PIN = new Map();
    const pieceIn = pc => { let v = PIN.get(pc.id); if (v != null) return v; v = 0; const ids = pc.steps.map(s => s.place); if (ids.length > 1) v = Math.min(...perms(ids).map(o => o.reduce((m, x, k) => m + (k ? leg(o[k - 1], x).m : 0), 0))); PIN.set(pc.id, v); return v; };
    const legPen = (pc, slot, at, lf) => { if (!at || !pc.steps.length) return 0; const a = pc.steps[0].place, z = pc.steps[pc.steps.length - 1].place, from = posFrom(at);
      lf = lf || leftNow(at); let p = (leg(from, a).m / 8 + (slot === 'am' && NEARW > 1 ? leg(a, RETC || base).m / 8 * (NEARW - 1) : 0)) + pieceIn(pc) / 12 + (pc.steps.some(s => lf.has(cl(s.place))) ? 16 : 0) + (slot === 'am' ? 0 : leg(z, RETC || base).m / (slot === 'night' ? 12 : 24)) * NEARW + (slot === 'night' ? Math.max(0, leg(z, RETC || base).m - 40) / 3 : 0) + (OLDCL && pc.steps.some(s => cl(s.place) === OLDCL) ? 14 : 0);   // 11/29 E1: 밤 조각이 숙소에서 40분 넘게 멀면 더 감점(기치조지 21:33 → 숙소 22:39) · 옮기는 날 옛 숙소 동네 감점   // 11/28 되돌아가기 감점 1.25→16 · G8: NEARW > 1 = 숙소가 역·공항에서 먼 마지막 날 — 짐 찾으러 돌아와야 하니 숙소에서 먼 조각일수록 더 감점
      const mq = DAYMUST.filter(id => PL[id] && !pc.steps.some(s => s.place === id)); if (mq.length) p += Math.min(...mq.map(id => Math.min(...pc.steps.map(s => leg(s.place, id).m)))) / (mustQ.length ? 8 : 10);   // 직접 고른 곳(넣었든 아직이든) 가까이
      return p; };
    function candidates(city, slot, at) { const lf0 = at ? leftNow(at) : null, U = PREFS.length ? unmet() : []; return PC.filter(pc => pc.city === city && pc.slots.includes(slot) && !used.has(pc.id) && !pc.steps.some(st => usedPlaces.has(st.place) || SEEN.has(st.place))).map(pc => [score(pc) - legPen(pc, slot, at, lf0) + cafePref(pc.steps.filter(st => PL[st.place] && PL[st.place].kind === 'cafe').length, slot) + (U.length ? prefBoost(pc.steps.map(st => st.place), slot, U) : 0), pc]).sort((a, b) => b[0] - a[0]).map(x => x[1]); }
    // 조각을 지금 시각·위치에서 실제로 넣어 봄
    /* 11/24: 조각 안 장소 순서도 이동이 가장 짧게 — 원래 순서보다 4분 넘게 줄 때만 바꿔 봄(영업시간·밤/아침 전용에 걸리면 다음 순서). 실패 이유는 원래 순서 기준 */
    function tryPiece(pc, date, t, at) {
      const from = posFrom(at), orig = pc.steps;
      if (orig.length < 2 || orig.length > 4) return runSteps(pc, orig, date, t, at, from);
      const cost = o => o.reduce((m, st, k) => m + leg(k ? o[k - 1].place : from, st.place).m, 0), c0 = cost(orig) - 4;
      const alt = perms(orig).slice(1).map(o => [cost(o), o]).filter(x => x[0] < c0).sort((a, b) => a[0] - b[0]).slice(0, 5).map(x => x[1]);
      for (const o of alt) { const r = runSteps(pc, o, date, t, at, from); if (r && !r.fail) return r; }
      return runSteps(pc, orig, date, t, at, from);
    }
    function runSteps(pc, steps, date, t, at, from) {
      const items = [], warn = []; let cur = t, loc = at, pos = from, pm = 0, pcf = 0, rl = !ate.l, rd = !ate.d;   // 11/24 #9 하루 식사 상한(fb20)
      const nightPc = pc.slots && pc.slots.length === 1 && pc.slots[0] === 'night';
      const bsib = new Set();   // 11/28 G6: 한 조각 안에서도 같은 체인 두 곳(빔즈 하라주쿠 + 빔즈 레코즈 등)은 첫 곳만
      for (const st of steps) {
        const p = PL[st.place]; if (!p) return null;
        if (bsib.has(st.place)) continue;
        if (pos !== st.place) { const L = leg(pos, st.place); if (CS && !L.walk && L.m > 45 && !(AWAYD && !items.length && !DAYIT.some(isStopX)) && String(pc.id).indexOf('must:') !== 0) return { fail: p.n + ' 이동 너무 김' };   // 11/28 D1 어르신: 대중교통 한 번 45분 넘는 곳 안 감
          if (L.m > 0) { items.push(mvItem(st.place, cur, L)); cur += L.m; } }
        // 11/26 R4 머무는 시간 상한 · R2 아침 메뉴 아니면 11:00까지 미룸(60분 넘게 미뤄야 하면 조각 실패) · R1 앞 식당 끝 + 180분까지 미룸(45분 넘게면 실패)
        const stay = Math.round(stayCap(p, st.stay) * ((CK || CS) && !p.ss ? 1.3 : 1)); let c0 = cur;   // 11/28 D1 아이·어르신은 한 곳에 30% 더 오래(느린 걸음) — 같은 시간에 가는 곳이 줄어듦
        if (p.kind === 'restaurant') {
          if (c0 < DAYRULE.morningBefore && !morningOK(p)) { if (DAYRULE.morningBefore - c0 > 60) return { fail: p.n + ' 아침 메뉴 아님(11:30 전)' }; c0 = DAYRULE.morningBefore; }
          else if (c0 >= MEALWIN.lunchFrom && c0 < DAYRULE.morningBefore) c0 = DAYRULE.morningBefore;   // 11/28 G1: 11:00~11:30 '점심'도 이르다는 지적 → 아침 메뉴 식당도 11:00 넘으면 11:30부터 (브런치는 11:00 전)
          const lr = DAYIT.concat(items).filter(x => kOf(x) === 'restaurant' && isStopX(x)).reduce((m, x) => Math.max(m, x.e), -1);
          if (lr >= 0 && c0 < lr + DAYRULE.restGapMin) { if (lr + DAYRULE.restGapMin - c0 > 45) return { fail: p.n + ' 식당 간격 3시간 안' }; c0 = lr + DAYRULE.restGapMin; }
        }
        { const fxp = foodX(p);   // 11/28 G1 R1b: 먹거리 거리·시장·술집 골목이 낀 쌍 = 앞 끝 + 90분까지 미룸(60분 넘게 미뤄야 하면 조각 실패)
          if (fxp) { const lf = DAYIT.concat(items).filter(x => isStopX(x) && foodX(PL[x.pid]) && (fxp === 'f' || foodX(PL[x.pid]) === 'f')).reduce((m, x) => Math.max(m, x.e), -1);
            const fg = fGapOf(p, c0, 'f', fxp); if (lf >= 0 && c0 < lf + fg) { if (lf + fg - c0 > 60) return { fail: p.n + ' 먹는 곳 간격 1시간 반 안' }; c0 = lf + fg; } } }
        const o = openAt(p, date, c0, stay); if (!o.ok) return { fail: p.n + ' ' + o.why };
        const s = o.start, e = s + stay, isMust = String(pc.id).indexOf('must:') === 0;
        if (o.end && e > o.end + 1) return { fail: p.n + ' 닫는 시각' };
        { const why = placeWhy(p, s, e, items, isMust); if (why) return { fail: p.n + ' ' + why }; }
        { const labM = FOODK[p.kind] && st.meal && st.meal !== '간식' && ((s >= 570 && s <= 870 && rl) || (s >= 1050 && s <= 1260 && rd));   // R5 하루 장소 수 상한 (점심·저녁 자리는 남겨 둠, must는 넘겨도 넣음)
          if (!isMust && !labM && !p.ss && dayStops(items) + 1 + (rl ? 1 : 0) + (rd ? 1 : 0) + (NIGHTRES && CURSLOT !== 'night' ? 1 : 0) > PLACE_CAP) return { fail: p.n + ' 하루 장소 수 상한' }; }
        const tw = twOf(p, nightPc);
        if ((!isMust || CK || CS) && twOf(p, false) !== 'night' && darkAt(p, s, date)) return { fail: p.n + ' 일몰 뒤 야외' };   // 11/29 E5 (가상 베타 2차 q05: 아이 동반인데 고른 해변·폭포가 19~20시) — 아이·어르신은 직접 고른 곳도 해 진 뒤 야외는 안 넣음('못 넣은 곳'으로 알림)   // 11/28 G4 (밤 조각 안이어도 낮 야외 장소는 어두워진 뒤엔 안 넣음 — 제주 '밤 조각'에 용두암·샘물이 들어 있었음)
        if (tw === 'night' && s < 1050) return { fail: p.n + ' 밤 전용(17:30 이후)' };   // 11/13: 야경·바 같은 밤 전용을 낮 시각에 넣지 않음
        if (tw === 'morning' && s >= 720) return { fail: p.n + ' 아침 전용(정오 전)' };
        if (FOODK[p.kind]) { const lab = st.meal && st.meal !== '간식' && ((s >= 570 && s <= 870 && rl) || (s >= 1050 && s <= 1260 && rd)); if (lab) { if (s <= 870) rl = false; else rd = false; } else if (fd.m + pm + rl + rd >= 3) return { fail: p.n + ' 하루 식사 3번 넘음' }; pm++; }   // 11/24 #9 끼니 자리(점심·저녁)는 남겨 둠
        else if (p.kind === 'cafe') pcf++;   // 11/26 카페 상한·간격·연속은 placeWhy(R3)
        items.push({ k: st.meal && st.meal !== '간식' ? 'f' : (o.opensAt ? 'x' : 'p'), s, e, n: (st.meal && st.meal !== '간식' ? st.meal + ' — ' : '') + p.n, sh: p.sh || p.n, l: p.l, say: p.say || '', q: p.q, ck: o.unknown ? 'no' : 'ok', info: p.oTx ? [['영업', p.oTx]] : null, pid: st.place, meal: st.meal, tw: tw || undefined, oh: o.ran, _sl: pc.slots || null });
        if (o.opensAt) warn.push({ lv: 'red', ref: p.sh || p.n, t: (p.sh || p.n) + ' ' + o.opensAt + ' 문 열 때 맞춰 도착' });
        if (o.unknown) warn.push({ lv: 'amber', ref: p.sh || p.n, t: (p.sh || p.n) + ' 영업시간 전날 확인' });
        cur = e; loc = cl(st.place); pos = st.place; (BRAND[st.place] || []).forEach(x => bsib.add(x));
      }
      return { items, warn, end: cur, loc, pos };
    }
    // must: 그날 우선 배치. 반나절 조각 대신 그 장소 하나를 지금 시각·위치에 넣어 봄 (영업시간·밤/아침 전용·이동 규칙은 tryPiece 그대로). 안 되면 mustWhy에 이유만 남기고 다음 칸에서 다시
    function mustPiece(group, t) { const steps = group.map(id => { const p = PL[id]; return { place: id, stay: Math.min(p.st || 60, group.length > 1 ? 90 : 120), meal: p.kind === 'restaurant' ? (t >= 1050 ? '저녁' : '점심') : undefined }; }); return { id: (group.every(id => AUTOM.has(id)) ? 'amust:' : 'must:') + group.join('+'), name: group.map(id => PL[id].sh || PL[id].n).join(' · '), steps, auto: 1 }; }   // 'amust:' = 11/28 G2 자동 대표 명소(사용자가 직접 고른 must가 아님 → 하루 장소 수·일몰 규칙 그대로 · 못 넣어도 '빠짐' 메모 없음)
    function takeMust(date, t, at, until) {
      for (const lead of mustQ) {
        if (!PL[lead]) continue;
        const mates = mustQ.filter(x => x !== lead && PL[x] && (cl(x) === cl(lead) || leg(lead, x).m <= 15)).sort((a, b) => leg(lead, a).m - leg(lead, b).m);   // 같은 동네·15분 안 must는 한 칸에 묶어 넣어 봄 (최대 3곳, 가까운 순)
        for (let k = Math.min(2, mates.length); k >= 0; k--) {
          const group = [lead].concat(mates.slice(0, k)), r = tryPiece(mustPiece(group, t), date, t, at);
          if (r && !r.fail && r.end <= until) { settleMeals(r.items, false); mustQ = mustQ.filter(x => !group.includes(x)); group.forEach(id => { delete mustWhy[id]; }); return { pc: mustPiece(group, t), ...r, alt: null }; }
          if (k === 0) mustWhy[lead] = r && r.fail ? String(r.fail).slice((PL[lead].n || '').length + 1) : '남은 시간 부족';
        }
      }
      return null;
    }
    function place(city, slot, date, t, at, until) {
      CURSLOT = slot;
      if (mustQ.length) { const m = takeMust(date, t, at, until); if (m) return m; }
      const list = candidates(city, slot, at);
      for (const strict of [true, false]) for (const pc of list) {   // 1차: 끼니 겹치지 않는 조각 먼저, 없으면 겹치는 끼니는 '간식'으로
        const r = tryPiece(pc, date, t, at);
        if (r && !r.fail && r.end <= until && (!strict || settleMeals(r.items, true) === 0)) {
          settleMeals(r.items, false);
          used.add(pc.id); pc.steps.forEach(st => usedPlaces.add(st.place));
          let alt = null;
          if (!J) { for (const pc2 of list) { if (pc2 === pc || used.has(pc2.id)) continue; const r2 = tryPiece(pc2, date, t, at); if (r2 && !r2.fail && r2.end <= until + 30) { alt = pc2; break; } } }
          return { pc, ...r, alt };
        }
      }
      return fill(city, slot, date, t, at, until);
    }
    // 조각을 다 쓴 날(긴 여행·조각 적은 도시): 장소 DB에서 그 시각에 여는 근처 장소 두 곳으로 반나절 만들기 (v4, 11/13)
    const SEE = { sight: 1, museum: 1, street: 1, event: 1 }, ENJ = { cafe: 1, shop: 1, market: 1, bar: 1 };
    /* 11/28 G2 취향 맞는 장소 보장 — 고른 주제 취향(자연 속 산책 · 전시·문화·역사 · 유명한 곳은 꼭 · 이번 여행 주제)에 맞는 구경거리가 하루에 PREF_NEED곳 이상 들어가게(아래 reseqDay '취향 맞바꾸기').
       맞는 곳 = 자연·산책 / 전시·문화 꼬리표 구경거리 · 유명한 곳(fame 2 이상 구경거리 — 도시 대표 명소) · 주제(th) 장소. 주제 칸을 둘 이상 골랐으면 하루 2곳, 하나면 1곳. 쇼핑·카페·먹방 취향은 기존 점수 그대로 */
    const PN = likes.has('자연·산책'), PC_ = likes.has('전시·문화'), PF = likes.has('@famous'), PT = THM.size > 0;
    const PREF_NEED = [PN, PC_, PF, PT].filter(Boolean).length >= 2 ? 2 : [PN, PC_, PF, PT].some(Boolean) ? 1 : 0;
    const prefHit = p => !!p && ((SEE[p.kind] && ((PN && (p.tg || []).includes('자연·산책')) || (PC_ && (p.tg || []).includes('전시·문화')) || (PF && (p.fame || 0) >= 2))) || (PT && thHit(p.th) && (SEE[p.kind] || p.kind === 'shop')));
    /* 11/29 E2 (가상 베타 2차 q01·q02·q07·q11·q13·q17: 카페·빈티지 0곳 · 술·야경 없음 · 전시 거의 없음) — 고른 취향마다 '그날 한 곳은 꼭'. 취향 = 시작 화면 문장이 풀린 꼬리표(LIKE_TAGS)로 알아봄.
       낮 취향(카페·쇼핑·골목·전시·자연·유명·주제) = 조각 고를 때 그날 아직 없는 취향 장소가 든 조각에 +6, 다 짠 뒤에도 없으면 하루 순서 다시 줄 세우기에서 취향 밖 한 곳을 가까운 취향 장소로 맞바꿈(영업·끼니·카페 규칙 그대로) ·
       밤 취향(술·야경) = 밤 조각을 열고(여유형도) 술집 조각에 +9. 아이·어르신은 밤 취향 없음 */
    const hasL = (...a) => a.some(x => likes.has(x)), tgL = (p, a) => (p.tg || []).some(t => a.includes(t));
    const PREFS = [
      hasL('카페', '빵', '말차') && { k: 'cafe', f: p => p.kind === 'cafe' || (p.kind !== 'restaurant' && tgL(p, ['빵', '말차'])) },
      hasL('쇼핑', '옷·빈티지', '신발', '향수') && { k: 'shop', f: p => p.kind === 'shop' || (p.kind === 'street' && tgL(p, ['쇼핑', '옷·빈티지'])) },
      hasL('@local') && { k: 'local', f: p => (p.kind === 'street' && (p.fame || 0) <= 1) || (p.kind === 'shop' && tgL(p, ['잡화·소품', '서점'])) },
      PC_ && { k: 'culture', f: p => p.kind === 'museum' || (SEE[p.kind] && tgL(p, ['전시·문화'])) },
      PN && { k: 'nature', f: p => !!SEE[p.kind] && tgL(p, ['자연·산책']) },
      PF && { k: 'famous', f: p => !!SEE[p.kind] && (p.fame || 0) >= 2 },
      PT && { k: 'theme', f: p => thHit(p.th) && (SEE[p.kind] || p.kind === 'shop') },
      hasL('술집·밤') && !CK && !CS && { k: 'bar', night: 1, f: p => p.kind === 'bar' || (p.kind !== 'restaurant' && tgL(p, ['술집·밤', '야타이'])) },
    ].filter(Boolean);
    const unmet = list => { const L = (list || DAYIT).filter(x => x && x.pid && PL[x.pid] && !x.fly && x.k !== 'm'); return PREFS.filter(q => !L.some(x => q.f(PL[x.pid]))); };
    const prefBoost = (ids, slot, U) => { let b = 0; (U || unmet()).forEach(q => { if ((!q.night || slot === 'night') && ids.some(id => PL[id] && q.f(PL[id]))) b += q.night ? 9 : 6; }); return b; };
    function pscore(id, p, slot, at, lf, U) {
      if (p.kind === 'restaurant' || p.kind === 'hub' || (p.th || []).includes('park')) return -99;   // 11/29 T 테마파크는 '테마파크 하루'로만
      if (p.kind === 'bar' && slot !== 'night') return -99;
      let s = (G[1] === 'S' ? (SEE[p.kind] ? 3 : 1) : (ENJ[p.kind] ? 3 : 1)) + (G[0] === 'H' ? p.fame * 1.2 : -p.fame * 0.8);
      (p.tg || []).forEach(x => { if (likes.has(x)) s += likeW(x); if (tagW && tagW[x]) s += tagW[x]; });
      if (AV.crowd) s -= (p.fame || 0) * 1.2;
      if (AV.raw && isRaw(p.tg)) s -= 8;
      if (likes.has('@local')) s -= (p.fame || 0) * 0.8;
      if (likes.has('@famous')) s += (p.fame || 0) * 0.8;
      if (CK && kidP(p)) s += 3; if ((CW || CS) && steepP(p)) s -= 5;   // 11/28 D1
      if (thHit(p.th)) s += 5; s += (p.fame || 0) * LVK;   // 11/22 테마·레벨
      return s - leg(posFrom(at), id).m / 10 - ((lf || leftNow(at)).has(cl(id)) ? 4 : 0) - (OLDCL && cl(id) === OLDCL ? 6 : 0) + rand() + cafePref(p.kind === 'cafe' ? 1 : 0, slot) + (U && U.length ? prefBoost([id], slot, U) * 0.8 : 0);   // 11/29 E2 그날 아직 없는 취향   // 11/24: 지금 선 곳에서 실제 거리 · 11/26 R3 카페 오후 쪽
    }
    function fill(city, slot, date, t, at, until) {
      const lfN = leftNow(at), U = PREFS.length ? unmet() : null;   // 11/28 R2: 후보마다 다시 구하지 않고 한 번만
      const pool = (ENT[city] || []).filter(([id, p]) => !usedPlaces.has(id) && !SEEN.has(id)).map(([id, p]) => [pscore(id, p, slot, at, lfN, U), id, p]).filter(x => x[0] > -50).sort((a, b) => b[0] - a[0]);
      for (const [, a, A] of pool.slice(0, 12)) {
        const pair = pool.filter(([, b]) => b !== a && leg(a, b).m <= 15).sort((x, y) => (y[0] - leg(a, y[1]).m / 6) - (x[0] - leg(a, x[1]).m / 6)).slice(0, 4).map(x => x[1]);   // 11/24: 같은 동네 → 15분 안(가까울수록 먼저)
        for (const b of pair.concat([null])) {
          const steps = [{ place: a, stay: Math.min(A.st || 60, 120) }].concat(b ? [{ place: b, stay: Math.min(PL[b].st || 60, 120) }] : []);
          const pc = { id: 'auto:' + a + (b ? '+' + b : ''), name: (A.sh || A.n) + (b ? ' · ' + (PL[b].sh || PL[b].n) : ''), steps, auto: 1 };
          const r = tryPiece(pc, date, t, at);
          if (r && !r.fail && r.end <= until && (b || r.end - t >= 60)) { used.add(pc.id); steps.forEach(st => usedPlaces.add(st.place)); return { pc, ...r, alt: null }; }
        }
      }
      return null;
    }
    // 식사: 그 동네 · 그 시각에 여는 식당
    function meal(kind, city, date, t, at) {
      if (kind === '점심' && t < toMin('11:00')) kind = '브런치';
      if (kind === '점심' || kind === '브런치') ate.l = true; else if (kind === '저녁') ate.d = true;
      const lim = kind === '저녁' ? 1260 : 870;   // 점심 ~14:30 · 저녁 ~21:00 안에 시작
      let pool = (ENT[city] || []).filter(([id, p]) => p.kind === 'restaurant' && !usedPlaces.has(id) && !(AV.raw && isRaw(p.tg)));
      if (SEEN.size) { const fresh = pool.filter(([id]) => !SEEN.has(id)); if (fresh.length) pool = fresh; }   // 11/22 Lv2+: 지난번 간 식당 빼기
      if (AV.queue) { const calm = pool.filter(([id]) => !busyFood(id)); if (calm.length) pool = calm; }   // 줄 서는 맛집 빼기 = 유명한 식당(fame 2 이상) 먼저 거름
      // 11/26 R1: 그날 앞 식당(조각 속 일반 장소 포함) 끝 + 180분 전에는 시작 안 함. 미뤄도 끼니 시간대(lim)를 넘으면 이 끼니는 건너뜀(앞 식당이 그 끼니 구실 — 이름만 끼니로 고침)
      const lastR = DAYIT.filter(x => kOf(x) === 'restaurant' && isStopX(x)).sort((a, b) => b.e - a.e)[0];
      const lastF = DAYIT.filter(x => foodX(PL[x.pid]) === 'f' && isStopX(x)).sort((a, b) => b.e - a.e)[0];   // 11/28 G1 R1b 먹거리 거리·시장 뒤 90분
      const minR = Math.max(lastR ? lastR.e + DAYRULE.restGapMin : 0, lastF ? lastF.e + DAYRULE.foodGapMin : 0);
      const WL = ['브런치', '점심', '저녁'], skipWith = x => {   // 이 끼니는 건너뜀: 앞 식당이 그 끼니 구실 — 이름만 끼니로 고침
        if (x.k !== 'f') { x.k = 'f'; x.n = WL[Math.max(0, mealWin(x.s))] + ' — ' + PL[x.pid].n; delete x.meal; }
        return { items: [], end: t, loc: at, pos: undefined, warn: [] };
      };
      const occ = w => DAYIT.find(x => kOf(x) === 'restaurant' && isStopX(x) && mealWin(x.s) === w) || DAYIT.find(x => isStopX(x) && foodX(PL[x.pid]) === 'f' && mealWin(x.s) === w && x.e - x.s >= 45);   // R6 같은 끼니 창에 이미 있는 식당 (11/28 G1: 45분 넘게 머무는 먹거리 거리·시장·술집 골목도 그 끼니로 셈)
      if (minR > lim) return skipWith(lastR && lastF ? (lastR.e >= lastF.e ? lastR : lastF) : lastR || lastF);
      { const o0 = occ(kind === '브런치' ? 0 : kind === '점심' ? 1 : 2); if (o0) return skipWith(o0); }
      // 11/24: 지금 선 곳에서 실제 20분 안 · 가까운 순(+ 고정 난수로 조금 섞음, 테마 식당 먼저)
      const from = posFrom(at), lf = leftNow(at);
      const pick = (kd, tMin, onlyMorn, avoid) => {
        const dayR = DAYIT.filter(x => kOf(x) === 'restaurant' && isStopX(x)), wn = kd === '브런치' ? 0 : kd === '점심' ? 1 : 2;
        const near = pool.filter(([id, p]) => (!onlyMorn || morningOK(p)) && (!avoid || !dayR.some(x => sameFood(PL[x.pid], p)))).map(([id, p]) => [id, p, leg(from, id)]).filter(x => x[2].m <= 20).map(x => [x, x[2].m + (lf.has(cl(x[0])) ? 10 : 0) + rand() * 8 - (thHit(x[1].th) ? 30 : 0)]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
        for (const late of [false, true]) for (const [id, p, L] of near) {   // 11/28 G1: 1차 = 제시각에 여는 식당(문 열기 20분 넘게 기다리지 않음), 없으면 2차 = 기다려야 하는 식당
          const go = L.m, t0 = Math.max(t + go, tMin, minR, wn === 2 ? MEALWIN.dinnerFrom : wn === 1 ? DAYRULE.morningBefore : 0);
          if (t0 < DAYRULE.morningBefore && !morningOK(p)) continue;   // R2
          const o = openAt(p, date, t0, p.st || 60); if (!o.ok || o.start > lim || mealWin(o.start) !== wn) continue;   // R6 끼니 창
          if (!late && o.start > t0 + 20) continue;
          const dur = o.end ? Math.min(p.st || 60, o.end - o.start) : (p.st || 60); if (dur < 30) continue;   // 닫는 시각을 넘기지 않게 식사 시간을 줄임 (11/13)
          usedPlaces.add(id);
          const items = []; if (go) items.push(mvItem(id, o.start - go, L, true));
          items.push({ k: 'f', s: o.start, e: o.start + dur, n: kd + ' — ' + p.n, sh: p.sh || p.n, l: p.l, say: p.say || '', q: p.q, ck: o.unknown ? 'no' : 'ok', info: p.oTx ? [['영업', p.oTx]] : null, pid: id, oh: o.ran, _ml: kd });
          return { items, end: o.start + dur, loc: cl(id), pos: id, warn: o.unknown ? [{ lv: 'amber', ref: p.sh || p.n, t: (p.sh || p.n) + ' 영업시간 전날 확인' }] : [] };
        }
        return null;
      };
      // 11/26 R2: 11:00 전 식사는 아침 메뉴 식당만 → 없으면 11:00 이후 점심으로 미룸
      const run = (kd, tm, om) => pick(kd, tm, om, true) || pick(kd, tm, om, false);   // R7 같은 음식 아닌 식당 먼저, 없으면 허용
      let r = kind === '브런치' ? run('브런치', 0, true) : run(kind, 0, false);
      if (!r && kind === '브런치') { kind = '점심'; const o1 = occ(1); if (o1) return skipWith(o1); r = run('점심', DAYRULE.morningBefore, false); }
      if (r) return r;
      const area = D.clName[at] || '근처';
      // 리뷰 11/26: '현장 선택' 자리도 R1·R2·R6을 따름 — 앞 식당 끝 + 180분 · 점심은 11:00부터 · 저녁은 17:00부터. 끼니 시간대를 넘으면 앞 식당이 그 끼니
      const s0 = Math.max(t, minR, kind === '점심' ? DAYRULE.morningBefore : kind === '저녁' ? MEALWIN.dinnerFrom : 0);
      if (s0 > lim && lastR) return skipWith(lastR);
      const ps = s0 > lim ? t : s0;
      return { items: [{ k: 'f', s: ps, e: ps + 60, n: kind + ' — ' + area + ' 근처', sh: kind, say: '가서 고르기 · 줄이 길면 옆 가게로', q: D.clQ[at] || area }], end: ps + 60, loc: at, warn: [] };
    }

    // 옆 도시(교토 등) 가는 날 수 — 옆 도시가 없는 곳(도쿄)은 0
    const middle = N - 2, kyotoDays = !C.side || middle <= 0 ? 0 : Math.min(middle, Math.max(1, Math.round(middle * (G === 'HS' ? 0.6 : 0.45))));
    const kyotoIdx = new Set(); if (!KX) for (let i = 0; i < kyotoDays; i++) kyotoIdx.add(2 + i * 2 <= N - 1 ? 2 + i * 2 : 2 + i);
    if (SW && kyotoIdx.has(SW.from)) {   // 리뷰 11/25: 숙소 옮기는 날엔 교토 당일치기를 넣지 않음 → 다른 중간 날로
      kyotoIdx.delete(SW.from); let j = 2; while (j < N && (kyotoIdx.has(j) || j === SW.from)) j++;
      if (j < N) kyotoIdx.add(j); else assumed.push(C.side + ' 당일치기 넣을 날이 모자라요 · 숙소 옮기는 날과 겹쳐서 뺐어요');
    }
    // 11/23 KX: 날마다 일어나는 도시(wake) · 자는 도시(sleep) · 노는 도시(play). 당일치기 도시는 짐 옮기지 않는 중간 날에 하나씩(2·4·…일째 먼저)
    const KXD = {};
    if (KX) {
      for (let i = 1; i <= N; i++) { const wake = i === 1 ? null : KX.stays[i - 2], sleep = i < N ? KX.stays[i - 1] : null; KXD[i] = { wake, sleep, move: i > 1 && i < N && wake !== sleep, home: i === 1 ? (sleep || KX.cities[0]) : wake }; KXD[i].play = KXD[i].move ? sleep : KXD[i].home; }
      const free = []; for (let i = 2; i < N; i++) if (!KXD[i].move) free.push(i);
      const order = free.filter(i => i % 2 === 0).concat(free.filter(i => i % 2 === 1));
      if (KRM) { const left = order.slice();   // 11/25 KRM: 당일치기 = 그 도시에서 가장 가까운 숙소 도시에서 자는 날(기차 시간 순, 같으면 2·4…일째 먼저)
        KX.trips.forEach(c => { if (!left.length) { assumed.push(c + ' 당일치기 넣을 날이 모자라요 · 박 수를 늘리면 들어가요'); return; } let bi = 0, bm = 1e9; left.forEach((d, j) => { const m = krRoute(KX.info[KXD[d].home].key, KX.info[c].key).m; if (m < bm) { bm = m; bi = j; } });
          if (bm > 150) { assumed.push(c + ' 당일치기는 멀어서 뺐어요 · ' + c + '에서 자는 밤을 넣어 주세요'); return; } KXD[left.splice(bi, 1)[0]].play = c; }); }
      else KX.trips.forEach((c, k) => { if (order[k] != null) KXD[order[k]].play = c; else assumed.push(c + ' 당일치기 넣을 날이 모자라요 · 박 수를 늘리면 들어가요'); });
      if (DT && KX.cities.length > 1) assumed.push('당일치기 여행은 ' + KXD[1].home + '만 짰어요');
    }
    /* 11/28 G2 대표 명소 자동 배치 — 처음 가는 사람(레벨 1 또는 미입력)이 '자연 속 산책'·'전시·문화·역사'·'유명한 곳은 꼭'을 골랐고 직접 고른 장소(must)가 없으면,
       그 도시 대표 명소(해당 꼬리표 + fame 2 이상, 여러 취향에 걸릴수록 · 유명할수록 먼저)를 중간 날마다 하나씩 그날 첫 일정으로 우선 배치(경주 불국사·석굴암, 도쿄 센소지·스카이트리, 서울 경복궁·종묘).
       영업시간·일몰·하루 장소 수 규칙은 그대로 — 못 넣으면 말없이 건너뜀(AUTOM). 도시가 여러 개면 날마다 그날 노는 도시에서 */
    if (!BLANK && !Object.keys(MUSTD).length && LV <= 1 && (PN || PC_ || PF)) {
      const dayCity = i => KX ? KXD[i].play : kyotoIdx.has(i) ? C.side : C.main, byCity = {};
      for (let i = DT ? 1 : 2; i <= (DT ? 1 : N - 1); i++) { const c = dayCity(i); if (c) (byCity[c] = byCity[c] || []).push(i); }
      Object.keys(byCity).forEach(c => {
        const sc = p => (PN && (p.tg || []).includes('자연·산책') ? 1 : 0) + (PC_ && (p.tg || []).includes('전시·문화') ? 1 : 0) + (PF ? 1 : 0);
        const L = Object.keys(PL).filter(id => { const p = PL[id]; return p.city === c && SEE[p.kind] && !foodX(p) && !(p.th || []).includes('park') && (p.fame || 0) >= 2 && sc(p) > 0 && !usedPlaces.has(id) && !banSet.has(id) && !SEEN.has(id); })
          .map(id => [sc(PL[id]) * 10 + (PL[id].fame || 0) * 3 + rand() * 4, id]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
        byCity[c].forEach(di => { const dd = new Date(start); dd.setDate(start.getDate() + di - 1);
          const mvK = SW && di === SW.from ? SW.B.key : KX && KXD[di] && KXD[di].move ? KX.info[KXD[di].sleep].key : '';   // 11/29 E1: 숙소 옮기는 날 = 새 숙소 근처(25분 안) 명소만 — 짐 맡기고 옛 동네로 되돌아가던 것(신주쿠 → 아사쿠사 짐 → 도쿄도청)
          const id = L.find(x => !AUTOM.has(x) && (!mvK || leg(mvK, x).m <= 25) && openAt(PL[x], dd, 660, Math.min(PL[x].st || 60, 120)).ok);   // 11/28 R2: 그날 휴무·기간 아닌 곳은 건너뜀(월요일 휴무 박물관 등)
          if (id) { (MUSTD[di - 1] = MUSTD[di - 1] || []).push(id); AUTOM.add(id); usedPlaces.add(id); } });
      });
    }
    /* 11/29 T 테마 '이것만은 꼭!' 4개(가상 베타 2차 보드 7번) — trad(전통·사찰·한옥)·sea(바다·수족관) = 장소 테마 꼬리표(th)라 기존 테마 규칙(조각 +9 · 그날 한 곳 PREFS)으로 들어감.
       park(테마파크) = 중간 날 하루를 그 파크에서 하루 종일(문 열 때 → 닫기 전 · 아이·어르신 18:30까지, 점심·저녁은 파크 안) · show(공연) = 중간 날 하나에 자동 대표 일정처럼 우선 배치(공연 시각 = 장소 영업시간, 못 넣으면 말없이 건너뜀).
       장소 = th에 'park'·'show'가 달린 곳(공식 출처로 넣은 곳 — 데이터구조 add_venues_1129.py). 그 도시에 없으면 아무 일 없음. 숙소 옮기는 날·당일치기 도시 날은 안 씀 */
    const PARKD = {};
    if (!BLANK && !DT && (THM.has('park') || THM.has('show'))) {
      const dCity = i => KX ? KXD[i].play : kyotoIdx.has(i) ? C.side : C.main, free = i => !(MUSTD[i - 1] || []).some(id => !AUTOM.has(id)) && !(SW && SW.from === i) && !(KX && KXD[i] && (KXD[i].move || KXD[i].play !== KXD[i].home));
      const dd = i => { const x = new Date(start); x.setDate(start.getDate() + i - 1); return x; };
      if (THM.has('park')) for (let i = 2; i < N; i++) { if (!free(i)) continue; const c = dCity(i), id = Object.keys(PL).find(id => PL[id].city === c && (PL[id].th || []).includes('park') && !banSet.has(id) && !usedPlaces.has(id) && openAt(PL[id], dd(i), 600, 360).ok); if (id) { PARKD[i] = id; usedPlaces.add(id); break; } }
      if (THM.has('show')) for (let i = N - 1; i >= 2; i--) { if (PARKD[i] || !free(i)) continue; const c = dCity(i), id = Object.keys(PL).find(id => PL[id].city === c && (PL[id].th || []).includes('show') && !banSet.has(id) && !usedPlaces.has(id) && !SEEN.has(id) && (PL[id].h ? openAt(PL[id], dd(i), toMin((PL[id].h.o || [['19:00']])[0][0]), 60).ok : true)); if (id) { (MUSTD[i - 1] = MUSTD[i - 1] || []).push(id); AUTOM.add(id); usedPlaces.add(id); break; } }
    }
    const days = [], notes = {}, TT = new Set(); let carry = 0;   // TT = 앞 날짜 제목(G3: 같은 제목 반복 금지)
    if (SW) SW.tbA = TB;
    const swTB = () => {   // 두 번째 숙소 ↔ 공항·역 (표에 없으면 첫 숙소 값 + 두 숙소 사이 시간, 추정)
      const k = SW.B.bkey, add = SW.B.key !== k ? mins(k, SW.B.key) : 0; let v = null;
      if (!DOM && apK) v = (C.toBase[apK] || {})[k];
      else if (R && C.modes && C.modes[mode]) v = ((C.modes[mode].toBase || {})[R.to] || {})[k];
      return v ? [v[0] + add, v[1] + (add ? ' + 전철' : '')] : SW.tbA ? [SW.tbA[0] + mins(SW.A.key, SW.B.key), SW.tbA[1] + ' (추정)'] : SW.tbA;
    };
    const fmtD = d => (d.getMonth() + 1) + '. ' + d.getDate() + ' ' + WDK[d.getDay()];
    /* 12/7 W5 방한 탑승권: 해외 공항 ↔ 한국(·일본) 공항 비행 = 한국어판과 같은 fly 항목. input.wfrom = 오는 비행기 출발 공항 · input.wto = 돌아가는 비행기 도착 공항(없으면 wfrom)
       시각은 각 공항 현지 시각 → 시간대(WAP tz)로 실제 비행 시간 계산. 일정 줄(s·e) = 한국 시각(첫날 0시 전 출발이면 0시로) · 탑승권 = ls(현지 출발)·le(현지 도착)·ld/led(날짜 차)·fd(비행 분)·fdt(출발 날짜가 다르면) */
    const WCODE = v => { v = String(v || '').toUpperCase().replace(/[^A-Z]/g, ''); return v.length === 3 ? v : ''; };
    const WFROM = INB ? WCODE(input.wfrom) : '', WTO = INB ? WCODE(input.wto) || WFROM : '';
    const wFly = (inn, date, kc, kn, t0) => {   // inn = 첫날(해외 → 도착 공항) · t0 = 한국 쪽 시각(분: 첫날 도착 · 마지막 날 출발)
      const code = inn ? WFROM : WTO, w = WAP[code], nm = code ? (w ? w[2] : code) : inn ? '출발 공항' : '도착 공항', K = 540, ow = w ? tzOff(w[0], date) : null, o = ow == null ? K : ow;
      const f = inn ? fo : fb, lt = hm(inn ? f.dep : f.arr), fno = inn ? fnoOut : fnoBack;
      const fd = lt ? (inn ? flyMin(toMin(lt), t0, o, K) : flyMin(t0, toMin(lt), K, o)) : 0;
      const x = { k: 'x', s: inn ? Math.max(0, t0 - fd) : t0, e: inn ? t0 : t0 + fd, fly: inn ? [code || '—', nm, kc, kn] : [kc, kn, code || '—', nm], fno: fno || undefined,
        n: '비행기 · ' + (inn ? nm + ' → ' + kn : kn + ' → ' + nm) + (fno ? ' ' + fno : ''), mv: '비행기', wi: 1, fd: fd || undefined };
      if (inn) { x.ls = lt || ''; const ld = lt ? Math.floor((t0 - fd - K + o) / 1440) : 0; if (ld) { x.ld = ld; const dd = new Date(date); dd.setDate(dd.getDate() + ld); x.fdt = fmtD(dd); } }
      else { x.le = lt || ''; const led = lt ? Math.floor((t0 + fd - K + o) / 1440) : 0; if (led) x.led = led; }
      return x; };
    for (let i = 1; i <= N; i++) {
      const date = new Date(start); date.setDate(start.getDate() + i - 1);
      if (KX) { const x = kxSet(KXD[i].home); if (i === 1 || i === N) TB = x.tb; }
      const SWD = swOf(i); if (SWD) { swSet(SW[SWD.home]); if (i === N) TB = SWD.home === 'B' ? (SW.tbB || (SW.tbB = swTB())) : SW.tbA; }
      const city = KX ? KXD[i].play : kyotoIdx.has(i) ? C.side : C.main;
      AWAYD = KX ? city !== KXD[i].home : city === C.side;   // 11/28 R2: 오늘 노는 도시 ≠ 숙소 도시 (어르신 45분 제한에서 '그날 첫 이동' 제외용)
      const away = KX ? city !== KXD[i].home && !KXD[i].move : city === C.side;   // 숙소 도시 밖으로 당일치기 (예전: 교토 가는 날)
      RETC = null; OLDCL = ''; NIGHTRES = (likes.has('@night') || likes.has('술집·밤')) && !CK && !CS && i < N; NEARW = i === N && !DT && TB && TB[0] >= 30 ? 2.5 : 1;   // 11/28 G8 (해운대 숙소 → 남포 구경 → 짐 찾으러 43분 → 부산역 45분): 숙소가 역·공항에서 30분 넘게 멀면 마지막 날은 숙소 근처 먼저
      PLACE_CAP = i === 1 && !DT ? (F ? 5 : 4) : PLACE_CAP0;   // 11/28 G5 도착일 가볍게 [판단: 도착일 장소 11~14곳이 과하다는 지적 3건 — 입국·짐·체크인에 시간이 가므로 알차게 5 · 여유롭게 4]
      ate.l = ate.d = ate.b = false; fd.m = fd.c = 0; mustQ = (MUSTD[i - 1] || []).slice(); DAYMUST = mustQ.slice();
      const it = [], nt = []; let t, at = base; const blocks = []; POS = base; DAYIT = it;
      // 11/24: 숙소로 돌아가는 길 = 지금 선 곳(장소) → 숙소 동네 중심. 이미 숙소면 null
      let HF = null;   // 11/28 G8 마지막 날 '역 보관함' 방식(백도어: backDom이 켬 — 체크아웃 → 역 → 짐 보관함 → 역 근처 구경 → 역에서 출발)
      const backL = () => { const f = posFrom(at); return f === base ? null : leg(f, base); };
      const backMv = (pre, n) => { if (HF) return 0; const L = backL(); if (!L || !L.m) { at = base; POS = base; return 0; } it.push({ k: 'm', s: t, e: t + L.m, mode: L.walk ? 'walk' : 'train', n, mv: pre + mnTx(L.m) + (L.est ? ' (추정)' : ''), to: BQ }); t += L.m; at = base; POS = base; return L.m; };
      const push = arr => arr.forEach(x => { it.push(x); const p = x.pid && PL[x.pid]; if (p && p.kind === 'cafe') fd.c++; else if (x.k === 'f' || (p && FOODK[p.kind])) fd.m++; });   // 11/24 #9 하루 식사·카페 수 — 카페는 종류로 먼저 셈('점심 — 카페'를 식사로 세던 어긋남 고침)
      /* 11/24 하루 순서 최적화 (중간 날): 조각을 다 고른 뒤, 고정 일정(기상·숙소 휴식·체크인·이름 없는 식사·자유 시간) 사이의 장소들을
         이동 합이 가장 짧게 다시 줄 세움 — 옮기기(relocate) + 뒤집기(2-opt)를 더 못 줄일 때까지. 지키는 것: 영업시간·휴무(openAt) · 밤 전용 17:30 이후 ·
         아침 전용 정오 전 · 점심 09:30~13:30 · 저녁 17:30~20:00(원래 더 늦었으면 그 시각까지 · 원래보다 이르게는 12:00·18:30 전으로 안 당김) · 밤 조각 아닌 곳은 원래보다 늦게 18:00 넘기지 않음 ·
         다음 고정 일정 시각(끝 구간은 원래 숙소 도착 시각)을 넘기지 않음. 3분 넘게 줄 때만 바꿈 · 난수 없음(같은 입력 = 같은 결과) */
      const reseqDay = () => {
        const isStop = x => !!(x.pid && PL[x.pid] && !x.fly && x.k !== 'm');
        const fixPos = (x, p) => x.k === 'p' && /숙소|체크/.test(x.sh || x.n || '') ? base : p;
        const MLF = { 점심: [570, 870, 720], 브런치: [570, 870, 720], 저녁: [1050, 1260, 1110] };
        let k = 0, pos = base; const out = [];
        while (k < it.length) {
          const x = it[k];
          if (x.k !== 'm' && !isStop(x)) { out.push(x); pos = fixPos(x, pos); k++; continue; }
          let j = k; while (j < it.length && (it[j].k === 'm' || isStop(it[j]))) j++;
          const run = it.slice(k, j), S = run.filter(isStop), nx = it[j] || null;
          const done = () => { out.push(...run); if (S.length) pos = S[S.length - 1].pid; if (nx && fixPos(nx, '') === base && run.length && run[run.length - 1].k === 'm') pos = base; k = j; };
          if (S.length < 2) { done(); continue; }
          const P0 = pos, T0 = run[0].s, toBase = !nx || fixPos(nx, '') === base, lastCl = toBase ? '' : cl(S[S.length - 1].pid);
          const tail = run[run.length - 1].k === 'm' ? run[run.length - 1] : null;
          const Te = nx ? nx.s : (tail ? tail.e : S[S.length - 1].e + leg(S[S.length - 1].pid, base).m);
          const st = S.map(x => { const ml = (/^(점심|저녁|브런치) — /.exec(x.n || '') || [])[1] || (x.k === 'f' && x.meal) || '', w = MLF[ml];
            return { x, pid: x.pid, stay: x.e - x.s, s0: x.s, ml, w: w && [w[0], Math.max(w[1] - 60, x.s)], floor: w ? Math.min(x.s, w[2]) : 0, night: !!(x._sl && x._sl.includes('night')) || x.s >= 1080 || x.tw === 'night' }; });
          const sim = ord => {
            let t1 = T0, p = P0, cost = 0, wait = 0; const pl = [], left = new Set();
            for (const s of ord) {
              const L = leg(p, s.pid); const arr = t1 + L.m; cost += L.m;
              const c0 = clOf(p), c1 = cl(s.pid); if (c1 !== c0) { if (left.has(c1) && c1 !== base) cost += L.walk ? 4 : 15; left.add(c0); }   // 떠난 동네로 다시 = 전철 +15분 · 걸어서 +4분으로 셈(한 동네는 몰아서)
              const o = openAt(PL[s.pid], date, Math.max(arr, s.floor), s.stay); if (!o.ok) return null;
              const s1 = o.start; if (o.end && s1 + s.stay > o.end + 1) return null;
              if (s.x.tw === 'night' && s1 < 1050) return null; if (s.x.tw === 'morning' && s1 >= 720) return null;
              if ((!DAYMUST.includes(s.pid) || CK || CS) && twOf(PL[s.pid], false) !== 'night' && darkAt(PL[s.pid], s1, date)) return null;   // 원래 시각보다 늦어질 때만 막음(원래 순서까지 막으면 순서 최적화가 통째로 꺼져 되돌아가기가 늘었음)   // 11/28 G4 일몰 뒤 야외 (실제 동작: 원래 순서여도 막음 — 구성 단계 runSteps가 이미 걸러서 보통 안 걸림)
              if (s.w && (s1 < s.w[0] || s1 > s.w[1])) return null;
              if (!s.w && !s.night && s1 >= 1080 && s1 > s.s0) return null;
              wait += s1 - arr; pl.push({ s, L, from: p, dep: t1, s1, o }); t1 = s1 + s.stay; p = s.pid;
            }
            let eL = null; if (toBase) { eL = leg(p, base); t1 += eL.m; cost += eL.m; } else if (cl(p) !== lastCl) return null;
            if (t1 > Te) return null;
            if (seqViol(out.concat(pl.map(q => ({ k: 'p', pid: q.s.pid, s: q.s1, e: q.s1 + q.s.stay })), it.slice(j)))) return null;   // 11/26 R1·R2·R3: 순서를 바꿔도 식당 간격·아침 메뉴·카페 연속이 깨지면 안 씀
            return { cost: cost + wait * 0.3, trav: cost, pl, t1, eL, last: p };
          };
          const r0 = sim(st); if (!r0) { done(); continue; }
          let best = r0, cur = st;
          // 옮기기(1~3곳 묶음, or-opt) + 뒤집기(2-opt) — 더 못 줄일 때까지
          const ORDER = () => { for (let g = 0, imp = true; imp && g < 60; g++) {
            imp = false;
            const n = cur.length, tryO = o => { const r = sim(o); if (r && r.cost < best.cost - 0.01) { best = r; cur = o; imp = true; return true; } return false; };
            for (let L = 1; L <= 3 && !imp; L++) for (let a = 0; a + L <= n && !imp; a++) for (let b = 0; b <= n - L && !imp; b++) { if (b === a) continue; const o = cur.slice(), seg = o.splice(a, L); o.splice(b, 0, ...seg); tryO(o); }
            for (let a = 0; a < n - 1 && !imp; a++) for (let b = a + 1; b < n && !imp; b++) { const o = cur.slice(0, a).concat(cur.slice(a, b + 1).reverse(), cur.slice(b + 1)); tryO(o); }
          } };
          ORDER();
          // 순서를 정한 뒤 식사(meal()이 고른 식당)만: 앞·뒤 장소 사이에서 더 가까운 식당으로 바꿔 봄(같은 도시 · 그 시각 영업 · 테마 식당이었으면 테마 식당끼리 · 피할 것 그대로)
          let swapped = 0, chg = false;   // 11/29 chg = 장소를 맞바꿨음 → 아래 '원래 순서로 되돌리기'를 하지 않음(되돌리면 빠진 장소의 잠금만 풀려 다른 날 또 나왔음)
          cur.forEach((s, q) => {
            if (!s.x._ml || !s.ml) return;
            const pv = q ? cur[q - 1].pid : P0, nxp = q < cur.length - 1 ? cur[q + 1].pid : toBase ? base : null, ct = PL[s.pid].city, th = thHit(PL[s.pid].th);
            const dt = id => leg(pv, id).m + (nxp ? leg(id, nxp).m : 0), d0 = dt(s.pid);
            const cand = Object.keys(PL).filter(id => { const p = PL[id]; return p.kind === 'restaurant' && p.city === ct && !usedPlaces.has(id) && !SEEN.has(id) && !(AV.raw && isRaw(p.tg)) && !(AV.queue && busyFood(id)) && (!th || thHit(p.th)) && !DAYIT.some(x => isStopX(x) && x.pid !== s.pid && kOf(x) === 'restaurant' && sameFood(PL[x.pid], p)) && dt(id) < d0 - 4; })
              .sort((a, b) => dt(a) - dt(b)).slice(0, 6);
            for (const id of cand) {
              const p = PL[id], o2 = cur.slice(), x2 = { ...s.x, pid: id, n: s.ml + ' — ' + p.n, sh: p.sh || p.n, l: p.l, say: p.say || '', q: p.q, info: p.oTx ? [['영업', p.oTx]] : null, ck: p.h ? 'ok' : 'no' };
              o2[q] = { ...s, x: x2, pid: id, stay: Math.min(s.stay, p.st || 60) < 30 ? s.stay : Math.min(s.stay, p.st || 60) };
              const r = sim(o2); if (r && r.cost < best.cost - 3) { usedPlaces.delete(s.pid); usedPlaces.add(id); best = r; cur = o2; swapped++; chg = true;
                if (!p.h) nt.push({ lv: 'amber', ref: p.sh || p.n, t: (p.sh || p.n) + ' 영업시간 전날 확인' });
                for (let z = nt.length - 1; z >= 0; z--) if (nt[z].ref === (s.x.sh || PL[s.pid].n) && / 영업시간 전날 확인$/.test(nt[z].t)) nt.splice(z, 1);
                break; }
            }
          });
          if (swapped) ORDER();
          /* 11/28 G2 취향 맞바꾸기: 하루에 취향 맞는 구경거리(prefHit)가 PREF_NEED곳 모자라면, 이 구간의 취향 밖 가게·거리·명소 하나를 가까운 취향 맞는 곳으로 바꿔 봄(같은 도시 · 안 쓴 곳 · 돌아가는 길 +25분 안 · sim = 영업시간·끼니·일몰 규칙 그대로 통과해야 · 하루 이동이 18분 넘게 늘지 않을 때만) */
          if (PREF_NEED && !BLANK && !KRM) {
            const dayHit = () => out.concat(it.slice(j)).filter(x => isStop(x) && prefHit(PL[x.pid])).length + cur.filter(s => prefHit(PL[s.pid])).length;
            const RK = { shop: 0, street: 1, sight: 2, museum: 3, event: 3, cafe: 4 };
            for (let g = 0; g < 3 && dayHit() < PREF_NEED; g++) {
              let ok1 = false;
              const order = cur.map((s, q) => q).filter(q => { const s = cur[q], p = PL[s.pid]; return !s.ml && !DAYMUST.includes(s.pid) && s.x.k !== 'f' && RK[p.kind] != null && !prefHit(p) && !s.x.tw; }).sort((a, b) => RK[PL[cur[a].pid].kind] - RK[PL[cur[b].pid].kind]);
              for (const q of order) {
                const s = cur[q], pv = q ? cur[q - 1].pid : P0, nxp = q < cur.length - 1 ? cur[q + 1].pid : toBase ? base : null, ct = PL[s.pid].city;
                const dt = id => leg(pv, id).m + (nxp ? leg(id, nxp).m : 0), d0 = dt(s.pid);
                const cands = Object.keys(PL).filter(id => { const p = PL[id]; return p.city === ct && !(p.th || []).includes('park') && !usedPlaces.has(id) && !SEEN.has(id) && !banSet.has(id) && prefHit(p) && dt(id) <= d0 + 25; })
                  .map(id => [(PF ? 2 : 1) * (PL[id].fame || 0) + (thHit(PL[id].th) ? 3 : 0) - dt(id) / 8, id]).sort((a, b) => b[0] - a[0]).slice(0, 6);
                for (const [, id] of cands) { const p = PL[id], tw = twOf(p, false);
                  for (const sy of [Math.min(p.st || 60, 90), 45]) {
                    const stay = stayCap(p, sy), x2 = { k: 'p', s: s.x.s, e: s.x.s + stay, n: p.n, sh: p.sh || p.n, l: p.l, say: p.say || '', q: p.q, ck: p.h ? 'ok' : 'no', info: p.oTx ? [['영업', p.oTx]] : null, pid: id, tw: tw || undefined, _sl: null };
                    const o2 = cur.slice(); o2[q] = { x: x2, pid: id, stay, s0: s.s0, ml: '', w: null, floor: 0, night: s.night || tw === 'night' };
                    const r = sim(o2); if (!r || r.cost > best.cost + 18) continue;
                    usedPlaces.delete(s.pid); usedPlaces.add(id); best = r; cur = o2; ok1 = true; chg = true;
                    for (let z = nt.length - 1; z >= 0; z--) if (nt[z].ref === (s.x.sh || PL[s.pid].n) && / 영업시간 전날 확인$/.test(nt[z].t)) nt.splice(z, 1);
                    if (!p.h) nt.push({ lv: 'amber', ref: p.sh || p.n, t: (p.sh || p.n) + ' 영업시간 전날 확인' });
                    break; }
                  if (ok1) break; }
                if (ok1) break; }
              if (!ok1) break; else ORDER();
            }
          }
          /* 11/29 E2 취향마다 한 곳 맞바꾸기 — 위(주제 취향 PREF_NEED)와 같은 방식을 카페·쇼핑·골목까지: 그날(이 구간 앞뒤 포함) 아직 없는 낮 취향마다, 이 구간에서 고른 어떤 취향에도 안 맞는 한 곳을 그 취향 장소로(돌아가는 길 +25분 안 · 이동 +18분 안 · sim 규칙 통과 · 카페는 하루 상한 안) */
          if (PREFS.length && !BLANK && !KRM) {
            const dayL = () => out.concat(it.slice(j)).filter(isStop).concat(cur.map(s => ({ pid: s.pid })));
            const anyPref = p => PREFS.some(q => q.f(p));
            for (const q0 of unmet(dayL()).filter(q => !q.night)) {
              if (q0.k === 'cafe' && dayL().filter(x => PL[x.pid] && PL[x.pid].kind === 'cafe').length >= CAFE_MAX) continue;
              let ok1 = false;
              const order = cur.map((s, q) => q).filter(q => { const s = cur[q], p = PL[s.pid]; return !s.ml && !DAYMUST.includes(s.pid) && s.x.k !== 'f' && p.kind !== 'restaurant' && !s.x.tw && (!anyPref(p) || PREFS.every(z => !z.f(p) || dayL().filter(x => PL[x.pid] && z.f(PL[x.pid])).length >= 2)); });
              for (const q of order) {
                const s = cur[q], pv = q ? cur[q - 1].pid : P0, nxp = q < cur.length - 1 ? cur[q + 1].pid : toBase ? base : null, ct = PL[s.pid].city;
                const dt = id => leg(pv, id).m + (nxp ? leg(id, nxp).m : 0), d0 = dt(s.pid);
                const cands = Object.keys(PL).filter(id => { const p = PL[id]; return p.city === ct && p.kind !== 'restaurant' && p.kind !== 'hub' && !usedPlaces.has(id) && !SEEN.has(id) && !banSet.has(id) && q0.f(p) && !(p.th || []).includes('park') && !(CK && adultP(p)) && dt(id) <= d0 + 25; })
                  .map(id => [(PL[id].fame || 0) * (G[0] === 'H' ? 1 : -0.5) + (thHit(PL[id].th) ? 3 : 0) - dt(id) / 8, id]).sort((a, b) => b[0] - a[0]).slice(0, 6);
                for (const [, id] of cands) { const p = PL[id], tw = twOf(p, false);
                  for (const sy of [Math.min(p.st || 60, 90), 45]) {
                    const stay = stayCap(p, sy), x2 = { k: 'p', s: s.x.s, e: s.x.s + stay, n: p.n, sh: p.sh || p.n, l: p.l, say: p.say || '', q: p.q, ck: p.h ? 'ok' : 'no', info: p.oTx ? [['영업', p.oTx]] : null, pid: id, tw: tw || undefined, _sl: null };
                    const o2 = cur.slice(); o2[q] = { x: x2, pid: id, stay, s0: s.s0, ml: '', w: null, floor: 0, night: s.night || tw === 'night' };
                    const r = sim(o2); if (!r || r.cost > best.cost + 18) continue;
                    usedPlaces.delete(s.pid); usedPlaces.add(id); best = r; cur = o2; ok1 = true; chg = true;
                    for (let z = nt.length - 1; z >= 0; z--) if (nt[z].ref === (s.x.sh || PL[s.pid].n) && / 영업시간 전날 확인$/.test(nt[z].t)) nt.splice(z, 1);
                    if (!p.h) nt.push({ lv: 'amber', ref: p.sh || p.n, t: (p.sh || p.n) + ' 영업시간 전날 확인' });
                    break; }
                  if (ok1) break; }
                if (ok1) break; }
              if (ok1) ORDER();
            }
          }
          /* 빈 시간 채우기: 줄여서 생긴 빈 시간(또는 원래 있던 빈 시간)이 75분 넘으면, 앞·뒤 장소 사이 돌아가는 길이 20분 안이고 하루 이동이 14분 넘게 늘지 않는 구경거리 하나를 끼움
             (명소·박물관·거리·쇼핑·행사만 — 식당·카페·시장·술집은 하루 식사 상한 규칙과 겹치지 않게 안 넣음). 취향 점수(pscore) 높은 곳 먼저 */
          let added = 0;
          for (let round = 0; round < 3; round++) {
            let hit = false;
            for (let q = 0; q <= cur.length && !hit; q++) {
              const pe = q ? best.pl[q - 1].s1 + cur[q - 1].stay : T0, pv = q ? cur[q - 1].pid : P0, nxp = q < cur.length ? cur[q].pid : toBase ? base : null;
              const ns = q < cur.length ? best.pl[q].s1 : Te - (toBase ? leg(pv, base).m : 0), idle = ns - pe - (q < cur.length ? leg(pv, nxp).m : 0);
              if (idle < 75) continue;
              const dt = id => leg(pv, id).m + (nxp ? leg(id, nxp).m - leg(pv, nxp).m : 0), sl = pe < 720 ? 'am' : pe < 1050 ? 'pm' : 'night';
              const cands = Object.keys(PL).filter(id => { const p = PL[id]; return SEE[p.kind] || p.kind === 'shop' ? p.city === city && !usedPlaces.has(id) && !SEEN.has(id) && dt(id) <= (SPARSE.has(city) ? 40 : 20) : false; })
                .map(id => [pscore(id, PL[id], sl, cl(pv)) - dt(id) / 6, id]).filter(x => x[0] > -50).sort((a, b) => b[0] - a[0]).slice(0, 8);
              for (const [, id] of cands) {
                const p = PL[id], stay = stayCap(p, Math.min(p.st || 60, 90, idle - dt(id) - 10)); if (stay < Math.min(30, stayCap(p, 30))) continue;   // 11/26 R4 머무는 시간 상한
                if (out.filter(isStopX).length + cur.length + 1 + it.slice(j).filter(isStopX).length > PLACE_CAP) continue;   // 11/26 R5 하루 장소 수 상한 (11/28 G5: 장소 사이가 2시간 넘게 비면 2곳까지 더 — 짧게 머무는 가게 위주 날이 오후 일찍 끝나던 것)
                const tw = twOf(p, false), x = { k: 'p', s: pe, e: pe + stay, n: p.n, sh: p.sh || p.n, l: p.l, say: p.say || '', q: p.q, ck: p.h ? 'ok' : 'no', info: p.oTx ? [['영업', p.oTx]] : null, pid: id, tw: tw || undefined, _sl: null };
                const o2 = cur.slice(); o2.splice(q, 0, { x, pid: id, stay, s0: pe, ml: '', w: null, floor: 0, night: pe >= 1050 || tw === 'night' });
                const r = sim(o2); if (!r || r.trav - best.trav > (SPARSE.has(city) ? 30 : 14)) continue;   // 늘어나는 이동(떠난 동네 다시 들어가는 셈 포함) 14분까지
                best = r; cur = o2; usedPlaces.add(id); added++; hit = true; if (!p.h) nt.push({ lv: 'amber', ref: p.sh || p.n, t: (p.sh || p.n) + ' 영업시간 전날 확인' }); break;
              }
            }
            if (!hit) break;
          }
          if (!added && !chg && (best === r0 || r0.cost - best.cost < 3)) { done(); continue; }
          // 다시 만들기: 장소 사이 이동 줄은 새로, 장소 줄은 시각·끼니 이름·문 여는 시각 표시만 고침
          const nr = []; const refs = new Set(st.map(s => s.x.sh || PL[s.pid].n));
          for (let q = nt.length - 1; q >= 0; q--) if (nt[q].lv === 'red' && refs.has(nt[q].ref) && / 문 열 때 맞춰 도착$/.test(nt[q].t)) nt.splice(q, 1);
          best.pl.forEach(({ s, L, from, dep, s1, o }) => {
            if (L.m > 0) nr.push(s.x.k === 'f' && s.x._ml ? mvItem(s.pid, dep, L, true) : mvItem(s.pid, dep, L));
            const y = { ...s.x, s: s1, e: s1 + s.stay, oh: o.ran || s.x.oh }, p = PL[s.pid];
            if (s.ml) { const lb = s.ml === '저녁' ? '저녁' : s1 < 660 ? '브런치' : '점심'; y.n = lb + ' — ' + p.n; y.k = 'f'; }
            else { y.k = o.opensAt ? 'x' : 'p'; if (o.opensAt) nt.push({ lv: 'red', ref: p.sh || p.n, t: (p.sh || p.n) + ' ' + o.opensAt + ' 문 열 때 맞춰 도착' }); }
            nr.push(y);
          });
          let t1 = best.pl[best.pl.length - 1].s1 + best.pl[best.pl.length - 1].s.stay;
          if (toBase && best.eL && best.eL.m > 0 && (tail || nx)) {   // 숙소로 가는 줄 (끝 구간은 아래 backMv가 다시 붙임)
            const tn = tail || { n: '숙소로', mv: '숙소로 · 약 ' }, pre = String(tn.mv || '숙소로 · 약 ').replace(/약 .*$/, '약 ');
            nr.push({ ...tn, s: t1, e: t1 + best.eL.m, mode: best.eL.walk ? 'walk' : 'train', mv: pre + mnTx(best.eL.m) + (best.eL.est ? ' (추정)' : ''), to: BQ }); t1 += best.eL.m;
          }
          if (nx && t1 < nx.s && nx.k === 'p' && fixPos(nx, '') === base && nx.e != null) nx.s = t1;   // 일찍 돌아오면 숙소 휴식이 그만큼 길어짐
          out.push(...nr); pos = toBase && (tail || nx) ? base : best.last; k = j;
        }
        it.splice(0, it.length, ...out);
        // 끝 구간(숙소로 가는 줄 없음)이면 지금 위치·시각을 새 순서 기준으로
        const lastX = it[it.length - 1]; if (lastX && isStop(lastX)) { t = lastX.e; at = cl(lastX.pid); POS = lastX.pid; } else if (lastX && lastX.e != null) t = Math.max(t, lastX.e);
      };
      const addBlock = (slot, until, cityX) => { const b = place(cityX || city, slot, date, t, at, until); if (!b) return false; push(decorate(b)); nt.push(...b.warn); blocks.push(b.pc.name); t = b.end; at = b.loc; POS = b.pos || b.loc; return true; };
      const decorate = b => { const its = b.items.map(x => ({ ...x })); if (b.alt) { const f = its.find(x => x.k !== 'm'); if (f) f.say = '또는 ' + b.alt.name + (f.say ? ' · ' + f.say : ''); } return its; };
      const flushMust = until => { while (mustQ.length && t < until) { const m = takeMust(date, t, at, until); if (!m) break; push(decorate(m)); nt.push(...m.warn); blocks.push(m.pc.name); t = m.end; at = m.loc; POS = m.pos || m.loc; } };   // 그날 must가 남았으면 빈 시간에 끼움
      // 11/28 G1: 저녁 시작 = 마지막 끼니(식당·먹거리 거리) 끝 + 4시간 30분을 17:30 ~ def(18:00·18:30) 사이로 — 점심이 일러도 저녁이 한참 뒤가 되지 않게. 끼니가 없었으면 def
      const dinnerAt = def => { const le = it.filter(x => isStopX(x) && foodX(PL[x.pid])).reduce((m, x) => Math.max(m, x.e), -1); return le < 0 ? def : Math.min(def, Math.max(DAYRULE.dinnerEarliest, le + DAYRULE.mealGapMax)); };
      const addMeal = kind => { const m = meal(kind, city, date, t, at); push(m.items); nt.push(...m.warn); t = m.end; at = m.loc; POS = m.pos || POS; };
      /* 11/29 T 공연(오늘 must에 공연이 있으면): 회차 시각에 맞춰 출발 — 지금(t) 뒤 회차 중 until 전에 끝나는 첫 회차 → 그 10분 전 도착하게 기다렸다가 넣음 */
      const showGo = until => { const id = mustQ.find(x => PL[x] && PL[x].ss); if (!id) return; const p = PL[id], L = leg(posFrom(at), id).m, ses = (p.ss[WD[date.getDay()]] || p.ss.all || []).map(toMin);
        const S = ses.find(S => S - L - 10 >= t && S + (p.st || 60) <= until); if (S == null) return; t = S - L - 10; flushMust(until); };
      /* 11/29 E4 (가상 베타 2차 q01·q06·q07·q10·q19·q20: 오후 4~5시간 공백) — 다음 고정 시각(until: 저녁·출발)까지 110분 넘게 비면 ① 근처 한 곳 ② 방금 숙소 휴식이면 휴식을 늘림(최대 2시간 반) ③ 그래도 비면 '자유 시간 — 동네'(근처 산책·기념품) */
      const gapFill = (until, slot) => {
        if (until - t < 110) return;
        addBlock(slot || 'pm', until - 10); if (until - t < 110) return;
        const lx = it[it.length - 1];
        if (lx && lx.sh === '숙소 휴식' && lx.e === t) { const ext = Math.max(0, Math.min(until - 20 - t, 150 - (lx.e - lx.s))); lx.e += ext; t += ext; if (until - t < 110) return; }
        const nm = D.clName[at] || baseName, len = until - 20 - t; if (len < 60) return;
        it.push({ k: 'p', s: t, e: t + len, sh: '자유 시간', n: '자유 시간 — ' + nm, say: '근처 산책·기념품', q: D.clQ[at] || nm }); t += len;
      };
      const lateMv = (apK, exit, mv) => { const z = lateArr(apK, exit); if (!z) return; nt.unshift({ lv: z.lv, t: z.t }); if (z.miss && mv) { const tn = z.nb ? '택시·심야버스' : '택시'; Object.assign(mv, { mode: 'car', n: tn, mv: tn + ' · 약 ' + mnTx(mv.e - mv.s) + ' (대략)' }); } };   // 12/3 q11
      /* 12/3 (11/29 남은 것: 야경 취향인데 밤에 한 곳도 없는 날 큰 도시 20% · 작은 도시 41%) — 밤 조각(addBlock 'night')이 영업시간·거리로 못 들어가면
         지금 자리 30분 안의 밤 한 곳(이름·설명에 야경·전망·야시장 등 NIGHT_OK · 밤 전용 영업 · 술 취향이면 술집)을 하나만. 제목(blocks)엔 안 넣음 */
      const barX = p => !!p && (p.kind === 'bar' || (p.tg || []).some(x => x === '술집·밤' || x === '야타이'));
      const nightOne = (until, onlyBar) => {
        const from = posFrom(at), view = likes.has('@night') && !onlyBar, bar = likes.has('술집·밤');
        const cs = Object.keys(PL).filter(id => { const p = PL[id]; if (p.city !== city || usedPlaces.has(id) || SEEN.has(id) || banSet.has(id)) return false;
          const ni = ['sight', 'street', 'event', 'market'].includes(p.kind) && (NIGHT_OK.test([p.n, p.sh, p.say].join(' ')) || twOf(p, false) === 'night');
          return ((view && ni) || (bar && barX(p) && p.kind !== 'restaurant')) && leg(from, id).m <= (onlyBar ? 20 : 30); }).sort((a, b) => leg(from, a).m - leg(from, b).m).slice(0, 8);
        for (const id of cs) { const p = PL[id], r = tryPiece({ id: 'must:night:' + id, name: p.sh || p.n, steps: [{ place: id, stay: Math.min(p.st || 60, 60) }], auto: 1 }, date, t, at);   // 'must:' = 하루 장소 수 상한 예외(밤 한 곳)
          if (r && !r.fail && r.end <= until) { usedPlaces.add(id); push(r.items); nt.push(...r.warn); t = r.end; at = r.loc; POS = r.pos || r.loc; return true; } }
        return false;
      };
      /* 술 취향인데 밤 조각이 온천·야경 등으로 끝나 술집이 0곳이면 21:45 전까지 20분 안 술집 한 곳(2차) */
      const nightGo = until => { const ok = addBlock('night', until) || nightOne(until);
        if (likes.has('술집·밤') && t <= toMin('21:45') && !it.some(x => x.pid && barX(PL[x.pid]))) nightOne(until + 30, true); return ok; };
      // 11/25 KRM: 기차 경로 줄 — 역 타는 곳(20분, 갈아탈 땐 '갈아타기') → 기차(승차권 카드) → 내려서 10분 → 시내 이동. 끝 시각을 돌려줌
      let railUsed = false, railReal = 0, railEst = false, busUsed = false;
      /* 11/25 실제 열차 시각: input.rt['서울역|강릉역|20261202'] = [{ no, grade, dep, arr }] (시작 화면이 서버 /train = 국토교통부 TAGO 로 받아 넣음)
         역 도착 + 20분 뒤에 떠나는 열차 중 가장 빨리 도착하는 편(자정 넘는 편 빼고) · 없으면 조사값 소요(대략) */
      const ymd = x => x.getFullYear() + String(x.getMonth() + 1).padStart(2, '0') + String(x.getDate()).padStart(2, '0');
      const realTrain = (A, Bn, tMin) => { const L = RT && RT[A + '|' + Bn + '|' + ymd(date)]; if (!Array.isArray(L)) return null; let b = null;
        L.forEach(x => { if (!/^\d{2}:\d{2}$/.test(x.dep || '') || !/^\d{2}:\d{2}$/.test(x.arr || '')) return; const d = toMin(x.dep), a = toMin(x.arr); if (a <= d || d < tMin) return; if (!b || a < b.a || (a === b.a && d > b.d)) b = { ...x, d, a }; });
        return b; };
      let railMiss = [];
      const railRun = (Rt, t0, toQ, dry) => { let t1 = t0, pr = false; const out = dry ? [] : it;   // dry = 시험 계산만(줄 안 넣음)
        Rt.segs.forEach((g, k) => {
          if (g.t === 'rail') { const A = g.from, Bn = g.to, R = g.bus ? null : realTrain(A, Bn, t1 + 20), ln = R ? R.grade || g.line : g.line, sn = x => RAIL.TERM[x] || x.replace(/역$/, '');   // 11/25 버스 = 실제 시각 없음(TAGO 버스는 당일만)
            if (!dry && !R && !g.bus && RT && Array.isArray(RT[A + '|' + Bn + '|' + ymd(date)])) railMiss.push(Bn.replace(/역$/, ''));   // 시각표는 있는데 그 뒤 열차 없음 = 막차 지남
            const wt = R ? R.d - t1 : 0;   // 역에서 기다리는 분 (실제 열차)
            out.push({ k: 'p', s: t1, e: R ? R.d : t1 + 20, sh: A, n: pr ? A + ' · 갈아타기' : A, say: (wt >= 60 ? '열차 ' + R.dep + ' 출발 · 기다리는 동안 역 근처 식사·카페 · ' : '') + (pr ? '갈아탈 열차 타는 곳 확인' : '승차권 · 타는 곳 확인'), q: A }); t1 = R ? R.d : t1 + 20;
            const ride = R ? R.a - R.d : g.m;
            out.push({ k: 'x', s: t1, e: t1 + ride, fly: [sn(A), A, sn(Bn), Bn], ride: 'train', ...(g.bus ? { bus: 1 } : {}), line: ln, pre: 20, n: ln + ' · ' + A + ' → ' + Bn, mv: ln, ...(R ? { fno: String(R.no).replace(/^0+/, ''), real: 1 } : {}) }); t1 += ride; pr = true; if (!dry) { if (g.bus) busUsed = true; else { railUsed = true; if (R) railReal++; else railEst = true; } } return; }
          let m = g.m; if (pr) { out.push({ k: 'p', s: t1, e: t1 + 10, sh: g.from, n: g.from + ' 도착', q: g.from }); t1 += 10; m -= 10; }
          if (m > 0) { out.push({ k: 'm', s: t1, e: t1 + m, mode: /^걷기/.test(g.how) ? 'walk' : 'train', n: g.how, mv: g.how + ' · 약 ' + mnTx(m), to: k === Rt.segs.length - 1 ? toQ : g.to }); t1 += m; }
          pr = false; });
        return t1; };
      /* 11/25 실제 시각표가 있으면 '언제 출발하나'를 열차에 맞춤: 첫 기차 편마다 숙소·공항에서 나설 시각 t0 = 출발 − 20분(역) − 역까지 이동
         railBy = 마감(공항 체크인)까지 닿는 가장 늦은 t0 · railNear = 원래 나설 시각 want에 가장 가까운 t0(아래 가중) */
      const railStarts = Rt => { const k = Rt.segs.findIndex(g => g.t === 'rail'); if (k < 0 || !RT) return null; const g = Rt.segs[k], L = RT[g.from + '|' + g.to + '|' + ymd(date)];
        if (!Array.isArray(L) || !L.length) return null; const lead = Rt.segs.slice(0, k).reduce((x, q) => x + q.m, 0);
        return [...new Set(L.filter(x => /^\d{2}:\d{2}$/.test(x.dep || '')).map(x => toMin(x.dep) - 20 - lead))].sort((a, b) => a - b); };
      const railBy = (Rt, dl) => { const S = railStarts(Rt); if (!S) return null; let b = null; S.forEach(t0 => { if (railRun(Rt, t0, '', true) <= dl && (b == null || t0 > b)) b = t0; }); return b; };
      // railNear 가중: 늦게 나서기(그 동네에서 더 머묾) 0.5 < 역에서 기다리기 1 < 일찍 나서기 1.5 [추정 가중]
      const railNear = (Rt, want, early) => { const S = railStarts(Rt); if (!S) return null; let b = null, bc = 1e9; S.forEach(t0 => { if (t0 < early) return; const c = (t0 < want ? (want - t0) * 1.5 : (t0 - want) * 0.5) + (railRun(Rt, t0, '', true) - t0); if (c < bc) { bc = c; b = t0; } }); return b; };   // + 가는 데 걸리는 전체(갈아타기 기다림 포함)
      const railGo = (Rt, t0, toQ) => { const s0 = railNear(Rt, t0, t0); return railRun(Rt, s0 != null ? s0 : t0, toQ); };   // 지금(t0) 뒤 가장 일찍 닿는 출발 — 늦게 나서면 그만큼 그 자리에서 더 머묾
      const rest = (len, why) => { backMv('숙소로 · 약 ', '숙소로'); it.push({ k: 'p', s: t, e: t + len, n: why, sh: '숙소 휴식', q: BQ }); t += len; at = base; POS = base; };
      // 첫날 도착 뒤: 짐 → 점심(11:00~14:30) → 오후 조각 → 체크인/휴식 → 저녁(~21:00) → 밤 조각. 한밤 도착이면 체크인만
      const arriveTail = bagSay => {
        if (t >= toMin('21:00')) { it.push({ k: 'p', s: t, e: t + 30, sh: '체크인', n: baseName + ' · 숙소 체크인', q: BQ }); t += 30; at = base; POS = base; return; }
        /* 11/28 G7: 체크인 시간대(14:30 이후)에 도착하면 짐만 맡기지 않고 바로 체크인 — 짐 맡기기 → 곧바로 체크인·휴식 카드가 연달아 나오던 것(숙소 카드 중복). 일찍 도착(14:30 전)만 짐 맡기고 → 구경 → 체크인 */
        const late = t >= toMin('14:30');
        if (late) { it.push({ k: 'p', s: t, e: t + 30, sh: '체크인', n: baseName + ' · 숙소 체크인', q: BQ }); t += 30; }
        else { it.push({ k: 'p', s: t, e: t + 30, sh: '숙소 · 짐', n: baseName + ' · 숙소에 짐 맡기기', say: bagSay, q: BQ }); t += 30; }
        if (!ate.l && t <= toMin('14:00')) addMeal('점심');   // 11/29 E4 (가상 베타 2차: 도착일 점심 없음) — 12:30 넘어 짐 맡겨도 14:00까지면 점심(끼니 창 ~14:30)
        if (t <= toMin('15:30')) addBlock('pm', toMin(F ? '18:00' : '17:00'));
        if (late) { if (!F && t < toMin('17:00')) rest(40, '숙소 휴식'); }
        else if (!F) rest(60, '숙소 체크인 · 휴식'); else if (t < toMin('17:30')) { backMv('숙소로 · 약 ', '숙소로'); it.push({ k: 'p', s: t, e: t + 30, sh: '체크인', n: '숙소 체크인', q: BQ }); t += 30; at = base; POS = base; }
        if (!ate.d) gapFill(dinnerAt(toMin('18:00')));   // 11/29 E4: 체크인·휴식 뒤 저녁까지 2시간 가까이 비면 근처 한 곳
        if (!ate.d) { t = Math.max(t, dinnerAt(toMin('18:00'))); if (t <= toMin('20:30')) addMeal('저녁'); }
        if ((F || likes.has('@night') || likes.has('술집·밤')) && !CK && !CS && t <= toMin('20:30')) nightGo(toMin('22:30'));   // 11/29 E2: 야경·술 취향이면 여유형도 첫날 밤 조각
      };
      // 13b 당일치기: 도착 뒤 ~ 돌아가는 길(leave) 전까지 숙소 없이 채움 — 끼니 시간대면 식사, 아니면 조각(점심·저녁 전에 끊음)
      const dayFill = leave => {
        for (let k = 0; k < 7 && leave - t >= 90; k++) {
          if (!ate.l && t >= toMin('11:00') && t <= toMin('14:00')) { addMeal('점심'); continue; }
          if (!ate.d && t >= toMin('17:30') && t <= toMin('20:00') && leave - t >= 100) { addMeal('저녁'); continue; }
          const slot = t < toMin('12:00') ? 'am' : t < toMin('17:30') ? 'pm' : 'night';
          const until = Math.min(leave - 45, !ate.l && t < toMin('11:00') ? toMin('12:30') : !ate.d && t < toMin('17:30') ? toMin('18:00') : leave - 45);
          if (until - t >= 60 && addBlock(slot, until)) continue;
          if (!ate.l && t < toMin('11:00')) { t = toMin('11:00'); continue; }
          if (!ate.d && t < toMin('17:30') && leave - toMin('17:30') >= 100) { t = toMin('17:30'); continue; }
          break;
        }
        if (mustQ.length) flushMust(leave - 45);
        // 돌아가는 길까지 30분 넘게 남으면 빈칸 대신 '자유 시간'(지금 있는 동네에서)
        const back0 = (backL() || { m: 0 }).m, free = leave - back0 - t;
        if (free >= 30) { const nm = D.clName[at] || baseName; it.push({ k: 'p', s: t, e: t + free, sh: '자유 시간', n: '자유 시간 — ' + nm, say: '근처 산책·기념품 · 돌아가는 시각 확인', q: D.clQ[at] || nm }); t += free; }
      };
      // 마지막 날 아침: 체크아웃을 출발(leave)보다 30분 앞으로, 기상은 그보다 30분 앞 (이른 비행기·열차)
      const checkoutMorning = leave => {
        const ck = Math.min(toMin(AV.early ? '10:30' : '10:00'), leave - 30);   // 11/28 G11: '이른 아침 일정' 빼기 = 마지막 날도 기상 09:00 · 체크아웃 10:30 (출발이 이르면 그 시각이 우선)
        it.push({ k: 'w', s: Math.min(toMin(AV.early ? '09:00' : '08:30'), ck - 30), n: '기상', say: '짐 싸기' });
        it.push({ k: 'p', s: ck, e: ck + 30, sh: '체크아웃', n: '체크아웃', q: BQ });
        if (HF) { const tb = TB[0], s1 = ck + 30; it.push({ k: 'm', s: s1, e: s1 + tb, mode: 'train', n: TB[1], mv: R.toName + '으로 · ' + TB[1] + ' 약 ' + mnTx(tb), to: R.toName });
          it.push({ k: 'p', s: s1 + tb, e: s1 + tb + 20, sh: '짐 보관함', n: R.toName + ' · 짐 보관함에 맡기기', say: '출발 전에 찾기', q: R.toName }); at = HF.hc; POS = HF.hc; RETC = HF.hc; return s1 + tb + 20; }
        return ck + 30;
      };
      let title = '', route = [];
      if (i === 1 && DOM) {
        if (R.pre) {   // 기차·국내선
          const dep = toMin(out[0]), arr = spanEnd(out[0], out[1]), hub = dep - R.pre, HL = homeLeg(R.fc, hub, date, false, mode !== 'air'), hmo = HL.m, leave = hub - hmo; if (HL.alt) nt.push({ lv: 'gray', t: HL.alt });
          it.push({ k: 'w', s: leave - 45, n: '기상', say: mode === 'air' ? '신분증·지갑·충전기 확인' : '승차권·지갑·충전기 확인' });
          it.push({ k: 'm', s: leave, e: hub, mode: 'home', hub: R.fc, n: '집에서 출발', mv: '집 → ' + R.fromName + ' · ' + HL.tx, to: R.fromName });
          it.push({ k: 'p', s: hub, e: dep, sh: R.fromName, n: R.fromName, say: mode === 'air' ? '탑승 수속·보안 검색 먼저' : '타는 곳 확인', q: R.fromName });
          it.push({ k: 'x', s: dep, e: arr, fly: [R.fc, R.fromName, R.tc, R.toName], ride: mode, line: R.lineTx, pre: R.pre, fno: fnoOut || undefined, n: R.lineTx + ' · ' + R.fromName + ' → ' + R.toName + (fnoOut ? ' ' + fnoOut : ''), mv: R.lineTx });
          it.push({ k: 'p', s: arr, e: arr + R.ex, sh: R.toName, n: R.toName + ' 도착', say: TB[1] + ' 타는 곳으로', q: R.toName });
          it.push({ k: 'm', s: arr + R.ex, e: arr + R.ex + TB[0], mode: 'train', n: TB[1], mv: TB[1] + ' · 약 ' + mnTx(TB[0]) + '', to: BQ });
          t = r5(arr + R.ex + TB[0]); route = ['집', R.fromName, R.toName, baseName];
        } else if (mode === 'car') {
          const leave = toMin(R.carOutDep), L = R.tabOut ? carLeg(R.kOut, leave, date) : null, dur = (L ? L.dur : CAR_ASSUME) + carAdd, arrv = leave + dur, tb0 = R.tabOut ? carTable(R.kOut, date) : null, tb = tb0 && carAdd ? { ...tb0, d: tb0.d.map(x => x + carAdd) } : tb0;
          it.push({ k: 'w', s: leave - 45, n: '기상', say: '짐 싣기 · 주차 확인' });
          it.push({ k: 'x', s: leave, e: arrv, mode: 'car', ride: 'car', fly: ['집', '집', baseName, baseName], car: { d: tb && tb.d, rs: tb && tb.rs, est: !!L, rest: !!(L && L.rest), park: L ? CAR_POLICY.parkMin : 0, dflt: R.dOut || undefined }, n: '차 · 집 → ' + baseName, to: BQ, drv: L ? L.drv : undefined });
          t = r5(arrv + (L ? CAR_POLICY.parkMin : 0)); route = ['집', baseName];
        } else {
          const leave = toMin('10:00');
          it.push({ k: 'w', s: leave - 60, n: '기상', say: '짐 챙기기' });
          it.push({ k: 'm', s: leave, e: leave + R.min, mode: 'home', n: '집에서 출발', mv: '집 → ' + baseName + ' · 지하철 약 ' + mnTx(R.min) + ' (가정)', to: BQ });
          t = r5(leave + R.min); route = ['집', baseName];
        }
        if (!DT) { arriveTail(mode === 'car' ? '체크인 전 짐·주차' : '체크인 전 짐만 보관'); if (mustQ.length && t < toMin('21:30')) flushMust(toMin(CK || CS ? '19:30' : '22:30')); }
        title = (mode === 'home' ? '집에서 바로 ' : '도착하자마자 ') + (blocks[0] || '동네 산책');
        if (DT) { const ro = route; backDom(true); title = '당일치기 — ' + (blocks[0] || '동네 산책'); route = ro.concat(route.slice(1)); }
      } else if (i === N && DOM) backDom(false);
      else if (i === 1 && INB) {   // W5 F1: 한국 공항 도착에서 시작 (집·출국 없음)
        const arr = toMin(out[1]), ex = 60, tr = TB[0], Rt = KRM ? krRoute('AP:' + apK, base) : null;   // 11/25 KRM: 공항 → (기차) → 숙소 도시
        it.push(wFly(true, date, apK, AP.name, arr));   // 12/7 오는 비행기 탑승권
        it.push({ k: 'p', s: arr, e: arr + ex, sh: AP.name + '공항', n: AP.name + '공항 도착', l: AP.l, say: AP.say, q: AP.q });
        const t1 = Rt ? railGo(Rt, arr + ex, BQ) : (it.push({ k: 'm', s: arr + ex, e: arr + ex + tr, mode: 'train', n: TB[1], mv: TB[1] + ' · 약 ' + mnTx(tr), to: BQ }), arr + ex + tr);
        nt.push({ lv: 'gray', t: '입국 심사·짐 찾기 약 1시간 · 붐비면 더 걸려요' });
        if (!Rt) lateMv(apK, arr + ex, it[it.length - 1].k === 'm' ? it[it.length - 1] : null);
        if (Rt && Rt.segs.filter(g => g.t === 'rail' && !g.bus).length >= 2) nt.push({ lv: 'gray', t: '직통 열차가 없어 갈아타요 · 시간이 오래 걸려요' });   // 11/28 G10
        t = r5(t1); if (!DT) { arriveTail('체크인 전 짐만 보관'); if (mustQ.length && t < toMin('21:30')) flushMust(toMin(CK || CS ? '19:30' : '22:30')); }
        title = '도착하자마자 ' + (blocks[0] || '동네 산책'); route = [AP.name + '공항'].concat(Rt ? Rt.segs.filter(g => g.t === 'rail').flatMap(g => [g.from, g.to]) : [], [baseName]);
        if (DT) { const ro = route; backIntl(true); title = '당일치기 — ' + (blocks[0] || '동네 산책'); route = ro.concat(route.slice(1)); }
      }
      else if (i === 1) {
        const dep = toMin(out[0]), arr = spanEnd(out[0], out[1]), airport = dep - 120, HL = homeLeg(DA[0], airport, date, false, false), hmo = HL.m, leave = airport - hmo;
        if (HL.early) nt.push({ lv: 'amber', t: '새벽 출발 · 대중교통은 첫차 전일 수 있어요 · 차·택시 기준' });
        if (HL.alt) nt.push({ lv: 'gray', t: HL.alt });
        if ((HL.sg || HL.door) && leave - 45 < 0) nt.push({ lv: 'amber', t: '집 출발이 자정 전 · 전날 공항 근처에서 자는 것도 방법' });
        it.push({ k: 'w', s: leave - 45, n: '기상', say: '여권·지갑·충전기 확인' });
        it.push({ k: 'm', s: leave, e: airport, mode: 'home', hub: DA[0], n: '집에서 출발', mv: '집 → ' + DA[2] + ' · ' + HL.tx, to: DA[3] });
        it.push({ k: 'p', s: airport, e: dep, sh: DA[2], n: DA[2], say: '체크인·출국 심사 먼저', q: DA[3] });
        it.push({ k: 'x', s: dep, e: arr, fly: [DA[0], DA[1], apK, AP.name], fno: fnoOut || undefined, n: '비행기 · ' + DA[1] + ' → ' + AP.name + (fnoOut ? ' ' + fnoOut : ''), mv: '비행기' });
        it.push({ k: 'p', s: arr, e: arr + 60, sh: AP.name + '공항', n: AP.name + '공항 도착', l: AP.l, say: AP.say, q: AP.q });
        const tr = TB[0];
        it.push({ k: 'm', s: arr + 60, e: arr + 60 + tr, mode: 'train', n: TB[1], mv: TB[1] + ' · 약 ' + mnTx(tr) + '', to: BQ });
        lateMv(apK, arr + 60, it[it.length - 1]);
        t = r5(arr + 60 + tr); if (!DT) { arriveTail('체크인 전 짐만 보관'); if (mustQ.length && t < toMin('21:30')) flushMust(toMin(CK || CS ? '19:30' : '22:30')); }
        title = '도착하자마자 ' + (blocks[0] || '동네 산책'); route = ['집', DA[2], AP.name + '공항', baseName];
        if (DT) { const ro = route; backIntl(true); title = '당일치기 — ' + (blocks[0] || '동네 산책'); route = ro.concat(route.slice(1)); }
      } else if (i === N) backIntl(false);
      else if (PARKD[i]) {   // 11/29 T 테마파크 하루 종일
        const pid = PARKD[i], p = PL[pid], wakeM = toMin(AV.early || CS ? '08:30' : '07:30');
        it.push({ k: 'w', s: wakeM, n: '기상', say: '편한 신발 · 입장권·앱 미리' });
        const L = leg(base, pid), want = Math.max(wakeM + 60, toMin('08:00')) + L.m, o = openAt(p, date, want, 720), s0 = o.ok ? Math.max(o.start, want) : toMin('10:00');
        if (L.m) it.push(mvItem(pid, s0 - L.m, L));
        const close = o.ok && o.end ? o.end : s0 + 600, e0 = Math.min(close, toMin(CK || CS ? '18:30' : '20:30'));
        it.push({ k: 'p', s: s0, e: e0, n: p.n, sh: p.sh || p.n, l: p.l, say: '하루 종일 · 점심·저녁은 파크 안에서', q: p.q, ck: o.unknown || !p.h ? 'no' : 'ok', info: p.oTx ? [['영업', p.oTx]] : null, pid, oh: o.ran });
        if (!p.h || o.unknown) nt.push({ lv: 'amber', ref: p.sh || p.n, t: (p.sh || p.n) + ' 영업시간 전날 확인' });
        nt.push({ lv: 'gray', t: '운영 시간은 날마다 달라요 · 공식 달력 확인' });
        ate.l = true; ate.d = e0 >= toMin('19:00'); t = e0; at = cl(pid); POS = pid; blocks.push(p.sh || p.n);
        backMv('숙소로 · 약 ', '숙소로');
        if (!ate.d) { t = Math.max(t, toMin('18:30')); if (t <= toMin('21:00')) addMeal('저녁'); backMv('숙소로 · 약 ', '숙소로'); }
        title = '§' + (p.sh || p.n) + '에서 하루 종일'; route = [baseName, nmS(p), baseName];
      }
      else {
        const wake = AV.early || CS ? '09:00' : F ? '07:30' : '08:30'; /* 11/28 D1 어르신 = 늦은 시작 */ let wakeM = toMin(wake);   // 이른 아침 빼기 = 중간 날 09:00 기상
        if (i === 2 && carry) wakeM = Math.max(wakeM, Math.min(carry + 420, toMin('11:30')));   // 전날 한밤 도착이면 늦게 일어남
        let mvFrom = null, mvIn = false, mvBag = false;   // mvIn = 옮기는 날 새 숙소에 이미 체크인 카드를 넣었음 · mvBag = 짐만 맡겼음(11/29 E1: 오후 이른 시각에 체크인하러 돌아옴)
        if (SWD && SWD.move) {   // 11/25 같은 도시 안 숙소 바꾸는 날 = 체크아웃 → 짐 들고 이동 → 새 숙소에 짐 맡기기 → 그 동네에서 하루
          const oldB = SW.A.key, oldN = SW.A.name, oldQ = SW.A.q; mvFrom = oldN; swSet(SW.B); if (oldB !== base) OLDCL = oldB; const mv = mins(oldB, base);
          const ck = Math.max(wakeM + 45, toMin(F ? '09:00' : '10:00'));
          it.push({ k: 'w', s: wakeM, n: '기상', say: '짐 싸기 · 오늘 ' + baseName + ro(baseName) + ' 숙소 옮기는 날' });
          it.push({ k: 'p', s: ck, e: ck + 20, sh: '체크아웃', n: oldN + ' · 체크아웃', q: oldQ });
          if (oldB !== base && mv) it.push({ k: 'm', s: ck + 20, e: ck + 20 + mv, mode: 'train', n: '짐 들고 이동', mv: oldN + ' → ' + baseName + ' · 짐 들고 · 약 ' + mnTx(mv) + estTx(oldB, base), to: BQ, tc: base });
          const tA = ck + 20 + (oldB !== base ? mv : 15);
          if (tA >= toMin('14:30')) { it.push({ k: 'p', s: tA, e: tA + 30, sh: '체크인', n: baseName + ' · 숙소 체크인', q: BQ }); mvIn = true; }   // 11/28 G7·G12: 체크인 시간대(14:30~)에 도착하면 짐만 맡기지 않고 바로 체크인
          else { it.push({ k: 'p', s: tA, e: tA + 30, sh: '숙소 · 짐', n: baseName + ' · 숙소에 짐 맡기기', say: '체크인 전 짐만 보관 · ' + toT(MVCI) + '쯤 체크인', q: BQ }); mvBag = true; }
          t = tA + 30; at = base; POS = base;
        } else if (KX && KXD[i].move) {   // 11/23 KX: 자는 도시가 바뀌는 날 = 체크아웃 → 짐 들고 이동 → 새 숙소에 짐 맡기기 → 그 도시에서 하루
          const oldB = base, oldN = baseName, oldQ = BQ; mvFrom = oldN; kxSet(KXD[i].sleep); const Rt = KRM ? krRoute(oldB, base) : null, mv = Rt ? Rt.m : mins(oldB, base);
          let ck = Math.max(wakeM + 45, toMin(F ? '09:00' : '10:00'));
          if (Rt && Rt.segs.filter(g => g.t === 'rail' && !g.bus).length >= 2) nt.push({ lv: 'gray', t: '직통 열차가 없어 갈아타요 · 시간이 오래 걸려요' });   // 11/28 G10 (경주→전주 = 서울 경유 4.5시간): 환승이 있으면 한 줄 안내. 번역: i18n-*.js 손 사전
          let st0 = null;   // 숙소 나서는 시각(실제 열차에 맞춤)
          if (Rt) { const s0 = railNear(Rt, ck + 20, toMin('07:15') + 20); if (s0 != null) { ck = Math.min(s0 - 20, Math.max(ck, toMin('11:00'))); wakeM = Math.min(wakeM, ck - 45); st0 = s0; } }   // 11/25 실제 열차: 체크아웃을 열차에 맞춤(늦어도 11:00, 일찍은 07:15까지)
          it.push({ k: 'w', s: wakeM, n: '기상', say: '짐 싸기 · 오늘 ' + KXD[i].sleep + ro(KXD[i].sleep) + ' 숙소 옮기는 날' });
          it.push({ k: 'p', s: ck, e: ck + 20, sh: '체크아웃', n: oldN + ' · 체크아웃', q: oldQ });
          let tA = ck + 20 + mv;
          if (st0 != null && st0 > ck + 35) it.push({ k: 'p', s: ck + 20, e: st0, sh: '짐 맡기고 산책', n: oldN + ' · 짐 맡기고 근처 산책', say: '숙소에 짐 맡기고 · 열차 시각에 맞춰 출발', q: oldQ });   // 11/25 체크아웃(늦어도 11:00) 뒤 열차까지
          if (Rt) tA = railRun(Rt, st0 != null ? Math.max(ck + 20, st0) : ck + 20, BQ);   // 11/25 KRM: 기차로 짐 들고 이동 (도착 = 실제 열차 시각이면 그 시각 · 리뷰: 예전엔 조사값 mv로 셈)
          else it.push({ k: 'm', s: ck + 20, e: ck + 20 + mv, mode: 'train', n: '짐 들고 이동', mv: KXD[i].wake + ' → ' + KXD[i].sleep + ' · 짐 들고 · 약 ' + mnTx(mv) + estTx(oldB, base), to: BQ, tc: base });
          if (tA >= toMin('14:30')) { it.push({ k: 'p', s: tA, e: tA + 30, sh: '체크인', n: baseName + ' · 숙소 체크인', q: BQ }); mvIn = true; }   // 11/28 G7·G12: 체크인 시간대(14:30~)에 도착하면 짐만 맡기지 않고 바로 체크인
          else { it.push({ k: 'p', s: tA, e: tA + 30, sh: '숙소 · 짐', n: baseName + ' · 숙소에 짐 맡기기', say: '체크인 전 짐만 보관 · ' + toT(MVCI) + '쯤 체크인', q: BQ }); mvBag = true; }
          t = tA + 30; at = base; POS = base;
        } else {
        it.push({ k: 'w', s: wakeM, n: '기상', say: away ? '편한 신발 · ' + city + '까지 이동' : '' });   // 11/22 #4 출발지 = 숙소 동네 → 11/28 G14: '○○ 숙소에서 출발'을 뺌 — 기상(07:30)과 길안내 출발(09:00)이 90분 달라 기상 줄이 곧 출발처럼 읽혔음. 출발 시각·출발지는 이어지는 이동 줄과 길안내 탭이 보여 줌
        t = Math.max(toMin(AV.early || CS ? '10:30' : F ? '09:00' : '10:00'), wakeM + 45);
        if (KRM && away) { const tk = KX.info[city].key, R0 = krRoute(base, tk), s0 = railNear(R0, t, toMin('07:15'));   // 11/25 실제 열차: 숙소 나서는 시각을 열차에 맞춤(일찍이면 기상도 당김)
          if (s0 != null) { if (s0 < t) { const w = it[it.length - 1]; if (w && w.k === 'w') w.s = Math.min(w.s, s0 - 45); } t = s0; }
          t = r5(railRun(R0, t, D.clQ[tk] || city)); at = tk; POS = tk; }   // 11/25 KRM 당일치기: 기차로 그 도시 → 하루 → 기차로 숙소
        }
        addBlock('am', toMin('13:30'));
        if (!ate.l && t + 90 <= toMin('12:30')) addBlock('am', toMin('12:30'));   // 11/28 회귀 보정: 점심 전 1시간 반 넘게 비면 오전 조각 하나 더(점심이 11:30으로 늦춰져 생긴 빈틈)
        if (!ate.l) { t = Math.max(t, toMin('12:00')); if (t <= toMin('14:30')) addMeal('점심'); }
        const pmEnd0 = () => Math.min(toMin(F ? '18:30' : '17:00'), Math.max(t + 60, dinnerAt(toMin('18:30')) + 20));   // 11/28 G1: 오후 조각은 저녁(점심 끝 + 4시간 30분)에 맞춰 끝냄
        const shTo = (() => {   // 11/29 T 오늘 공연이 저녁 전 회차(16:30~19:30)면 오후 조각을 그 40분 전까지 — 아이·어르신은 이른 회차, 그 밖은 19:30 넘는 회차가 있으면 저녁 뒤로
          const id = mustQ.find(x => PL[x] && PL[x].ss); if (!id) return 1e9; const ses = (PL[id].ss[WD[date.getDay()]] || PL[id].ss.all || []).map(toMin).filter(S => S >= 990);
          if (!ses.length || (!CK && !CS && ses.some(S => S >= 1170))) return 1e9; return ses[0] - 40; })();
        const pmEnd = () => Math.min(mvBag ? Math.min(pmEnd0(), MVCI) : pmEnd0(), shTo);   // 11/29 E1: 옮기는 날 짐만 맡겼으면 오후 조각은 체크인 시각(MVCI)까지
        addBlock('pm', pmEnd());
        // 오후가 길게 비면 조각 하나 더 (알차게 = 저녁 전까지, 여유롭게 = 휴식 전까지 1시간 40분 이상 남을 때)
        if (t + 100 <= toMin(F ? '18:30' : '16:30') && t + 100 <= pmEnd() + 40) addBlock('pm', pmEnd());
        let ciRest = false;
        if (mvBag && !BLANK) {   // 11/29 E1 (가상 베타 2차 q03·q04·q05·q06·q20: 짐 맡기고 밤 20~22시 체크인) — 오후 이른 시각에 숙소로 돌아와 체크인 · 잠깐 쉬고 저녁
          backMv('숙소로 · 약 ', '숙소로'); t = Math.max(t, MVCI - 30); it.push({ k: 'p', s: t, e: t + (F && !CS && !CK ? 30 : 50), sh: '체크인', n: baseName + ' · 숙소 체크인', say: '짐 찾고 방에서 잠깐 쉬기', q: BQ }); t += F && !CS && !CK ? 30 : 50; at = base; POS = base; mvIn = true; mvBag = false; ciRest = true;
          if (dinnerAt(toMin('18:30')) - t >= 100) addBlock('pm', dinnerAt(toMin('18:30')) - 10);   // 체크인 뒤 저녁까지 오래 비면 근처 한 곳
        }
        { /* 11/28 점심 자리를 브런치(11:30 전 식사)가 차지한 날은 브런치 → 저녁이 6~7시간 비므로, 오후에 카페 한 곳(식사로 안 셈)을 사이에 */
          const le = it.filter(x => isStopX(x) && foodX(PL[x.pid])).reduce((m, x) => Math.max(m, x.e), -1);
          if (le >= 0 && le < DAYRULE.morningBefore + 30 && t >= toMin('13:30') && t <= toMin('16:30') && !(KRM && away) && dayStops() + 1 + (ate.d ? 0 : 1) <= PLACE_CAP) {
            const from = posFrom(at);
            const cs = Object.keys(PL).filter(id => { const p = PL[id]; return p.kind === 'cafe' && p.city === city && !usedPlaces.has(id) && !SEEN.has(id) && !banSet.has(id) && leg(from, id).m <= 20; }).sort((a, b) => leg(from, a).m - leg(from, b).m).slice(0, 6);
            for (const id of cs) { const p = PL[id], r = tryPiece({ id: 'must:snack:' + id, name: p.sh || p.n, steps: [{ place: id, stay: Math.min(p.st || 60, 45) }], auto: 1 }, date, t, at);   // 'must:' = 하루 장소 수 상한 예외(간식 한 곳)
              if (r && !r.fail && r.end <= toMin('17:30')) { usedPlaces.add(id); push(r.items); nt.push(...r.warn); t = r.end; at = r.loc; POS = r.pos || r.loc; break; } } } }
        const krB = KRM && away ? krRoute(at, base).m : 0;
        if ((!F || CS) && !ciRest && !(KRM && away) && !(KX && away && (backL() || { m: 0 }).m > 45)) rest(away ? 45 : Math.max(40, Math.min(75, dinnerAt(toMin('18:30')) - 10 - t - 10)), '숙소 휴식');   // 리뷰: 먼 당일치기(나라↔고베 등)는 숙소 왕복 휴식 대신 그 도시에서 저녁까지
        if (!ate.d && mustQ.length) showGo(toMin('19:40'));   // 11/29 T 저녁 전 회차(17시 등)면 공연 → 저녁
        if (!ate.d && !(KRM && away)) gapFill(dinnerAt(toMin('18:30')));   // 11/29 E4 (가상 베타 2차 q01·q07·q19: 오후 4~5시간 공백) — 휴식 뒤 저녁까지 2시간 가까이 비면 근처 한 곳
        if (!ate.d) { t = Math.max(t, dinnerAt(toMin('18:30'))); if (t <= toMin('21:00')) addMeal('저녁'); }
        if (mustQ.length) showGo(toMin(CK || CS ? '20:45' : '22:30'));   // 11/29 T 저녁 뒤 회차
        if ((F || likes.has('@night') || likes.has('술집·밤')) && !CK && !CS && t <= toMin('20:30') && krB <= 60) nightGo(toMin('22:00'));   // 야경·밤 산책을 고르면 여유형도 밤 조각 하나
        if (mustQ.length) flushMust(toMin(CK || CS ? '19:30' : '22:00'));   // 11/29 E5: 아이·어르신은 남은 must도 19:30까지만(밤 10시 끝 → 못 넣은 곳 메모)
        const atEnd = at;
        if (KRM && away) { t = r5(railGo(krRoute(at, base), t, BQ)); at = base; POS = base; }   // 11/25 KRM: 당일치기 날은 순서 다시 줄 세우기 없이(기차 줄이 고정) 기차로 숙소
        else { reseqDay(); if (posFrom(at) !== base) backMv('숙소로 · 약 ', '숙소로'); }
        if (mvFrom && !BLANK && !mvIn) { it.push({ k: 'p', s: t, e: t + 20, sh: '체크인', n: baseName + ' · 숙소 체크인', q: BQ }); t += 20; at = base; POS = base; }   // 11/28 G12: 숙소 옮기는 날 — 새 숙소에 짐만 맡겼고 체크인 카드가 없었음(교토 체크인 카드 없음)
        title = (away ? city + ' — ' : '') + (blocks.slice(0, 2).join(' · ') || '자유 일정');
        route = (mvFrom ? [mvFrom] : [baseName]).concat(it.filter(x => x.fly || x.tc).flatMap(x => x.fly ? [x.fly[1], x.fly[3]] : [D.clName[x.tc]])).concat(atEnd === base && at === base ? [] : [baseName]);   // 리뷰: 짐 옮기는 날은 전 숙소에서 시작
      }
      function backDom(dt) {
        let hub = null, leave, dep, arr;
        if (R.pre) { dep = toMin(back[0]); arr = spanEnd(back[0], back[1]); hub = dep - R.pre; leave = hub - (TB[0] + 5); }
        else leave = toMin(mode === 'car' ? R.carBackDep : '17:00');
        if (R.pre && mode === 'train' && !dt && TB[0] >= 35 && RAIL.SC[R.toName] && D.cityOf[RAIL.SC[R.toName]] === D.cityOf[base] && hub - 10 - (toMin('10:30') + TB[0] + 20) >= 150) { HF = { hc: RAIL.SC[R.toName] }; leave = hub - 10; }   // 11/28 G8: 숙소가 역에서 35분↑ 멀고 시간 넉넉하면 짐은 역 보관함에 — 숙소로 짐 찾으러 왕복하지 않음
        let leave2 = leave;
        if (dt) dayFill(leave); else t = checkoutMorning(leave);
        if (leave - t >= 150) { addBlock('am', !ate.l && leave >= toMin('14:30') ? Math.min(leave - 60, toMin('13:30')) : leave - 60); }   // 11/29 E4: 늦게 떠나면 오전 조각은 점심 자리(13:30)를 남김
        if (leave - t >= 50 && !ate.l && t <= toMin('14:30')) { const m = meal('점심', city, date, t, at); if (!m.items.length || m.end + leg(m.pos || m.loc, HF ? HF.hc : base).m <= leave) { push(m.items); t = m.end; at = m.loc; POS = m.pos || POS; } else { it.push({ k: 'f', s: t, e: t + 40, n: (t < 660 ? '브런치' : '점심') + ' — ' + baseName + ' 근처', sh: '점심', say: '출발 전 간단히', q: BQ }); t += 40; at = base; POS = base; } }
        if (!dt) for (let g = 0; g < 2 && leave - t >= 150; g++) if (!addBlock(t >= toMin('17:30') ? 'night' : 'pm', leave - 60)) break;   // 11/29 E4: 마지막 날 늦게 떠나면 오후 조각 두 번까지(예전: 기차·비행기만 한 번 · 차·집에서 바로·해외 출국은 점심 뒤 빈칸)
        if (!dt && !ate.d && leave - 60 >= toMin('18:30') && t <= toMin('19:00')) { const m = meal('저녁', city, date, Math.max(t, dinnerAt(toMin('18:00'))), at); if (m.items.length && m.end + leg(m.pos || m.loc, HF ? HF.hc : base).m + 20 <= leave) { push(m.items); t = m.end; at = m.loc; POS = m.pos || POS; } else ate.d = false; }   // 11/29 E4: 밤 열차·출국(21:10·23:55 등)이면 떠나기 전 저녁
        if (!dt) { const bk = (backL() || { m: 0 }).m, fr = leave - bk - t; if (fr >= 120) { const nm = D.clName[at] || baseName; it.push({ k: 'p', s: t, e: t + fr - 30, sh: '자유 시간', n: '자유 시간 — ' + nm, say: '근처 산책·기념품', q: D.clQ[at] || nm }); t += fr - 30; } }   // 11/29 E4: 장소를 다 쓴 작은 도시 마지막 날 — 빈칸 대신 자유 시간
        if (mustQ.length) flushMust(leave - 60);
        if (posFrom(at) !== base) backMv(dt ? '돌아가는 길 · 약 ' : '짐 찾으러 · 약 ', dt ? '이동' : '숙소로');
        if (t > leave) leave2 = t;
        if (R.pre) {
          let arrHub = leave2 + TB[0];
          if (HF) { const L = leg(posFrom(at), HF.hc); if (L.m > 0) { it.push({ k: 'm', s: t, e: t + L.m, mode: L.walk ? 'walk' : 'train', n: L.walk ? '걸어서' : '대중교통', mv: (L.walk ? '걸어서 · 약 ' : '대중교통 · 약 ') + mnTx(L.m), to: R.toName }); } arrHub = t + L.m; HF = null; }
          else it.push({ k: 'm', s: leave2, e: Math.max(hub, leave2 + TB[0]), mode: 'train', n: TB[1], mv: R.toName + '으로 · ' + TB[1] + ' 약 ' + mnTx(TB[0]) + '', to: R.toName });
          it.push({ k: 'x', s: Math.min(dep, Math.max(hub, arrHub)), e: dep, sh: R.toName, n: R.toName + (mode === 'air' ? ' · 탑승 수속' : ' · 타는 곳'), say: mode === 'air' ? '신분증 · 출발 ' + mnTx(R.pre) + ' 전 도착' : '기념품은 역 안에서', q: R.toName });
          it.push({ k: 'x', s: dep, e: arr, fly: [R.tc, R.toName, R.fc, R.fromName], ride: mode, line: R.lineTx, pre: R.pre, fno: fnoBack || undefined, n: R.lineTx + ' · ' + R.toName + ' → ' + R.fromName + (fnoBack ? ' ' + fnoBack : ''), mv: R.lineTx });
          it.push({ k: 'p', s: arr, e: arr + R.ex, sh: R.fromName, n: R.fromName + ' 도착', q: R.fromName });
          const HL = homeLeg(R.fc, arr + R.ex, date, true, mode !== 'air'), hmb = HL.m; if (HL.alt) nt.push({ lv: 'gray', t: HL.alt });
          it.push({ k: 'm', s: arr + R.ex, e: arr + R.ex + hmb, mode: 'home', hub: R.fc, n: '집으로', mv: R.fromName + ' → 집 · ' + HL.tx });
          it.push({ k: 'p', s: arr + R.ex + hmb, sh: '집 도착', n: '집 도착 — 여행 끝', est: 1 });
          if (backOk) nt.push({ lv: 'red', ref: R.toName, t: R.toName + ' ' + toT(hub) + '까지 도착 · 출발 ' + mnTx(R.pre) + ' 전' });
          route = [baseName, R.toName, R.fromName, '집'];
        } else {
          const LB = mode === 'car' && R.tabBack ? carLeg(R.kBack, leave2, date) : null;
          const drive = (LB ? LB.dur : mode === 'car' ? CAR_ASSUME : R.min) + (mode === 'car' ? carAdd : 0);
          if (mode === 'car') { const tb0 = R.tabBack ? carTable(R.kBack, date) : null, tb = tb0 && carAdd ? { ...tb0, d: tb0.d.map(x => x + carAdd) } : tb0; it.push({ k: 'x', s: leave2, e: leave2 + drive, mode: 'car', ride: 'car', fly: [baseName, baseName, '집', '집'], car: { d: tb && tb.d, rs: tb && tb.rs, est: !!LB, rest: !!(LB && LB.rest), park: 0, dflt: R.dBack || undefined }, n: '차 · ' + baseName + ' → 집', to: '집', drv: LB ? LB.drv : undefined }); }
          else it.push({ k: 'm', s: leave2, e: leave2 + drive, mode: 'home', n: '집으로', mv: baseName + ' → 집 · 지하철 약 ' + mnTx(R.min) + ' (가정)' });
          it.push({ k: 'p', s: leave2 + drive, sh: '집 도착', n: '집 도착 — 여행 끝', est: 1 });
          if (mode === 'car') nt.push({ lv: 'gray', t: '일·연휴 오후 고속도로 막힘 · 출발 확인' });
          route = [baseName, '집'];
        }
        title = '돌아가는 날' + (blocks[0] ? ' — ' + blocks[0] : '');
      }
      function backIntl(dt) {
        if (KRM) AP = OAP;   // 11/25 KRM: 출국 공항(도착 공항과 다를 수 있음) · 숙소 → (기차) → 공항
        const RtB = KRM ? krRoute(base, 'AP:' + OUTK) : null;
        const dep = toMin(back[0]), arr = spanEnd(back[0], back[1]), airport = dep - 120, rb = RtB ? railBy(RtB, airport) : null, leave = rb != null ? rb : airport - ((RtB ? RtB.m : TB[0]) + 5); let leave2 = leave;   // 11/25 실제 열차: 체크인 시각까지 닿는 가장 늦은 편
        if (dt) dayFill(leave); else t = checkoutMorning(leave);
        if (leave - t >= 150) { addBlock('am', !ate.l && leave >= toMin('14:30') ? Math.min(leave - 60, toMin('13:30')) : leave - 60); }   // 11/29 E4: 늦게 떠나면 오전 조각은 점심 자리(13:30)를 남김
        if (leave - t >= 50 && !ate.l && t <= toMin('14:30')) { const m = meal('점심', city, date, t, at); if (!m.items.length || m.end + leg(m.pos || m.loc, HF ? HF.hc : base).m <= leave) { push(m.items); t = m.end; at = m.loc; POS = m.pos || POS; } else { it.push({ k: 'f', s: t, e: t + 40, n: (t < 660 ? '브런치' : '점심') + ' — ' + baseName + ' 역 근처', sh: '점심', say: '공항 가기 전 간단히', q: BQ }); t += 40; at = base; POS = base; } }
        if (!dt) for (let g = 0; g < 2 && leave - t >= 150; g++) if (!addBlock(t >= toMin('17:30') ? 'night' : 'pm', leave - 60)) break;   // 11/29 E4: 마지막 날 늦게 떠나면 오후 조각 두 번까지(예전: 기차·비행기만 한 번 · 차·집에서 바로·해외 출국은 점심 뒤 빈칸)
        if (!dt && !ate.d && leave - 60 >= toMin('18:30') && t <= toMin('19:00')) { const m = meal('저녁', city, date, Math.max(t, dinnerAt(toMin('18:00'))), at); if (m.items.length && m.end + leg(m.pos || m.loc, HF ? HF.hc : base).m + 20 <= leave) { push(m.items); t = m.end; at = m.loc; POS = m.pos || POS; } else ate.d = false; }   // 11/29 E4: 밤 열차·출국(21:10·23:55 등)이면 떠나기 전 저녁
        if (!dt) { const bk = (backL() || { m: 0 }).m, fr = leave - bk - t; if (fr >= 120) { const nm = D.clName[at] || baseName; it.push({ k: 'p', s: t, e: t + fr - 30, sh: '자유 시간', n: '자유 시간 — ' + nm, say: '근처 산책·기념품', q: D.clQ[at] || nm }); t += fr - 30; } }   // 11/29 E4: 장소를 다 쓴 작은 도시 마지막 날 — 빈칸 대신 자유 시간
        if (mustQ.length) flushMust(leave - 60);
        if (posFrom(at) !== base) backMv(dt ? '돌아가는 길 · 약 ' : '짐 찾으러 · 약 ', dt ? '이동' : '숙소로');
        if (t > leave) leave2 = t;
        if (RtB) railRun(RtB, leave2, AP.q);
        else it.push({ k: 'm', s: leave2, e: Math.max(airport, leave2 + TB[0]), mode: 'train', n: TB[1], mv: '공항으로 · ' + TB[1] + ' 약 ' + mnTx(TB[0]) + '', to: AP.q });
        it.push({ k: 'x', s: airport, e: dep, sh: AP.name + '공항', n: AP.name + '공항 · 체크인', l: AP.l, say: '면세품 있으면 세관 먼저', q: AP.q });
        if (INB) {   // W5 F1: 출국 비행기가 마지막 (그 뒤 도착·집 없음)
          it.push(wFly(false, date, KRM ? OUTK : apK, AP.name, dep));   // 12/7 돌아가는 비행기 탑승권(예전 '출국 비행기' 한 줄)
          if (backOk) nt.push({ lv: 'red', ref: AP.name + '공항', t: AP.name + '공항 ' + toT(airport) + '까지 도착 · 출발 2시간 전' });
          nt.push({ lv: 'gray', t: '세금 환급(택스 리펀드)은 출국 심사 전에' });
          title = '돌아가는 날' + (blocks[0] ? ' — ' + blocks[0] : ''); route = [baseName].concat(RtB ? RtB.segs.filter(g => g.t === 'rail').flatMap(g => [g.from, g.to]) : [], [AP.name + '공항']); return;
        }
        it.push({ k: 'x', s: dep, e: arr, fly: [apK, AP.name, DA[0], DA[1]], fno: fnoBack || undefined, n: '비행기 · ' + AP.name + ' → ' + DA[1] + (fnoBack ? ' ' + fnoBack : ''), mv: '비행기' });
        it.push({ k: 'p', s: arr, e: arr + 50, sh: DA[2], n: DA[2] + ' 도착', q: DA[3] });
        const HB = homeLeg(DA[0], arr + 50, date, true, false), hmb = HB.m; if (HB.alt) nt.push({ lv: 'gray', t: HB.alt });
        it.push({ k: 'm', s: arr + 50, e: arr + 50 + hmb, mode: 'home', hub: DA[0], n: '집으로', mv: DA[2] + ' → 집 · ' + HB.tx });
        it.push({ k: 'p', s: arr + 50 + hmb, sh: '집 도착', n: '집 도착 — 여행 끝', est: 1 });
        if (backOk) nt.push({ lv: 'red', ref: AP.name + '공항', t: AP.name + '공항 ' + toT(airport) + '까지 도착 · 출발 2시간 전' });
        nt.push({ lv: 'gray', t: '면세품은 짐 부치기 전 세관 먼저' });
        title = '돌아가는 날' + (blocks[0] ? ' — ' + blocks[0] : ''); route = [baseName, AP.name + '공항', DA[2], '집'];
      }
      // 못 넣은 must → 그날 메모 (맨 앞)
      const userQ = mustQ.filter(id => !AUTOM.has(id));   // 11/28 R2: 사용자가 고른 곳만 먼저 뽑아 둠 (아래에서 AUTOM을 비우면 자동 명소가 '빠짐' 메모로 샜음)
      mustQ.forEach(id => { if (AUTOM.has(id)) { usedPlaces.delete(id); AUTOM.delete(id); } });   // 11/28 못 넣은 자동 대표 명소는 예약을 풀어 다른 날·빈 시간에 쓰게 (앱이 보는 '빠짐' 메모는 사용자가 고른 곳만)
      if (userQ.length) userQ.slice().reverse().forEach(id => nt.unshift({ lv: 'amber', t: (PL[id] ? PL[id].sh || PL[id].n : id) + ' 빠짐 · ' + (mustWhy[id] || '시간 부족') }));
      // blank: 관광·식당 장소와 그 사이 이동·숙소 휴식을 걷어 내고 뼈대만 남김. 그날 동네 이름은 area·제목에 유지
      let areaDay = null;
      if (BLANK) {
        areaDay = []; const gone = new Set();
        const isGone = x => !x.fly && ((x.pid && PL[x.pid]) || x.k === 'f' || (x.k === 'm' && (x.tc || x.mode === 'walk' || x.n === '숙소로')) || (x.k === 'p' && x.n === '숙소 휴식'));
        it.forEach(x => { if (!isGone(x)) return; const c0 = x.pid && PL[x.pid] ? cl(x.pid) : x.tc; const nm = c0 && D.clName[c0]; if (nm && !areaDay.includes(nm)) areaDay.push(nm); if (x.pid && PL[x.pid]) { gone.add(PL[x.pid].sh || PL[x.pid].n); gone.add(PL[x.pid].n); } });
        const keep = it.filter(x => !isGone(x)); it.splice(0, it.length, ...keep);
        for (let k = nt.length - 1; k >= 0; k--) if (/^늦어지면 /.test(nt[k].t) || (nt[k].ref && gone.has(nt[k].ref))) nt.splice(k, 1);
        blocks.length = 0;
        if (!areaDay.length) areaDay.push(baseName);
        const ar = areaDay;
        if (i === 1) title = '도착하는 날 — ' + ar[0]; else if (i === N) title = '돌아가는 날';
        else { title = (away ? city + ' — ' : '') + ar.slice(0, 2).join(' · '); route = [baseName].concat(ar).concat([baseName]); }
      }
      { const w0 = it.find(x => x.k === 'w' && x.s != null);   // 11/28 G11: '이른 아침 일정'을 뺐는데 비행기·열차 시각 때문에 일찍 일어나야 하는 날(첫날·마지막날·당일치기) = 이유 한 줄
        if (AV.early && w0 && w0.s < toMin('08:00') && (i === 1 || i === N || DT)) nt.splice(Math.min(nt.length, 1), 0, { lv: 'gray', t: '이른 시간 일정은 비행기·열차 시각 때문이에요' }); }
      /* 11/28 G1: 마지막 날·당일치기에서 저녁 시간대(17:00~)에 떠나는데 앞 3시간 안에 식사가 없으면 — 공항·역 안에서 한 끼(또는 열차 도시락)를 안내. 식사 줄을 새로 만들지는 않고 타는 곳 줄 설명 + 메모만 */
      if ((i === N || DT) && !BLANK) { const fl = it.filter(x => x.fly && x.s != null).sort((a, b) => b.s - a.s)[0];
        if (fl && fl.ride !== 'car' && fl.s >= 1020 && !it.some(x => (x.k === 'f' || (x.pid && PL[x.pid] && foodX(PL[x.pid]))) && x.s != null && x.s >= fl.s - 180 && x.s < fl.s)) {
          nt.splice(Math.min(nt.length, 2), 0, { lv: 'gray', t: '저녁 시간에 이동 · 공항·역에서 식사나 도시락' }); } }   // 번역: i18n-*.js 손 사전 (11/28 G1)
      if (i === 1) carry = Math.max(0, t - 1440);   // 한밤(다음 날) 도착이면 둘째 날 늦게 시작
      it.push({ k: 'w', s: i === N || t > toMin(CK ? '21:30' : '22:30') ? null : toMin(CK ? '21:00' : '22:30'), n: '취침' });
      if (busUsed) nt.splice(Math.min(nt.length, 2), 0, { lv: 'gray', t: '버스 시각은 대략 · 터미널에서 예매' });   // 11/25 버스 = 실제 시각 없음
      if (railMiss.length) nt.unshift({ lv: 'red', t: railMiss[0] + ' 가는 막차 지남 · 코레일 확인' });   // 11/25
      if (railUsed) nt.splice(Math.min(nt.length, 2), 0, { lv: 'gray', t: railEst ? '기차 시각은 대략 · 코레일에서 예매' : '열차 시각 = 코레일 시간표 · 코레일에서 예매' });   // 11/25 KRM: 실제 시각표를 못 받은 구간이 있으면 '대략'
      if (blocks.length && !BLANK) nt.push({ lv: 'gray', t: '늦어지면 ' + blocks[blocks.length - 1] + ' 먼저 빼기' });
      const flyS = it.filter(x => x.fly && x.s != null).map(x => x.s);
      const items = it.filter(x => x.s != null).map(x => { const o = { ...x }; if (x.fly) { o.s = toT(x.s); o.e = toT(x.e); } else { o.s = toT(r5(x.s)); if (x.e != null) { let e = Math.max(r5(x.e), r5(x.s)); const nf = flyS.find(f => f >= x.s && f < e); if (nf != null) e = Math.max(nf, r5(x.s)); o.e = toT(e); } }   /* 5분 올림이 뒤 열차·비행기 출발 시각을 넘지 않게 */   /* 비행기·열차 = 실제 시각 그대로 */ delete o.tc; delete o.meal; delete o._sl; delete o._ml;   /* pid는 남김: 앱의 '문 닫았어요'가 장소 DB에서 같은 종류를 찾을 때 씀 */ if (!o.info) delete o.info; return o; });
      const seen = new Set(); notes[i] = nt.filter(n => { const k = n.t; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4);
      days.push({ no: i, tbd: ((i === 1 && !outOk) || (i === N && !backOk)) && !(DOM && mode === 'car') || undefined, city, base: baseName, date: fmtD(date), title: (dayTitle => (TT.add(dayTitle), dayTitle))(title.charAt(0) === '§' ? title.slice(1) : themeTitle(title, items, i, city, TT)), route: route.filter((x, k, a) => x && x !== a[k - 1]).join(' → '), drop: blocks.length ? blocks[blocks.length - 1] + ' 먼저 빼기' : '', codes: '', items, ...(areaDay ? { area: areaDay } : {}) });
    }
    const wd = DOM && mode === 'train' ? '열차' : '비행기';
    // 시각 미입력 = 그날 시각을 숨기고 순서만(앱이 days[].tbd로 처리). 안내 글에 가정 시각을 넣지 않음
    if (!DOM || R.pre) {
      if (!outOk) (notes[1] = notes[1] || []).unshift({ lv: 'amber', ref: DOM ? R.fromName : DA[2], t: '가는 ' + wd + ' 시각을 넣으면 시간이 정해져요' });
      if (!backOk) (notes[N] = notes[N] || []).unshift({ lv: 'amber', ref: DOM ? R.toName : AP.name + '공항', t: '오는 ' + wd + ' 시각을 넣으면 시간이 정해져요' });
    }
    let carAttr;
    if (DOM && mode === 'car') {
      if (!outOk) (notes[1] = notes[1] || []).unshift({ lv: 'amber', t: '차 출발 09:00로 계산 · 차 카드에서 바꿔요' });
      if (!backOk) (notes[N] = notes[N] || []).unshift({ lv: 'amber', t: '돌아오는 차 ' + R.carBackDep + ' 출발로 계산' });
      if (!R.tabOut) (notes[1] = notes[1] || []).push({ lv: 'gray', t: '운전 시간 미확인 · 4시간 가정 · 내비로 확인' });
      if (!R.tabBack) (notes[N] = notes[N] || []).push({ lv: 'gray', t: '돌아오는 운전 시간 미확인 · 4시간 가정 · 내비로 확인' });
      if (R.tabOut || R.tabBack) {
        (notes[R.tabOut ? 1 : N] = notes[R.tabOut ? 1 : N] || []).push({ lv: 'gray', t: '차 시간 = 도로×혼잡+휴게소 (추정)' });
        assumed.push('차 시간 = 도로 기준 × 시간대 혼잡 + 휴게소 쉼(2시간마다 15분)' + (R.tabOut ? ' · 도착 뒤 주차·도보 ' + mnTx(CAR_POLICY.parkMin) + '' : '') + ' (추정)');
        carAttr = (D.car.meta && D.car.meta.attribution) || '경로 © openrouteservice.org · © OpenStreetMap contributors';
      }
    }
    // 시·군·구 출발이 실제로 쓰였을 때: 가정 목록·1일차 안내·출처
    if (doorUsed) assumed.push('집 ↔ 공항·역 = 카카오 길찾기 문 앞 기준 (차는 그 시각 교통 예측 · 공항은 주차 15분 더함)');
    if (SG && sgUsed) {
      const carHome = DOM && mode === 'car';
      assumed.push('집 → ' + (carHome ? '숙소' : '공항') + ' 차 시간 = ' + SG.name + ' 중심점 기준 · 도로×혼잡' + (carHome ? '' : '+주차 ' + mnTx(CAR_POLICY.airBuf) + '') + ' (추정)');
      (notes[1] = notes[1] || []).push({ lv: 'gray', t: SG.name + ' 기준 차 시간 (추정) · 중심점 기준이라 집 위치에 따라 달라요' });
      carAttr = carAttr || (D.car && D.car.meta && D.car.meta.attribution) || '경로 © openrouteservice.org · © OpenStreetMap contributors';
    }
    (notes[1] = notes[1] || []).push({ lv: 'gray', t: '동네 사이 이동 시간 대략값' });
    if (stayUnknown) notes[1].push({ lv: 'gray', t: stayUnknown });
    const end = new Date(start); end.setDate(start.getDate() + nights);
    const f2 = d => (d.getMonth() + 1) + '. ' + d.getDate();
    return { v: 1, type, title: (KX && DT ? KXD[1].home : PART ? C.label : input.cityLabel || C.label) + (DT ? ' 당일치기' : ' ' + nights + '박 ' + N + '일'), sub: (DT ? f2(start) : f2(start) + ' – ' + f2(end)) + (INB ? ' · 공항에서 공항까지' : ' · 집에서 집까지'), start: start.getFullYear() + '-' + String(start.getMonth() + 1).padStart(2, '0') + '-' + String(start.getDate()).padStart(2, '0'), days, notes, assumed, local: C.local || null, sgg: SG && sgUsed ? SG.name : null, dest: input.dest || 'kix', ...(PART ? { part: PART } : {}), go: DOM ? { mode, line: R.lineTx || null, region: R.region } : { mode: INB ? 'inbound' : 'intl', airport: apK }, carAttr, ...(BLANK ? { blank: true } : {}), inp: JSON.parse(JSON.stringify(input)), made: new Date().toISOString() };   // inp = 11/14 #28: 앱에서 비행기 시각을 바꾸면 그날을 다시 짤 때 씀
  }
  // 차 예상 도착 (질문지 start.html도 이 함수를 씀): key 'pt>base' 또는 'sgg:서울 마포구>base' · dep 'HH:MM' · date Date · dest 도시코드 → { dep, arr 'HH:MM', next(다음 날), dur(분), rest(휴게소 쉼 포함) } 또는 null(표에 없음)
  function carEta(key, dep, date, dest) {
    const T = pairOf(key); if (!T || !(T.min > 0) || !/^\d{1,2}:\d{2}$/.test(dep || '')) return null;
    const leave = toMin(dep), raw = T.min * carMult(T.km || 999, leave, date, dest), rest = Math.floor(raw / CAR_POLICY.restEvery) * CAR_POLICY.restMin, arr = Math.max(r5(leave + raw + rest), leave + 30);
    return { dep: toT(leave), arr: toT(arr).replace(/\(.*/, ''), next: arr >= 1440, dur: arr - leave, rest: rest > 0 };
  }
  // 11/24 앱(일정 추가 추천)용: 좌표 두 개 · 도시 이름 → 이동 분 (엔진과 같은 규칙)
  function legLL(a, b, city) { if (!a || !b) return null; const d = hv(a, b), wk = Math.max(3, Math.round(d * 1.3 / 4.5 * 60)), f = FIT[city] || FIT[JPC.has(city) ? '_jp' : '_kr'], tr = Math.round(f[0] + f[1] * d); return d * 1.3 <= 1.6 && wk <= tr ? wk : tr; }
  window.GABOJA_GEN = { make, WAP, stayArea, carEta, legLL, CAR_POLICY, brandOf: id => BRAND[id] || null, sunsetMin, outDay, version: 9, dests: Object.keys(D.cfg || {}) };
})();
