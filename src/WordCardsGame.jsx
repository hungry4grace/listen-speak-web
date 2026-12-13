import React, { useEffect, useRef, useState } from 'react';
import { X, RotateCcw, Heart, Lightbulb, Play, Trophy } from 'lucide-react';
import Annotated from './Annotated.jsx';
import { annotationOf, baseLang, CANTONESE_VERSION } from './lib/lang.js';
import { toSpeechText } from './lib/speechText.js';
import { COMMON_WORDS, COMMON_WORDS_SOURCE } from './content/commonWords.js';
import {
  nextTier, startScoreFor, promptSideOf,
  pickRound, buildBoard, awaitingAnswer, seqScore, formatClock, heartsLeft,
  zhLenClass, cardText, cardLangTag, fitEnRem, reviewId, reviewPair,
  loadBestFor, saveBestFor, loadLevelFor, saveLevelFor, loadRetryFor, saveRetryFor, loadDirFor, saveDirFor,
  START_SCORE, SCORE_PER_SEC, MISS_COST, HEARTS, HINT_PENALTY_MS, NEXT_OPEN_MS, WRONG_SHAKE_MS,
} from './lib/wordCards.js';
import { playMatchSound, playMissSound, playWinSound, playFireworkSound, cheerBurst, fireworks } from './lib/wordCardsFx.js';
import usePairReview from './lib/usePairReview.js';
import createConfetti from 'canvas-confetti';
import './wordCards.css';

// 常用字 1000——「先看牌、再限時配對」（瑞爸 2026-12-13；玩法與創意華文連連看／經文雨字卡相同）。
// 一局 6 組、12 張牌。畫面分上下兩半（各 3 欄）：
//   1. 一打開：下半的「答案」牌全部攤開，讓玩家先看（不計時、點了會唸）；最底下是「開始」。
//   2. 按「開始」才計時：上半的「題目」牌一張一張翻開（翻開時唸），玩家從攤開的牌裡點出它的配對。
//      點對＝配對成功（每對一色）；點錯＝扣一顆心（只是顯示）並扣分，可以繼續點到對為止。
//   3. 分數：起始 5000，每過 1 秒 −100，每點錯 1 次 −1000，最低 0 分（lib/wordCards.js）。
//      提示＝直接配對這一張、時間 +10 秒。
// 兩個方向，開始前可以切換：看中文→點英文（zh>en）／聽英文→點中文（en>zh）。
// 程度三級（簡易＝HSK 第 1 級、中等＝第 2 級、困難＝第 3 級）：一局全對就升一級、有錯留原級。
// 錯的詞（點錯或用提示的）下一局先出現。本機最高分依「方向＋程度」分開記；不上排行榜。
// 沿用連連看：每對一色、白底彩字＋黑影、收據式結算、回味時刻（配完先停在彩色字卡、計時定格，
// 點一下才看結果；點牌＝這一對再聽一次）、破紀錄放煙火。
// 字表出處（CC BY 4.0 要姓名標示）顯示在「先看牌」那一頁的最下面。

// 綵紙畫布：不用 App.jsx 那張全域畫布，每次發射都指定 zIndex，疊在面板上方。
const wcConfetti = typeof document !== 'undefined' && typeof createConfetti?.create === 'function'
  ? createConfetti.create(undefined, { resize: true })
  : null;

// 英文牌自動縮字：太長的片語照牌寬量、最多三行，縮到放得下（lib/wordCards.js 的 fitEnRem）。
const fitCtx = typeof document !== 'undefined' && document.createElement ? document.createElement('canvas').getContext('2d') : null;
function measureEnText(px, s) {
  fitCtx.font = `800 ${px}px system-ui, sans-serif`;
  return fitCtx.measureText(s).width;
}
const COLS = 3;
// 白話詞用課本讀法：朗讀時「和」讀 hé（合）、「行」照詞讀，「地」大多讀 dì（與創意華文連連看相同）。
const SPEECH_TEXT_OPTS = { defaultReading: 'de' };

// 中文牌的讀音語言：繁體（粵語）模式唸粵語，简体模式唸大陸普通話，其他（含英文介面）唸台灣華語。
function zhSpeechLang(version) {
  if (version === CANTONESE_VERSION) return 'zh-HK';
  return baseLang(version) === 'cuvs' ? 'zh-CN' : 'zh-TW';
}

const nowMs = () => Date.now();

// press／hop：回味時刻複習的動畫編號（usePairReview.js）——0＝沒有；大於 0 時牌加上
// wc-press-／wc-hop-（編號單雙數交替 a／b，連點會重新播放）。
function Card({ c, lang, up, matched, colorIdx, wrong, open, testid, annotation, faceDownLabel, onClick, press = 0, hop = 0 }) {
  const text = cardText(c, lang);
  const cls = `wc-card${up ? ' flipped' : ''}${matched ? ' gone' : ''}${wrong ? ' wrong' : ''}${open ? ' wc-card-open' : ''}${colorIdx >= 0 ? ` wc-p${colorIdx % 24}` : ''}${hop ? ` wc-hop-${hop % 2 ? 'a' : 'b'}` : ''}${press ? ` wc-press-${press % 2 ? 'a' : 'b'}` : ''}`;
  return (
    <button
      type="button"
      className={cls}
      data-testid={testid}
      data-side={c.side}
      data-key={c.key}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      aria-label={up ? undefined : faceDownLabel}
    >
      <span className="wc-inner">
        <span className={`wc-face wc-back ${c.side}`} lang={c.side === 'en' ? 'en' : 'zh'}>{cardLangTag(c.side)}</span>
        <span
          className={`wc-face wc-front ${c.side}${c.side === 'zh' ? ` wc-len-${zhLenClass(text)}` : ''}`}
          lang={c.side === 'en' ? 'en' : undefined}
          style={c.side === 'en' ? { fontSize: fitEnRem(text, COLS, fitCtx ? measureEnText : null) } : undefined}
        >
          {/* 中文牌用 .wc-word 包住：注音一字一單位，放不下就自動換行，不會超出格子 */}
          {c.side === 'zh' ? <span className="wc-word"><Annotated text={text} mode={annotation} /></span> : text}
        </span>
      </span>
    </button>
  );
}

// defaultDir：沒選過方向時的預設（App 依介面語言給：英文介面＝聽英文點中文，中文介面＝看中文點英文）。
// uiLang：介面語言（'zh' | 'cuvs' | 'en'）——字表出處的名稱跟著介面語言走（繁／簡／英）。
export default function WordCardsGame({ version, t, onExit, defaultDir = 'zh>en', uiLang = 'zh' }) {
  const lang = baseLang(version);
  const annotation = annotationOf(version);

  // game：這一局的方向、程度、這一輪已出現過的詞（seen）、牌。一開始就發好牌、停在「先看牌」。
  const [game, setGame] = useState(() => {
    const dir = loadDirFor() || defaultDir;
    const tier = loadLevelFor(dir).tier;
    const r = pickRound(COMMON_WORDS, { tier, retry: loadRetryFor(dir) });
    return { dir, tier, seen: r.seen, board: buildBoard(r.words, dir) };
  });
  const { board } = game;
  const pairs = board.top.length;
  const prompt = promptSideOf(game.dir);
  const [phase, setPhase] = useState('preview'); // preview（先看牌）| play | done
  const [openN, setOpenN] = useState(0); // 上面已經翻開幾張（含已配對的）
  const [matched, setMatched] = useState([]); // 配對成功的詞 key，依配對順序（決定顏色）
  const [misses, setMisses] = useState(0);
  const [hints, setHints] = useState(0);
  const [wrongAt, setWrongAt] = useState(-1); // 正在搖的那張下面的牌
  const [deduct, setDeduct] = useState(0); // 分數旁「−1000」閃一下的記號
  const [elapsed, setElapsed] = useState(0); // 從按「開始」到現在（含提示的罰秒）
  const startedAtRef = useRef(null);
  const [allDone, setAllDone] = useState(false); // 回味時刻：全部配完、計時定格
  const lockRef = useRef(false); // 配對成功到下一張翻開之間、不接點擊
  const nextRef = useRef(null);
  const wrongRef = useRef(null);
  const [best, setBest] = useState(() => loadBestFor(game.dir, game.tier));
  const [newRecord, setNewRecord] = useState(false);
  const [finalScore, setFinalScore] = useState(null);
  const [after, setAfter] = useState(null); // 這一局結束後的程度（nextTier）
  const [sayOn, setSayOn] = useState(true);
  // 這一局點錯或用提示的詞：每錯一次就記到本機，下一局先出現（中途離開也記得）。
  const retryRef = useRef(new Set());

  const clearTimers = () => {
    if (nextRef.current !== null) { clearTimeout(nextRef.current); nextRef.current = null; }
    if (wrongRef.current !== null) { clearTimeout(wrongRef.current); wrongRef.current = null; }
  };
  const rememberRetry = (key) => {
    retryRef.current.add(key);
    saveRetryFor(game.dir, [...retryRef.current]);
  };

  // 朗讀：依序唸幾張牌；又點牌、關朗讀、換局就整串作廢、改唸最新的。
  const sayTokenRef = useRef(0);
  const sayHoldRef = useRef(null); // 綁住正在讀的物件，避免被瀏覽器回收掉
  const stopSpeaking = () => { sayTokenRef.current += 1; try { window.speechSynthesis?.cancel(); } catch { /* noop */ } };
  const speakCards = (cards, onStep) => {
    sayTokenRef.current += 1;
    if (!sayOn || typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      const synth = window.speechSynthesis;
      const token = sayTokenRef.current;
      synth.cancel(); // 點得很快時，最新的牌優先
      const readNext = (k) => {
        if (k >= cards.length || sayTokenRef.current !== token) return;
        const card = cards[k];
        // onStep(k, card)：每一張牌開口前先呼叫（回味時刻的複習用它讓配對的牌在換它唸的那一刻跳一下）。
        onStep?.(k, card);
        const ul = card.side === 'en' ? 'en-US' : zhSpeechLang(version);
        const u = new SpeechSynthesisUtterance(toSpeechText(cardText(card, lang), ul, SPEECH_TEXT_OPTS));
        u.lang = ul;
        u.rate = 0.85;
        u.onend = () => readNext(k + 1);
        u.onerror = () => readNext(k + 1);
        sayHoldRef.current = u;
        synth.speak(u);
      };
      readNext(0);
    } catch { /* 沒語音就安靜地跳過 */ }
  };

  // 離開：計時器、朗讀都收掉。點錯的詞已經記在本機，不用再做事。
  useEffect(() => () => {
    clearTimers();
    stopSpeaking();
  }, []);

  // 這一局的「要再練的詞」已經發上桌了 → 清掉本機的待練清單（這一局再錯的會重新記）。
  useEffect(() => { saveRetryFor(game.dir, []); }, [game]);

  // 回味時刻的複習：點一張牌＝這一對再聽一次——先唸點的這張，配對的那張跳一下、接著唸。
  // 整副牌＝上半（題目）接下半（答案）。
  // 這台裝置能不能唸：朗讀開著、而且瀏覽器有語音（不能唸時配對的牌照樣跳一下）。
  const canSpeak = () => sayOn && typeof window !== 'undefined' && !!window.speechSynthesis;
  const reviewCards = board.top.concat(board.bottom);
  const { review, tap, hop } = usePairReview({ speakCards });

  useEffect(() => {
    if (phase !== 'play' || allDone) return undefined;
    const iv = setInterval(() => { if (startedAtRef.current !== null) setElapsed(nowMs() - startedAtRef.current); }, 250);
    return () => clearInterval(iv);
  }, [phase, allDone]);

  // 重新發牌（回到「先看牌」）。seen 只在同一個方向延續；retry 是上一局點錯的詞。
  const deal = (dir = game.dir, tier = after?.tier ?? game.tier) => {
    clearTimers();
    stopSpeaking();
    const seen = dir === game.dir ? game.seen : [];
    const r = pickRound(COMMON_WORDS, { tier, seen, retry: loadRetryFor(dir) });
    retryRef.current = new Set();
    setGame({ dir, tier, seen: r.seen, board: buildBoard(r.words, dir) });
    setOpenN(0); setMatched([]); setMisses(0); setHints(0); setWrongAt(-1); setDeduct(0); setElapsed(0);
    startedAtRef.current = null;
    setAllDone(false);
    lockRef.current = false;
    setFinalScore(null); setNewRecord(false);
    setAfter(null);
    setBest(loadBestFor(dir, tier));
    setPhase('preview');
  };

  // 換練習方向（只在「先看牌」和結算後）：記住選擇，程度用那個方向自己的。
  const changeDir = (dir) => {
    if (phase === 'play' && !allDone) return;
    saveDirFor(dir);
    deal(dir, loadLevelFor(dir).tier);
  };

  // 按「開始」：從這一下才計時，第一張題目牌跟著翻開。
  const start = () => {
    if (phase !== 'preview' || !board.top.length) return;
    startedAtRef.current = nowMs();
    setElapsed(0);
    setOpenN(1);
    setPhase('play');
    speakCards([board.top[0]]);
  };

  // 配對成功：cur 是翻開等著配對的題目牌、n 是它排在第幾張（1 起算）。
  const doMatch = (cur, n) => {
    lockRef.current = true;
    playMatchSound();
    // 題目牌翻開時已經唸過了，配對成功只唸點下去的這張答案牌。
    speakCards([board.bottom.find((c) => c.key === cur.key)]);
    setMatched((m) => [...m, cur.key]);
    if (n >= board.top.length) {
      // 最後一組：回味時刻——停在彩色字卡、計時定格，點一下才看結果。
      setElapsed(nowMs() - startedAtRef.current);
      setAllDone(true);
      lockRef.current = false;
      playWinSound();
      cheerBurst(wcConfetti);
      return;
    }
    nextRef.current = setTimeout(() => {
      nextRef.current = null;
      setOpenN(n + 1);
      lockRef.current = false;
      speakCards([board.top[n]]);
    }, NEXT_OPEN_MS);
  };

  // 點攤開的答案牌。i 是攤開順序的第幾張。
  const tapBottom = (i) => {
    const c = board.bottom[i];
    if (!c) return;
    if (phase === 'preview') { speakCards([c]); return; } // 先看牌：點了朗讀
    if (phase !== 'play') return;
    if (allDone) { if (!lockRef.current) review(reviewPair(reviewCards, board.top.length + i, canSpeak())); return; } // 回味時刻：複習這一對
    if (lockRef.current) return;
    if (matched.includes(c.key)) { speakCards([c]); return; } // 已配對的牌：重聽
    if (!awaitingAnswer(openN, matched.length)) return;
    const cur = board.top[openN - 1];
    if (c.key === cur.key) { doMatch(cur, openN); return; }
    // 點錯：扣一顆心、扣 1000 分，繼續點到對為止。正在搖的那一張連點不算再錯一次（手滑連點）。
    if (wrongAt === i) return;
    playMissSound();
    speakCards([c]);
    rememberRetry(cur.key); // 這個詞沒配出來 → 下一局先出現
    setMisses((m) => m + 1);
    setDeduct((d) => d + 1);
    setWrongAt(i);
    if (wrongRef.current !== null) clearTimeout(wrongRef.current);
    wrongRef.current = setTimeout(() => { wrongRef.current = null; setWrongAt(-1); }, WRONG_SHAKE_MS);
  };

  // 提示：直接把這一張配好，時間 +10 秒（＝−1000 分）。
  const hintReady = phase === 'play' && !allDone && awaitingAnswer(openN, matched.length);
  const takeHint = () => {
    if (!hintReady || lockRef.current || startedAtRef.current === null) return;
    startedAtRef.current -= HINT_PENALTY_MS;
    setElapsed(nowMs() - startedAtRef.current);
    setHints((h) => h + 1);
    setDeduct((d) => d + 1);
    const cur = board.top[openN - 1];
    rememberRetry(cur.key); // 靠提示配的 → 下一局先出現
    doMatch(cur, openN);
  };

  // 結算：分數、本機最高分（依方向＋程度）、程度（全對升一級）。
  const finish = () => {
    if (phase !== 'play' || !allDone) return;
    const r = seqScore({ ms: elapsed, misses, hints, start: startScoreFor(game.tier) });
    setFinalScore(r);
    const prev = loadBestFor(game.dir, game.tier);
    if (r.total > 0 && (!prev || r.total > (prev.score || 0))) {
      const rec = { ms: elapsed, mistakes: misses, score: r.total };
      saveBestFor(game.dir, game.tier, rec);
      setBest(rec);
      setNewRecord(true);
    }
    const next = nextTier(game.tier, misses === 0 && hints === 0);
    saveLevelFor(game.dir, next);
    setAfter(next);
    setPhase('done');
  };

  // 破紀錄（新高）：結算畫面放煙火——兩側連發 2 秒＋煙火音效。
  useEffect(() => {
    if (phase !== 'done' || !newRecord) return undefined;
    return fireworks(wcConfetti, playFireworkSound);
  }, [phase, newRecord]);

  const live = seqScore({ ms: elapsed, misses, hints, start: startScoreFor(game.tier) });
  const hearts = heartsLeft(misses);
  const waiting = phase === 'play' && !allDone && awaitingAnswer(openN, matched.length);
  const colorOf = (key) => matched.indexOf(key);
  const leave = () => { stopSpeaking(); onExit(); };
  const tierName = (tier) => (tier === 2 ? t('困難', 'Hard') : tier === 1 ? t('中等', 'Medium') : t('簡易', 'Easy'));
  const dirName = game.dir === 'zh>en' ? t('看中文・點英文', 'Read Chinese · tap English') : t('聽英文・點中文', 'Hear English · tap Chinese');
  const previewNote = prompt === 'zh'
    ? t('先看看下面的英文。按「開始」後，上面的中文牌會一張一張翻開，點出它的英文！', 'Look over the English cards first. After you tap Start, the Chinese cards open one at a time — tap the matching English card!')
    : t('先看看下面的中文。按「開始」後，上面的英文牌會一張一張翻開，點出它的中文！', 'Look over the Chinese cards first. After you tap Start, the English cards open one at a time — tap the matching Chinese card!');
  const faceDownLabel = `${t('蓋著的牌', 'A face-down card')} · ${cardLangTag(prompt)}`;
  // 程度訊息：這一局結束後（after 有值）才有；玩到一半是空字串。
  const levelMsg = !after ? ''
    : after.change === 'up'
      ? t('全對！程度提升到「{lv}」', 'Perfect! Level up: {lv}').replace('{lv}', tierName(after.tier))
      : after.change === 'top'
        ? t('全對！已經是最高難度', 'Perfect! Already at the top level')
        : t('還沒全對，繼續在「{lv}」練習', 'Not perfect yet — keep practising at {lv}').replace('{lv}', tierName(after.tier));
  const sourceName = uiLang === 'en' ? COMMON_WORDS_SOURCE.nameEn : uiLang === 'cuvs' ? COMMON_WORDS_SOURCE.nameCn : COMMON_WORDS_SOURCE.name;
  const sourceLine = t('字表：{name} · 來源 {by} · {license}', 'Word list: {name} · {by} · {license}')
    .replace('{name}', sourceName)
    .replace('{license}', COMMON_WORDS_SOURCE.license);

  const dirPicker = (
    <div className="wc-dir" data-testid="wc-dir">
      <button type="button" className={game.dir === 'zh>en' ? 'on' : ''} data-testid="wc-dir-zh-en"
        onClick={(e) => { e.stopPropagation(); changeDir('zh>en'); }}>
        {t('看中文・點英文', 'Read Chinese · tap English')}
      </button>
      <button type="button" className={game.dir === 'en>zh' ? 'on' : ''} data-testid="wc-dir-en-zh"
        onClick={(e) => { e.stopPropagation(); changeDir('en>zh'); }}>
        {t('聽英文・點中文', 'Hear English · tap Chinese')}
      </button>
    </div>
  );

  return (
    <div className="wc-overlay" data-testid="wc-game" onClick={() => { if (allDone && phase === 'play') finish(); }}>
      <div className="wc-header">
        <button type="button" className="wc-icon-btn" data-testid="wc-exit" aria-label={t('離開遊戲', 'Leave game')} onClick={(e) => { e.stopPropagation(); leave(); }}>
          <X size={20} />
        </button>
        <div className="wc-title">
          {/* 標題不加注音／拼音：「常用字 1000」加注音會折成兩行，標題列變高、牌桌就被擠到下面。 */}
          <b>{t('常用字 1000', 'Top 1000 Words')}</b>
          <small>{dirName}</small>
        </div>
        {/* 程度（簡易綠／中等黃／困難紅）：玩家隨時看得到現在在哪一級——結算後顯示升上去的那一級 */}
        <span className={`wc-tier t${after?.tier ?? game.tier}`} data-testid="wc-tier">{tierName(after?.tier ?? game.tier)}</span>
        {/* 三顆心：點錯一次少一顆，扣完變暗、照樣玩到底。 */}
        <div className="wc-hearts" data-testid="wc-hearts" aria-label={t('{n} 顆心', '{n} hearts').replace('{n}', hearts)}>
          {Array.from({ length: HEARTS }, (_, i) => (
            <Heart key={i} size={22} className={i < hearts ? 'wc-heart on' : 'wc-heart off'} fill={i < hearts ? 'currentColor' : 'none'} aria-hidden="true" />
          ))}
        </div>
        <button
          type="button"
          className="wc-icon-btn"
          data-testid="wc-say-toggle"
          aria-label={sayOn ? t('關掉朗讀', 'Mute reading') : t('打開朗讀', 'Unmute reading')}
          title={sayOn ? t('關掉朗讀', 'Mute reading') : t('打開朗讀', 'Unmute reading')}
          onClick={(e) => { e.stopPropagation(); stopSpeaking(); setSayOn((v) => !v); }}
        >
          {sayOn ? '🔊' : '🔇'}
        </button>
      </div>

      {phase !== 'done' && (
        // 分數列：時間、即時分數（每秒 −100、點錯 −1000）、點錯幾次。
        <div className="wc-hud">
          <span className="wc-time" data-testid="wc-timer"><b>{formatClock(elapsed)}</b></span>
          <span className="wc-scoreval wc-score" data-testid="wc-score"><b>{String(live.total).padStart(6, '0')}</b></span>
          <span className="wc-missnote">{t('點錯 {n} 次', 'Misses: {n}').replace('{n}', misses)}</span>
          {deduct > 0 && <span key={deduct} className="wc-penalty" aria-hidden="true">−{MISS_COST}</span>}
        </div>
      )}

      {phase === 'preview' && dirPicker}

      {(phase === 'preview' || phase === 'play') && (
        <div className="wc-board" data-testid="wc-board">
          <div className="wc-grid c3 wc-half">
            {board.top.map((c, i) => (
              <Card
                key={c.key}
                c={c}
                lang={lang}
                up={i < openN}
                matched={matched.includes(c.key)}
                colorIdx={colorOf(c.key)}
                open={waiting && i === openN - 1}
                testid={`wc-top-${i}`}
                annotation={annotation}
                faceDownLabel={faceDownLabel}
                press={tap?.id === reviewId(c) ? tap.n : 0}
                hop={hop?.id === reviewId(c) ? hop.n : 0}
                onClick={() => {
                  // 翻開的牌：重聽（回味時刻＝複習這一對）；蓋著的：沒反應（不能先聽到答案）。
                  if (i < openN) {
                    if (allDone) review(reviewPair(reviewCards, i, canSpeak()));
                    else speakCards([c]);
                  }
                }}
              />
            ))}
          </div>
          <div className="wc-grid c3 wc-half">
            {board.bottom.map((c, i) => (
              <Card
                key={c.key}
                c={c}
                lang={lang}
                up
                matched={matched.includes(c.key)}
                colorIdx={colorOf(c.key)}
                wrong={wrongAt === i}
                testid={`wc-bottom-${i}`}
                annotation={annotation}
                faceDownLabel={faceDownLabel}
                press={tap?.id === reviewId(c) ? tap.n : 0}
                hop={hop?.id === reviewId(c) ? hop.n : 0}
                onClick={() => tapBottom(i)}
              />
            ))}
          </div>
        </div>
      )}

      {phase === 'preview' && (
        <div className="wc-foot" data-testid="wc-preview">
          <p className="wc-note wc-note-main">
            <Annotated text={previewNote} mode={annotation} />
          </p>
          <p className="wc-note wc-rule">
            {t('{n} 組 · 起始 {s} 分：每秒 −{a}、點錯 −{b}', '{n} pairs · start with {s}: −{a} per second, −{b} per wrong tap').replace('{n}', pairs).replace('{s}', START_SCORE).replace('{a}', SCORE_PER_SEC).replace('{b}', MISS_COST)}
            {best?.score ? <> · {t('最高分', 'Best')} 🏆 {best.score}</> : null}
          </p>
          {/* 字表出處（CC BY 4.0 要姓名標示） */}
          <p className="wc-source" data-testid="wc-source">
            {sourceLine.split('{by}').map((part, i, arr) => (
              <React.Fragment key={i}>
                {part}
                {i < arr.length - 1 && <a href={COMMON_WORDS_SOURCE.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{COMMON_WORDS_SOURCE.by}</a>}
              </React.Fragment>
            ))}
          </p>
          <button type="button" className="wc-btn big wc-start" data-testid="wc-start" onClick={(e) => { e.stopPropagation(); start(); }}>
            <Play size={18} /> {t('開始', 'Start')}
          </button>
        </div>
      )}

      {phase === 'play' && !allDone && (
        <div className="wc-foot">
          <button
            type="button"
            className={`wc-hint-btn wc-hint${hintReady ? ' on' : ''}`}
            data-testid="wc-hint"
            disabled={!hintReady}
            title={hintReady ? t('提示：幫我配對這一張（−1000 分）', 'Hint: match this card for me (−1000 points)') : undefined}
            onClick={(e) => { e.stopPropagation(); takeHint(); }}
          >
            <Lightbulb size={16} aria-hidden="true" /> {t('提示', 'Hint')} <small>−{MISS_COST}</small>
          </button>
        </div>
      )}

      {phase === 'play' && allDone && (
        <button type="button" className="wc-tap-hint" data-testid="wc-tap-hint" onClick={(e) => { e.stopPropagation(); finish(); }}>
          {t('配對完成！點卡片聽這一對，點其他地方看結果', 'All matched! Tap a card to hear the pair, or anywhere else for your result')}
        </button>
      )}

      {phase === 'done' && (
        <div className="wc-card-panel" data-testid="wc-done">
          <div className="wc-party" aria-hidden>🎉</div>
          <h3><Annotated text={t('全部配對完成！', 'All matched!')} mode={annotation} /></h3>
          {finalScore && (
            <>
              <div className="wc-finalscore" data-testid="wc-final-score">{String(finalScore.total).padStart(6, '0')}</div>
              {/* 收據式結算：起始 5000 − 時間 − 點錯（− 提示）＝ 總分 */}
              <div className="wc-receipt" data-testid="wc-receipt">
                <div className="wc-r-row">
                  <span>{t('起始分數', 'Starting score')}</span>
                  <b>{finalScore.start}</b>
                </div>
                <div className="wc-r-row">
                  <span>− {t('時間', 'Time')}</span>
                  <b>−{finalScore.timeCost}</b>
                  <small>{t('{t} · 每秒 −{a}', '{t} · −{a} per second').replace('{t}', formatClock(finalScore.playMs)).replace('{a}', SCORE_PER_SEC)}</small>
                </div>
                <div className="wc-r-row">
                  <span>− {t('點錯', 'Misses')}</span>
                  <b>{finalScore.missCost > 0 ? `−${finalScore.missCost}` : 0}</b>
                  <small>{t('{n} 次 · 每次 −{a}', '{n} · −{a} each').replace('{n}', misses).replace('{a}', MISS_COST)}</small>
                </div>
                {hints > 0 && (
                  <div className="wc-r-row">
                    <span>− {t('提示', 'Hint')}</span>
                    <b>−{finalScore.hintCost}</b>
                    <small>{t('{n} 次 · 每次 +{s} 秒', '{n} · +{s} s each').replace('{n}', hints).replace('{s}', HINT_PENALTY_MS / 1000)}</small>
                  </div>
                )}
                {finalScore.floored && <div className="wc-r-row"><small>{t('分數最低 0 分', 'Score stops at 0')}</small></div>}
              </div>
            </>
          )}
          {newRecord && <div className="wc-record" data-testid="wc-newrecord"><Trophy size={14} /> {t('新紀錄！', 'New record!')}</div>}
          {/* 程度：全對升一級（或已經在最高級）；有錯留在原級 */}
          <p className="wc-level-msg" data-testid="wc-level-msg">{levelMsg}</p>
          <p className="wc-score">
            {t('完成時間', 'Time')} <b data-testid="wc-final-time">{formatClock(elapsed)}</b>
            {hints > 0 && <small> {t('（含提示 +{n} 秒）', '(incl. hints +{n}s)').replace('{n}', hints * (HINT_PENALTY_MS / 1000))}</small>}
            <span className="wc-dot">·</span>
            {t('點錯次數', 'Misses')} <b data-testid="wc-final-miss">{misses}</b>
            <span className="wc-dot">·</span>
            <span>{t('剩 {n} 顆心', '{n} hearts left').replace('{n}', hearts)}</span>
          </p>
          {!newRecord && best?.score ? <p className="wc-best">{t('最高分', 'Best')} 🏆 {best.score}</p> : null}
          {dirPicker}
          <div className="wc-actions">
            <button type="button" className="wc-btn" data-testid="wc-again" onClick={() => deal()}><RotateCcw size={16} /> {t('再玩一次', 'Play Again')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
