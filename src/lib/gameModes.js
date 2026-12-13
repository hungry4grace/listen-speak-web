// 遊戲模式的代碼（App.jsx 的挑戰流程與 ChallengeSetupModal 共用）。
// 放在這裡而不是放在元件檔：元件檔只匯出元件，React 的快速重新整理才不會被拆成整頁重載。

// 🃏 常用字 1000 字卡遊戲（src/WordCardsGame.jsx）。一律可選：字表內建，不依賴課文。
export const WORD_CARDS_MODE = 'word_cards';
