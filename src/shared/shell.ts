import './gameBase.css';
import { getDailyInfo, getTimeUntilNextDaily } from './daily';
import { loadGameStats, type GameMode, type GameStatus } from './storage';
import { initThemeToggle } from './theme';

export interface ShellConfig {
  id: string;
  title: string;
  maxGuesses: number;
  answerSpaceNote: string;
  helpHtml: string;
  wide?: boolean;
  onModeChange: (mode: GameMode) => void;
  onNewPractice: () => void;
  getShareText: () => string;
  getCurrentSummary: () => {
    mode: GameMode;
    status: GameStatus;
    tries: number;
    answerLabel: string;
  };
  renderCustomStats?: (els: {
    statPlayed: HTMLElement;
    statWinPct: HTMLElement;
    statStreak: HTMLElement;
    statMaxStreak: HTMLElement;
    distChart: HTMLElement;
    labels: NodeListOf<HTMLElement>;
    distTitle: HTMLElement;
  }) => void;
}

export interface GameShell {
  contentEl: HTMLElement;
  showToast: (message: string, durationMs?: number) => void;
  updateHeader: (
    mode: GameMode,
    status: GameStatus,
    tries: number,
    answerLabel: string,
    customBannerHtml?: string
  ) => void;
  openStats: () => void;
  isModalOpen: () => boolean;
}

export function mountGameShell(config: ShellConfig): GameShell {
  const root = document.getElementById('app') as HTMLElement;
  const { dayNumber } = getDailyInfo();

  root.innerHTML = `
    <div class="game-page">
      <header class="topbar">
        <div class="topbar-left">
          <a href="/" class="back-link" id="btnBackToGames" title="Back to all games">
            <svg viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M11 4.5L6.5 9 11 13.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>Games</span>
          </a>
          <div class="topbar-divider" aria-hidden="true"></div>
          <div class="game-title-group">
            <h1 class="game-heading">${config.title}</h1>
            <span id="puzzleBadge" class="puzzle-badge">Daily #${dayNumber}</span>
          </div>
        </div>

        <div class="topbar-right">
          <div class="segmented" role="group" aria-label="Game mode">
            <button id="btnModeDaily" type="button" class="seg-btn active">Daily</button>
            <button id="btnModeUnlimited" type="button" class="seg-btn">Unlimited</button>
          </div>

          <div class="topbar-divider" aria-hidden="true"></div>

          <button id="btnHelp" class="icon-btn" type="button" title="How to play" aria-label="How to play">
            <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65">
              <circle cx="10" cy="10" r="7.5" />
              <path d="M8.1 7.7a2.1 2.1 0 0 1 3.9 1c0 1.4-2 1.8-2 3.1" stroke-linecap="round" />
              <circle cx="10" cy="14.3" r="0.6" fill="currentColor" stroke="none" />
            </svg>
          </button>

          <button id="btnStats" class="icon-btn" type="button" title="Statistics" aria-label="Statistics">
            <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65">
              <rect x="3" y="10.5" width="3.5" height="6.5" rx="0.8" />
              <rect x="8.25" y="4" width="3.5" height="13" rx="0.8" />
              <rect x="13.5" y="7.5" width="3.5" height="9.5" rx="0.8" />
            </svg>
          </button>

          <button id="btnTheme" class="icon-btn" type="button" title="Switch paper / dark theme" aria-label="Switch theme">
            <svg id="iconMoon" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M16.2 12.4A6.8 6.8 0 017.6 3.8a6.8 6.8 0 108.6 8.6z" stroke-linejoin="round" />
            </svg>
            <svg id="iconSun" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" hidden>
              <circle cx="10" cy="10" r="3.5" />
              <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      </header>

      <div id="toastStack" class="toast-stack" aria-live="assertive"></div>

      <main class="game-stage">
        <article class="game-paper${config.wide ? ' wide' : ''}">
          <div id="gameContent"></div>
          <div id="postgameBanner" class="postgame-banner" hidden>
            <span id="postgameAnswer" class="postgame-answer"></span>
            <div class="postgame-actions">
              <button id="btnShareInline" class="btn-ghost" type="button">Share Score</button>
              <button id="btnNewWordInline" class="btn-primary" type="button" hidden>New Puzzle</button>
            </div>
          </div>
        </article>
      </main>
    </div>

    <div id="helpModal" class="modal-backdrop" hidden>
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="helpModalTitle">
        <div class="modal-header">
          <h2 id="helpModalTitle">How to Play ${config.title}</h2>
          <button id="btnCloseHelp" class="icon-btn" type="button" aria-label="Close">✕</button>
        </div>
        <div class="modal-body">
          ${config.helpHtml}
          <div class="help-meta">${config.answerSpaceNote}</div>
        </div>
      </div>
    </div>

    <div id="statsModal" class="modal-backdrop" hidden>
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="statsModalTitle">
        <div class="modal-header">
          <h2 id="statsModalTitle">${config.title} Statistics</h2>
          <button id="btnCloseStats" class="icon-btn" type="button" aria-label="Close">✕</button>
        </div>
        <div class="modal-body">
          <div class="stats-grid">
            <div class="stat-box"><div id="statPlayed" class="stat-value">0</div><div class="stat-label">Played</div></div>
            <div class="stat-box"><div id="statWinPct" class="stat-value">0</div><div class="stat-label">Win %</div></div>
            <div class="stat-box"><div id="statStreak" class="stat-value">0</div><div class="stat-label">Streak</div></div>
            <div class="stat-box"><div id="statMaxStreak" class="stat-value">0</div><div class="stat-label">Max</div></div>
          </div>
          <h3 class="dist-title">Guess Distribution</h3>
          <div id="distChart" class="dist-chart"></div>
          <div class="stats-footer">
            <div class="countdown-block">
              <span class="countdown-label">Next Daily Puzzle</span>
              <span id="countdownTime" class="countdown-time">00:00:00</span>
            </div>
            <div class="postgame-actions">
              <button id="btnShareModal" class="btn-primary" type="button" hidden>Share</button>
              <button id="btnNextPracticeModal" class="btn-ghost" type="button" hidden>New Puzzle</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  initThemeToggle('btnTheme');

  const contentEl = document.getElementById('gameContent') as HTMLElement;
  const puzzleBadge = document.getElementById('puzzleBadge') as HTMLElement;
  const btnModeDaily = document.getElementById('btnModeDaily') as HTMLButtonElement;
  const btnModeUnlimited = document.getElementById('btnModeUnlimited') as HTMLButtonElement;
  const toastStack = document.getElementById('toastStack') as HTMLElement;
  const postgameBanner = document.getElementById('postgameBanner') as HTMLElement;
  const postgameAnswer = document.getElementById('postgameAnswer') as HTMLElement;
  const btnShareInline = document.getElementById('btnShareInline') as HTMLButtonElement;
  const btnNewWordInline = document.getElementById('btnNewWordInline') as HTMLButtonElement;

  const helpModal = document.getElementById('helpModal') as HTMLElement;
  const statsModal = document.getElementById('statsModal') as HTMLElement;
  const btnHelp = document.getElementById('btnHelp') as HTMLButtonElement;
  const btnStats = document.getElementById('btnStats') as HTMLButtonElement;
  const btnCloseHelp = document.getElementById('btnCloseHelp') as HTMLButtonElement;
  const btnCloseStats = document.getElementById('btnCloseStats') as HTMLButtonElement;

  const statPlayed = document.getElementById('statPlayed') as HTMLElement;
  const statWinPct = document.getElementById('statWinPct') as HTMLElement;
  const statStreak = document.getElementById('statStreak') as HTMLElement;
  const statMaxStreak = document.getElementById('statMaxStreak') as HTMLElement;
  const distChart = document.getElementById('distChart') as HTMLElement;
  const countdownTime = document.getElementById('countdownTime') as HTMLElement;
  const btnShareModal = document.getElementById('btnShareModal') as HTMLButtonElement;
  const btnNextPracticeModal = document.getElementById('btnNextPracticeModal') as HTMLButtonElement;

  let countdownTimer: number | null = null;

  function showToast(message: string, durationMs = 1900): void {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    toastStack.prepend(toast);
    window.setTimeout(() => {
      toast.classList.add('fade-out');
      window.setTimeout(() => toast.remove(), 220);
    }, durationMs);
  }

  function closeModals(): void {
    helpModal.hidden = true;
    statsModal.hidden = true;
    if (countdownTimer !== null) {
      window.clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function renderStats(): void {
    const summary = config.getCurrentSummary();
    if (config.renderCustomStats) {
      config.renderCustomStats({
        statPlayed,
        statWinPct,
        statStreak,
        statMaxStreak,
        distChart,
        labels: statsModal.querySelectorAll<HTMLElement>('.stat-label'),
        distTitle: statsModal.querySelector('.dist-title') as HTMLElement,
      });
    } else {
      const stats = loadGameStats(config.id, config.maxGuesses);
      const winPct = stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0;
      statPlayed.textContent = String(stats.played);
      statWinPct.textContent = String(winPct);
      statStreak.textContent = String(stats.currentStreak);
      statMaxStreak.textContent = String(stats.maxStreak);

      const maxCount = Math.max(1, ...stats.distribution);
      const highlightIdx =
        summary.mode === 'daily' && summary.status === 'won' ? summary.tries - 1 : -1;

      distChart.innerHTML = stats.distribution
        .map((count, i) => {
          const pct = Math.max(8, Math.round((count / maxCount) * 100));
          const hl = i === highlightIdx ? ' highlight' : '';
          return `
            <div class="dist-row">
              <span class="dist-num">${i + 1}</span>
              <div class="dist-bar-wrap">
                <div class="dist-bar${hl}" style="width: ${count > 0 ? pct : 8}%">${count}</div>
              </div>
            </div>
          `;
        })
        .join('');
    }

    btnShareModal.hidden = summary.status === 'playing';
    btnNextPracticeModal.hidden =
      summary.mode !== 'unlimited' || summary.status === 'playing';
    countdownTime.textContent = getTimeUntilNextDaily();
  }

  function openStats(): void {
    closeModals();
    renderStats();
    countdownTimer = window.setInterval(() => {
      countdownTime.textContent = getTimeUntilNextDaily();
    }, 1000);
    statsModal.hidden = false;
  }

  async function doShare(): Promise<void> {
    const text = config.getShareText();
    try {
      await navigator.clipboard.writeText(text);
      showToast('Score copied to clipboard');
    } catch {
      showToast('Could not copy to clipboard');
    }
  }

  btnModeDaily.addEventListener('click', () => config.onModeChange('daily'));
  btnModeUnlimited.addEventListener('click', () => config.onModeChange('unlimited'));
  btnHelp.addEventListener('click', () => {
    closeModals();
    helpModal.hidden = false;
  });
  btnStats.addEventListener('click', openStats);
  btnCloseHelp.addEventListener('click', closeModals);
  btnCloseStats.addEventListener('click', closeModals);

  [helpModal, statsModal].forEach((m) => {
    m.addEventListener('click', (e) => {
      if (e.target === m) closeModals();
    });
  });

  btnShareInline.addEventListener('click', () => void doShare());
  btnShareModal.addEventListener('click', () => void doShare());
  btnNewWordInline.addEventListener('click', () => {
    closeModals();
    config.onNewPractice();
  });
  btnNextPracticeModal.addEventListener('click', () => {
    closeModals();
    config.onNewPractice();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (!helpModal.hidden || !statsModal.hidden)) {
      e.preventDefault();
      closeModals();
    }
  });

  return {
    contentEl,
    showToast,
    openStats,
    isModalOpen: () => !helpModal.hidden || !statsModal.hidden,
    updateHeader(mode, status, tries, answerLabel, customBannerHtml) {
      btnModeDaily.classList.toggle('active', mode === 'daily');
      btnModeUnlimited.classList.toggle('active', mode === 'unlimited');
      puzzleBadge.textContent = mode === 'daily' ? `Daily #${dayNumber}` : 'Practice';

      if (status === 'playing') {
        postgameBanner.hidden = true;
      } else {
        postgameBanner.hidden = false;
        postgameAnswer.innerHTML =
          customBannerHtml ??
          (status === 'won'
            ? `Solved in <strong>${tries}/${config.maxGuesses}</strong> · Answer: <strong>${answerLabel}</strong>`
            : `Out of tries · Answer: <strong>${answerLabel}</strong>`);
        btnNewWordInline.hidden = mode !== 'unlimited';
      }
    },
  };
}
