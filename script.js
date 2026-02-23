/**
 * FocusFlow - Focus Timer App
 * Modular vanilla JS - no frameworks
 * Uses IIFE to avoid global pollution
 */
(function () {
  'use strict';

  /* ========== Constants ========== */
  const STORAGE_KEY = 'focusflow_sessions';
  const GOAL_KEY = 'focusflow_daily_goal';
  const GOAL_CELEBRATED_KEY = 'focusflow_goal_celebrated';
  const DEFAULT_POMODORO = 25;
  const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * 54; // radius 54 for main timer
  const GOAL_CIRCLE_CIRCUMFERENCE = 2 * Math.PI * 36; // radius 36 for goal ring

  /* ========== DOM Elements ========== */
  const elements = {
    timerDisplay: document.getElementById('timer-display'),
    btnStart: document.getElementById('btn-start'),
    btnPause: document.getElementById('btn-pause'),
    btnReset: document.getElementById('btn-reset'),
    customMinutes: document.getElementById('custom-minutes'),
    btnSet: document.getElementById('btn-set'),
    successMessage: document.getElementById('success-message'),
    progressFill: document.querySelector('.progress-ring__fill'),
    weeklyTotal: document.getElementById('weekly-total'),
    weeklyAverage: document.getElementById('weekly-average'),
    streakCount: document.getElementById('streak-count'),
    streakBadge: document.getElementById('streak-badge'),
    heatmapGrid: document.getElementById('heatmap-grid'),
    goalProgress: document.getElementById('goal-progress'),
    goalCurrent: document.getElementById('goal-current'),
    goalTarget: document.getElementById('goal-target'),
    goalStatus: document.getElementById('goal-status'),
    dailyGoalInput: document.getElementById('daily-goal'),
    goalCelebration: document.getElementById('goal-celebration'),
  };

  /* ========== Storage Logic ========== */
  const storage = {
    loadSessions() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return { sessions: [] };
        const data = JSON.parse(raw);
        return Array.isArray(data.sessions) ? data : { sessions: [] };
      } catch {
        return { sessions: [] };
      }
    },

    saveSessions(data) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (e) {
        console.warn('FocusFlow: Could not save sessions to localStorage', e);
      }
    },

    addSession(dateStr, duration) {
      try {
        const data = this.loadSessions();
        data.sessions.push({ date: dateStr, duration });
        this.saveSessions(data);
      } catch (e) {
        console.warn('FocusFlow: Could not save session to localStorage', e);
      }
    },

    getDailyGoal() {
      try {
        const val = parseInt(localStorage.getItem(GOAL_KEY), 10);
        return isNaN(val) || val < 15 ? 60 : Math.min(480, val);
      } catch {
        return 60;
      }
    },

    setDailyGoal(minutes) {
      try {
        const clamped = Math.max(15, Math.min(480, minutes));
        localStorage.setItem(GOAL_KEY, String(clamped));
        return clamped;
      } catch (e) {
        console.warn('FocusFlow: Could not save goal to localStorage', e);
        return 60;
      }
    },

    hasGoalBeenCelebratedToday() {
      try {
        const saved = localStorage.getItem(GOAL_CELEBRATED_KEY);
        const today = stats.toDateStr(new Date());
        return saved === today;
      } catch {
        return false;
      }
    },

    markGoalCelebratedToday() {
      try {
        localStorage.setItem(GOAL_CELEBRATED_KEY, stats.toDateStr(new Date()));
      } catch (e) {
        console.warn('FocusFlow: Could not save celebration flag', e);
      }
    },
  };

  /* ========== Statistics Calculations ========== */
  const stats = {
    getLast7Days() {
      const days = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        days.push(d);
      }
      return days;
    },

    toDateStr(date) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    },

    getDayName(date) {
      return date.toLocaleDateString('en-US', { weekday: 'short' });
    },

    getDailyTotals(sessions) {
      const map = {};
      sessions.forEach(({ date, duration }) => {
        map[date] = (map[date] || 0) + duration;
      });
      return map;
    },

    getWeeklyData(sessions) {
      const dailyTotals = this.getDailyTotals(sessions);
      const last7 = this.getLast7Days();
      const dayData = last7.map((d) => {
        const dateStr = this.toDateStr(d);
        return {
          date: d,
          dateStr,
          total: dailyTotals[dateStr] || 0,
          dayName: this.getDayName(d),
        };
      });
      const weeklyTotal = dayData.reduce((sum, d) => sum + d.total, 0);
      const daysStudied = dayData.filter((d) => d.total > 0).length;
      const weeklyAverage = daysStudied > 0 ? weeklyTotal / 7 : 0;
      return { dayData, weeklyTotal, weeklyAverage };
    },

    getStreak(sessions) {
      const dailyTotals = this.getDailyTotals(sessions);
      let streak = 0;
      const d = new Date();
      for (let i = 0; i < 365; i++) {
        const str = this.toDateStr(d);
        if ((dailyTotals[str] || 0) > 0) {
          streak++;
          d.setDate(d.getDate() - 1);
        } else {
          break;
        }
      }
      return streak;
    },
  };

  /* ========== Timer Logic ========== */
  const timer = {
    totalSeconds: DEFAULT_POMODORO * 60,
    remainingSeconds: DEFAULT_POMODORO * 60,
    intervalId: null,
    isRunning: false,
    durationConfirmed: false, // Start tuşu sadece Set'e basıldıktan sonra aktif

    start() {
      if (this.isRunning) return;
      if (!this.durationConfirmed || this.remainingSeconds <= 0) return;
      this.isRunning = true;
      this.updateButtonStates();
      this.intervalId = setInterval(() => this.tick(), 1000);
    },

    pause() {
      if (!this.isRunning) return;
      this.isRunning = false;
      this.updateButtonStates();
      clearInterval(this.intervalId);
      this.intervalId = null;
    },

    reset() {
      this.pause();
      this.remainingSeconds = this.totalSeconds;
      this.updateDisplay();
      this.updateProgressRing();
      this.updateButtonStates();
    },

    tick() {
      this.remainingSeconds = Math.max(0, this.remainingSeconds - 1);
      this.updateDisplay();
      this.updateProgressRing();
      if (this.remainingSeconds <= 0) {
        this.onComplete();
      }
    },

    onComplete() {
      this.pause();
      this.durationConfirmed = false;
      this.remainingSeconds = 0;
      this.updateDisplay();
      this.updateProgressRing();
      this.updateButtonStates();
      const dateStr = stats.toDateStr(new Date());
      const duration = Math.floor(this.totalSeconds / 60);
      storage.addSession(dateStr, duration);
      showSuccessMessage();
      refreshAnalytics();
      refreshGoal();
    },

    setTotalMinutes(minutes) {
      const clamped = Math.max(1, Math.min(120, minutes));
      this.totalSeconds = clamped * 60;
      this.remainingSeconds = this.totalSeconds;
      this.durationConfirmed = true;
      this.updateDisplay();
      this.updateProgressRing();
      this.updateButtonStates();
    },

    updateButtonStates() {
      const canStart = this.durationConfirmed && !this.isRunning && this.remainingSeconds > 0;
      if (elements.btnStart) elements.btnStart.disabled = !canStart;
      if (elements.btnPause) elements.btnPause.disabled = !this.isRunning;
    },

    updateDisplay() {
      const mins = Math.floor(this.remainingSeconds / 60);
      const secs = this.remainingSeconds % 60;
      if (elements.timerDisplay) elements.timerDisplay.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    },

    updateProgressRing() {
      const progress = this.totalSeconds > 0 ? 1 - this.remainingSeconds / this.totalSeconds : 0;
      const offset = CIRCLE_CIRCUMFERENCE * (1 - progress);
      if (elements.progressFill) elements.progressFill.style.strokeDashoffset = offset;
    },

    init() {
      this.updateDisplay();
      this.updateProgressRing();
      this.updateButtonStates();
    },
  };

  /* ========== UI Helpers ========== */
  function showSuccessMessage() {
    if (!elements.successMessage) return;
    elements.successMessage.classList.add('visible');
    setTimeout(() => elements.successMessage.classList.remove('visible'), 3000);
  }

  function getHeatmapClass(total, avg) {
    if (total === 0) return 'empty';
    if (avg === 0) return 'above';
    const ratio = total / avg;
    if (ratio >= 1.1) return 'above';
    if (ratio >= 0.8) return 'average';
    return 'below';
  }

  function refreshAnalytics() {
    const data = storage.loadSessions();
    const { dayData, weeklyTotal, weeklyAverage } = stats.getWeeklyData(data.sessions);
    const streak = stats.getStreak(data.sessions);

    if (elements.weeklyTotal) elements.weeklyTotal.textContent = weeklyTotal;
    if (elements.weeklyAverage) elements.weeklyAverage.textContent = Math.round(weeklyAverage);
    if (elements.streakCount) elements.streakCount.textContent = streak;

    if (elements.streakBadge) {
      if (streak >= 7) {
        elements.streakBadge.classList.remove('hidden');
      } else {
        elements.streakBadge.classList.add('hidden');
      }
    }

    if (!elements.heatmapGrid) return;
    elements.heatmapGrid.innerHTML = '';
    dayData.forEach((day) => {
      const cls = getHeatmapClass(day.total, weeklyAverage);
      const cell = document.createElement('div');
      cell.className = `heatmap-cell ${cls}`;
      cell.setAttribute('data-tooltip', day.total > 0 ? `${day.dayName}: ${day.total} min` : `${day.dayName}: No session`);
      cell.innerHTML = `
        <span class="cell-day">${day.dayName}</span>
        <span class="cell-value">${day.total > 0 ? day.total : '—'}</span>
      `;
      elements.heatmapGrid.appendChild(cell);
    });
  }

  function refreshGoal() {
    const goal = storage.getDailyGoal();
    const today = stats.toDateStr(new Date());
    const dailyTotals = stats.getDailyTotals(storage.loadSessions().sessions);
    const todayTotal = dailyTotals[today] || 0;

    if (elements.goalTarget) elements.goalTarget.textContent = goal;
    if (elements.goalCurrent) elements.goalCurrent.textContent = todayTotal;

    const progress = goal > 0 ? Math.min(1, todayTotal / goal) : 0;
    const offset = GOAL_CIRCLE_CIRCUMFERENCE * (1 - progress);
    if (elements.goalProgress) {
      elements.goalProgress.style.strokeDashoffset = offset;
      if (progress >= 1) {
        elements.goalProgress.classList.add('goal-reached');
      } else {
        elements.goalProgress.classList.remove('goal-reached');
      }
    }
    if (elements.goalStatus) {
      elements.goalStatus.textContent = progress >= 1
        ? 'Daily goal reached! Great work!'
        : (goal - todayTotal) > 0 ? `${goal - todayTotal} more minutes to reach your goal` : 'Start a session to reach your daily goal!';
    }

    if (progress >= 1) {
      showGoalCelebration();
    }
  }

  function syncGoalInput() {
    if (elements.dailyGoalInput) elements.dailyGoalInput.value = storage.getDailyGoal();
  }

  /* ========== Daily Goal Celebration ========== */
  function showGoalCelebration() {
    if (!elements.goalCelebration) return;
    if (storage.hasGoalBeenCelebratedToday()) return;

    storage.markGoalCelebratedToday();
    elements.goalCelebration.classList.add('visible');
    elements.goalCelebration.setAttribute('aria-hidden', 'false');

    if (elements.goalProgress) elements.goalProgress.classList.add('goal-celebrate');
    if (elements.streakBadge && !elements.streakBadge.classList.contains('hidden')) {
      elements.streakBadge.classList.add('celebrate-bounce');
    }

    setTimeout(() => {
      elements.goalCelebration.classList.add('fade-out');
      setTimeout(() => {
        elements.goalCelebration.classList.remove('visible', 'fade-out');
        elements.goalCelebration.setAttribute('aria-hidden', 'true');
        if (elements.goalProgress) elements.goalProgress.classList.remove('goal-celebrate');
        if (elements.streakBadge) elements.streakBadge.classList.remove('celebrate-bounce');
      }, 400);
    }, 2000);
  }

  /* ========== Event Handlers ========== */
  function initEvents() {
    elements.btnStart?.addEventListener('click', () => timer.start());
    elements.btnPause?.addEventListener('click', () => timer.pause());
    elements.btnReset?.addEventListener('click', () => timer.reset());

    elements.btnSet?.addEventListener('click', () => {
      const mins = parseInt(elements.customMinutes.value, 10);
      if (!isNaN(mins) && mins >= 1 && mins <= 120) {
        timer.setTotalMinutes(mins);
      }
    });

    /* Sadece Set tuşu süreyi onaylar - input değişince otomatik ayarlanmaz */

    elements.dailyGoalInput?.addEventListener('change', () => {
      const val = parseInt(elements.dailyGoalInput.value, 10);
      if (!isNaN(val)) {
        storage.setDailyGoal(val);
        refreshGoal();
      }
    });
  }

  /* ========== Initialize ========== */
  function init() {
    if (!elements.timerDisplay || !elements.progressFill || !elements.heatmapGrid) {
      console.error('FocusFlow: Required DOM elements not found. Ensure index.html is loaded.');
      return;
    }
    timer.init();
    syncGoalInput();
    refreshAnalytics();
    refreshGoal();
    initEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
