#!/usr/bin/env node
// 常用字 1000 ——「常用字」字卡遊戲的中英詞庫產生器。
//
// 來源：HSK 3.0（2025 大綱）第 1–3 級，共 1000 個詞（300 + 200 + 500）。
//   itsyujay/hsk3-vocabulary v2026.11.7，CC BY 4.0——遊戲畫面要標出處。
//   原始檔（只留用得到的欄位）：scripts/common-words/hsk3-l1-3.src.json
//   授權與來源說明：scripts/common-words/SOURCES.md
//
// 產生：src/content/commonWords.js → COMMON_WORDS = [{ zh, en, lv }, …]
//   zh：台灣習慣的繁體（opencc-js cn→twp），少數用 TAIWAN_WORDS 手動定。
//   en：牌面上的英文——從字表的多個意思裡挑第一個「像一個詞」的（最短、最常見），
//       少數用 EN_OVERRIDES 手動定。
//   lv：1｜2｜3 ＝ HSK 第幾級（遊戲的程度：簡易＝1、中等＝2、困難＝3）。
// 規則：
//   • 同一個中文字形只留一張牌（得／点／会… 這類多音多義的字各算一詞，牌面上分不出來）。
//   • 全部詞的英文都不重複——同一局才不會有兩個正確答案。
//   • 英文最長 20 個字元、最多 3 個字（牌面放得下）。
//
// 用法：node scripts/build-common-words.mjs
//   重寫 src/content/commonWords.js，並印出要人工看的清單；還有沒處理的詞時以非 0 結束。

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as OpenCC from 'opencc-js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, 'scripts/common-words/hsk3-l1-3.src.json');
const OUT = resolve(ROOT, 'src/content/commonWords.js');

export const MAX_EN_LEN = 20;
export const MAX_EN_WORDS = 3;

// 字表裡「解釋一個用法」的說明（不是一個詞）：牌面不要這種。
const DESCRIPTIVE = /\b(particle|measure word|classifier|suffix|prefix|marker|marking|as in|used to|indicates?|abbreviation|short for|etc|e\.g\.|i\.e\.|cf\.|dialect|literally|one's|verb|noun|adjective|adverb|conjunction|interjection|auxiliary|modal)\b/i;
// 像一個英文詞：字母、空白、所有格符號、連字號。
const WORDLIKE = /^[A-Za-z][A-Za-z' -]*$/;

// ── 人工指定的詞 ────────────────────────────────────────────────────────────
// 台灣習慣的講法：兒化詞（一點兒→一點）、和中國大陸特有的用語（公交車→公車）。
// 值跟別的詞一樣時（哪兒→哪裡），那張牌會自動併入同一張、不再重複出現。
// 「简体」: 「繁體」
const TAIWAN_WORDS = {
  打开: '打開',
  菜单: '菜單',
  冰激凌: '冰淇淋',
  公交车: '公車',
  卫生间: '廁所',
  小区: '社區',
  外卖: '外送',
  哪儿: '哪裡',
  那儿: '那裡',
  这儿: '這裡',
  一块儿: '一起',
  外边: '外面',
  怎样: '怎麼樣',
  一点儿: '一點',
  有点儿: '有點',
  好玩儿: '好玩',
  男孩儿: '男孩',
  女孩儿: '女孩',
  小孩儿: '小孩',
  聊天儿: '聊天',
  面条儿: '麵條',
};

// 字表裡整條不用的（同一個字形的另一個意思）：「花 huā to spend」——留「花＝flower」。
const DROP_IDS = new Set(['hsk3-00357']);

// 牌面上的英文（字表的意思太長、是說明、或跟別的詞重複時）。key 用「简体」或「简体|拼音」
const EN_OVERRIDES = {
  // 語氣詞、助詞、詞綴、量詞
  吧: 'particle (suggestion)',
  的: 'possessive particle',
  了: 'completion particle',
  吗: 'question particle',
  呢: 'particle (what about)',
  啊: 'particle (exclamation)',
  着: 'progressive particle',
  被: 'by (passive)',
  把: 'object marker',
  们: 'plural suffix',
  子: 'noun suffix',
  员: 'suffix (person)',
  面: 'suffix (place)',
  第: 'ordinal prefix',
  本: 'measure word (books)',
  个: 'measure word (general)',
  件: 'measure word (things)',
  位: 'measure word (people)',
  句: 'measure word (sentences)',
  张: 'measure word (flat)',
  封: 'measure word (letters)',
  辆: 'measure word (vehicles)',
  间: 'measure word (rooms)',
  条: 'measure word (long, thin)',
  些: 'measure word (some)',
  次: 'times',
  遍: 'times (through)',

  // 第 1 級
  打电话: 'make a call',
  小学生: 'primary school student',
  中学生: 'middle school student',
  正在: 'in progress',
  一半: 'one half',
  读书: 'read books',
  对: 'correct',
  几: 'how many (a few)',
  两: 'two (counting)',
  饭: 'meal',
  米: 'rice',
  米饭: 'cooked rice',
  饭馆: 'small restaurant',
  很: 'very',
  非常: 'very much',
  分钟: 'minutes',
  课: 'lesson',
  商店: 'store',
  块: 'piece',
  元: 'yuan',
  汉语: 'Chinese (language)',
  中文: 'Chinese',
  小朋友: 'young child',
  可以: 'may',
  能: 'be able to',
  见: 'meet',
  看见: 'see',
  认识: 'know (a person)',
  口: 'mouth (formal)',
  您: 'you (polite)',
  你们: 'you (plural)',
  它们: 'they (things)',
  她们: 'they (women)',
  天: 'day',
  日: 'day (formal)',
  喂: 'hello (phone)',
  星期天: 'Sunday (colloquial)',
  要: 'want',
  想: 'think',
  觉得: 'feel',
  时候: 'time (when)',
  时间: 'time',
  一些: 'some',
  有的: 'some (are)',
  有些: 'some (things)',
  雨: 'rain',
  下雨: 'it rains',
  这里: 'here',
  这边: 'over here',
  外: 'outside',
  外边: 'the outside',
  外面: 'the outside',
  睡觉: 'go to sleep',
  说话: 'talk',
  讲: 'speak',
  岁: 'years old',
  又: 'yet again',
  前: 'front',
  以前: 'before',
  周: 'week (written)',

  // 第 2 級
  车站: 'station',
  站: 'station (stop)',
  班: 'class',
  班级: 'class (grade)',
  帮忙: 'help out',
  帮助: 'assist',
  出: 'go out',
  出门: 'leave home',
  出去: 'go outside',
  打开: 'open up',
  但是: 'but (emphatic)',
  可是: 'however',
  可: 'but (brief)',
  时: 'time (formal)',
  事情: 'affair',
  所以: 'therefore',
  题: 'exam question',
  小孩儿: 'kid',
  姓名: 'full name',
  游泳: 'go swimming',
  右: 'right',
  这么: 'so (such)',
  这样: 'this way',
  走路: 'go on foot',
  过年: 'Lunar New Year',
  正: 'exactly',
  开学: 'school starts',
  洗手间: 'restroom',
  个子: 'stature',
  近: 'near',
  关: 'close',
  经常: 'often',
  常常: 'frequently',
  常: 'often (written)',
  宾馆: 'guesthouse',
  起来: 'stand up',
  快乐: 'cheerful',
  开心: 'glad',
  名: 'fame',
  跑步: 'go running',
  小时候: 'childhood',

  // 第 3 級
  办: 'handle',
  搬: 'relocate',
  笔记本: 'laptop',
  变化: 'vary',
  其他: 'the others',
  几乎: 'nearly',
  打扫: 'clean up',
  干净: 'clean',
  地点: 'location',
  地方: 'place',
  方法: 'way (method)',
  干: 'do (a job)',
  刚: 'just now',
  刚刚: 'just (emphasis)',
  刚才: 'a moment ago',
  国家: 'nation',
  或: 'or (either)',
  或者: 'or (perhaps)',
  季: 'season (quarter)',
  季节: 'season',
  久: 'long (time)',
  练习: 'exercises',
  聊天儿: 'have a chat',
  了解: 'know about',
  明白: 'clear (understand)',
  懂得: 'know how to',
  马路: 'road (traffic)',
  然后: 'after that',
  认为: 'consider',
  以为: 'assume',
  身边: 'by my side',
  身高: 'height',
  声: 'sound (tone)',
  声音: 'sound',
  室: 'room (suffix)',
  屋子: 'room (in a house)',
  收: 'receive',
  收到: 'receive (get)',
  受: 'endure',
  受到: 'be subjected to',
  接: 'pick up',
  听说: 'hear of',
  晚点: 'run late',
  感到: 'sense',
  忘记: 'forget (formal)',
  喜爱: 'be fond of',
  选择: 'select',
  养: 'bring up',
  以后: 'later on',
  以上: 'or above',
  以下: 'or below',
  下面: 'below',
  以外: 'outside of',
  饮料: 'beverage',
  应该: 'ought to',
  遇见: 'run into',
  见面: 'meet up',
  园: 'garden (park)',
  咱们: 'we (inclusive)',
  照: 'as (according to)',
  只是: 'merely',
  矮: 'short (height)',
  短: 'short (length)',
  老: 'old (age)',
  旧: 'old (things)',
  总: 'overall',
  总是: 'always',
  中: 'center',
  嘴: 'mouth',
  的话: 'if (…then)',
  如果: 'if',
  课文: 'lesson text',
  发现: 'discover',
  放学: 'get out of school',
  后年: 'year after next',
  后天: 'day after tomorrow',
  前年: 'year before last',
  前天: 'day before yesterday',
  留学生: 'international student',
  小区: 'community',
  卫生间: 'toilet',
  越: 'the more',
  市: 'city (short)',
  得到: 'obtain',
  记: 'note down',
  节: 'holiday',
};

const srcKey = (w) => `${w.hanzi}|${w.pinyin}`;

// 字表的一個意思 → 牌面用的候選（照原順序，第一個是主要意思）。
export function glossCandidates(raw) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  // 括號裡的補充、引號裡的例句：不拿來當牌面。
  s = s.replace(/【[^】]*】/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/（[^）]*）/g, ' ');
  return s
    .split(/\s*[;；]\s*|\s*\/\s*|\s*,\s*/)
    .map((x) => x.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim())
    // 動詞的 “to love” → 牌面只要 “love”。
    .map((x) => x.replace(/^to\s+(?=\S)/i, '').trim())
    .filter(Boolean);
}

export function usableGloss(c) {
  return WORDLIKE.test(c) && c.length <= MAX_EN_LEN && c.trim().split(/\s+/).length <= MAX_EN_WORDS && !DESCRIPTIVE.test(c);
}

// 這個詞的牌面英文：人工指定的優先，否則第一個像詞的意思；都沒有 → null。
// hits：這次用到的 EN_OVERRIDES key（產生器據此找出已經沒用的指定）。
export function pickGloss(w, hits) {
  const k1 = srcKey(w);
  const k2 = w.hanzi;
  const ov = EN_OVERRIDES[k1] ?? EN_OVERRIDES[k2];
  if (ov) { hits?.add(EN_OVERRIDES[k1] !== undefined ? k1 : k2); return { en: ov, via: 'override' }; }
  const cands = glossCandidates(w.en);
  const ok = cands.find(usableGloss);
  return ok ? { en: ok, via: 'auto' } : { en: null, via: null, cands };
}

const enKey = (en) => String(en).toLowerCase().replace(/\s+/g, ' ').trim();

// 整個產生過程（純函式，測試也用）：rows＝字表的節錄，toTwp＝簡體→台灣繁體的轉換函式。
// 回傳 { keep（牌）, dropped（同字形捨掉的）, dupEn（英文重複、要人工定）, wording（繁體用詞和字表不同）, hits }。
export function build(rows, toTwp) {
  const wording = []; // opencc 的繁體和字表的 traditional 不一樣的詞（看一眼就好）
  const hits = new Set(); // 這次用到的 EN_OVERRIDES key
  const items = rows.filter((w) => !DROP_IDS.has(w.id)).map((w) => {
    const zh = TAIWAN_WORDS[w.hanzi] ?? toTwp(w.hanzi);
    if (zh !== w.traditional) wording.push({ hanzi: w.hanzi, twp: zh, src: w.traditional, en: w.en });
    const picked = pickGloss(w, hits);
    return { ...w, zh, ...picked };
  });

  // 同一個中文字形只留一張：優先留「有牌面英文」的、級數低的、排前面的。
  const dropped = [];
  const byZh = new Map();
  for (const it of items) {
    const prev = byZh.get(it.zh);
    if (!prev) { byZh.set(it.zh, it); continue; }
    const keepNew = !prev.en && it.en;
    const loser = keepNew ? prev : it;
    if (keepNew) byZh.set(it.zh, it);
    dropped.push({ ...loser, kept: (keepNew ? it : prev).pinyin });
  }
  let keep = [...byZh.values()];

  // 英文不重複：撞了的詞換下一個意思；都撞 → 人工看。
  const used = new Map();
  const dupEn = [];
  keep = keep.map((it) => {
    if (!it.en) return it;
    if (!used.has(enKey(it.en))) { used.set(enKey(it.en), it); return it; }
    const next = glossCandidates(it.en).find((c) => usableGloss(c) && !used.has(enKey(c)));
    if (next) { used.set(enKey(next), it); return { ...it, en: next, via: 'auto-next' }; }
    dupEn.push({ ...it, takenBy: used.get(enKey(it.en)).hanzi });
    return it;
  });

  keep.sort((a, b) => a.level - b.level || a.no - b.no);
  return { keep, dropped, dupEn, wording, hits };
}

const candsOf = (it) => glossCandidates(it.en).map((c) => (usableGloss(c) ? c : `(${c})`)).join(' / ');

// src/content/commonWords.js 的整份內容（測試拿它跟檔案比對，確認檔案沒有人手改、也沒有忘了重跑）。
export function render(keep) {
  const lines = [
    '// 常用字 1000（中英對照詞庫）— GENERATED by scripts/build-common-words.mjs.',
    '// Do not edit by hand: edit the overrides in the script and rebuild.',
    '//',
    '// 來源：HSK 3.0（2025 大綱）第 1–3 級 1000 個詞，取自 itsyujay/hsk3-vocabulary',
    '// v2026.11.7（CC BY 4.0）；繁體、牌面英文經本專案整理（見 scripts/common-words/SOURCES.md）。',
    '// zh＝台灣習慣的繁體 · en＝牌面英文（全表不重複）· lv＝HSK 第幾級（1｜2｜3）。',
    '',
    'export const COMMON_WORDS_SOURCE = {',
    "  name: 'HSK 3.0 詞彙（第 1–3 級）',",
    "  nameCn: 'HSK 3.0 词汇（第 1–3 级）',",
    "  nameEn: 'HSK 3.0 vocabulary (levels 1–3)',",
    "  by: 'itsyujay/hsk3-vocabulary v2026.11.7',",
    "  license: 'CC BY 4.0',",
    "  url: 'https://github.com/itsyujay/hsk3-vocabulary',",
    '};',
    '',
    'export const COMMON_WORDS = [',
  ];
  let lastLv = 0;
  for (const it of keep) {
    if (it.level !== lastLv) {
      lastLv = it.level;
      const n = keep.filter((x) => x.level === lastLv).length;
      const name = { 1: '簡易', 2: '中等', 3: '困難' }[lastLv];
      lines.push(`  // ── 第 ${lastLv} 級（${name}）${n} 個詞 ──`);
    }
    lines.push(`  { zh: ${JSON.stringify(it.zh)}, en: ${JSON.stringify(it.en)}, lv: ${it.level} },`);
  }
  lines.push('];', '');
  return lines.join('\n');
}

// 重新產生一次詞庫：{ keep, dropped, dupEn, wording, hits, rows, text }（測試也用；text＝檔案該有的內容）。
export function generate() {
  const toTwp = OpenCC.Converter({ from: 'cn', to: 'twp' });
  const rows = JSON.parse(readFileSync(SRC, 'utf8'));
  const out = build(rows, toTwp);
  return { ...out, rows, text: render(out.keep) };
}

function main() {
  const toTwp = OpenCC.Converter({ from: 'cn', to: 'twp' });
  const rows = JSON.parse(readFileSync(SRC, 'utf8'));
  const { keep, dropped, dupEn, wording, hits } = build(rows, toTwp);
  writeFileSync(OUT, render(keep));

  const perLv = [1, 2, 3].map((lv) => keep.filter((x) => x.level === lv).length);
  console.log(`written ${OUT}`);
  console.log(`words: ${keep.length}  (第1級 ${perLv[0]} / 第2級 ${perLv[1]} / 第3級 ${perLv[2]})`);
  console.log(`overrides used: ${keep.filter((x) => x.via === 'override').length} TAIWAN_WORDS ${Object.keys(TAIWAN_WORDS).length}`);

  console.log(`\n== 沒有牌面英文（要加 EN_OVERRIDES）：${keep.filter((x) => !x.en).length}`);
  for (const it of keep.filter((x) => !x.en)) console.log(`  ${it.level} ${it.hanzi} ${it.pinyin} → ${it.zh} ｜ ${candsOf(it)}`);

  console.log(`\n== 英文跟別的詞重複（要加 EN_OVERRIDES）：${dupEn.length}`);
  for (const it of dupEn) console.log(`  ${it.level} ${it.hanzi} ${it.pinyin} → ${it.zh} ＝ “${it.en}”，已被 ${it.takenBy} 用掉 ｜ ${candsOf(it)}`);

  console.log(`\n== 自動換成第二個意思（看一眼）：${keep.filter((x) => x.via === 'auto-next').length}`);
  for (const it of keep.filter((x) => x.via === 'auto-next')) console.log(`  ${it.zh} → “${it.en}” ｜ ${it.en}`);

  console.log(`\n== 英文偏長（14 字元以上，看一眼）：${keep.filter((x) => x.en && x.en.length > 14).length}`);
  for (const it of keep.filter((x) => x.en && x.en.length > 14)) console.log(`  ${it.zh} → “${it.en}” ｜ ${it.en}`);

  console.log(`\n== 同字形只留一張（看一眼）：${dropped.length}`);
  for (const it of dropped) console.log(`  ${it.hanzi} ${it.pinyin}（${it.level} 級 → “${it.en ?? '—'}”）捨，留 ${it.kept}`);

  console.log(`\n== 繁體用詞和字表不同（看一眼）：${wording.length}`);
  for (const it of wording) console.log(`  ${it.hanzi} → ${it.twp}（字表 ${it.src}）｜ ${it.en}`);

  // 人工指定表裡已經沒有用的 key（字表改版後會留下）、或指定得不像牌面的值：都要清掉。
  const stale = [
    ...Object.keys(EN_OVERRIDES).filter((k) => !hits.has(k)).map((k) => `EN_OVERRIDES ${k}`),
    ...Object.keys(TAIWAN_WORDS).filter((k) => !rows.some((w) => w.hanzi === k)).map((k) => `TAIWAN_WORDS ${k}`),
    ...[...DROP_IDS].filter((id) => !rows.some((w) => w.id === id)).map((id) => `DROP_IDS ${id}`),
  ];
  const bad = Object.entries(EN_OVERRIDES)
    .filter(([, v]) => !/^[A-Za-z][A-Za-z' (),.…-]*$/.test(v) || v.length > 26 || v.trim() !== v)
    .map(([k, v]) => `${k}: "${v}"`);
  console.log(`\n== 人工指定表要整理：沒用到的 ${stale.length}、值不像牌面的 ${bad.length}`);
  for (const s of stale) console.log(`  沒用到 → ${s}`);
  for (const b of bad) console.log(`  值有問題 → ${b}`);

  const open = keep.filter((x) => !x.en).length + dupEn.length + stale.length + bad.length;
  if (open) { console.log(`\n還有 ${open} 項要人工處理（見上面）。`); process.exitCode = 1; }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
