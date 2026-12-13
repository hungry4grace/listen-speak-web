// 常用字 1000「先看牌、再限時配對」（瑞爸 2026-12-13 定案；玩法與創意華文連連看／經文雨字卡相同）：
// 純函式，畫面在 src/WordCardsGame.jsx。
//
// 一局 6 組。一開始「答案」那一邊的 6 張牌全部攤開讓玩家先看（不計時、點了會唸）；按「開始」後，
// 「題目」那一邊的牌一張一張翻開（翻開時朗讀），玩家從攤開的牌裡點出它的配對——
// 點對＝配對成功；點錯＝扣一顆心並扣分，可以繼續點到對為止。三顆心只是顯示用的：扣完照樣玩到底。
// 分數：起始 5000，每過 1 秒 −100，每點錯 1 次 −1000，最低 0 分。提示＝直接配對這一張、時間 +10 秒。
//
// 方向（兩個都能玩，開始前切換）：'zh>en' 看中文→點英文；'en>zh' 聽英文→點中文。
// 程度（瑞爸選的）：簡易＝HSK 第 1 級、中等＝第 2 級、困難＝第 3 級（詞的 lv）。一局全對（沒點錯、
// 沒用提示）就升一級；有錯留在原級；不會降級。每個方向各記一個程度。
// 錯的詞（點錯或用提示的）下一局先出現（瑞爸對字卡遊戲的規定：加強記憶）。
//
// Tests: node --test src/lib/wordCards.test.mjs
import { toCn } from './content.js';

export const PAIRS = 6;
export const START_SCORE = 5000;
export const SCORE_PER_SEC = 100;
export const MISS_COST = 1000;
export const HEARTS = 3;
export const HINT_PENALTY_MS = 10000;
// 配對成功後，下一張題目牌隔多久翻開（讓玩家看一下剛配好的一對）。
export const NEXT_OPEN_MS = 700;
// 點錯的那張牌搖多久；搖的期間同一張牌連點不算再錯一次。
export const WRONG_SHAKE_MS = 500;

// ── 方向 ────────────────────────────────────────────────────────────────
export const DIR_ZH_EN = 'zh>en'; // 看中文 → 點英文
export const DIR_EN_ZH = 'en>zh'; // 聽英文 → 點中文
export const DIRECTIONS = [DIR_ZH_EN, DIR_EN_ZH];
export function normalizeDir(dir) {
  return dir === DIR_ZH_EN ? DIR_ZH_EN : DIR_EN_ZH;
}
// 題目（上面、一張一張翻開）和答案（下面、攤開的）各是哪一種語言的牌。
export function promptSideOf(dir) {
  return normalizeDir(dir) === DIR_ZH_EN ? 'zh' : 'en';
}
export function answerSideOf(dir) {
  return normalizeDir(dir) === DIR_ZH_EN ? 'en' : 'zh';
}
export function dirTestId(dir) {
  return normalizeDir(dir) === DIR_ZH_EN ? 'wc-dir-zh-en' : 'wc-dir-en-zh';
}

// ── 程度 ────────────────────────────────────────────────────────────────
// 0 簡易（HSK 第 1 級）、1 中等（第 2 級）、2 困難（第 3 級）。
export const TOP_TIER = 2;
export const TIER_NAMES = ['簡易', '中等', '困難'];
export function clampTier(tier) {
  return Math.max(0, Math.min(TOP_TIER, Math.floor(Number(tier) || 0)));
}
// 詞的程度：lv 1｜2｜3 → 0｜1｜2；沒有 lv 的詞當簡易。
export function tierOf(lv) {
  const n = Math.floor(Number(lv));
  return clampTier(Number.isFinite(n) && n > 0 ? n - 1 : 0);
}
// 三級的起始分數一樣（5000）——沒有排行榜，程度只決定出的詞。（參數是程度；留著方便以後各級不同。）
export function startScoreFor() {
  return START_SCORE;
}
// 一局結束後的程度：perfect＝這一局全對（沒點錯、沒用提示）。全對就升一級；已經在最高級 → 'top'；
// 有錯 → 留在原級（'stay'）。不會降級。
export function nextTier(tier, perfect) {
  const t = clampTier(tier);
  if (!perfect) return { tier: t, change: 'stay' };
  if (t >= TOP_TIER) return { tier: t, change: 'top' };
  return { tier: t + 1, change: 'up' };
}

// ── 選詞、發牌 ──────────────────────────────────────────────────────────
// 洗牌（Fisher–Yates）。rng 可注入，測試用。
export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const validWord = (w) => !!w && typeof w.zh === 'string' && !!w.zh && typeof w.en === 'string' && !!w.en;

// 這一級的詞。
export function wordsOfTier(words, tier) {
  const t = clampTier(tier);
  return (Array.isArray(words) ? words : []).filter((w) => validWord(w) && tierOf(w.lv) === t);
}

// 挑這一局的詞（最多 pairs 個）：
//   1. 要再練的詞（retry＝上一局點錯或用提示的，key＝中文）先上桌——整份詞庫裡找，程度換了也照樣出；
//   2. 再挑這一級「這一輪還沒出現過的詞」（seen＝已經出現過的 key），不夠再從玩過的補；
//      這一級的詞全部出現過一輪就重新開始一輪。
// 回傳 { words, seen, retryUsed }（seen 是新的、含這一局的詞）。
export function pickRound(words, { tier = 0, seen = [], retry = [], rng = Math.random, pairs = PAIRS } = {}) {
  const all = Array.isArray(words) ? words : [];
  const pool = wordsOfTier(all, tier);
  let done = new Set((Array.isArray(seen) ? seen : []).filter((k) => typeof k === 'string' && k));
  if (pool.length && pool.every((w) => done.has(w.zh))) done = new Set();
  const again = new Set((Array.isArray(retry) ? retry : []).filter((k) => typeof k === 'string' && k));
  const retryWords = [];
  for (const k of again) {
    const w = all.find((x) => validWord(x) && x.zh === k);
    if (w) retryWords.push(w);
  }
  const n = Math.max(0, Math.min(Number(pairs) || 0, pool.length + retryWords.length));
  const fresh = shuffle(pool.filter((w) => !done.has(w.zh)), rng);
  const old = shuffle(pool.filter((w) => done.has(w.zh)), rng);
  const picked = [];
  const used = new Set();
  const fromOld = [];
  for (const w of [...retryWords, ...fresh, ...old]) {
    if (picked.length >= n) break;
    if (used.has(w.zh)) continue;
    used.add(w.zh);
    picked.push(w);
    if (done.has(w.zh) && !again.has(w.zh)) fromOld.push(w.zh);
  }
  // 這一輪剛好用完（有從玩過的補進來）→ 新的一輪只記補進來的那幾個；否則把這一局的詞加進去。
  const next = fromOld.length ? new Set(fromOld) : new Set([...done, ...picked.map((w) => w.zh)]);
  return { words: picked, seen: [...next], retryUsed: retryWords.filter((w) => used.has(w.zh)).length };
}

// 發牌：題目牌（上面，依翻開順序）和答案牌（下面，攤開的順序），兩邊各自洗牌。
// 每張牌 { key: 中文詞, side: 'zh'|'en', zh, en }。
export function buildBoard(words, dir, rng = Math.random) {
  const list = (Array.isArray(words) ? words : []).filter(validWord);
  const prompt = promptSideOf(dir);
  const answer = answerSideOf(dir);
  const card = (side) => (w) => ({ key: w.zh, side, zh: w.zh, en: w.en });
  return { top: shuffle(list, rng).map(card(prompt)), bottom: shuffle(list, rng).map(card(answer)) };
}

// 現在是不是「有一張題目牌翻開著、還沒配對」：翻開了 openN 張、配好 matchedPairs 組。
export function awaitingAnswer(openN, matchedPairs) {
  return Number(openN) >= 1 && Number(matchedPairs) === Number(openN) - 1;
}

// ── 分數、時鐘、心 ──────────────────────────────────────────────────────
// 分數：ms 是從按「開始」到配完的總時間（含提示的罰秒）。收據分開列「時間」和「提示」，所以把提示的
// 罰秒從時間裡扣回來各自算；罰秒是整 10 秒，拆開算跟合起來一樣。總分最低 0 分（floored＝被 0 分截斷過）。
export function seqScore({ ms, misses = 0, hints = 0, start = START_SCORE }) {
  const hintCount = Math.max(0, Number(hints) || 0);
  const hintCost = Math.round(hintCount * (HINT_PENALTY_MS / 1000) * SCORE_PER_SEC);
  const playMs = Math.max(0, (Number(ms) || 0) - hintCount * HINT_PENALTY_MS);
  const secs = Math.floor(playMs / 1000);
  const timeCost = secs * SCORE_PER_SEC;
  const missCost = Math.max(0, Number(misses) || 0) * MISS_COST;
  const raw = start - timeCost - hintCost - missCost;
  return { total: Math.max(0, raw), start, playMs, secs, timeCost, hintCost, missCost, floored: raw < 0 };
}

// 時鐘只顯示「已經扣分的秒數」（無條件捨去）：四捨五入的話畫面出現 0:07、分數卻只扣 600，看起來像算錯。
export function formatClock(ms) {
  const s = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

// 剩幾顆心：3 顆，每點錯 1 次少 1 顆，最少 0 顆。
export function heartsLeft(misses) {
  return Math.max(0, HEARTS - Math.max(0, Number(misses) || 0));
}

// ── 牌面 ────────────────────────────────────────────────────────────────
// 中文牌的字數等級（與創意華文連連看相同）：注音一個字連注音欄約 2em 寬，CSS 依這個等級用牌寬算字級、
// 自動換行：1 個字 → 1；2–4 個字 → 2（一行兩個字）；5 個字以上 → 5。
const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
export function zhLenClass(text) {
  const n = (String(text || '').match(CJK_RE) || []).length;
  return n <= 1 ? 1 : n <= 4 ? 2 : 5;
}

// 牌面文字：英文牌顯示英文，中文牌顯示詞（簡體介面轉簡體）。toSimplified 可注入（測試用）。
export function cardText(card, lang, toSimplified = toCn) {
  if (!card) return '';
  if (card.side === 'en') return card.en;
  return lang === 'cuvs' ? toSimplified(card.zh) : card.zh;
}

// 蓋著的牌背面寫的語言名（與創意華文連連看／經文雨字卡同步）：中文牌「中文」、英文牌「English」——
// 用該語言自己的名字、不跟介面翻譯。
export function cardLangTag(side) {
  if (side === 'zh') return '中文';
  if (side === 'en') return 'English';
  return String(side || '');
}

// 英文牌的字級（太長就折行，不要縮太小——只有真的放不下才縮，下限 0.8rem）。
// 基準字級跟 wordCards.css 的 .wc-grid.c3 .wc-front.en 同一組數字（3 欄：1.5rem，牌內寬約 95px）。
// measureText(px, str) → 寬（px）；元件傳 canvas 的量法，測試傳假量法。
export const EN_BASE_REM_BY_COLS = { 3: 1.5 };
export const EN_AVAIL_BY_COLS = { 3: 95 };
export const EN_MAX_LINES = 3;
export function fitEnRem(text, cols, measureText) {
  if (!text || typeof measureText !== 'function') return undefined;
  const baseRem = EN_BASE_REM_BY_COLS[cols] || 1.5;
  const avail = EN_AVAIL_BY_COLS[cols] || 95;
  const px = baseRem * 16; // 量寬用 px（手機 1rem = 16px）
  const words = String(text).trim().split(/\s+/);
  const widths = words.map((w) => measureText(px, w));
  const space = measureText(px, ' ');
  const maxWord = Math.max(...widths, 1);
  const total = widths.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * space;
  const twoLines = avail * 1.75; // 一個單字折兩行放得下的寬
  const lines = Math.max(1, Math.ceil(total / avail));
  let rem = baseRem;
  if (maxWord > twoLines) rem = Math.min(rem, (baseRem * twoLines) / maxWord); // 最長單字連折兩行都放不下才縮
  if (lines > EN_MAX_LINES) rem = Math.min(rem, (baseRem * EN_MAX_LINES) / lines); // 整張牌最多三行
  return rem >= baseRem ? undefined : `${Math.max(0.8, rem).toFixed(2)}rem`;
}

// ── 回味時刻的複習（與創意華文連連看／經文雨字卡同步）────────────────────
// 全部配對完成後，點任何一張牌：先唸這張，它的配對（同一個詞、另一邊的牌）跳一下、接著唸，
// 讓玩家把中英文的關係再看一次、再聽一次。cards 是整副牌（上半接下半），i 是點下去那張的位置。
// 回傳 { tapped, mate, mateIndex, speak }：speak＝要依序朗讀的牌（點的先、配對的後）。
// speakOn 傳 false（朗讀關掉、或這台裝置不能唸）時 speak 是空的——畫面照樣跳一下。
// 沒有那張牌、或找不到它的配對，回傳 null（呼叫的那邊就什麼都不做）。
export function isPairMate(a, b) {
  return !!a && !!b && a.key === b.key && a.side !== b.side;
}
export function reviewPair(cards, i, speakOn = true) {
  const tapped = cards?.[i];
  if (!tapped) return null;
  const mateIndex = cards.findIndex((c, k) => k !== i && isPairMate(tapped, c));
  if (mateIndex < 0) return null;
  const mate = cards[mateIndex];
  return { tapped, mate, mateIndex, speak: speakOn ? [tapped, mate] : [] };
}
// 一張牌的身分：同一組的兩張 key 相同，要加上 side 才分得出是哪一邊（畫面用它找要跳的那張）。
export function reviewId(card) {
  return `${card?.side}:${card?.key}`;
}
// 動畫時間（wordCards.css 的 wc-hop／wc-press）。關掉朗讀時，配對的牌點下去等一下下就跳。
export const REVIEW_HOP_MS = 700;
export const REVIEW_PRESS_MS = 350;
export const REVIEW_SILENT_HOP_DELAY_MS = 350;

// ── 本機紀錄（本機最高分、程度、要再練的詞、上次選的方向）────────────────
// storage 當參數傳進來（測試用假儲存；需要 length／key／getItem／setItem／removeItem）。
const P = 'ls_wordcards_';
function defaultStorage() {
  try { return (typeof globalThis !== 'undefined' && globalThis.localStorage) || null; } catch { return null; }
}
const readJson = (storage, key) => {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};
const writeJson = (storage, key, value) => {
  try {
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(value));
  } catch { /* 無儲存就跳過 */ }
};

// 本機最高分，依「方向＋程度」分開記（困難的詞比較難，不跟簡易的分數比）。{ ms, mistakes, score }
export function bestKey(dir, tier) {
  return `${P}best_${normalizeDir(dir)}_L${clampTier(tier)}`;
}
export function loadBest(storage, dir, tier) {
  const v = readJson(storage, bestKey(dir, tier));
  return v && Number.isFinite(v.score) ? v : null;
}
export function saveBest(storage, dir, tier, rec) {
  writeJson(storage, bestKey(dir, tier), rec);
}

// 程度：{ tier }，依方向分開記。
export function levelKey(dir) {
  return `${P}level_${normalizeDir(dir)}`;
}
export function parseLevel(v) {
  return { tier: clampTier(v && v.tier) };
}
export function loadLevel(storage, dir) {
  return parseLevel(readJson(storage, levelKey(dir)));
}
export function saveLevel(storage, dir, rec) {
  writeJson(storage, levelKey(dir), parseLevel(rec));
}

// 要再練的詞（上一局點錯或用提示的）：key（中文）的陣列，最多 PAIRS 個，依方向分開記。
export function retryKey(dir) {
  return `${P}retry_${normalizeDir(dir)}`;
}
export function loadRetry(storage, dir) {
  const v = readJson(storage, retryKey(dir));
  return Array.isArray(v) ? [...new Set(v.filter((k) => typeof k === 'string' && k))].slice(0, PAIRS) : [];
}
export function saveRetry(storage, dir, keys) {
  const list = [...new Set((Array.isArray(keys) ? keys : []).filter((k) => typeof k === 'string' && k))].slice(0, PAIRS);
  writeJson(storage, retryKey(dir), list.length ? list : null);
  return list;
}

// 上次選的方向：'zh>en' | 'en>zh'；沒選過 → null（畫面依介面語言決定）。
export const DIR_KEY = `${P}dir`;
export function loadDir(storage) {
  try {
    const v = storage?.getItem(DIR_KEY);
    return v === DIR_ZH_EN || v === DIR_EN_ZH ? v : null;
  } catch { return null; }
}
export function saveDir(storage, dir) {
  try { storage?.setItem(DIR_KEY, normalizeDir(dir)); } catch { /* 無儲存就跳過 */ }
}

// 直接用瀏覽器 localStorage 的版本（畫面用）。
export const loadBestFor = (dir, tier) => loadBest(defaultStorage(), dir, tier);
export const saveBestFor = (dir, tier, rec) => saveBest(defaultStorage(), dir, tier, rec);
export const loadLevelFor = (dir) => loadLevel(defaultStorage(), dir);
export const saveLevelFor = (dir, rec) => saveLevel(defaultStorage(), dir, rec);
export const loadRetryFor = (dir) => loadRetry(defaultStorage(), dir);
export const saveRetryFor = (dir, keys) => saveRetry(defaultStorage(), dir, keys);
export const loadDirFor = () => loadDir(defaultStorage());
export const saveDirFor = (dir) => saveDir(defaultStorage(), dir);
