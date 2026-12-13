// 常用字遊戲的音效與慶祝特效（與創意華文連連看同一套）：WebAudio 現場合成，不載入音檔；
// 綵紙用 canvas-confetti（由畫面注入）。這裡會碰到 window／AudioContext，所以不放在純函式那邊。

let ac = null;
function ctx() {
  if (typeof window === 'undefined') return null;
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
  }
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  return ac;
}
function tone(freq, at, dur, vol, type = 'sine') {
  const c = ctx();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, c.currentTime + at);
  g.gain.exponentialRampToValueAtTime(vol, c.currentTime + at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + at);
  o.stop(c.currentTime + at + dur + 0.05);
}
// 配對成功：輕快的「叮咚」。
export function playMatchSound() { tone(880, 0, 0.12, 0.18, 'triangle'); tone(1318.5, 0.09, 0.22, 0.16, 'triangle'); }
// 點錯：低低的「噗」，不嚇人。
export function playMissSound() { tone(196, 0, 0.16, 0.12, 'sine'); }
// 全部完成：小號勝利琶音。
export function playWinSound() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.12, 0.3, 0.16, 'triangle'));
}
// 煙火音：鋸齒波 100→800→50Hz 掃頻 0.5 秒（與 App.jsx 過關煙火同一個聲音）。
export function playFireworkSound() {
  const c = ctx();
  if (!c) return;
  const t0 = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(Math.random() * 200 + 100, t0);
  o.frequency.exponentialRampToValueAtTime(800, t0 + 0.2);
  o.frequency.exponentialRampToValueAtTime(50, t0 + 0.5);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(0.1, t0 + 0.1);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + 0.5);
}

// 慶祝特效：全部配完放「歡呼火花」，破紀錄（新高）放煙火。confetti 由畫面注入，這裡是純邏輯；
// 傳進來不是函式就安靜跳過，不影響遊戲。
export const CHEER_COLORS = ['#3b82f6', '#fbbf24', '#f87171', '#34d399'];
// 綵紙畫布的層級：遊戲面板 z-index 1900，綵紙要疊在面板上方。
export const CHEER_Z_INDEX = 2100;

// 歡呼火花：牌桌中央往上一束綵紙。回傳 true＝有放。
export function cheerBurst(confetti, origin = { x: 0.5, y: 0.6 }) {
  if (typeof confetti !== 'function') return false;
  try {
    confetti({ particleCount: 40, spread: 80, startVelocity: 30, ticks: 130, origin, colors: CHEER_COLORS, zIndex: CHEER_Z_INDEX });
    return true;
  } catch { return false; }
}

// 煙火（破紀錄）：左右兩側連發 duration 毫秒、每 10 畫格放一聲煙火音——與 App.jsx 的
// triggerFireworks 同一套參數。排程（預設 requestAnimationFrame）、時鐘都可注入，測試用假的。
// 回傳「提前收掉」的函式（換頁、離開時呼叫）。
export function fireworks(confetti, sound, opts = {}) {
  const {
    duration = 2000,
    now = () => Date.now(),
    schedule = (fn) => requestAnimationFrame(fn),
    cancel = (id) => cancelAnimationFrame(id),
  } = opts;
  if (typeof confetti !== 'function') return () => {};
  const end = now() + duration;
  let tick = 0;
  let id = null;
  let stopped = false;
  const frame = () => {
    if (stopped) return;
    if (tick % 10 === 0 && typeof sound === 'function') sound();
    tick += 1;
    confetti({ particleCount: 5, angle: 60, spread: 55, origin: { x: 0 }, colors: CHEER_COLORS, zIndex: CHEER_Z_INDEX });
    confetti({ particleCount: 5, angle: 120, spread: 55, origin: { x: 1 }, colors: CHEER_COLORS, zIndex: CHEER_Z_INDEX });
    if (now() < end) id = schedule(frame);
    else id = null;
  };
  id = schedule(frame);
  return () => { stopped = true; if (id !== null) cancel(id); };
}
