import { useCallback, useEffect, useRef, useState } from 'react';
import { REVIEW_HOP_MS, REVIEW_PRESS_MS, REVIEW_SILENT_HOP_DELAY_MS, reviewId } from './wordCards.js';

// 回味時刻「點一張牌、複習一對」（瑞爸 2026-12-13，與經文雨字卡、創意華文連連看同一套）——src/WordCardsGame.jsx 用。
// plan 是 lib/wordCards.js 的 reviewPair(...)：
//   1. 點下去的牌彈一下（wc-press）並開始唸；
//   2. 換配對的那張開口的那一刻，它跳一下（wc-hop）；
//   3. 朗讀關掉（plan.speak 是空的）：配對的牌點下去等一下下就跳，不唸。
// speakCards(cards, onStep)：遊戲本來的依序朗讀；每一張牌開口前先呼叫 onStep(k, card)。
// 又點別張牌就整個重來（先清掉還在跳、還在彈的）；牌桌關掉時計時器一起清掉。
// 回傳 { review, tap, hop }：tap／hop 是 { id, n }（id＝reviewId(牌)），沒有在彈／在跳時是 null。
// n 是「彈」和「跳」各自的次數：畫面用 n 的單雙數把 class 名稱 a／b 交替——同一張牌
// 動畫還沒演完又點一次時，class 名稱有變動，動畫才會從頭再播一次。
export default function usePairReview({ speakCards }) {
  const [tap, setTap] = useState(null);
  const [hop, setHop] = useState(null);
  const tapCountRef = useRef(0);
  const hopCountRef = useRef(0);
  const tokenRef = useRef(0);
  const timersRef = useRef([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => () => { tokenRef.current += 1; clearTimers(); }, [clearTimers]);

  const review = useCallback((plan) => {
    if (!plan) return;
    tokenRef.current += 1;
    const token = tokenRef.current;
    clearTimers();
    setHop(null);
    hopCountRef.current += 1;
    const hopN = hopCountRef.current;
    tapCountRef.current += 1;
    setTap({ id: reviewId(plan.tapped), n: tapCountRef.current });
    // 這一次複習被新的點擊蓋掉以後，排在後面的動作就不做了。
    const later = (ms, fn) => {
      timersRef.current.push(setTimeout(() => { if (tokenRef.current === token) fn(); }, ms));
    };
    const hopNow = () => {
      setHop({ id: reviewId(plan.mate), n: hopN });
      later(REVIEW_HOP_MS, () => setHop(null));
    };
    later(REVIEW_PRESS_MS, () => setTap(null));
    if (plan.speak.length) speakCards(plan.speak, (k) => { if (k === 1 && tokenRef.current === token) hopNow(); });
    else later(REVIEW_SILENT_HOP_DELAY_MS, hopNow);
  }, [clearTimers, speakCards]);

  return { review, tap, hop };
}
