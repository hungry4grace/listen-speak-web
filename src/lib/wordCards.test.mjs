// 常用字 1000 字卡遊戲的規則（src/lib/wordCards.js）。
// 跑法：npm run test:lib（node --test src/lib/*.test.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAIRS, START_SCORE, SCORE_PER_SEC, MISS_COST, HEARTS, HINT_PENALTY_MS,
  DIR_ZH_EN, DIR_EN_ZH, normalizeDir, promptSideOf, answerSideOf, dirTestId,
  clampTier, tierOf, nextTier, startScoreFor,
  shuffle, wordsOfTier, pickRound, buildBoard, awaitingAnswer,
  seqScore, formatClock, heartsLeft,
  zhLenClass, cardText, cardLangTag, fitEnRem, EN_MAX_LINES,
  reviewPair, isPairMate, reviewId,
  bestKey, loadBest, saveBest, levelKey, loadLevel, saveLevel, retryKey, loadRetry, saveRetry, loadDir, saveDir, DIR_KEY,
} from './wordCards.js';
import { COMMON_WORDS } from '../content/commonWords.js';

// 假的本機儲存（測試不碰瀏覽器的 localStorage）。
function fakeStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}
// 固定種子的亂數：每次測試發牌都一樣。
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const W = (zh, en, lv) => ({ zh, en, lv });
// 第 1 級 8 個、第 2 級 7 個、第 3 級 7 個。
const WORDS = [
  W('愛', 'love', 1), W('吃', 'eat', 1), W('狗', 'dog', 1), W('貓', 'cat', 1), W('水', 'water', 1), W('火', 'fire', 1), W('山', 'mountain', 1), W('海', 'sea', 1),
  W('穿', 'wear', 2), W('飛', 'fly', 2), W('累', 'tired', 2), W('遠', 'far', 2), W('近', 'near', 2), W('快', 'fast', 2), W('慢', 'slow', 2),
  W('搬', 'relocate', 3), W('餓', 'hungry', 3), W('渴', 'thirsty', 3), W('胖', 'fat', 3), W('瘦', 'thin', 3), W('爬', 'climb', 3), W('掃', 'sweep', 3),
];

test('方向：zh>en 是看中文點英文（題目中文、答案英文），en>zh 相反；認不得的當 en>zh', () => {
  assert.equal(DIR_ZH_EN, 'zh>en');
  assert.equal(normalizeDir('zh>en'), 'zh>en');
  assert.equal(normalizeDir('en>zh'), 'en>zh');
  assert.equal(normalizeDir('xxx'), 'en>zh');
  assert.equal(normalizeDir(undefined), 'en>zh');
  assert.deepEqual([promptSideOf('zh>en'), answerSideOf('zh>en')], ['zh', 'en']);
  assert.deepEqual([promptSideOf('en>zh'), answerSideOf('en>zh')], ['en', 'zh']);
  assert.equal(dirTestId('zh>en'), 'wc-dir-zh-en');
  assert.equal(dirTestId('en>zh'), 'wc-dir-en-zh');
});

test('程度：lv 1｜2｜3 → 0｜1｜2（簡易／中等／困難）；全對升一級、有錯留原級、不降級', () => {
  assert.deepEqual([tierOf(1), tierOf(2), tierOf(3)], [0, 1, 2]);
  assert.equal(tierOf(undefined), 0, '沒有 lv 的詞當簡易');
  assert.equal(tierOf('2'), 1);
  assert.equal(tierOf(9), 2);
  assert.deepEqual([clampTier(-1), clampTier(0), clampTier(1.9), clampTier(5)], [0, 0, 1, 2]);
  assert.deepEqual(nextTier(0, true), { tier: 1, change: 'up' });
  assert.deepEqual(nextTier(1, true), { tier: 2, change: 'up' });
  assert.deepEqual(nextTier(2, true), { tier: 2, change: 'top' }, '已經在最高級');
  assert.deepEqual(nextTier(2, false), { tier: 2, change: 'stay' }, '有錯：留在原級');
  assert.deepEqual(nextTier(1, false), { tier: 1, change: 'stay' });
  assert.equal(startScoreFor(0), 5000);
  assert.equal(startScoreFor(2), 5000);
});

test('發牌：一局 6 組，題目在上、答案在下，兩邊各自洗牌，同一組的 key 相同', () => {
  const { words } = pickRound(WORDS, { tier: 0, rng: seeded(7) });
  assert.equal(words.length, PAIRS);
  for (const dir of ['en>zh', 'zh>en']) {
    const b = buildBoard(words, dir, seeded(11));
    assert.equal(b.top.length, PAIRS);
    assert.equal(b.bottom.length, PAIRS);
    const prompt = promptSideOf(dir);
    const answer = answerSideOf(dir);
    assert.ok(b.top.every((c) => c.side === prompt), `${dir}：上面的牌都是題目的語言`);
    assert.ok(b.bottom.every((c) => c.side === answer), `${dir}：下面的牌都是答案的語言`);
    // 每張題目牌在下面剛好有一張配對（同 key、不同 side），牌面文字是那個語言的。
    for (const c of b.top) {
      const mates = b.bottom.filter((x) => isPairMate(c, x));
      assert.equal(mates.length, 1, `${c.key} 的配對`);
      assert.equal(c.en, mates[0].en);
      assert.equal(c.zh, mates[0].zh);
    }
    assert.deepEqual([...new Set(b.top.map((c) => c.key))].sort(), [...new Set(words.map((w) => w.zh))].sort());
  }
  // 空的、壞的資料不會丟出例外
  assert.deepEqual(buildBoard(null, 'en>zh'), { top: [], bottom: [] });
  assert.deepEqual(buildBoard([{ zh: '只有中文' }, null, W('好', 'good', 1)], 'en>zh').top.map((c) => c.key), ['好']);
});

test('選詞：只出這一級的詞、最多 6 個；同一輪不重複，出過一輪重新開始', () => {
  for (const tier of [0, 1, 2]) {
    const r = pickRound(WORDS, { tier, rng: seeded(3) });
    assert.equal(r.words.length, PAIRS);
    assert.ok(r.words.every((w) => tierOf(w.lv) === tier), `第 ${tier + 1} 級的局只出這一級的詞`);
    assert.equal(new Set(r.words.map((w) => w.zh)).size, PAIRS);
    assert.equal(r.retryUsed, 0);
  }
  // 第 2 級有 7 個詞：第一局出 6 個，第二局一定包含還沒出現過的那 1 個。
  const r1 = pickRound(WORDS, { tier: 1, rng: seeded(5) });
  const r2 = pickRound(WORDS, { tier: 1, seen: r1.seen, rng: seeded(5) });
  const fresh = WORDS.filter((w) => w.lv === 2 && !r1.seen.includes(w.zh));
  assert.equal(fresh.length, 1);
  assert.ok(r2.words.some((w) => w.zh === fresh[0].zh), '第二局先出還沒出現過的詞');
  assert.equal(r2.words.length, PAIRS);
  // 7 個詞都出現過 → 重新一輪（還是出 6 個）。
  const r3 = pickRound(WORDS, { tier: 1, seen: WORDS.filter((w) => w.lv === 2).map((w) => w.zh), rng: seeded(5) });
  assert.equal(r3.words.length, PAIRS);
  assert.equal(new Set(r3.seen).size, PAIRS, '新一輪只記這一局的詞');
  // 詞不夠 6 個就全部用。
  assert.equal(pickRound(WORDS.slice(0, 3), { tier: 0 }).words.length, 3);
  assert.equal(pickRound(WORDS, { tier: 0, pairs: 4, rng: seeded(1) }).words.length, 4);
});

test('要再練的詞：上一局錯的下一局先出現（換了程度也照樣出），不存在的忽略', () => {
  const r = pickRound(WORDS, { tier: 0, retry: ['搬', '不存在的詞', '愛'], rng: seeded(9) });
  assert.equal(r.words[0].zh, '搬', '要再練的詞排最前面');
  assert.ok(r.words.slice(0, 3).some((w) => w.zh === '愛'));
  assert.equal(r.retryUsed, 2, '只算找得到的');
  assert.ok(r.words.every((w) => tierOf(w.lv) === 0 || w.zh === '搬'), '其他還是這一級的詞');
  assert.equal(r.words.length, PAIRS);
  // 要再練的詞不會讓「這一輪」提早重新開始（它們是刻意重出的）。
  const seen = WORDS.filter((w) => w.lv === 1).map((w) => w.zh);
  const r2 = pickRound(WORDS, { tier: 0, seen, retry: ['愛', '吃'], rng: seeded(2) });
  assert.equal(r2.words[0].zh, '愛');
  assert.equal(r2.words[1].zh, '吃');
  // 坏資料：不是陣列、不是字串 → 當作沒有。
  assert.equal(pickRound(WORDS, { tier: 0, retry: '搬', seen: 'x' }).retryUsed, 0);
});

test('awaitingAnswer：翻開了幾張、配好幾組 → 現在是不是等著配對', () => {
  assert.equal(awaitingAnswer(0, 0), false, '還沒翻開');
  assert.equal(awaitingAnswer(1, 0), true, '第一張翻開、還沒配');
  assert.equal(awaitingAnswer(1, 1), false, '第一張配好了');
  assert.equal(awaitingAnswer(2, 1), true, '第二張翻開');
  assert.equal(awaitingAnswer(3, 1), false, '配對後、下一張還沒翻開（鎖住的期間）');
});

test('分數：起始 5000，每滿 1 秒 −100（不滿一秒不算），點錯 −1000，提示一次 +10 秒（＝−1000），最低 0', () => {
  assert.deepEqual(seqScore({ ms: 0 }), { total: 5000, start: 5000, playMs: 0, secs: 0, timeCost: 0, hintCost: 0, missCost: 0, floored: false });
  assert.equal(seqScore({ ms: 999 }).total, 5000, '0.9 秒：還沒滿一秒，不扣');
  assert.equal(seqScore({ ms: 5999 }).timeCost, 500, '5.9 秒：只扣 5 秒');
  assert.equal(seqScore({ ms: 6000 }).timeCost, 600);
  assert.equal(seqScore({ ms: 12300 }).timeCost, 1200);
  assert.equal(seqScore({ ms: 12300, misses: 2 }).missCost, 2000);
  assert.equal(seqScore({ ms: 12300, misses: 2 }).total, 5000 - 1200 - 2000);
  const h = seqScore({ ms: 25000, hints: 1, misses: 1 });
  assert.equal(h.hintCost, HINT_PENALTY_MS / 1000 * SCORE_PER_SEC);
  assert.equal(h.playMs, 15000, '提示的罰秒從時間裡扣回來');
  assert.equal(h.timeCost, 1500);
  assert.equal(h.total, 5000 - 1500 - 1000 - 1000);
  assert.equal(seqScore({ ms: 25000, hints: 1 }).total, 5000 - 1500 - 1000, '提示：20 秒實玩 + 10 秒罰＝−3000');
  const f = seqScore({ ms: 60000, misses: 5 });
  assert.equal(f.total, 0);
  assert.equal(f.floored, true);
  assert.equal(seqScore({ ms: 'x', misses: -3, hints: null }).total, 5000, '壞資料當 0');
});

test('時鐘只顯示已經扣分的秒數（無條件捨去）；心最多 3 顆、最少 0 顆', () => {
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(999), '0:00');
  assert.equal(formatClock(5999), '0:05');
  assert.equal(formatClock(59999), '0:59');
  assert.equal(formatClock(60000), '1:00');
  assert.equal(formatClock(125000), '2:05');
  assert.equal(formatClock(-5), '0:00');
  assert.equal(formatClock('x'), '0:00');
  assert.deepEqual([0, 1, 2, 3, 7].map((n) => heartsLeft(n)), [3, 2, 1, 0, 0]);
  assert.equal(heartsLeft('x'), HEARTS);
  assert.equal(MISS_COST, 1000);
});

test('牌面：中文牌的字數等級；簡體介面中文轉簡體、英文不變；牌背寫語言名', () => {
  assert.deepEqual([zhLenClass('愛'), zhLenClass('再見'), zhLenClass('不好意思'), zhLenClass('國際化'), zhLenClass('一日之所需'), zhLenClass(''), zhLenClass('ok')], [1, 2, 2, 2, 5, 1, 1]);
  const zh = { key: '愛', side: 'zh', zh: '愛', en: 'love' };
  const en = { key: '愛', side: 'en', zh: '愛', en: 'love' };
  const toSimplified = (s) => `${s}(简)`;
  assert.equal(cardText(zh, 'cuv', toSimplified), '愛');
  assert.equal(cardText(zh, 'cuvs', toSimplified), '愛(简)', '簡體介面：中文牌轉簡體');
  assert.equal(cardText(zh, 'en', toSimplified), '愛', '英文介面：中文牌照樣是繁體');
  assert.equal(cardText(en, 'cuvs', toSimplified), 'love', '英文牌不轉');
  assert.equal(cardText(null, 'cuv'), '');
  assert.deepEqual([cardLangTag('zh'), cardLangTag('en'), cardLangTag('xx')], ['中文', 'English', 'xx']);
});

test('英文牌字級：放得下就不縮；整張牌最多三行；最長的單字連折兩行都放不下才縮；下限 0.8rem', () => {
  // 假量法：每個字元 10px、空白 5px（基準 1.5rem）。
  const measure = (px, s) => [...s].length * (px / 24) * 10 + (s === ' ' ? -5 : 0);
  assert.equal(fitEnRem('love', 3, measure), undefined, '短字不縮');
  assert.equal(fitEnRem('university student', 3, measure), undefined, '兩行放得下');
  assert.equal(fitEnRem(undefined, 3, measure), undefined);
  assert.equal(fitEnRem('love', 3, null), undefined, '沒有量法就不縮');
  // 四個 10 字母的字：430px → 5 行 → 縮到三行：1.5 × 3 ÷ 5 ＝ 0.9rem。
  assert.equal(fitEnRem('abcdefghij klmnopqrst uvwxyzabcd efghijklmn', 3, measure), '0.90rem');
  // 一個 50 字母的長字：500px，連折兩行（166px）都放不下 → 1.5 × 166.25 ÷ 500 ＝ 0.50 → 下限 0.8rem。
  assert.equal(fitEnRem('a'.repeat(50), 3, measure), '0.80rem');
  assert.equal(EN_MAX_LINES, 3);
});

test('回味時刻的複習：點一張牌 → 配對的那張（同 key、另一邊）；關掉朗讀時 speak 是空的', () => {
  const { words } = pickRound(WORDS, { tier: 0, rng: seeded(21) });
  const b = buildBoard(words, 'en>zh', seeded(21));
  const cards = b.top.concat(b.bottom);
  const plan = reviewPair(cards, 2, true);
  assert.equal(plan.tapped, b.top[2]);
  assert.equal(plan.mate, b.bottom.find((c) => c.key === b.top[2].key));
  assert.equal(cards[plan.mateIndex], plan.mate);
  assert.deepEqual(plan.speak, [plan.tapped, plan.mate], '先唸點的、再唸配對的');
  const bottomIdx = b.bottom.findIndex((c) => c.key === b.top[0].key);
  assert.equal(reviewPair(cards, PAIRS + bottomIdx, false).speak.length, 0, '關掉朗讀');
  assert.equal(reviewPair(cards, 99, true), null, '沒有那張牌');
  assert.equal(reviewPair(null, 0, true), null);
  assert.equal(isPairMate(b.top[0], b.bottom.find((c) => c.key === b.top[0].key)), true);
  assert.equal(isPairMate(b.top[0], b.top[1]), false, '同一邊的不算');
  assert.equal(reviewId(b.top[0]), `en:${b.top[0].key}`);
  assert.notEqual(reviewId(b.top[0]), reviewId(b.bottom.find((c) => c.key === b.top[0].key)));
});

test('本機紀錄：最高分依方向＋程度分開記、程度依方向記、待練的詞不重複最多 6 個', () => {
  const st = fakeStorage();
  assert.equal(loadBest(st, 'zh>en', 0), null, '還沒玩過');
  saveBest(st, 'zh>en', 0, { ms: 9000, mistakes: 1, score: 4100 });
  assert.deepEqual(loadBest(st, 'zh>en', 0), { ms: 9000, mistakes: 1, score: 4100 });
  assert.equal(loadBest(st, 'zh>en', 1), null, '程度不同：另一份紀錄');
  assert.equal(loadBest(st, 'en>zh', 0), null, '方向不同：另一份紀錄');
  assert.equal(loadBest(st, 'xxx', 0), null, '認不得的方向當 en>zh');
  saveBest(st, 'zh>en', 0, { ms: 1, mistakes: 0, score: 'x' });
  assert.equal(loadBest(st, 'zh>en', 0), null, '分數不是數字 → 當沒有');
  assert.notEqual(bestKey('zh>en', 0), bestKey('zh>en', 1));
  assert.equal(bestKey('zzz', 9), 'ls_wordcards_best_en>zh_L2', '程度的範圍夾在 0–2');

  assert.deepEqual(loadLevel(st, 'zh>en'), { tier: 0 }, '還沒玩過＝簡易');
  saveLevel(st, 'zh>en', { tier: 5, extra: 'x' });
  assert.deepEqual(loadLevel(st, 'zh>en'), { tier: 2 });
  assert.deepEqual(loadLevel(st, 'en>zh'), { tier: 0 }, '程度依方向分開記');
  st.setItem(levelKey('en>zh'), '{壞資料');
  assert.deepEqual(loadLevel(st, 'en>zh'), { tier: 0 });

  assert.deepEqual(loadRetry(st, 'zh>en'), []);
  assert.deepEqual(saveRetry(st, 'zh>en', ['搬', '搬', '愛', '', 3, null]), ['搬', '愛'], '不重複、不是字串的丟掉');
  assert.deepEqual(loadRetry(st, 'zh>en'), ['搬', '愛']);
  assert.deepEqual(saveRetry(st, 'zh>en', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']), ['a', 'b', 'c', 'd', 'e', 'f'], '最多 6 個');
  assert.deepEqual(saveRetry(st, 'zh>en', []), [], '清空');
  assert.equal(st.getItem(retryKey('zh>en')), null, '清空就拿掉');
  st.setItem(retryKey('en>zh'), '{"a":1}');
  assert.deepEqual(loadRetry(st, 'en>zh'), [], '壞資料當沒有');

  assert.equal(loadDir(st), null);
  assert.equal(saveDir(st, 'zh>en'), undefined);
  assert.equal(loadDir(st), 'zh>en');
  st.setItem(DIR_KEY, 'abc');
  assert.equal(loadDir(st), null, '認不得的當沒選過');
  assert.equal(saveDir(st, 'abc'), undefined);
  assert.equal(loadDir(st), 'en>zh', '亂存的值當 en>zh');
});

test('真正的詞庫：三級都夠發一局 6 組，發出來的詞都在那一級、每張牌都配得到', () => {
  for (const tier of [0, 1, 2]) {
    const r = pickRound(COMMON_WORDS, { tier, rng: seeded(42) });
    assert.equal(r.words.length, PAIRS, `第 ${tier + 1} 級`);
    assert.ok(r.words.every((w) => tierOf(w.lv) === tier));
    for (const dir of ['zh>en', 'en>zh']) {
      const b = buildBoard(r.words, dir, seeded(42));
      assert.ok(b.top.every((c) => b.bottom.filter((x) => isPairMate(c, x)).length === 1));
    }
  }
  assert.equal(wordsOfTier(COMMON_WORDS, 0).length, 296);
  assert.equal(wordsOfTier(COMMON_WORDS, 1).length, 194);
  assert.equal(wordsOfTier(COMMON_WORDS, 2).length, 492);
});
