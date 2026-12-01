// 유도 경기 판정과 육성 규칙. 화면(index.html), 점검(sim.js)이 같은 코드를 쓴다.
// 경기 판정 부분은 나중의 온라인 서버에서도 그대로 쓴다.
// 수치는 계획 문서의 제안 값이다. sim.js로 밸런스를 확인하며 조정한다.
const Judo = (() => {
  // 경기는 서로 떨어진 채 시작한다. 한쪽이라도 잡으면 맞잡은 상태(engaged)가 되고, 그때부터 두 선수 모두 기술을 걸 수 있다.
  // 기술의 성패는 상대 무게중심(w)이 기술 방향으로 쏠렸는지로 거의 정한다. 무게는 잡기 우위를 쥔 쪽이 무너뜨리기로 옮긴다.
  // 상대가 방어로 버티면 무게는 반대로 쏠리고(작용과 반작용), 버티지 않으면 무너뜨린 쪽으로 쏠린다. 근거는 판정연구.md에 있다.
  // 선택은 'grip:cross', 'kuzushi:pull', 'throw:seoi'처럼 쓴다. 뒤를 빼면 잡기는 평소 방향, 무너뜨리기는 당기기, 기술은 주특기다.
  // break(뿌리치기)는 상대가 잡기 우위를 쥐고 있을 때만 고를 수 있다. 버튼 위치가 덜 바뀌도록 맨 뒤에 둔다.
  const ACTIONS = ['grip', 'kuzushi', 'throw', 'block', 'counter', 'combo', 'read', 'break'];
  const NAME = { grip: '잡기 싸움', kuzushi: '무너뜨리기', throw: '기술', block: '방어', counter: '되치기', combo: '연결기술', read: '간파', break: '뿌리치기' };
  const UNLOCK = { grip: 1, kuzushi: 1, throw: 1, block: 1, counter: 5, combo: 10, read: 15, break: 1 };
  const APART = ['grip', 'read']; // 떨어져 있을 때 고를 수 있는 행동
  // 왼쪽 행동이 이기는 상대 행동. 표에 없는 조합은 맞붙음(잡기 싸움, 공격끼리)이거나 변화 없음이다.
  // 이긴 뒤의 결과는 무게중심으로 정한다. 예를 들어 방어는 기술을 이기지만, 무게가 크게 무너진 채 받으면 뚫릴 수 있다.
  const BEATS = {
    grip: ['block', 'counter', 'combo', 'read'],
    kuzushi: ['grip', 'block', 'counter', 'read'],
    throw: ['grip', 'kuzushi', 'combo', 'read', 'break'],
    block: ['throw'],
    counter: ['throw'],
    combo: ['block', 'counter', 'kuzushi', 'read', 'break'],
    read: [],
    break: ['grip', 'kuzushi', 'block', 'counter', 'read'],
  };
  const ABIL = { str: '힘', tech: '기술', spd: '스피드', end: '지구력', int: '지능' };
  const STYLES = { attacker: '공격형', defender: '수비형', gripper: '잡기형' };
  // 잡는 방법. 같은 쪽끼리는 스피드, 반대쪽끼리는 힘으로 잡기 우위를 다툰다.
  // 틀어잡기는 상대 뒷깃(목 뒤 깃)을 잡는다. 잡기 싸움에서 앞서고 기술이 잘 들어가지만,
  // 잡은 채 방어나 되치기를 하면 잡기를 소극적으로 쓴 것으로 보고 지도를 준다(IJF: 깃 잡기는 소극적으로 쓰지 않을 때만 허용).
  // 외깃잡기는 한 손으로 상대 한쪽 깃만, 소매만 잡기는 깃을 잡지 않고 소매만 잡는다.
  // 정상 잡기(소매와 깃을 함께 잡기)가 아닌 잡기는 IJF 규정에서 잡은 뒤 바로 공격해야 한다. 게임에서는 틀어잡기와 같이 잡은 채 방어나 되치기를 하면 지도를 준다.
  const GRIPS = { right: '오른쪽 잡기', left: '왼쪽 잡기', cross: '틀어잡기', lapel: '외깃잡기', sleeve: '소매만 잡기' };
  // 잡기 방법마다 다른 점. 수치는 게임에서 정한 것이다.
  // lead: 잡기 싸움에서 앞서는 정도. 한 손 잡기는 빨리 잡는다.
  // kuz: 무너뜨리기 세기 보정. 깃을 잡은 손은 밀기에, 소매를 잡은 손은 당기기와 돌리기에 힘을 싣는다.
  // atk: 모든 기술 성공률 보정. oneHand: 한 손 기술 성공률 보정. guard: 상대 기술 성공률을 낮추는 정도(소매를 잡혀 팔을 못 쓴다).
  // odd: 정상 잡기가 아닌 잡기. 지도 문장에 쓰는 말이다.
  const GRIP_FX = {
    right: {},
    left: {},
    cross: { lead: 0.2, kuz: { pull: 0.05, push: 0.05, side: 0.05 }, atk: 0.05, odd: '뒷깃을 잡은 채' },
    lapel: { lead: 0.1, kuz: { push: 0.1, pull: -0.25, side: -0.25 }, odd: '외깃만 잡은 채' },
    sleeve: { lead: 0.1, kuz: { pull: 0.1, side: 0.1, push: -0.25 }, oneHand: 0.05, guard: 0.05, odd: '소매만 잡은 채' },
  };
  // 무너뜨리는 방향. 오른쪽으로 잡았을 때 상대 몸 기준이며, x는 상대 오른발 쪽, y는 상대 앞꿈치 쪽이다. 왼쪽으로 잡으면 x가 바뀐다.
  const KUZUSHI = { pull: '당기기', push: '밀기', side: '옆으로 돌리기' };
  const KUZUSHI_DIR = { pull: [0.6, 0.8], push: [0.6, -0.8], side: [1, 0] };
  // 기술: 무게가 쏠려야 하는 방향(IJF 기술 설명의 무너뜨리는 방향), 한판 확률 보정, 체력 소모.
  // need는 화면에 보여 줄 필요한 무게. {R}은 잡은 쪽 발, {L}은 반대쪽 발로 바꿔 쓴다.
  // risk: 실패했을 때 건 쪽 무게가 앞으로 쏠리는 정도. 몸을 돌려 넣는 큰 기술일수록 크고, 발만 쓰는 기술은 작다.
  // sweep: 상대가 발을 옮기는 중일 때만 제대로 걸린다. 기술 대신 스피드로 건다.
  // oneHand: 소매만 잡고 한 손으로도 건다(이원희 선수의 빗당겨치기). 잡기 우위가 없어도 성공률이 줄지 않는다.
  // hand: 강도관 분류의 손기술. noCross: 틀어잡은 채로는 걸 수 없는 기술. 뒷깃을 틀어잡은 손은 상대 목 뒤에 있어
  // 상대를 등에 싣거나 아래로 끌어내리거나 소매를 들어 올릴 수 없다.
  // group: 강도관 분류. 기술을 고를 때 이 묶음으로 먼저 고른다.
  // tall: 거는 쪽이 키가 클 때 10cm마다 오르는 성공률. under: 받는 쪽이 키가 클 때 10cm마다 오르는 성공률(상대 밑으로 파고든다).
  // 키 효과는 사용자가 정한 것이다(유도인 테스트 의견: 키 큰 선수는 허벅다리걸기와 허리후리기를 잘하고, 업어치기에 잘 걸린다).
  // cross: 엇잡기(서로 반대쪽으로 잡음)일 때 오르는 성공률. sutemi: 누우면서 메치기. 실패하면 건 쪽이 매트에 누워 심판이 떼어 놓는다.
  // 무게가 거의 실리지 않은 상대에게 누우면서 메치기를 걸면 IJF 규정의 위장 공격(메칠 의도 없이 공격하는 척함)으로 보고 지도를 준다.
  // low: 방어로 자세를 낮춘 상대에게도 무게가 그대로 실린다(배대뒤치기는 앞으로 숙이거나 미는 상대 밑으로 들어간다).
  // 발목받치기와 무릎대돌리기는 IJF 설명에서 둘 다 오른쪽 앞으로 무너뜨린다. 게임에서는 발목받치기를 오른발 쪽에 무게가 실린 상대에게,
  // 무릎대돌리기를 발을 옮기는 중인 상대에게 거는 기술로 나눴다. 허리후리기를 허벅다리걸기보다 오른쪽 앞 모서리로 더 기울인 것도
  // 게임에서 정한 구분이다.
  const GROUPS = { te: '손기술', koshi: '허리기술', ashi: '발기술', sutemi: '누우면서 메치기' };
  const TECHS = {
    seoi: { name: '업어치기', group: 'te', dir: [0, 1], ippon: 0.1, cost: 18, risk: 0.45, need: '앞', hand: true, noCross: true, under: 0.08 },
    taiotoshi: { name: '빗당겨치기', group: 'te', dir: [1, 1], ippon: -0.05, cost: 14, risk: 0.35, need: '{R}발 앞', oneHand: true, hand: true, noCross: true },
    harai: { name: '허리후리기', group: 'koshi', dir: [0.7, 1], ippon: 0.1, cost: 20, risk: 0.45, need: '{R}발 앞', tall: 0.08 },
    sode: { name: '소매들어허리채기', group: 'koshi', dir: [0, 1], ippon: 0.05, cost: 18, risk: 0.45, need: '앞', noCross: true, cross: 0.08 },
    uchimata: { name: '허벅다리걸기', group: 'ashi', dir: [0.4, 1], ippon: 0, cost: 18, risk: 0.45, need: '앞이나 {R}발 앞', tall: 0.08 },
    sasae: { name: '발목받치기', group: 'ashi', dir: [1, 0.5], ippon: -0.1, cost: 10, risk: 0.15, need: '{R}발' },
    hiza: { name: '무릎대돌리기', group: 'ashi', dir: [0.6, 1], ippon: -0.05, cost: 12, risk: 0.2, need: '앞으로 옮기는 중', sweep: true },
    ouchi: { name: '안다리걸기', group: 'ashi', dir: [-1, -1], ippon: -0.1, cost: 16, risk: 0.3, need: '{L} 뒤꿈치' },
    kouchi: { name: '안뒤축후리기', group: 'ashi', dir: [0.2, -1], ippon: -0.15, cost: 10, risk: 0.15, need: '뒤꿈치' },
    osoto: { name: '밭다리걸기', group: 'ashi', dir: [0.5, -1], ippon: 0.15, cost: 24, risk: 0.45, need: '{R} 뒤꿈치' },
    okuri: { name: '모두걸기', group: 'ashi', dir: [1, 0], ippon: -0.15, cost: 10, risk: 0.15, need: '옆으로 옮기는 중', sweep: true },
    tomoe: { name: '배대뒤치기', group: 'sutemi', dir: [0, 1], ippon: 0.1, cost: 18, risk: 0, need: '앞', sutemi: true, low: true },
    tani: { name: '오금대떨어뜨리기', group: 'sutemi', dir: [0, -1], ippon: 0.1, cost: 16, risk: 0, need: '뒤', sutemi: true },
  };
  const TURNS = 8;
  const MAX_TURNS = 30; // ponytail: 골든스코어 무한 반복 방지용 안전장치. 지도 규칙 때문에 실제로는 거의 닿지 않는다
  const START_AP = 20;
  const START_CAP = 10;
  const COMBO_COST = 30;
  const KUZUSHI_COST = 6;
  const IDLE_LIMIT = 3; // 공격하지 않은 턴이 이만큼 쌓이면 지도
  const STAT = 0.06; // 잡기 싸움과 맞대결에서 어빌리티 1 차이가 주는 영향
  const EDGE = 0.05; // 기술 성공률에서 어빌리티 1 차이가 주는 영향. 같은 무게라도 기술이 좋으면 더 잘 메친다
  const IPPON_EDGE = 0.05; // 한판 확률에서 어빌리티 1 차이가 주는 영향
  // 한판이 아닐 때 절반이 될 확률의 기본값. 나머지는 유효다. 무게가 잘 맞고 기술이 좋을수록 절반 쪽으로 간다. 값은 게임에서 정한 것이다.
  const WAZA_BASE = 0.5;
  // 위장 공격 지도 확률의 최댓값. 기술 방향으로 무게가 0.3 미만인 채 건 기술이 실패하면, 덜 무너졌을수록 이 값에 가깝게 지도를 준다.
  // 근거: IJF SOR(2026-01-21) 18.1.1 "Tori makes a single fake attack or several repeated fake attacks with no breaking of uke's balance",
  // "Tori has no realistic possibility to throw". 확률 값은 게임에서 정한 것이다.
  const FALSE_P = 0.4;
  const KUZUSHI_BASE = 0.8; // 무너뜨렸을 때 무게가 쏠리는 정도(0~1)
  const KUZUSHI_STR = 0.04; // 힘 1 차이가 쏠리는 정도에 주는 영향
  const DECAY = 0.3; // 무너진 무게는 다음 턴이 끝나면 이만큼만 남는다
  const SPECIAL_BONUS = 0.06; // 주특기로 기술을 걸 때 성공률 보정
  const FORCE = 0.5; // 무너뜨리기를 하던 상대에게 기술을 걸 때, 상대 무게가 자기 힘 쪽으로 실려 있는 정도
  // 키(cm). 효과는 두 선수의 키 차이로 정한다. 틀어잡기는 키가 큰 쪽이 상대 어깨 너머로 뒷깃을 잡기 쉽다.
  const HEIGHT = { min: 160, max: 195, base: 175 };
  const CROSS_TALL = 0.12; // 틀어잡기 잡기 싸움에서 10cm 더 클 때마다 앞서는 정도
  // 난이도. 컴퓨터 상대에게만 쓴다. ap: 대회 상대 AP 배율.
  // guard: 무게가 무너졌을 때 잡기 싸움 대신 방어와 뿌리치기로 버티는 정도(0이면 예전과 같다).
  // seq: 상대가 행동 순서(예: 무너뜨리기 다음에 기술)를 되풀이하면 그 순서를 읽고 답할 확률.
  // hints: 읽기 힌트와 행동 버튼 아래 설명을 보여 줄지. 어려움은 감춘다(사용자 제안, 2026-12-01).
  // grip: 잡은 뒤 공격 제한. 잡기 우위를 쥔 다음 턴부터 기술을 걸지 않고 보낼 수 있는 턴 수이고, 넘기면 지도다.
  // IJF SOR(2026-01-21) 18.1.1: "The time between conventional kumikata and making an attack is 45 seconds if there is a positive progression."
  // 게임 1턴은 약 30초다. 45초는 1턴과 2턴 사이라, 어려움(1턴)은 걸지 않은 턴을 1턴까지 봐주고 2턴째에 지도를 준다. 무너뜨리기는 공격 준비라 이 카운트를 멈추지 않는다(사용자 결정, 2026-12-01).
  const LEVELS = {
    easy: { name: '쉬움', ap: 0.65, guard: 0, seq: 0, grip: 3, hints: true },
    normal: { name: '보통', ap: 1, guard: 0.6, seq: 0.4, grip: 2, hints: true },
    hard: { name: '어려움', ap: 1.2, guard: 0.8, seq: 0.65, grip: 1, hints: false },
  };
  // 잡은 뒤 공격 제한은 선수가 아니라 경기 규칙이다. 컴퓨터전은 난이도로 정하고, 온라인 대전은 한 값으로 고정한다(IJF대로면 1).
  // 정하지 않은 경기(컴퓨터끼리 점검)는 보통 값을 쓴다.
  const gripLimit = (m) => m.gripLimit ?? LEVELS.normal.grip;
  // 지도까지 남은 턴: 공격하지 않은 턴 카운트와 잡은 뒤 공격 제한 가운데 먼저 끝나는 쪽
  const toShido = (m, i) => {
    const f = m.f[i];
    return Math.min(IDLE_LIMIT - f.idle, f.grip ? gripLimit(m) + 1 - f.gripTurns : Infinity);
  };

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const isAtk = (a) => a === 'throw' || a === 'combo';
  // 받침이 있으면 a, 없으면 b를 붙인다. 예: josa('기술', '이', '가'). 한글이 아니면 둘 다 적는다.
  function josa(w, a, b) {
    const c = w.charCodeAt(w.length - 1) - 0xac00;
    if (c < 0 || c > 11171) return `${w}${a}(${b})`;
    return w + (c % 28 ? a : b);
  }
  const tired = (f) => clamp(0.35 + (1.1 * f.stamina) / f.max, 0.35, 1);
  const crossed = (f) => f.grip && f.hold === 'cross'; // 뒷깃을 틀어잡고 있는 상태
  const techOk = (f, k) => !(TECHS[k].noCross && crossed(f)); // 지금 잡은 상태로 걸 수 있는 기술인지
  // 정상 잡기가 아닌 잡기로 잡기 우위를 쥐고 있으면 그 상태를 말로 쓴 것(예: '뒷깃을 잡은 채'), 아니면 null. 이때 방어와 되치기를 쓰면 지도를 받는다.
  const oddGrip = (f) => (f.grip && f.hold && GRIP_FX[f.hold].odd) || null;
  const fx = (f) => (f.grip && f.hold ? GRIP_FX[f.hold] : {}); // 잡기 우위를 쥔 잡기의 효과
  const unit = ([x, y]) => {
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  const CENTER = () => ({ x: 0, y: 0, step: false });
  const sgn = (f) => (f.hand === 'left' ? -1 : 1); // 잡은 손. 기술과 무너뜨리기의 좌우가 이걸 따른다

  // side: 평소에 잡는 쪽. hand: 마지막으로 잡은 쪽. hold: 잡기 우위를 쥔 잡기 방법(방어로 얻은 우위는 null).
  // w: 무게중심. x는 자기 오른발 쪽(+), y는 자기 앞꿈치 쪽(+), step은 옆으로 발을 옮기는 중인지.
  // reacts: 상대가 무너뜨렸을 때 버틴 횟수와 따라간 횟수. 읽기 힌트와 컴퓨터가 쓴다.
  // height: 키(cm). level: 컴퓨터 상대의 난이도(LEVELS 키). 내 선수는 null이다.
  function fighter(name, abil, style = null, special = 'uchimata', side = 'right', height = HEIGHT.base, level = null) {
    const max = 40 + abil.end * 8;
    return {
      name, abil, style, special, side, hand: side, height, level, max, stamina: max, grip: false, hold: null, w: CENTER(), set: false,
      waza: 0, yuko: 0, shido: 0, idle: 0, gripTurns: 0, readUsed: false, readPending: false, hist: [], reacts: { resist: 0, follow: 0 },
    };
  }

  const newMatch = (a, b) => ({ f: [a, b], turn: 1, engaged: false, golden: false, over: false, winner: null, reason: '' });

  // 연결기술은 주특기로 마무리하므로, 주특기를 지금 잡은 상태로 걸 수 없으면 고를 수 없다
  const available = (m, i) =>
    ACTIONS.filter((a) => m.f[i].abil.int >= UNLOCK[a] && !(a === 'read' && m.f[i].readUsed) && !(a === 'break' && !m.f[1 - i].grip) &&
      !((a === 'kuzushi' || a === 'combo') && !m.f[i].grip) && !(a === 'combo' && !techOk(m.f[i], m.f[i].special)) && (m.engaged || APART.includes(a)));

  // 행동마다 함께 고르는 세부 선택
  const options = (a) => Object.keys(a === 'grip' ? GRIPS : a === 'throw' ? TECHS : a === 'kuzushi' ? KUZUSHI : {});

  // 선택 문자열을 행동(a)과 세부 선택(o)으로 나눈다
  function parse(f, c) {
    const [a, o] = c.split(':');
    if (a === 'grip') return { a, o: GRIPS[o] ? o : f.side };
    if (a === 'kuzushi') return { a, o: KUZUSHI[o] ? o : 'pull' };
    if (a === 'combo') return { a, o: f.special };
    if (a === 'throw') return { a, o: TECHS[o] ? o : f.special };
    return { a, o: null };
  }

  const label = (f, c) => {
    const p = parse(f, c);
    return p.a === 'grip' ? GRIPS[p.o] : p.a === 'throw' ? TECHS[p.o].name : p.a === 'kuzushi' ? KUZUSHI[p.o] : NAME[p.a];
  };

  // 기술에 필요한 무게를 잡은 손에 맞춰 말로 쓴다. 예: 오른쪽으로 잡았으면 밭다리걸기는 '오른 뒤꿈치'
  // 필요한 무게를 말로. hand('right' | 'left')를 주면 그 잡기에 맞춰 오른, 왼으로 쓰고, 주지 않으면 잡는 방향과 상관없이
  // 소매 쪽(내가 소매를 잡은 상대 쪽), 깃 쪽(내가 깃을 잡은 상대 쪽)으로 쓴다. 오른쪽 잡기면 소매 쪽이 상대 오른쪽이다.
  const needText = (k, hand) => {
    const [r, l] = hand === 'right' ? ['오른', '왼'] : hand === 'left' ? ['왼', '오른'] : ['소매 쪽 ', '깃 쪽 '];
    return TECHS[k].need.replace('{R}', r).replace('{L}', l).replace(/ {2,}/g, ' ');
  };

  // a가 d에게 기술 k를 걸 때 d의 무게(w)와 기술 방향이 맞는 정도. 1에 가까울수록 잘 맞고 0 아래면 반대 방향이다.
  function fitOf(a, d, k, w = d.w) {
    if (!techOk(a, k)) return -0.5; // 걸 수 없는 기술을 억지로 걸면 무게와 상관없이 들어가지 않는다
    const t = TECHS[k];
    const [x, y] = unit(t.dir);
    let fit = w.x * x * sgn(a) + w.y * y;
    if (t.sweep && !w.step) fit *= 0.3;
    if (!a.grip && !t.oneHand) fit *= 0.85;
    return fit;
  }

  // 무게를 말로 옮긴다. level 0은 앞뒤만, 1은 좌우까지, 2는 실린 비율까지 쓴다.
  function weightText(w, level) {
    if (w.step) return `${weightText({ ...w, step: false }, level)}, 발을 옮기는 중`;
    if (Math.hypot(w.x, w.y) < 0.2) return '두 발에 고르게';
    const fb = w.y > 0.25 ? '앞' : w.y < -0.25 ? '뒤' : '';
    const foot = w.x > 0.25 ? '오른' : w.x < -0.25 ? '왼' : '';
    if (level === 0) return fb === '앞' ? '앞으로 쏠림' : fb ? '뒤로 쏠림' : '옆으로 쏠림';
    if (level === 1) return foot ? `${foot}${fb === '뒤' ? ' 뒤꿈치' : fb ? '발 앞' : '발 쪽'}` : `${fb}쪽`;
    const pct = Math.round((0.5 + Math.abs(w.x) / 2) * 10) * 10;
    return [foot ? `${foot}발 ${pct}%` : '두 발 고르게', fb && (fb === '앞' ? '앞꿈치' : '뒤꿈치')].filter(Boolean).join(', ');
  }

  // 간파 효과로 이번 턴에 먼저 골라야 하는 선수. 없으면 -1.
  function firstChooser(m) {
    const [a, b] = m.f.map((f) => f.readPending);
    return a && !b ? 1 : b && !a ? 0 : -1;
  }

  function end(m, winner, reason) {
    if (m.over) return;
    m.over = true;
    m.winner = winner;
    m.reason = reason;
  }

  // 점수가 나거나 지도가 나오면 심판이 멈추고, 서로 떨어져 다시 시작한다
  function separate(m, ev) {
    if (!m.engaged || m.over) return;
    m.engaged = false;
    m.f.forEach((f) => Object.assign(f, { grip: false, hold: null, w: CENTER(), gripTurns: 0 }));
    ev.push('서로 떨어져 다시 시작한다.');
  }

  // 점수 단계. 한판 확률 pI를 먼저 보고, 아니면 pW로 절반, 나머지는 유효다
  const grade = (rng, pI, pW) => (rng() < pI ? 'ippon' : rng() < pW ? 'waza' : 'yuko');

  // kind: 'ippon', 'waza', 'yuko'. 유효는 여러 개를 세지만 절반으로 합쳐지지 않는다(IJF SOR 15조)
  function score(m, i, kind, ev) {
    const f = m.f[i];
    const who = josa(f.name, '은', '는');
    if (kind === 'ippon') {
      ev.push(`한판. ${who} 이겼다.`);
      end(m, i, '한판');
    } else if (kind === 'waza' && ++f.waza >= 2) {
      ev.push(`절반. 절반 2개로 ${who} 이겼다.`);
      end(m, i, '절반 2개');
    } else {
      if (kind === 'yuko') f.yuko++;
      ev.push(kind === 'waza' ? '절반.' : '유효.');
      if (m.golden) end(m, i, '골든스코어');
      else separate(m, ev);
    }
  }

  // 기술 판정. w는 이번 턴 상대의 무게이고, 방어로 중심을 되찾았으면 줄어든 값이다.
  // 점수가 나면 true. blocked면 실패 문장은 방어 쪽에서 쓴다.
  // 키와 잡는 방향에 따라 기술마다 달라지는 성공률
  function techBonus(a, d, k) {
    const t = TECHS[k];
    const tall = (a.height - d.height) / 10;
    return (t.tall || 0) * Math.max(0, tall) + (t.under || 0) * Math.max(0, -tall) + (t.cross && a.grip && a.hand !== d.hand ? t.cross : 0);
  }

  function attack(m, ai, k, rng, ev, w = m.f[1 - ai].w, blocked = false) {
    const a = m.f[ai];
    const d = m.f[1 - ai];
    const t = TECHS[k];
    const fit = fitOf(a, d, k, w);
    const edge = t.sweep ? a.abil.spd - d.abil.spd : a.abil.tech - d.abil.str;
    const mine = fx(a);
    const bonus = (k === a.special ? SPECIAL_BONUS : 0) + (mine.atk || 0) + (t.oneHand ? mine.oneHand || 0 : 0) - (t.oneHand ? 0 : fx(d).guard || 0) - (blocked ? 0.05 : 0) + techBonus(a, d, k);
    const p = clamp((fit - 0.1) * 1.1 + edge * EDGE + bonus, 0.03, 0.95) * tired(a);
    if (rng() >= p) {
      // 위장 공격: 막기 전 무게로 상대를 무너뜨렸는지 본다. 누우면서 메치기는 누워 버리므로 늘, 다른 기술은 확률로 지도를 준다
      const bare = fitOf(a, d, k, blocked ? d.w0 : w);
      if (t.sutemi ? bare < 0.2 : rng() < FALSE_P * clamp(1 - bare / 0.3, 0, 1)) {
        a.falseAttack = t.sutemi ? '무게가 실리지 않은 상대에게 누워 버려' : '무게가 실리지 않은 쪽으로 걸어';
      }
      if (t.sutemi) {
        // 누우면서 메치기가 들어가지 않으면 건 쪽이 매트에 누운 채 끝난다. 굳히기가 없으니 심판이 떼어 놓는다
        if (!blocked) ev.push(`${josa(t.name, '이', '가')} 들어가지 않아 ${josa(a.name, '은', '는')} 매트에 누웠다.`);
        separate(m, ev);
        return false;
      }
      // 무게가 실리지 않은 상대에게 기술을 걸면 건 쪽이 앞으로 쏠린다. 몸을 크게 넣는 기술일수록 많이 쏠린다.
      a.w = { x: 0, y: t.risk, step: false };
      a.set = true;
      if (!blocked) ev.push(fit < 0.3 ? `${d.name}의 무게가 실리지 않아 ${josa(t.name, '이', '가')} 먹히지 않았다.` : `${josa(d.name, '은', '는')} 버텨 냈다.`);
      return false;
    }
    ev.push(`${blocked ? '방어가 뚫렸다. ' : ''}${a.name}의 ${josa(t.name, '이', '가')} 들어갔다.`);
    const q = (fit - 0.6) * 0.8 + (a.abil.tech - d.abil.str) * IPPON_EDGE;
    score(m, ai, grade(rng, clamp(0.3 + q + t.ippon, 0.05, 0.85), clamp(WAZA_BASE + q, 0.2, 0.85)), ev);
    return true;
  }

  // 연결기술: 주특기와 반대 방향 기술로 반응을 끌어내, 상대 무게를 주특기 방향으로 쏠리게 한 뒤 건다.
  // 버티거나 되치기를 노리는 상대일수록 크게 반응한다(strong).
  function combo(m, ai, rng, ev, strong) {
    const a = m.f[ai];
    const d = m.f[1 - ai];
    const k = a.special;
    const [x, y] = unit(TECHS[k].dir);
    // 첫 기술은 서서 거는 기술 가운데 고른다. 누우면서 메치기로 흔든 뒤 일어나 거는 연결은 어색하다(사용자 결정, 2026-12-01)
    const fake = Object.keys(TECHS).filter((j) => !TECHS[j].sutemi).reduce((b, j) => {
      const [p, q] = unit(TECHS[j].dir);
      const [r, s] = unit(TECHS[b].dir);
      return p * x + q * y < r * x + s * y ? j : b;
    });
    const mag = clamp((strong ? 0.75 : 0.45) + (a.abil.tech - d.abil.str) * 0.015, 0.2, 1);
    ev.push(`${josa(a.name, '은', '는')} ${TECHS[fake].name}로 반응을 끌어내고 ${TECHS[k].name}로 이었다.`);
    return attack(m, ai, k, rng, ev, { x: x * sgn(a) * mag, y: y * mag, step: !!TECHS[k].sweep });
  }

  // a가 d를 o 방향으로 무너뜨릴 때 쏠리는 정도. 힘 차이, 잡기 방법, 상대 피로에 따라 달라진다.
  const kuzMag = (a, d, o) =>
    clamp(KUZUSHI_BASE + (a.abil.str - d.abil.str) * KUZUSHI_STR + ((fx(a).kuz || {})[o] || 0) + (1 - d.stamina / d.max) * 0.15, 0.35, 1);
  // 무너뜨린 뒤 d의 무게. 버티면 반대로 쏠리고, 따라오면 그쪽으로 쏠린다. 당기거나 옆으로 돌렸을 때 따라오면 발을 옮기는 중이 된다.
  function kuzWeight(a, d, o, resist, mag = kuzMag(a, d, o)) {
    const [x, y] = unit(KUZUSHI_DIR[o]);
    const s = resist ? -1 : 1;
    return { x: s * x * sgn(a) * mag, y: s * y * mag, step: !resist && o !== 'push' };
  }

  // 무너뜨리기. 상대가 버티면(방어) 반대로, 버티지 않으면 무너뜨린 쪽으로 무게가 쏠린다. 지친 상대일수록 크게 쏠린다.
  function kuzushi(m, ai, o, resist, ev) {
    const a = m.f[ai];
    const d = m.f[1 - ai];
    d.w = kuzWeight(a, d, o, resist);
    d.set = true;
    d.reacts[resist ? 'resist' : 'follow']++;
    const how = { pull: '앞으로 당겼다', push: '뒤로 밀었다', side: '옆으로 돌렸다' }[o];
    const react = resist ? '버텨서 무게가' : o === 'push' ? '밀려서 무게가' : '따라오며 발을 옮겼다. 무게는';
    ev.push(`${josa(a.name, '은', '는')} ${how}. ${josa(d.name, '은', '는')} ${react} ${weightText({ ...d.w, step: false }, 0).replace('쏠림', '쏠렸다')}.`);
  }

  // 무너뜨리기를 하던 상대는 자기 힘 쪽으로 무게가 실려 있다. 밀던 상대는 앞으로 내딛고, 당기던 상대는 뒤로 기대고,
  // 돌리던 상대는 같이 옆으로 발을 옮긴다. "밀면 당기고 당기면 민다"는 원리다. 이 무게는 이번 턴에만 쓰고 다음 턴에는 대부분 돌아온다.
  const forceWeight = (d, o) => ({ push: { x: 0, y: FORCE, step: true }, pull: { x: 0, y: -FORCE, step: false }, side: { x: -sgn(d) * FORCE, y: 0, step: true } })[o];
  function useForce(m, ai, o, ev) {
    const a = m.f[ai];
    const d = m.f[1 - ai];
    d.w = forceWeight(d, o);
    const how = { push: '미는 힘을 받아 앞으로 끌어들였다', pull: '당기는 힘을 따라 뒤로 밀어붙였다', side: '돌리는 힘을 따라 옆으로 흘렸다' }[o];
    ev.push(`${josa(a.name, '은', '는')} ${d.name}의 ${how}.`);
  }

  // 뿌리치려던 상대는 몸을 뒤로 빼고 있다. 그때 기술이 들어오면 무게가 뒤로 실려 있다
  function pullBack(m, ai, ev) {
    const d = m.f[1 - ai];
    d.w = { x: 0, y: -FORCE * 0.8, step: false };
    ev.push(`${josa(d.name, '은', '는')} 뿌리치며 몸을 뒤로 빼고 있었다.`);
  }

  function takeGrip(m, i, hold, ev) {
    const f = m.f[i];
    const o = m.f[1 - i];
    const how = { cross: '틀어잡아 ', lapel: '외깃을 잡아 ', sleeve: '소매만 잡아 ' }[hold] || (m.engaged ? '' : '먼저 잡아 ');
    m.engaged = true;
    Object.assign(f, { grip: true, hold, pressed: true, gripTurns: 0 });
    if (hold === 'right' || hold === 'left') f.hand = hold;
    Object.assign(o, { grip: false, hold: null, gripTurns: 0 });
    const odd = oddGrip(f);
    ev.push(`${josa(f.name, '은', '는')} ${how}잡기 우위를 잡았다.` + (odd ? ` ${odd} 방어나 되치기를 하면 지도를 받는다.` : ''));
  }

  // 방어는 자세를 낮춰 무너진 중심을 되찾는다. 힘이 셀수록 많이 되찾는다.
  const recover = (f) => {
    const r = 1 - clamp(0.72 + f.abil.str * 0.012, 0.7, 0.95);
    return { x: f.w.x * r, y: f.w.y * r, step: false };
  };
  // 공격하는 쪽이 빠르고 기술이 좋으면 상대가 중심을 다 되찾기 전에 들어간다
  const through = (a, d, w) => {
    const k = clamp(1 + (a.abil.spd - d.abil.spd) * 0.08 + (a.abil.tech - d.abil.str) * 0.04, 0.5, 2.5);
    return { x: w.x * k, y: w.y * k, step: false };
  };

  // w가 상성에서 이겼을 때 결과. cw는 이긴 쪽, cl은 진 쪽의 선택이다.
  function win(m, w, cw, cl, rng, ev) {
    if (cw.a === 'grip') return takeGrip(m, w, cw.o, ev);
    if (cw.a === 'kuzushi') return kuzushi(m, w, cw.o, cl.a === 'block', ev);
    if (cw.a === 'break') {
      ev.push(`${josa(m.f[w].name, '은', '는')} 상대의 잡기를 뿌리쳤다.`);
      return separate(m, ev);
    }
    if (cw.a === 'throw') {
      if (cl.a === 'kuzushi') useForce(m, w, cl.o, ev);
      if (cl.a === 'break') pullBack(m, w, ev);
      return attack(m, w, cw.o, rng, ev);
    }
    if (cw.a === 'combo') return combo(m, w, rng, ev, cl.a === 'block' || cl.a === 'counter');
    // 방어나 되치기가 상대 기술을 받았다. l이 공격한 쪽이다.
    const l = 1 - w;
    const a = m.f[l];
    const d = m.f[w];
    if (cw.a === 'block') {
      const t = TECHS[cl.o];
      if (attack(m, l, cl.o, rng, ev, t.low ? d.w0 : through(a, d, d.w), true)) return;
      a.stamina = Math.max(0, a.stamina - 20);
      ev.push(`${josa(d.name, '은', '는')} 자세를 낮춰 막아 냈다. ${a.name}의 체력이 크게 줄었다.`);
      return m.engaged ? takeGrip(m, w, null, ev) : undefined;
    }
    // 되치기는 무게가 실리지 않은 기술을 받아친다. 무게가 맞는 기술에는 거의 통하지 않는다.
    const fit = fitOf(a, d, cl.o);
    const edge = (d.abil.str + d.abil.int) / 2 - a.abil.tech;
    if (rng() < clamp(0.85 - 1.3 * fit + edge * 0.04, 0.03, 0.9) * tired(d)) {
      ev.push(`${a.name}의 ${TECHS[cl.o].name}에 무게가 실리지 않았다. ${d.name}의 되치기가 들어갔다.`);
      return score(m, w, grade(rng, clamp(0.3 + edge * IPPON_EDGE, 0.05, 0.8), clamp(WAZA_BASE + edge * IPPON_EDGE, 0.2, 0.85)), ev);
    }
    ev.push('되치기가 빗나갔다.');
    attack(m, l, cl.o, rng, ev);
  }

  // 잡기 싸움끼리 맞붙었을 때 선수 0이 앞서는 정도와 설명.
  // 잡기 방법이 앞서는 정도(lead)가 다르면 앞서는 쪽이 유리하고, 같은 잡기끼리는 스피드, 서로 다른 잡기끼리는 힘으로 다툰다.
  function gripContest(m, p, q) {
    const [a, b] = m.f;
    const by = (k) => (a.abil[k] - b.abil[k]) * STAT * (4 / 3);
    const reach = (a.height - b.height) / 10;
    const [lp, lq] = [p, q].map((o, k) => (GRIP_FX[o].lead || 0) + (o === 'cross' ? CROSS_TALL * Math.max(0, k ? -reach : reach) : 0));
    if (lp !== lq) return [by('spd') + lp - lq, `${josa(GRIPS[lp > lq ? p : q], '이', '가')} 앞선다.`];
    if (p === q) return [by('spd'), p === 'right' || p === 'left' ? '맞잡기다. 스피드 싸움이다.' : `둘 다 ${josa(GRIPS[p], '을', '를')} 노린다. 스피드 싸움이다.`];
    return [by('str'), p === 'right' || p === 'left' ? '엇잡기다. 힘 싸움이다.' : '서로 다르게 잡는다. 힘 싸움이다.'];
  }

  // 두 선수의 선택을 받아 경기 상태를 바꾸고, 이번 턴에 일어난 일을 문장 목록으로 돌려준다.
  function resolve(m, acts, rng = Math.random) {
    const ev = [];
    const cs = acts.map((c, i) => parse(m.f[i], c));
    const [x, y] = cs.map((c) => c.a);
    const due = m.f.map(oddGrip);
    const apart = !m.engaged;
    m.f.forEach((f, i) => {
      const { a, o } = cs[i];
      f.readPending = false;
      f.pressed = false;
      // 떨어져 있을 때의 잡기는 사실상 정해진 선택이라 기록과 지도 누적에서 뺀다
      if (!apart) f.hist.push(a);
      if (a === 'read') f.readUsed = true;
      f.w0 = f.w; // 방어로 되찾기 전의 무게
      if (a === 'block') f.w = recover(f);
    });
    ev.push(`${josa(m.f[0].name, '은', '는')} ${label(m.f[0], acts[0])}, ${josa(m.f[1].name, '은', '는')} ${label(m.f[1], acts[1])}.`);

    if (BEATS[x].includes(y)) win(m, 0, cs[0], cs[1], rng, ev);
    else if (BEATS[y].includes(x)) win(m, 1, cs[1], cs[0], rng, ev);
    else if (x === y && (x === 'grip' || isAtk(x))) {
      // 잡기 싸움은 잡는 방법에 따라 다툰다. 공격끼리는 상대 무게가 더 잘 맞는 쪽, 스피드가 높은 쪽, 잡기 우위를 가진 쪽이 먼저 건다.
      const [a, b] = m.f;
      const fits = x === 'throw' ? (a.grip || b.grip ? [fitOf(a, b, cs[0].o), fitOf(b, a, cs[1].o)] : [0, 0]) : [0, 0];
      const [lead, how] = x === 'grip' ? gripContest(m, cs[0].o, cs[1].o) : [(fits[0] - fits[1]) * 1.5 + (a.abil.spd - b.abil.spd) * STAT * (4 / 3), ''];
      const i = rng() < clamp(0.5 + lead + (a.grip ? 0.25 : 0) - (b.grip ? 0.25 : 0), 0.05, 0.95) ? 0 : 1;
      if (x === 'grip') {
        ev.push(how);
        takeGrip(m, i, cs[i].o, ev);
      } else {
        ev.push(`동시에 들어갔다. 먼저 건 쪽은 ${josa(m.f[i].name, '이다', '다')}.`);
        if (x === 'throw') attack(m, i, cs[i].o, rng, ev);
        else combo(m, i, rng, ev, false);
      }
    } else ev.push('서로 탐색만 했다.');

    // 체력은 판정이 끝난 뒤에 줄어든다. 이번 턴의 판정은 턴을 시작할 때의 체력으로 한다.
    cs.forEach(({ a, o }, i) => {
      const cost = a === 'throw' ? TECHS[o].cost : a === 'combo' ? COMBO_COST : a === 'kuzushi' ? KUZUSHI_COST : 0;
      m.f[i].stamina = Math.max(0, m.f[i].stamina - cost);
    });
    if (!m.over) afterTurn(m, cs.map((c) => c.a), due, apart, ev);
    // 무너진 무게는 오래가지 않는다. 이번 턴에 새로 쏠리지 않았으면 대부분 돌아온다.
    m.f.forEach((f) => {
      if (!f.set) f.w = { x: f.w.x * DECAY, y: f.w.y * DECAY, step: false };
      f.set = false;
    });
    return ev;
  }

  function afterTurn(m, acts, due, apart, ev) {
    let shido = false;
    const give = (f, why) => {
      f.shido++;
      shido = true;
      ev.push(`${josa(f.name, '은', '는')} ${why} 지도를 받았다. 지도 ${f.shido}개.`);
    };
    m.f.forEach((f, i) => {
      const had = f.shido;
      const falseAttack = f.falseAttack;
      f.falseAttack = false;
      // 상대 공격을 받아 낸 방어와 되치기는 공격한 턴으로 친다
      const active = isAtk(acts[i]) || ((acts[i] === 'block' || acts[i] === 'counter') && isAtk(acts[1 - i]));
      // 정상 잡기가 아닌 잡기(뒷깃, 외깃, 소매만)를 쥔 채 방어나 되치기를 했다. 이 지도를 받은 턴은 지도 누적을 따로 세지 않는다.
      if (due[i] && (acts[i] === 'block' || acts[i] === 'counter')) {
        f.grip = false;
        f.idle = 0;
        give(f, `${due[i]} 방어에 써서`);
      }
      else if (falseAttack) {
        f.idle = 0;
        give(f, `${falseAttack} 위장 공격으로`);
      }
      // 잡기 우위를 잡은 턴과 무너뜨린 턴은 그대로 둔다. 잡고 무너뜨리는 것은 공격 준비라서다(사용자 결정, 2026-12-01).
      // 무너뜨리기만 되풀이하며 시간을 끄는 것은 아래 잡은 뒤 공격 제한이 막는다
      else if (active) f.idle = 0;
      else if (!apart && !f.pressed && acts[i] !== 'kuzushi' && ++f.idle >= IDLE_LIMIT) {
        f.idle = 0;
        give(f, `공격하지 않은 턴이 ${IDLE_LIMIT}번 쌓여`);
      }
      // 잡은 뒤 공격 제한(IJF 45초): 잡기 우위를 쥔 동안 기술을 걸지 않은 턴을 센다. 잡은 턴은 세지 않고, 무너뜨린 턴은 센다
      if (!f.grip || isAtk(acts[i])) f.gripTurns = 0;
      else if (!f.pressed && f.shido === had && ++f.gripTurns > gripLimit(m)) {
        Object.assign(f, { gripTurns: 0, idle: 0 });
        give(f, '잡은 뒤 공격하지 않아');
      }
      if (!f.grip) f.hold = null;
    });
    const out = m.f.map((f) => f.shido >= 3);
    if (out[0] && out[1]) return end(m, null, '양쪽 반칙패');
    if (out[0] || out[1]) return end(m, out[0] ? 1 : 0, '반칙패');
    if (shido) separate(m, ev);

    m.f.forEach((f, i) => {
      if (acts[i] !== 'read') return;
      f.readPending = true;
      ev.push(`${josa(f.name, '은', '는')} 간파를 썼다. 다음 턴에는 상대가 먼저 고른다.`);
    });

    if (!m.golden && m.turn >= TURNS) {
      const [a, b] = m.f;
      // 기술 점수를 비교한다. 유효는 아무리 많아도 절반 하나를 이기지 못한다(사용자 결정, 2026-12-01)
      if (a.waza !== b.waza) return end(m, a.waza > b.waza ? 0 : 1, '절반 우세');
      if (a.yuko !== b.yuko) return end(m, a.yuko > b.yuko ? 0 : 1, '유효 우세');
      m.golden = true;
      ev.push('정규 시간이 끝났다. 골든스코어에 들어간다. 먼저 점수를 내는 쪽이 이긴다.');
      separate(m, ev);
    }
    if (++m.turn > MAX_TURNS) {
      const [a, b] = m.f;
      end(m, a.shido === b.shido ? null : a.shido < b.shido ? 0 : 1, '시간 초과');
    }
  }

  // 컴퓨터 선수의 기본 선택 비율
  const WEIGHT = {
    attacker: { grip: 25, kuzushi: 30, throw: 30, block: 10, counter: 10, combo: 20, read: 5, break: 10 },
    defender: { grip: 20, kuzushi: 15, throw: 15, block: 30, counter: 30, combo: 5, read: 5, break: 25 },
    gripper: { grip: 40, kuzushi: 35, throw: 20, block: 15, counter: 10, combo: 10, read: 5, break: 25 },
  };

  const pick = (list, rng) => list[Math.floor(rng() * list.length)];

  function weighted(list, w, rng) {
    let r = rng() * w.reduce((s, v) => s + v, 0);
    for (let k = 0; k < list.length; k++) if ((r -= w[k]) < 0) return list[k];
    return list[list.length - 1];
  }

  // i가 상대에게 걸 수 있는 기술 가운데 무게가 가장 잘 맞는 기술과 그 정도. w를 주면 상대 무게를 그 값으로 본다.
  function bestTech(m, i, w = m.f[1 - i].w) {
    const [me, op] = [m.f[i], m.f[1 - i]];
    return Object.keys(TECHS).filter((k) => techOk(me, k)).reduce((b, k) => {
      const fit = fitOf(me, op, k, w) + (k === me.special ? 0.05 : 0) + techBonus(me, op, k);
      return fit > b.fit ? { k, fit } : b;
    }, { k: me.special, fit: -9 });
  }

  // 이번 경기에서 기술을 자주 걸어 온 선수. 무게가 맞지 않는 기술이 섞이기 쉽다.
  const rash = (f) => f.hist.length >= 4 && f.hist.filter((a) => a === 'throw').length / f.hist.length >= 0.4;

  // 상대가 target을 고를 것으로 볼 때의 답. 무게 상태를 보고 점수를 낼 수 있는 답을 먼저 고른다.
  function answer(m, i, acts, target) {
    const mine = bestTech(m, i).fit;
    const theirs = bestTech(m, 1 - i).fit;
    const pref = {
      throw: theirs >= 0.35 ? ['block', 'counter'] : ['counter', 'block'],
      combo: ['grip', 'throw'],
      kuzushi: ['throw', 'break'], // 무너뜨리던 상대는 자기 힘 쪽으로 무게가 실려 있다
      grip: mine >= 0.45 ? ['throw', 'kuzushi', 'break'] : ['kuzushi', 'break', 'throw'],
      block: ['combo', 'kuzushi', 'grip'],
      counter: mine >= 0.45 ? ['throw', 'combo', 'kuzushi'] : ['combo', 'kuzushi', 'grip'],
      break: mine >= 0.3 ? ['throw', 'combo'] : ['combo', 'throw'],
      read: mine >= 0.45 ? ['throw', 'kuzushi', 'grip'] : ['kuzushi', 'grip', 'throw'],
    }[target];
    return pref.find((a) => acts.includes(a)) || null;
  }

  // 컴퓨터 선수의 선택. known은 간파로 알게 된 상대의 이번 턴 선택이다.
  function aiChoose(m, i, rng = Math.random, known = null) {
    return withOption(m, i, aiAction(m, i, rng, known && known.split(':')[0]), rng, known);
  }

  function aiAction(m, i, rng, known) {
    const me = m.f[i];
    const op = m.f[1 - i];
    const all = available(m, i);
    // 정상 잡기가 아닌 잡기를 쥐고 있으면 지도를 받는 방어와 되치기는 고르지 않는다
    const acts = oddGrip(me) ? all.filter((a) => a !== 'block' && a !== 'counter') : all;
    if (known) return answer(m, i, acts, known) || pick(acts, rng);
    // 상대가 최근 3턴 중 2번 이상 같은 행동을 했으면 지능에 비례한 확률로 그 행동에 대한 답을 고른다. 3번 내리 같으면 더 잘 읽는다.
    const recent = op.hist.slice(-3);
    for (const a of new Set(recent)) {
      const n = recent.filter((r) => r === a).length;
      if (n < 2 || rng() >= 0.2 + me.abil.int * 0.04 + (n === 3 ? 0.25 : 0)) continue;
      const res = answer(m, i, acts, a);
      if (res) return res;
    }
    // 난이도가 있으면 상대의 행동 순서를 읽는다. 직전 행동 다음에 주로 한 행동이 2번 넘게, 60% 넘게 같으면 그 행동을 노린다
    const lv = LEVELS[me.level] || LEVELS.easy;
    const h = op.hist;
    if (lv.seq && h.length >= 3) {
      const next = {};
      for (let k = 0; k + 1 < h.length; k++) if (h[k] === h[h.length - 1]) next[h[k + 1]] = (next[h[k + 1]] || 0) + 1;
      const tot = Object.values(next).reduce((x, y) => x + y, 0);
      const [a, n] = Object.entries(next).sort((x, y) => y[1] - x[1])[0] || [];
      if (n >= 2 && n / tot >= 0.6 && rng() < lv.seq) {
        const res = answer(m, i, acts, a);
        if (res) return res;
      }
    }
    // 무게를 본다. mine은 내가 걸 수 있는 기술이, theirs는 상대가 나에게 걸 수 있는 기술이 얼마나 잘 맞는지다.
    const mine = bestTech(m, i).fit;
    const theirs = bestTech(m, 1 - i).fit;
    // 무게가 무너졌으면(난이도가 있을 때) 잡기 싸움보다 방어와 뿌리치기로 버틴다
    const shaken = theirs >= 0.45 ? lv.guard : 0;
    const w = acts.map((a) => {
      let v = WEIGHT[me.style][a];
      if (a === 'throw') v *= mine >= 0.5 ? 5 : mine >= 0.3 ? 1.5 : 0.15;
      if (a === 'combo') v *= me.grip ? 1.5 : 0.7;
      if (isAtk(a)) {
        if (oddGrip(op)) v *= 1.5; // 정상 잡기가 아닌 잡기를 쥔 상대는 방어하기 어려우니 먼저 건다
        if (me.stamina < me.max * 0.3) v *= 0.5;
        if (toShido(m, i) <= 1) v *= 40; // 지도를 피하려고 무게가 맞지 않아도 건다
      } else if (a === 'kuzushi') v *= mine >= 0.5 ? 0.4 : 4; // 잡기 우위를 쥐었으면 쉬지 않고 무너뜨린다
      else if (a === 'block') v *= theirs >= 0.5 ? 3 : op.grip ? 1 : 0.3;
      // 지도 직전인 상대는 무게가 맞지 않아도 걸어 오기 쉬우니 되치기를 노린다
      // 무게를 무너뜨리지 않고 자주 걸어 오는 상대에게도 되치기를 노린다
      else if (a === 'counter') v *= theirs >= 0.5 ? 0.3 : toShido(m, 1 - i) <= 1 || rash(op) ? 2.5 : 0.3;
      else if (a === 'grip') v *= me.grip ? 0.3 : 1.5;
      else if (a === 'break') v *= 0.4;
      // 방어만 늘리면 연결기술에 뻔히 읽히므로, 뿌리치며 몸을 빼거나 되치기를 노리는 쪽도 섞는다
      if (a === 'break') v *= 1 + 6 * shaken;
      if (a === 'counter') v *= 1 + 2 * shaken;
      if (a === 'grip' || a === 'kuzushi') v *= 1 - 0.8 * shaken;
      return v;
    });
    return weighted(acts, w, rng);
  }

  // 세부 선택. 잡기는 평소 쪽을 주로 쓴다.
  // 기술은 지능이 높을수록 상대 무게를 정확히 읽어 맞는 기술을 고르고, 못 읽으면 주특기를 주로 쓴다.
  // 무너뜨리기는 지능이 높을수록 상대가 버틸지 따라올지 짐작해, 주특기가 잘 맞게 되는 방향을 고른다.
  // 잡기는 주특기에 맞춰 고른다. 뒤로 메치는 주특기면 밀기가 센 외깃잡기를, 한 손 기술이면 소매만 잡기를 더 자주 쓴다.
  function withOption(m, i, a, rng, known = null) {
    const f = m.f[i];
    const op = m.f[1 - i];
    if (a === 'grip') {
      const other = f.side === 'right' ? 'left' : 'right';
      const t = TECHS[f.special];
      const odd = [t.noCross ? 3 : f.style === 'gripper' ? 25 : 12, t.dir[1] < 0 ? 15 : 5, t.oneHand ? 20 : 8]; // 주특기를 틀어잡은 채 걸 수 없으면 틀어잡기를 거의 안 쓴다
      return `grip:${weighted([f.side, other, 'cross', 'lapel', 'sleeve'], [55, 15, ...odd], rng)}`;
    }
    if (a === 'kuzushi') {
      const keys = Object.keys(KUZUSHI);
      if (rng() >= 0.1 + f.abil.int * 0.05) return `kuzushi:${weighted(keys, [45, 35, 20], rng)}`;
      const r = (op.reacts.resist + 1) / (op.reacts.resist + op.reacts.follow + 2);
      const after = (o, s) => fitOf(f, op, f.special, kuzWeight(f, op, o, s < 0));
      const value = (o) => r * after(o, -1) + (1 - r) * after(o, 1);
      return `kuzushi:${keys.reduce((b, o) => (value(o) > value(b) ? o : b))}`;
    }
    if (a !== 'throw') return a;
    // 상대가 무너뜨리기를 고른 것을 알면 그 힘을 이용하는 기술을 고른다
    const [ka, ko] = (known || '').split(':');
    if (ka === 'kuzushi') return `throw:${bestTech(m, i, forceWeight(op, ko || 'pull')).k}`;
    // 지도 직전에는 공들여 상대 무게를 보고 고른다
    if (toShido(m, i) <= 1 || rng() < 0.3 + f.abil.int * 0.05) return `throw:${bestTech(m, i).k}`;
    const keys = Object.keys(TECHS).filter((k) => techOk(f, k));
    const low = f.stamina < f.max * 0.4;
    return `throw:${weighted(keys, keys.map((k) => (k === f.special ? 40 : 10) * (low && TECHS[k].cost <= 10 ? 3 : 1)), rng)}`;
  }

  // 읽기 힌트. 상대의 실제 선택은 쓰지 않고, 누구나 볼 수 있는 정보만 쓴다. 상대 무게는 화면 위쪽에 따로 보여 준다.
  function hint(m, i) {
    const int = m.f[i].abil.int;
    const op = m.f[1 - i];
    const h = op.hist;
    const s = op.stamina / op.max;
    const out = [s < 0.3 ? '상대가 많이 지쳐 보인다. 무너뜨리면 크게 쏠린다' : s < 0.6 ? '상대 숨이 조금 거칠다' : '상대 호흡이 아직 여유롭다'];
    out.push(`상대는 주로 ${op.side === 'right' ? '오른쪽' : '왼쪽'}으로 잡는다`);
    if (oddGrip(op)) out.push(`상대가 ${josa(GRIPS[op.hold], '을', '를')} 했다. 상대는 방어나 되치기를 하면 지도를 받는다`);
    const count = (list) => ACTIONS.map((a) => [a, list.filter((x) => x === a).length]).filter(([, n]) => n);
    if (int >= 5 && h.length) {
      const recent = h.slice(-3);
      const [a, n] = count(recent).sort((p, q) => q[1] - p[1])[0];
      out.push(`최근 ${recent.length}턴 동안 ${josa(NAME[a], '을', '를')} ${n}번 골랐다`);
    }
    if (int >= 10) {
      const atk = h.filter(isAtk).length / h.length;
      const grip = h.filter((x) => x === 'grip' || x === 'kuzushi').length / h.length;
      const style = h.length < 3 ? '' : atk >= 0.5 ? 'attacker' : grip >= 0.4 ? 'gripper' : 1 - atk - grip >= 0.5 ? 'defender' : '';
      out.push(style ? `${STYLES[style]}으로 보인다` : '성향은 아직 모르겠다');
      const { resist, follow } = op.reacts;
      if (resist + follow >= 2) out.push(resist > follow ? '무너뜨리면 버티는 편이다' : follow > resist ? '무너뜨리면 따라오는 편이다' : '무너뜨리면 버티기도 하고 따라오기도 한다');
    }
    if (int >= 15 && h.length) out.push(`전체 기록은 ${count(h).map(([a, n]) => `${NAME[a]} ${n}번`).join(', ')}이다`);
    return out.join('. ') + '.';
  }

  // 지능에 따라 상대 무게를 얼마나 자세히 보는지. 0은 앞뒤만, 1은 좌우까지, 2는 실린 비율까지.
  const readLevel = (f) => (f.abil.int >= 10 ? 2 : f.abil.int >= 5 ? 1 : 0);

  // AP를 무작위로 나눠 찍은 어빌리티. 컴퓨터 상대 생성용.
  function randomBuild(ap = START_AP, cap = START_CAP, rng = Math.random) {
    const keys = Object.keys(ABIL);
    const b = Object.fromEntries(keys.map((k) => [k, 1]));
    while (ap > 0) {
      const k = pick(keys, rng);
      if (b[k] < cap) b[k]++, ap--;
    }
    return b;
  }

  // ---- 육성 ----

  const MAX_ABIL = 20;
  const REWARD_AP = 3;
  const LAST_WEEK = 12;
  const ROUNDS = ['8강', '4강', '결승'];
  // ap: 라운드별 상대가 받는 AP. 모든 어빌리티 1에서 시작한다.
  const TOURNAMENTS = [
    { week: 4, name: '지역 대회', ap: [7, 9, 11] },
    { week: 8, name: '전국 대회', ap: [14, 16, 19] },
    { week: 12, name: '세계 대회', ap: [20, 23, 27] },
  ];
  const TRAININGS = [
    { key: 'str', name: '근력 훈련', abil: 'str', fatigue: 30 },
    { key: 'tech', name: '메치기 연습', abil: 'tech', fatigue: 20 },
    { key: 'spd', name: '순발력 훈련', abil: 'spd', fatigue: 20 },
    { key: 'end', name: '달리기', abil: 'end', fatigue: 30 },
    { key: 'int', name: '영상 분석', abil: 'int', fatigue: 10 },
    { key: 'rest', name: '휴식', abil: null, fatigue: -40 },
  ];
  const SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권'];
  const GIVEN = ['민준', '서준', '도윤', '예준', '시우', '하준', '지호', '주원', '지후', '준우', '현우', '건우', '우진', '선우', '연우', '유준', '정우', '승현', '지환', '은호'];

  const newCareer = (name, special, abil, height = HEIGHT.base, level = 'normal') => ({ name, special, abil: { ...abil }, height, level, week: 1, fatigue: 0, round: 0, ap: 0, results: [] });
  const tournamentOf = (c) => TOURNAMENTS.find((t) => t.week === c.week) || null;
  const nextTournament = (c) => TOURNAMENTS.find((t) => t.week >= c.week) || null;
  // 피로가 30 이하면 반드시 오르고, 그 위로는 피로에 비례해 실패할 수 있다
  const trainChance = (c) => clamp(1.3 - c.fatigue / 100, 0.3, 1);

  // 한 주 훈련. 어빌리티가 올랐으면 true.
  function train(c, key, rng = Math.random) {
    const t = TRAININGS.find((x) => x.key === key);
    const gained = !!t.abil && c.abil[t.abil] < MAX_ABIL && rng() < trainChance(c);
    if (gained) c.abil[t.abil]++;
    c.fatigue = clamp(c.fatigue + t.fatigue, 0, 100);
    c.week++;
    return gained;
  }

  // 대회 경기에 나갈 내 선수. 피로가 높으면 시작 체력이 줄어든다.
  function careerFighter(c) {
    const f = fighter(c.name, { ...c.abil }, null, c.special, 'right', c.height || HEIGHT.base);
    f.stamina = Math.round(f.max * (1 - c.fatigue / 200));
    return f;
  }

  // 상대는 열에 일곱이 오른쪽으로 잡는다. 키는 165~190cm, AP는 난이도에 따라 늘거나 준다
  function opponent(c, rng = Math.random) {
    const t = tournamentOf(c);
    const lv = c.level || 'normal';
    const name = pick(SURNAMES, rng) + pick(GIVEN, rng);
    const height = 165 + Math.round(rng() * 25);
    return fighter(name, randomBuild(Math.round(t.ap[c.round] * LEVELS[lv].ap), MAX_ABIL, rng), pick(Object.keys(STYLES), rng), pick(Object.keys(TECHS), rng), rng() < 0.7 ? 'right' : 'left', height, lv);
  }

  // 대회 경기 결과를 반영한다. 'next' 다음 라운드, 'out' 탈락, 'reward' 결승을 치르고 AP 보상, 'end' 마지막 대회가 끝남
  function afterMatch(c, won) {
    const t = tournamentOf(c);
    if (c.round < ROUNDS.length - 1) {
      if (won) return c.round++, 'next';
      c.results.push({ name: t.name, place: `${ROUNDS[c.round]} 탈락` });
      return 'out';
    }
    c.results.push({ name: t.name, place: won ? '우승' : '준우승' });
    c.round = 0;
    c.week++;
    if (c.week > LAST_WEEK) return 'end';
    c.ap += REWARD_AP;
    return 'reward';
  }

  return {
    ACTIONS, NAME, UNLOCK, APART, BEATS, ABIL, STYLES, GRIPS, KUZUSHI, TECHS, GROUPS, HEIGHT, LEVELS, toShido, gripLimit, TURNS, IDLE_LIMIT, START_AP, START_CAP, techBonus,
    josa, fighter, newMatch, available, options, parse, label, crossed, oddGrip, techOk, firstChooser, resolve, aiChoose, hint, randomBuild,
    fitOf, bestTech, weightText, needText, readLevel, GRIP_FX, kuzWeight, forceWeight,
    MAX_ABIL, REWARD_AP, LAST_WEEK, ROUNDS, TOURNAMENTS, TRAININGS,
    newCareer, tournamentOf, nextTournament, trainChance, train, careerFighter, opponent, afterMatch,
  };
})();

if (typeof module !== 'undefined') module.exports = Judo;
