// 常用字 1000 詞庫（src/content/commonWords.js）的檢查。
// 跑法：npm run test:lib（node --test src/lib/*.test.mjs）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as OpenCC from 'opencc-js';
import { COMMON_WORDS, COMMON_WORDS_SOURCE } from '../content/commonWords.js';
import { build, generate, glossCandidates, usableGloss, pickGloss, MAX_EN_LEN, MAX_EN_WORDS } from '../../scripts/build-common-words.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FILE = resolve(ROOT, 'src/content/commonWords.js');
// 牌面上英文的最長長度：自動挑的 ≤ MAX_EN_LEN；人工指定的（量詞、片語）最多到這裡，牌面三行放得下。
const OVERRIDE_MAX_LEN = 26;
const keyOf = (en) => en.toLowerCase().replace(/\s+/g, ' ').trim();

test('詞庫檔案＝產生器今天的結果（沒有人手改、也沒有忘了重跑）', () => {
  const gen = generate();
  assert.equal(gen.dupEn.length, 0, '還有英文重複的詞');
  assert.equal(gen.keep.filter((x) => !x.en).length, 0, '還有沒有牌面英文的詞');
  assert.equal(readFileSync(FILE, 'utf8'), gen.text);
});

test('982 個詞：第 1 級 296、第 2 級 194、第 3 級 492，每筆都是 { zh, en, lv }', () => {
  assert.equal(COMMON_WORDS.length, 982);
  const perLv = [1, 2, 3].map((lv) => COMMON_WORDS.filter((w) => w.lv === lv).length);
  assert.deepEqual(perLv, [296, 194, 492]);
  for (const w of COMMON_WORDS) assert.deepEqual(Object.keys(w).sort(), ['en', 'lv', 'zh']);
});

test('中文字形不重複（同一個方向才不會有兩張一樣的牌），而且是台灣繁體', () => {
  const zh = COMMON_WORDS.map((w) => w.zh);
  assert.equal(new Set(zh).size, zh.length, `字形重複：${zh.filter((z, i) => zh.indexOf(z) !== i).join(' ')}`);
  const toCn = OpenCC.Converter({ from: 'tw', to: 'cn' });
  const toTwp = OpenCC.Converter({ from: 'cn', to: 'twp' });
  // 這三個是人工指定的台灣講法，opencc 的片語表會轉成別的詞（開啟、選單、社群），
  // 所以回不去；在簡體模式它們照樣轉得出來（打开、菜单、社区）。
  const roundTripExceptions = new Set(['打開', '菜單', '社區']);
  for (const z of zh) {
    assert.ok(/^[\u3400-\u9fff]+$/.test(z), `不是純中文：${z}`);
    assert.ok(z.length <= 5, `太長：${z}`);
    // 繁體 → 簡體 → 繁體會回到原字；簡體字或混用的（「這裡」「 说」）回不去。
    if (!roundTripExceptions.has(z)) assert.equal(toTwp(toCn(z)), z, `不是台灣繁體的寫法：${z}`);
  }
  // 台灣講法的抽查（字表原本是中國大陸用語或兒化詞）。
  for (const z of ['公車', '廁所', '社區', '外送', '菜單', '冰淇淋', '一點', '哪裡', '麵條']) assert.ok(zh.includes(z), `少了 ${z}`);
  for (const z of ['公交車', '衛生間', '小區', '外賣', '一點兒', '哪兒', '這兒']) assert.ok(!zh.includes(z), `還有 ${z}`);
});

test('英文不重複（不分大小寫）、沒有中文字、放得進牌面', () => {
  const keys = COMMON_WORDS.map((w) => keyOf(w.en));
  assert.equal(new Set(keys).size, keys.length, `英文重複：${keys.filter((k, i) => keys.indexOf(k) !== i).join(' | ')}`);
  for (const w of COMMON_WORDS) {
    assert.ok(w.en && w.en === w.en.trim(), `英文是空的或前後有空白：${w.zh}`);
    assert.ok(!/[\u3400-\u9fff]/.test(w.en), `英文裡有中文字：${w.zh} → ${w.en}`);
    assert.ok(w.en.length <= (w.en.length <= MAX_EN_LEN ? MAX_EN_LEN : OVERRIDE_MAX_LEN), `太長：${w.zh} → ${w.en}`);
    assert.ok(w.en.trim().split(/\s+/).length <= MAX_EN_WORDS + 1, `字太多：${w.zh} → ${w.en}`);
  }
});

test('出處留在檔案裡（CC BY 4.0 要姓名標示，遊戲畫面會顯示）', () => {
  assert.equal(COMMON_WORDS_SOURCE.license, 'CC BY 4.0');
  assert.match(COMMON_WORDS_SOURCE.by, /hsk3-vocabulary/);
  assert.match(COMMON_WORDS_SOURCE.url, /^https:\/\/github\.com\//);
});

test('glossCandidates：去掉括號裡的補充和動詞的 to，依序拆成候選', () => {
  assert.deepEqual(glossCandidates('to love; to be fond of'), ['love', 'be fond of']);
  assert.deepEqual(glossCandidates("side; edge; suffix -side (上边 'on top')"), ['side', 'edge', 'suffix -side']);
  assert.deepEqual(glossCandidates('o’clock (hour); measure for time'), ['o’clock', 'measure for time']);
  assert.deepEqual(glossCandidates('half; half past (the hour)'), ['half', 'half past']);
  assert.deepEqual(glossCandidates('father; dad'), ['father', 'dad']);
});

test('usableGloss：要像一個詞——太長、說明用的字、非英文都不要', () => {
  assert.equal(usableGloss('love'), true);
  assert.equal(usableGloss("you're welcome"), true);
  assert.equal(usableGloss('university student'), true);
  assert.equal(glossCandidates('to love')[0], 'love', '動詞的 to 在拆候選時就拿掉');
  assert.equal(usableGloss('particle marking a suggestion or soft question'), false, '說明用的字');
  assert.equal(usableGloss('measure word for books'), false, '說明用的字');
  assert.equal(usableGloss('steamed stuffed bun with meat'), false, '超過三個字');
  assert.equal(usableGloss('a'.repeat(MAX_EN_LEN + 1)), false, '太長');
  assert.equal(usableGloss('to arrive (到)'), false, '有中文字');
  assert.equal(usableGloss('to'), true);
});

test('pickGloss：人工指定優先，否則第一個像詞的意思，都沒有就 null', () => {
  const hits = new Set();
  assert.deepEqual(pickGloss({ hanzi: '爱', pinyin: 'ài', en: 'to love; to be fond of' }, hits), { en: 'love', via: 'auto' });
  assert.equal(hits.size, 0);
  assert.deepEqual(pickGloss({ hanzi: '吧', pinyin: 'ba', en: 'particle marking a suggestion or soft question' }, hits), { en: 'particle (suggestion)', via: 'override' });
  assert.deepEqual([...hits], ['吧']);
  const none = pickGloss({ hanzi: '某', pinyin: 'mǒu', en: 'particle marking whatever' }, new Set());
  assert.equal(none.en, null);
});

test('build：同字形只留一張、英文重複會報出來、DROP_IDS 整條不用', () => {
  const rows = [
    { id: 'a', no: 1, level: 1, hanzi: '爱', traditional: '愛', pinyin: 'ài', en: 'to love' },
    { id: 'b', no: 2, level: 1, hanzi: '喜欢', traditional: '喜歡', pinyin: 'xǐhuan', en: 'to love' },
    { id: 'c', no: 3, level: 1, hanzi: '书', traditional: '書', pinyin: 'shū', en: 'book' },
    { id: 'd', no: 4, level: 2, hanzi: '书', traditional: '書', pinyin: 'shū', en: 'letter' },
    { id: 'hsk3-00357', no: 5, level: 1, hanzi: '花', traditional: '花', pinyin: 'huā', en: 'to spend (money)' },
    { id: 'e', no: 6, level: 1, hanzi: '花', traditional: '花', pinyin: 'huā', en: 'flower' },
    { id: 'g', no: 7, level: 1, hanzi: '吗', traditional: '嗎', pinyin: 'ma', en: 'question particle' },
  ];
  const toTwp = OpenCC.Converter({ from: 'cn', to: 'twp' });
  const out = build(rows, toTwp);
  // 「喜歡」和「愛」的英文都是 love → 喜歡被報出來（留著等人工定，產生器因此以非 0 結束）；
  // 書（第 1 級）留下、第 2 級的書併掉；hsk3-00357（花＝spend）整條不用，留「花＝flower」。
  assert.deepEqual(out.keep.map((w) => `${w.zh}=${w.en}`), ['愛=love', '喜歡=love', '書=book', '花=flower', '嗎=question particle']);
  assert.deepEqual(out.dupEn.map((w) => w.zh), ['喜歡']);
  assert.deepEqual(out.dropped.map((w) => w.id), ['d']);
});

test('build：沒有牌面英文的那張讓給有的那張（得的 de 捨、dé 留）', () => {
  const rows = [
    { id: 'x', no: 1, level: 2, hanzi: '得', traditional: '得', pinyin: 'de', en: 'particle linking a verb to its complement' },
    { id: 'y', no: 2, level: 3, hanzi: '得', traditional: '得', pinyin: 'dé', en: 'to get' },
  ];
  const toTwp = OpenCC.Converter({ from: 'cn', to: 'twp' });
  const out = build(rows, toTwp);
  assert.deepEqual(out.keep.map((w) => `${w.pinyin}=${w.en}`), ['dé=get']);
});
