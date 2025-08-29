// 配置與資料：在 config.js 與 items.js 中提供
// window.PRICE_GAME_CONFIG 與 window.PRICE_GAME_ITEMS

// 成就定義（仍保留，但移除與難度相關的條件）
const ACHIEVEMENTS = [
  { name: '新手上路', description: '完成第一場遊戲', icon: '🎉' },
  { name: '神射手', description: '猜中5個精確價格', icon: '🎯' },
  { name: '連勝王', description: '連續答對5題', icon: '🔥' },
  { name: '價格大師', description: '準確率達80%以上', icon: '👑' },
  { name: '速度惡魔', description: '5秒內答題（3題）', icon: '⚡' },
  { name: '完美主義者', description: '本輪全部題目皆正確', icon: '💎' }
];

function getConfig() {
  const base = window.PRICE_GAME_CONFIG || {};
  // 可用 localStorage 覆蓋（選用）
  try {
    const saved = JSON.parse(localStorage.getItem('PRICE_GAME_CONFIG_OVERRIDE') || 'null');
    return saved ? { ...base, ...saved } : base;
  } catch {
    return base;
  }
}

class GameState {
  constructor() {
    const cfg = getConfig();
    this.items = Array.isArray(window.PRICE_GAME_ITEMS) ? window.PRICE_GAME_ITEMS : [];
    this.currentItems = [];
    this.currentQuestionIndex = 0;
    this.score = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.correctAnswers = 0;
    this.totalQuestions = cfg.totalQuestions ?? 10;
    this.timeLimit = cfg.timeLimitSeconds ?? 30;
    this.timeLeft = this.timeLimit;
    this.timer = null;
    this.gameStartTime = null;
    this.questionStartTime = null;
    this.earnedAchievements = [];
    this.gameHistory = [];
    this.hintShown = false;
    this.exactGuesses = 0; // 價格幾乎完全一致
    this.fastAnswers = 0;  // 5秒內作答
  }

  get tolerance() {
    const cfg = getConfig();
    const p = cfg.tolerancePercent ?? 3; // 預設 3%
    return Math.max(0, p) / 100;
  }

  reset() {
    const cfg = getConfig();
    this.currentQuestionIndex = 0;
    this.score = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.correctAnswers = 0;
    this.gameStartTime = Date.now();
    this.earnedAchievements = [];
    this.gameHistory = [];
    this.exactGuesses = 0;
    this.fastAnswers = 0;
    this.totalQuestions = cfg.totalQuestions ?? this.totalQuestions;
    this.timeLimit = cfg.timeLimitSeconds ?? this.timeLimit;
  }

  shuffleItems() {
    const items = [...this.items];
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    this.currentItems = items.slice(0, this.totalQuestions);
  }

  getCurrentItem() {
    return this.currentItems[this.currentQuestionIndex];
  }

  isWithinTolerance(guess, actualPrice) {
    if (actualPrice === 0) return guess === 0;
    const percentageError = Math.abs(guess - actualPrice) / actualPrice;
    return percentageError <= this.tolerance;
  }

  calculateScore(guess, actualPrice, timeBonus = 0) {
    const difference = Math.abs(guess - actualPrice);
    const percentageError = actualPrice ? difference / actualPrice : 0;

    let baseScore = 0;
    // 以容差為「正確」判定，分數仍按誤差分級
    if (percentageError <= this.tolerance) {
      baseScore = 100;
      if (difference < 0.01) this.exactGuesses++;
    } else if (percentageError <= 0.1) {
      baseScore = 80;
    } else if (percentageError <= 0.2) {
      baseScore = 60;
    } else if (percentageError <= 0.3) {
      baseScore = 40;
    } else if (percentageError <= 0.5) {
      baseScore = 20;
    }

    const streakBonus = this.streak * 5; // 連勝加成
    const finalScore = Math.round(baseScore + streakBonus + timeBonus);
    return Math.max(0, finalScore);
  }

  addToHistory(item, guess, score, timeSpent) {
    this.gameHistory.push({
      item,
      guess,
      actualPrice: item.price,
      score,
      timeSpent,
      hintUsed: this.hintShown
    });
  }

  checkAchievements() {
    const newAchievements = [];

    if (this.gameHistory.length === this.totalQuestions && !this.earnedAchievements.includes('新手上路')) {
      newAchievements.push('新手上路');
    }

    if (this.exactGuesses >= 5 && !this.earnedAchievements.includes('神射手')) {
      newAchievements.push('神射手');
    }

    if (this.maxStreak >= 5 && !this.earnedAchievements.includes('連勝王')) {
      newAchievements.push('連勝王');
    }

    const accuracy = this.correctAnswers / this.totalQuestions;
    if (accuracy >= 0.8 && !this.earnedAchievements.includes('價格大師')) {
      newAchievements.push('價格大師');
    }

    if (this.fastAnswers >= 3 && !this.earnedAchievements.includes('速度惡魔')) {
      newAchievements.push('速度惡魔');
    }

    if (this.correctAnswers === this.totalQuestions && !this.earnedAchievements.includes('完美主義者')) {
      newAchievements.push('完美主義者');
    }

    this.earnedAchievements.push(...newAchievements);
    return newAchievements;
  }
}

class PriceGuessingGame {
  constructor() {
    this.gameState = new GameState();
    this.bindMethods();
    this.initializeGame();
  }

  bindMethods() {
    this.startGame = this.startGame.bind(this);
    this.submitGuess = this.submitGuess.bind(this);
    this.showHint = this.showHint.bind(this);
    this.nextQuestion = this.nextQuestion.bind(this);
    this.playAgain = this.playAgain.bind(this);
    this.backToHome = this.backToHome.bind(this);
    this.showLeaderboard = this.showLeaderboard.bind(this);
    this.hideLeaderboard = this.hideLeaderboard.bind(this);
  }

  initializeGame() {
    this.loadLeaderboard();
    this.setupEventListeners();
    console.log('遊戲初始化完成');
  }

  setupEventListeners() {
    // 開始遊戲按鈕
    const startBtn = document.getElementById('startGame');
    if (startBtn) {
      // 先移除舊監聽（用 clone 技巧避免重複綁定）
      const newBtn = startBtn.cloneNode(true);
      startBtn.parentNode.replaceChild(newBtn, startBtn);
      newBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.startGame();
      });
    }

    // 遊戲控制按鈕
    this.setupGameControls();

    // 結束畫面按鈕
    this.setupEndScreenControls();

    // 排行榜控制
    this.setupLeaderboardControls();
  }

  setupGameControls() {
    const submitBtn = document.getElementById('submitGuess');
    const hintBtn = document.getElementById('showHint');
    const nextBtn = document.getElementById('nextQuestion');
    const priceInput = document.getElementById('priceGuess');

    if (submitBtn) submitBtn.addEventListener('click', this.submitGuess);
    if (hintBtn) hintBtn.addEventListener('click', this.showHint);
    if (nextBtn) nextBtn.addEventListener('click', this.nextQuestion);

    if (priceInput) {
      priceInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') this.submitGuess();
      });
    }
  }

  setupEndScreenControls() {
    const playAgainBtn = document.getElementById('playAgain');
    const backToHomeBtn = document.getElementById('backToHome');
    const viewLeaderboardBtn = document.getElementById('viewLeaderboard');

    if (playAgainBtn) playAgainBtn.addEventListener('click', this.playAgain);
    if (backToHomeBtn) backToHomeBtn.addEventListener('click', this.backToHome);
    if (viewLeaderboardBtn) viewLeaderboardBtn.addEventListener('click', this.showLeaderboard);
  }

  setupLeaderboardControls() {
    const closeBtn = document.getElementById('closeLeaderboard');
    const backdrop = document.getElementById('modalBackdrop');

    if (closeBtn) closeBtn.addEventListener('click', this.hideLeaderboard);
    if (backdrop) backdrop.addEventListener('click', this.hideLeaderboard);
  }

  startGame() {
    // 清除任何現有的計時器
    if (this.gameState.timer) {
      clearInterval(this.gameState.timer);
      this.gameState.timer = null;
    }

    this.gameState.reset();
    this.gameState.shuffleItems();

    this.showScreen('game');
    this.showCurrentItem();
    this.startTimer();
  }

  showScreen(screenName) {
    const screens = ['welcomeScreen', 'gameScreen', 'endScreen'];
    screens.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.remove('active');
    });

    const target = document.getElementById(screenName + 'Screen');
    if (target) target.classList.add('active');
  }

  removeFeedbackBackdrop() {
    const existing = document.getElementById('feedbackBackdrop');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
  }

  showCurrentItem() {
    const item = this.gameState.getCurrentItem();
    if (!item) return;

    // 清理前一次的反饋與背板
    this.removeFeedbackBackdrop();
    const feedback = document.getElementById('feedback');
    if (feedback) {
      feedback.classList.add('hidden');
      feedback.classList.remove('feedback--modal');
    }

    const itemImage = document.getElementById('itemImage');
    const itemName = document.getElementById('itemName');
    const itemCategory = document.getElementById('itemCategory');
    const itemHint = document.getElementById('itemHint');
    const imageCredit = document.getElementById('imageCredit');
    const priceInput = document.getElementById('priceGuess');
    const hintBtn = document.getElementById('showHint');
    const submitBtn = document.getElementById('submitGuess');

    if (itemImage) {
      itemImage.src = item.image;
      itemImage.alt = item.name;
      itemImage.onerror = () => {
        itemImage.src = 'https://placehold.co/160x160?text=No+Image';
        if (imageCredit) imageCredit.style.display = 'none';
      };
    }

    // 設定圖片來源：優先使用 item.sourceLabel/sourceUrl，否則由 image URL 推出網域
    if (imageCredit) {
      const label = item.sourceLabel;
      const url = item.sourceUrl || item.image;
      try {
        const u = new URL(url, window.location.origin);
        const host = u.host || '';
        const text = label ? `${label}` : host ? host : '';
        if (text) {
          imageCredit.innerHTML = `圖片來源：${url ? `<a href="${u.href}" target="_blank" rel="noopener noreferrer">${text}</a>` : text}`;
          imageCredit.style.display = 'block';
        } else {
          imageCredit.textContent = '';
          imageCredit.style.display = 'none';
        }
      } catch {
        imageCredit.textContent = label ? `圖片來源：${label}` : '';
        imageCredit.style.display = label ? 'block' : 'none';
      }
    }

    if (itemName) itemName.textContent = item.name;
    if (itemCategory) itemCategory.textContent = item.category;
    if (itemHint) {
      itemHint.textContent = '點擊提示按鈕查看線索';
      itemHint.style.display = 'none';
    }

    if (priceInput) {
      priceInput.value = '';
      priceInput.focus();
    }

    if (hintBtn) hintBtn.disabled = false;
    if (submitBtn) submitBtn.disabled = false;

    this.gameState.hintShown = false;
    this.gameState.questionStartTime = Date.now();

    this.updateUI();
  }

  showHint() {
    const item = this.gameState.getCurrentItem();
    const itemHint = document.getElementById('itemHint');
    const hintBtn = document.getElementById('showHint');

    const cfg = getConfig();
    const rangePercent = Number(cfg.hintRangePercent ?? 15); // 預設 ±15%
    const price = Number(item.price) || 0;
    const lower = Math.max(0, price * (1 - rangePercent / 100));
    const upper = price * (1 + rangePercent / 100);

    const formatCurrency = (v) => `$${v.toFixed(2)}`;

    if (itemHint) {
      itemHint.textContent = `價格提示：${formatCurrency(lower)} ~ ${formatCurrency(upper)}`;
      itemHint.style.display = 'block';
    }
    if (hintBtn) hintBtn.disabled = true;

    this.gameState.hintShown = true;
  }

  startTimer() {
    this.gameState.timeLeft = this.gameState.timeLimit;
    this.updateTimer();

    this.gameState.timer = setInterval(() => {
      this.gameState.timeLeft--;
      this.updateTimer();
      if (this.gameState.timeLeft <= 0) this.timeUp();
    }, 1000);
  }

  updateTimer() {
    const timeLeftElement = document.getElementById('timeLeft');
    const timerFillElement = document.getElementById('timerFill');

    if (timeLeftElement) timeLeftElement.textContent = this.gameState.timeLeft;

    const percentage = (this.gameState.timeLeft / this.gameState.timeLimit) * 100;
    if (timerFillElement) {
      timerFillElement.style.width = percentage + '%';
      if (percentage <= 20) timerFillElement.style.background = 'var(--color-error)';
      else if (percentage <= 50) timerFillElement.style.background = 'var(--color-warning)';
      else timerFillElement.style.background = 'linear-gradient(90deg, var(--color-success), var(--color-warning), var(--color-error))';
    }
  }

  timeUp() {
    clearInterval(this.gameState.timer);
    const submitBtn = document.getElementById('submitGuess');
    const hintBtn = document.getElementById('showHint');
    const priceInput = document.getElementById('priceGuess');

    if (submitBtn) submitBtn.disabled = true;
    if (hintBtn) hintBtn.disabled = true;

    const guess = parseFloat(priceInput?.value) || 0;
    this.processGuess(guess, true);
  }

  submitGuess() {
    const priceInput = document.getElementById('priceGuess');
    const guess = parseFloat(priceInput?.value);
    if (isNaN(guess) || guess < 0) {
      alert('請輸入有效的價格！');
      return;
    }

    clearInterval(this.gameState.timer);
    const submitBtn = document.getElementById('submitGuess');
    const hintBtn = document.getElementById('showHint');
    if (submitBtn) submitBtn.disabled = true;
    if (hintBtn) hintBtn.disabled = true;

    this.processGuess(guess);
  }

  processGuess(guess, timeUp = false) {
    const item = this.gameState.getCurrentItem();
    const actualPrice = item.price;
    const timeSpent = (Date.now() - this.gameState.questionStartTime) / 1000;

    let timeBonus = 0;
    if (!timeUp && timeSpent <= 5) {
      timeBonus = 10;
      this.gameState.fastAnswers++;
    } else if (!timeUp && timeSpent <= 10) {
      timeBonus = 5;
    }

    const score = this.gameState.calculateScore(guess, actualPrice, timeBonus);
    const isCorrect = this.gameState.isWithinTolerance(guess, actualPrice);

    this.gameState.score += score;

    if (isCorrect) {
      this.gameState.correctAnswers++;
      this.gameState.streak++;
      this.gameState.maxStreak = Math.max(this.gameState.maxStreak, this.gameState.streak);
    } else {
      this.gameState.streak = 0;
    }

    this.gameState.addToHistory(item, guess, score, timeSpent);
    this.showFeedback(guess, actualPrice, score, isCorrect, timeUp);
  }

  showFeedback(guess, actualPrice, score, isCorrect, timeUp) {
    const feedback = document.getElementById('feedback');
    const feedbackIcon = document.getElementById('feedbackIcon');
    const feedbackTitle = document.getElementById('feedbackTitle');
    const feedbackMessage = document.getElementById('feedbackMessage');
    const userGuess = document.getElementById('userGuess');
    const actualPriceElement = document.getElementById('actualPrice');

    if (userGuess) userGuess.textContent = `$${guess.toFixed(2)}`;
    if (actualPriceElement) actualPriceElement.textContent = `$${actualPrice.toFixed(2)}`;

    if (timeUp) {
      if (feedbackIcon) feedbackIcon.textContent = '⏰';
      if (feedbackTitle) { feedbackTitle.textContent = '時間到！'; feedbackTitle.className = 'feedback-title incorrect'; }
      if (feedbackMessage) feedbackMessage.textContent = '很可惜，時間用完了！';
    } else if (isCorrect) {
      if (feedbackIcon) feedbackIcon.textContent = '✅';
      if (feedbackTitle) { feedbackTitle.textContent = '正確！'; feedbackTitle.className = 'feedback-title correct'; }
      if (feedbackMessage) feedbackMessage.textContent = '恭喜！在容差範圍內。';
    } else {
      if (feedbackIcon) feedbackIcon.textContent = '❌';
      if (feedbackTitle) { feedbackTitle.textContent = '再試試看'; feedbackTitle.className = 'feedback-title incorrect'; }
      if (feedbackMessage) feedbackMessage.textContent = guess > actualPrice ? '太高了！' : '太低了！';
    }

    // 建立背板並置中顯示
    if (!document.getElementById('feedbackBackdrop')) {
      const backdrop = document.createElement('div');
      backdrop.id = 'feedbackBackdrop';
      backdrop.className = 'feedback-backdrop';
      document.body.appendChild(backdrop);
    }
    if (feedback) {
      feedback.classList.add('feedback--modal');
      feedback.classList.remove('hidden');
    }
    this.updateUI();
  }

  nextQuestion() {
    this.gameState.currentQuestionIndex++;
    if (this.gameState.currentQuestionIndex >= this.gameState.totalQuestions) {
      this.endGame();
    } else {
      this.showCurrentItem();
      this.startTimer();
    }
  }

  endGame() {
    // 移除背板與彈窗樣式
    this.removeFeedbackBackdrop();
    const feedback = document.getElementById('feedback');
    if (feedback) feedback.classList.remove('feedback--modal');

    const newAchievements = this.gameState.checkAchievements();
    this.saveScore();
    this.showEndScreen();

    if (newAchievements.length > 0) {
      setTimeout(() => {
        newAchievements.forEach(a => this.showAchievementNotification(a));
      }, 500);
    }
  }

  showEndScreen() {
    const finalScore = document.getElementById('finalScore');
    const scoreRating = document.getElementById('scoreRating');
    const correctAnswers = document.getElementById('correctAnswers');
    const bestStreak = document.getElementById('bestStreak');
    const avgAccuracy = document.getElementById('avgAccuracy');

    if (finalScore) finalScore.textContent = this.gameState.score;

    const accuracy = this.gameState.correctAnswers / this.gameState.totalQuestions;
    let rating = '';
    if (accuracy >= 0.9) rating = '完美大師！🌟';
    else if (accuracy >= 0.8) rating = '價格專家！👑';
    else if (accuracy >= 0.7) rating = '不錯表現！👍';
    else if (accuracy >= 0.5) rating = '繼續加油！💪';
    else rating = '多多練習！📚';

    if (scoreRating) scoreRating.textContent = rating;
    if (correctAnswers) correctAnswers.textContent = this.gameState.correctAnswers;
    if (bestStreak) bestStreak.textContent = this.gameState.maxStreak;
    if (avgAccuracy) avgAccuracy.textContent = `${Math.round(accuracy * 100)}%`;

    this.displayAchievements();
    this.showScreen('end');
  }

  displayAchievements() {
    const list = document.getElementById('achievementsList');
    if (!list) return;
    list.innerHTML = '';

    ACHIEVEMENTS.forEach(achievement => {
      const div = document.createElement('div');
      div.className = 'achievement-item';
      if (this.gameState.earnedAchievements.includes(achievement.name)) div.classList.add('earned');
      div.innerHTML = `
        <div class="achievement-icon">${achievement.icon}</div>
        <div class="achievement-name">${achievement.name}</div>
        <div class="achievement-desc">${achievement.description}</div>
      `;
      list.appendChild(div);
    });
  }

  showAchievementNotification(name) {
    const achievement = ACHIEVEMENTS.find(a => a.name === name);
    if (!achievement) return;

    const notification = document.createElement('div');
    notification.style.cssText = `
      position: fixed; top: 20px; right: 20px; background: var(--color-success);
      color: white; padding: 16px 20px; border-radius: var(--radius-lg);
      box-shadow: var(--shadow-lg); z-index: 2000;
      animation: slideIn 0.3s ease-out, slideOut 0.3s ease-out 2.7s; max-width: 300px;
    `;
    notification.innerHTML = `
      <div style="display: flex; align-items: center; gap: 12px;">
        <span style="font-size: 24px;">${achievement.icon}</span>
        <div>
          <div style="font-weight: 600;">成就解鎖！</div>
          <div style="font-size: 14px; opacity: 0.9;">${achievement.name}</div>
        </div>
      </div>
    `;
    document.body.appendChild(notification);
    setTimeout(() => notification.remove(), 3000);
  }

  updateUI() {
    const scoreElement = document.getElementById('score');
    const streakElement = document.getElementById('streak');
    const currentQuestionElement = document.getElementById('currentQuestion');

    if (scoreElement) scoreElement.textContent = this.gameState.score;
    if (streakElement) streakElement.textContent = this.gameState.streak;
    if (currentQuestionElement) currentQuestionElement.textContent = this.gameState.currentQuestionIndex + 1;
  }

  playAgain() {
    this.startGame();
  }

  backToHome() {
    this.showScreen('welcome');
  }

  // 單一排行榜（不分難度）
  saveScore() {
    try {
      const leaderboard = this.getLeaderboard();
      const entry = {
        score: this.gameState.score,
        accuracy: Math.round((this.gameState.correctAnswers / this.gameState.totalQuestions) * 100),
        date: new Date().toISOString(),
        streak: this.gameState.maxStreak
      };
      leaderboard.push(entry);
      leaderboard.sort((a, b) => b.score - a.score);
      const top = leaderboard.slice(0, 10);
      localStorage.setItem('priceGameLeaderboardV2', JSON.stringify(top));
    } catch (error) {
      console.error('保存分數時發生錯誤:', error);
    }
  }

  getLeaderboard() {
    try {
      return JSON.parse(localStorage.getItem('priceGameLeaderboardV2')) || [];
    } catch {
      return [];
    }
  }

  loadLeaderboard() {
    const data = this.getLeaderboard();
    if (!data || data.length === 0) {
      const sample = [
        { score: 850, accuracy: 90, date: new Date().toISOString(), streak: 6 },
        { score: 720, accuracy: 80, date: new Date().toISOString(), streak: 4 }
      ];
      try { localStorage.setItem('priceGameLeaderboardV2', JSON.stringify(sample)); } catch {}
    }
  }

  showLeaderboard() {
    const modal = document.getElementById('leaderboardModal');
    if (modal) modal.classList.remove('hidden');
    this.renderLeaderboardList();
  }

  hideLeaderboard() {
    const modal = document.getElementById('leaderboardModal');
    if (modal) modal.classList.add('hidden');
  }

  renderLeaderboardList() {
    const scores = this.getLeaderboard();
    const list = document.getElementById('leaderboardList');
    if (!list) return;

    list.innerHTML = '';
    if (!scores.length) {
      list.innerHTML = '<p style="text-align: center; color: var(--color-text-secondary);">暫無記錄</p>';
      return;
    }

    scores.forEach((entry, index) => {
      const div = document.createElement('div');
      div.className = 'leaderboard-item';
      const rank = index + 1;
      let rankDisplay = `#${rank}`;
      if (rank === 1) rankDisplay = '🥇';
      else if (rank === 2) rankDisplay = '🥈';
      else if (rank === 3) rankDisplay = '🥉';

      div.innerHTML = `
        <span class="leaderboard-rank">${rankDisplay}</span>
        <div style="flex: 1;">
          <div>分數: ${entry.score} (準確率: ${entry.accuracy}%)</div>
          <small style="color: var(--color-text-secondary);">最佳連續: ${entry.streak}</small>
        </div>
      `;
      list.appendChild(div);
    });
  }
}

// Bootstrap on DOM ready to ensure event listeners (Start button) are bound
(function bootstrapPriceGame() {
  const init = () => {
    if (!window.__priceGameInstance) {
      window.__priceGameInstance = new PriceGuessingGame();
    }
  };
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();

// Bootstrap on DOM ready
if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', () => {
    if (!window.__priceGameInstance) window.__priceGameInstance = new PriceGuessingGame();
  });
} else {
  if (!window.__priceGameInstance) window.__priceGameInstance = new PriceGuessingGame();
}