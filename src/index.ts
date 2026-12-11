import './index.css';
import { GAMES_CATALOG, type GameCategory, type GameEntry } from './games/catalog';
import { initThemeToggle } from './shared/theme';

type FilterValue = 'all' | GameCategory;

let activeCategory: FilterValue = 'all';
let searchQuery = '';

const gamesGrid = document.getElementById('gamesGrid') as HTMLElement;
const gameCountBadge = document.getElementById('gameCountBadge') as HTMLElement;
const catalogToolbar = document.getElementById('catalogToolbar') as HTMLElement | null;
const gameSearchInput = document.getElementById('gameSearchInput') as HTMLInputElement | null;
const filterPills = Array.from(document.querySelectorAll<HTMLButtonElement>('.filter-pill'));

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderCard(game: GameEntry): string {
  const status = game.getStatus?.() ?? null;
  const streakBadge =
    status && typeof status.streak === 'number' && status.streak > 0
      ? ` · 🔥 ${status.streak}`
      : '';

  const statusHtml = status
    ? `<span class="status-pill tone-${status.tone}">
         <span class="status-dot" aria-hidden="true"></span>
         <span>${escapeHtml(status.label)}${streakBadge}</span>
       </span>`
    : `<span class="status-pill"><span>Ready to play</span></span>`;

  const metaHtml = game.meta
    .map((m) => `<span class="meta-chip">${escapeHtml(m)}</span>`)
    .join('');

  return `
    <a class="game-card" href="${escapeHtml(game.path)}" id="game-card-${escapeHtml(game.id)}">
      <div class="game-card-preview">
        ${game.thumbnailSvg}
      </div>
      <div class="game-card-body">
        <div class="game-card-head">
          <h2 class="game-card-title">${escapeHtml(game.title)}</h2>
          <span class="game-card-category">${escapeHtml(game.categoryLabel)}</span>
        </div>
        <p class="game-card-desc">${escapeHtml(game.description)}</p>
        <div class="game-card-meta">${metaHtml}</div>
        <div class="game-card-footer">
          ${statusHtml}
          <span class="play-cta">
            Play
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M3.5 8h9M8.5 4l4 4-4 4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </span>
        </div>
      </div>
    </a>
  `;
}

function renderCatalog(): void {
  const q = searchQuery.trim().toLowerCase();
  const filtered = GAMES_CATALOG.filter((game) => {
    if (activeCategory !== 'all' && game.category !== activeCategory) {
      return false;
    }
    if (!q) return true;
    return (
      game.title.toLowerCase().includes(q) ||
      game.description.toLowerCase().includes(q) ||
      game.categoryLabel.toLowerCase().includes(q) ||
      game.meta.some((m) => m.toLowerCase().includes(q))
    );
  });

  const total = GAMES_CATALOG.length;
  gameCountBadge.textContent = `${total} ${total === 1 ? 'game' : 'games'}`;

  // Keep the index super clean when there's only 1 game; reveal search/filters automatically once more games are added
  if (catalogToolbar) {
    catalogToolbar.hidden = total < 2;
  }

  if (filtered.length === 0) {
    gamesGrid.innerHTML = `<div class="empty-state">No games match “${escapeHtml(searchQuery)}”.</div>`;
    return;
  }

  gamesGrid.innerHTML = filtered.map(renderCard).join('');
}

function init(): void {
  initThemeToggle('btnTheme');

  gameSearchInput?.addEventListener('input', () => {
    searchQuery = gameSearchInput.value;
    renderCatalog();
  });

  filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      activeCategory = (pill.dataset.category as FilterValue) || 'all';
      filterPills.forEach((p) => p.classList.toggle('active', p === pill));
      renderCatalog();
    });
  });

  // Re-render if user navigates back with bfcache so daily status stays fresh
  window.addEventListener('pageshow', renderCatalog);

  renderCatalog();
}

init();
