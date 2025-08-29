// 全局配置，可由部署時調整或在瀏覽器 localStorage 覆蓋
// localStorage 覆蓋方式：
// localStorage.setItem('PRICE_GAME_CONFIG_OVERRIDE', JSON.stringify({ tolerancePercent: 2.5 }))
window.PRICE_GAME_CONFIG = {
  // 容差百分比（%），猜測與實際價格的相對誤差在此範圍以內算「正確」
  tolerancePercent: 3, // 預設 ±3%

  // 提示區間百分比（%），顯示為 [price*(1-p), price*(1+p)]
   hintRangePercent: 15, // 預設 ±15%

  // 每題作答時間（秒）
  timeLimitSeconds: 15,

  // 每輪題數
  totalQuestions: 10
};
