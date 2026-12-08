'use strict';

// ===== 定数 =====
// 段位の並び（低い → 高い）。「段位違い」はこの並びで隣の段位を使う
const DAN_ORDER = ['五段', '六段', '七段', '八段', '九段', '十段', '玄人', '名人', '超人', '達人'];
// 出題範囲が広がる順番
const UNLOCK_ORDER = ['達人', '超人', '名人', '玄人', '十段', '九段', '八段', '七段', '六段', '五段'];
const CORRECT_PER_UNLOCK = 3;
// 同時に出題される段位の数（新しい段位が入ると、一番古い段位が外れる）
const WINDOW_SIZE = 3;

const VERSION_IDS = VERSIONS.map(v => v.id);
const versionsBetween = (from, to) =>
  VERSION_IDS.slice(VERSION_IDS.indexOf(from), VERSION_IDS.indexOf(to) + 1);

const MODES = {
  vol1: { name: 'vol.1', versions: versionsBetween('ソライロ', 'イエロー') },
  vol2: { name: 'vol.2', versions: versionsBetween('ブルー', 'ニジイロ2026') },
  all:  { name: 'ALL',   versions: versionsBetween('ソライロ', 'ニジイロ2026') },
};

const PATTERN = { DAN: 'dan', VERSION: 'version', ORDER: 'order', DUMMY: 'dummy' };

// ===== データ索引 =====
const verLabel = id => VERSIONS.find(v => v.id === id).label;
// バージョン表示の色（style.css の .ver-xxx）。ニジイロは既定の虹色
const VERSION_THEME = {
  'ソライロ': 'sorairo', 'モモイロ': 'momoiro', 'キミドリ': 'kimidori', 'ムラサキ': 'murasaki',
  'ホワイト': 'white', 'レッド': 'red', 'イエロー': 'yellow', 'ブルー': 'blue', 'グリーン': 'green',
};
const verClass = id => VERSION_THEME[id] ? `ver-${VERSION_THEME[id]}` : 'ver-nijiiro';
const courseKey = (ver, dan) => `${ver}|${dan}`;
const COURSE_MAP = new Map(COURSES.map(c => [courseKey(c.ver, c.dan), c]));
const getCourse = (ver, dan) => COURSE_MAP.get(courseKey(ver, dan));

// 「この組み合わせは実在するか」を判定する
function isReal(q) {
  const c = getCourse(q.ver, q.dan);
  return !!c && c.songs[q.order - 1] === q.song;
}

// "曲名(裏)" → { title, ura }
function parseSong(raw) {
  const m = raw.match(/^(.*?)\s*\(裏\)$/);
  return m ? { title: m[1], ura: true } : { title: raw, ura: false };
}

// ===== ユーティリティ =====
const rand = n => Math.floor(Math.random() * n);
const pick = arr => arr[rand(arr.length)];
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const $ = id => document.getElementById(id);

// 縁取り文字（.outline）の文字を変える。背面の縁取り用に data-text も揃える
function setOutlined(elOrId, text) {
  const el = typeof elOrId === 'string' ? $(elOrId) : elOrId;
  el.textContent = text;
  el.dataset.text = text;
}

// ===== ゲーム状態 =====
const state = {
  modeKey: null,
  score: 0,
  unlocked: 1,        // UNLOCK_ORDER の先頭から何個解放済みか
  question: null,
  answered: false,
  gameOver: false,
};

// 現在の出題範囲：直近に解放した WINDOW_SIZE 個の段位
const activeDans = () => UNLOCK_ORDER.slice(Math.max(0, state.unlocked - WINDOW_SIZE), state.unlocked);
const modeVersions = () => MODES[state.modeKey].versions;

// ===== 出題 =====
function candidateCourses() {
  const vers = modeVersions();
  const dans = activeDans();
  return COURSES.filter(c => vers.includes(c.ver) && dans.includes(c.dan));
}

// 誤りパターンごとの生成。成功すれば表示用の問題、無理なら null
const wrongGenerators = {
  [PATTERN.DAN](base) {
    // そのバージョンに実在する段位の並びの中で、正しい段位の±1
    const existing = DAN_ORDER.filter(d => getCourse(base.ver, d));
    const i = existing.indexOf(base.dan);
    const active = activeDans();
    const options = [existing[i - 1], existing[i + 1]]
      .filter(d => d && active.includes(d));
    const tries = shuffle(options).map(dan => ({ ...base, dan }));
    return tries.find(q => !isReal(q)) || null;
  },
  [PATTERN.VERSION](base) {
    const options = modeVersions().filter(v => v !== base.ver && getCourse(v, base.dan));
    const tries = shuffle(options).map(ver => ({ ...base, ver }));
    return tries.find(q => !isReal(q)) || null;
  },
  [PATTERN.ORDER](base) {
    // 曲順の入れ替えは 1曲目 ⇔ 2曲目 のみ（3曲目は対象外）
    if (base.order === 3) return null;
    const q = { ...base, order: base.order === 1 ? 2 : 1 };
    return isReal(q) ? null : q;
  },
  [PATTERN.DUMMY](base) {
    const allSongs = new Set(COURSES.flatMap(c => c.songs));
    const options = DUMMY_SONGS.filter(s => !allSongs.has(s));
    if (!options.length) return null;
    return { ...base, song: pick(options) };
  },
};

function makeQuestion() {
  const pool = candidateCourses();
  const wantCorrect = Math.random() < 0.5;

  for (let attempt = 0; attempt < 50; attempt++) {
    const course = pick(pool);
    const order = rand(3) + 1;
    const base = { ver: course.ver, dan: course.dan, order, song: course.songs[order - 1] };

    if (wantCorrect) return { ...base, correct: true, source: base };

    const patterns = shuffle(Object.values(PATTERN));
    for (const p of patterns) {
      const q = wrongGenerators[p](base);
      if (q) return { ...q, correct: false, pattern: p, source: base };
    }
  }
  // 誤り問題が作れない場合（通常起こらない）は正しい問題を出す
  const course = pick(pool);
  const base = { ver: course.ver, dan: course.dan, order: 1, song: course.songs[0] };
  return { ...base, correct: true, source: base };
}

// ===== 画面描画 =====
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(`screen-${name}`).classList.add('active');
}

function danClass(dan) {
  if (dan === '達人') return 'dan-gold';
  if (dan === '超人' || dan === '名人' || dan === '玄人') return 'dan-silver';
  if (dan === '五段') return 'dan-blue';
  return 'dan-red';
}

// 出題範囲の表示
// 全段位を横一列に並べた帯（track）を、段位3つ分の窓（window）から覗かせる。
// 範囲が動くと帯がスライドし、窓の幅も表示数に合わせて伸びる。
function initRangeBar() {
  $('range-track').innerHTML = UNLOCK_ORDER
    .map(d => `<span class="range-chip ${danClass(d)}">${d}</span>`).join('');
  // 開始時はアニメーションさせずに初期位置へ
  const bar = $('range-window');
  bar.classList.add('no-anim');
  renderRangeBar();
  void bar.offsetWidth;
  bar.classList.remove('no-anim');
}

function renderRangeBar() {
  const start = Math.max(0, state.unlocked - WINDOW_SIZE);
  const visible = state.unlocked - start;
  $('range-window').style.setProperty('--visible', visible);
  $('range-track').style.setProperty('--start', start);
  $('range-track').querySelectorAll('.range-chip').forEach((c, i) =>
    c.classList.toggle('on', i >= start && i < state.unlocked));
  $('range-more-left').classList.toggle('show', start > 0);
  $('range-more-right').classList.toggle('show', state.unlocked < UNLOCK_ORDER.length);
}

function renderQuestion() {
  const q = state.question;
  const { title, ura } = parseSong(q.song);

  setOutlined('q-ver', verLabel(q.ver));
  $('q-ver').className = `ver-label outline ${verClass(q.ver)}`;
  $('q-dan').className = `dan-plate ${danClass(q.dan)}`;
  setOutlined('q-dan-text', q.dan);
  setOutlined('q-order', String(q.order));

  const diffImg = $('q-diff-img');
  diffImg.src = ura ? 'ura.png' : 'oni.png';
  diffImg.alt = ura ? 'おに(裏)' : 'おに';

  const t = $('q-title');
  setOutlined(t, title);
  t.classList.toggle('long', title.length > 16);
  t.classList.toggle('very-long', title.length > 26);

  setOutlined('quiz-score', String(state.score));
  renderRangeBar();

  const panel = $('dojo-panel');
  panel.classList.remove('enter');
  void panel.offsetWidth; // アニメーション再始動
  panel.classList.add('enter');
}

function songHTML(raw) {
  const { title, ura } = parseSong(raw);
  return `${escapeHTML(title)}${ura ? '<span class="mini-ura">裏</span>' : ''}`;
}

function escapeHTML(s) {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function courseTableHTML(ver, dan, highlightOrder) {
  const c = getCourse(ver, dan);
  if (!c) return '';
  const rows = c.songs.map((s, i) =>
    `<li class="${i + 1 === highlightOrder ? 'hl' : ''}"><span class="li-order">${i + 1}曲目</span><span class="li-song">${songHTML(s)}</span></li>`
  ).join('');
  return `<div class="course-table">
    <div class="ct-head"><span class="ct-ver ${verClass(ver)}">${verLabel(ver)}</span><span class="ct-dan ${danClass(dan)}">${dan}</span></div>
    <ol>${rows}</ol>
  </div>`;
}

function explanationHTML(q) {
  const src = q.source;
  if (q.correct) {
    return `<p class="exp-lead">正しい組み合わせです！</p>${courseTableHTML(src.ver, src.dan, src.order)}`;
  }
  const reasons = {
    [PATTERN.DAN]: `段位が違います（表示：${q.dan} → 正しくは <b>${src.dan}</b>）`,
    [PATTERN.VERSION]: `バージョンが違います（表示：${verLabel(q.ver)} → 正しくは <b>${verLabel(src.ver)}</b>）`,
    [PATTERN.ORDER]: `曲順が違います（表示：${q.order}曲目 → 正しくは <b>${src.order}曲目</b>）`,
    [PATTERN.DUMMY]: `「${songHTML(q.song)}」は段位道場の課題曲ではありません`,
  };
  let html = `<p class="exp-lead">誤りです</p><p class="exp-reason">${reasons[q.pattern]}</p>`;
  if (q.pattern === PATTERN.DUMMY) {
    html += `<p class="exp-sub">${verLabel(q.ver)} ${q.dan} の正しい課題曲：</p>`;
  }
  html += courseTableHTML(src.ver, src.dan, src.order);
  return html;
}

// ===== 進行 =====
function startGame(modeKey) {
  state.modeKey = modeKey;
  state.score = 0;
  state.unlocked = 1;
  state.gameOver = false;
  $('quiz-mode').textContent = MODES[modeKey].name;
  showScreen('quiz');
  initRangeBar();
  nextQuestion();
}

function nextQuestion() {
  state.question = makeQuestion();
  state.answered = false;
  $('sheet').classList.remove('open');
  $('judge').className = 'judge';
  $('answer-area').classList.remove('locked');
  $('btn-o').classList.remove('chosen');
  $('btn-x').classList.remove('chosen');
  renderQuestion();
}

function answer(saysCorrect) {
  if (state.answered || !state.question) return;
  state.answered = true;
  const q = state.question;
  const ok = saysCorrect === q.correct;

  $(saysCorrect ? 'btn-o' : 'btn-x').classList.add('chosen');
  $('answer-area').classList.add('locked');

  // 判定表示（良 / 不可）
  const judge = $('judge');
  setOutlined('judge-text', ok ? '良' : '不可');
  judge.className = `judge show ${ok ? 'good' : 'bad'}`;

  let unlockText = '';
  if (ok) {
    state.score++;
    const scoreEl = $('quiz-score');
    setOutlined(scoreEl, String(state.score));
    scoreEl.classList.remove('bump');
    void scoreEl.offsetWidth;
    scoreEl.classList.add('bump');
    if (state.score % CORRECT_PER_UNLOCK === 0 && state.unlocked < UNLOCK_ORDER.length) {
      state.unlocked++;
      const dan = UNLOCK_ORDER[state.unlocked - 1];
      const dropped = state.unlocked > WINDOW_SIZE ? UNLOCK_ORDER[state.unlocked - 1 - WINDOW_SIZE] : null;
      unlockText = `「${dan}」が出題範囲に追加！` + (dropped ? `（「${dropped}」は終了）` : '');
      if (state.unlocked === UNLOCK_ORDER.length) unlockText += ' ここからエンドレス！';
    }
    renderRangeBar();
  } else {
    state.gameOver = true;
    saveBest();
  }

  const head = ok ? '正解！' : '不正解…';
  $('sheet-head').innerHTML = `<span class="outline" data-text="${head}">${head}</span>`;
  $('sheet-head').className = `sheet-head ${ok ? 'ok' : 'ng'}`;
  $('sheet-body').innerHTML = explanationHTML(q);
  $('unlock-msg').textContent = unlockText;
  $('unlock-msg').classList.toggle('show', !!unlockText);
  setOutlined('btn-next-text', state.gameOver ? '結果へ' : '次へ');

  setTimeout(() => $('sheet').classList.add('open'), 450);
}

function proceed() {
  if (!state.answered) return;
  if (state.gameOver) showResult();
  else nextQuestion();
}

// ===== ベスト記録 =====
const BEST_KEY = 'dojoQuizBest';
function loadBest() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch { return {}; }
}
function saveBest() {
  const best = loadBest();
  state.isNewBest = state.score > (best[state.modeKey] || 0);
  if (state.isNewBest) {
    best[state.modeKey] = state.score;
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* 保存不可でも続行 */ }
  }
}
function renderBestOnTitle() {
  const best = loadBest();
  document.querySelectorAll('[data-best]').forEach(el => {
    const v = best[el.dataset.best];
    el.textContent = v ? `ベスト ${v}問` : '';
  });
}

function showResult() {
  const best = loadBest();
  $('result-mode').textContent = `モード：${MODES[state.modeKey].name}`;
  setOutlined('result-score', String(state.score));
  $('result-best').textContent = state.isNewBest
    ? '★ ベスト更新！ ★'
    : `ベスト ${best[state.modeKey] || 0}問`;
  $('result-best').classList.toggle('new', !!state.isNewBest);
  const dans = activeDans();
  $('result-reached').textContent = `到達範囲：${dans[dans.length - 1]} 〜 ${dans[0]}`;
  showScreen('result');
}

function backToTitle() {
  renderBestOnTitle();
  showScreen('title');
}

// ===== 入力 =====
document.querySelectorAll('.mode-btn').forEach(b =>
  b.addEventListener('click', () => startGame(b.dataset.mode)));
$('btn-o').addEventListener('click', () => answer(true));
$('btn-x').addEventListener('click', () => answer(false));
$('btn-next').addEventListener('click', proceed);
$('btn-retry').addEventListener('click', () => startGame(state.modeKey));
$('btn-menu').addEventListener('click', backToTitle);
// やめる：2回押しで確定（confirm ダイアログが使えない環境向け）
let quitTimer = null;
$('btn-quit').addEventListener('click', () => {
  const b = $('btn-quit');
  if (b.classList.contains('armed')) {
    clearTimeout(quitTimer);
    b.classList.remove('armed');
    backToTitle();
    return;
  }
  b.classList.add('armed');
  quitTimer = setTimeout(() => b.classList.remove('armed'), 2000);
});

document.addEventListener('keydown', e => {
  if (!$('screen-quiz').classList.contains('active') || e.repeat) return;
  const k = e.key.toLowerCase();
  if (!state.answered) {
    if (k === 'f' || k === 'j') answer(true);
    else if (k === 'd' || k === 'k') answer(false);
  } else if ((k === ' ' || k === 'enter') && $('sheet').classList.contains('open')) {
    e.preventDefault();
    proceed();
  }
});

// 静的な縁取り文字の data-text を初期化
document.querySelectorAll('.outline').forEach(el => setOutlined(el, el.textContent));
renderBestOnTitle();
