import { accuracy, badges, derive, mergeEvents, statLabels, summarize } from './model.mjs';
import { createGitHubSync } from './sync.mjs';

const paths = {
  ball: '<circle cx="12" cy="12" r="9"/><path d="M12 12c2-3 3-6 2-9M12 12c-4 0-7 1-9 3m9-3c2 3 4 6 7 6M10 4c.5 3 0 6-2 8m-3 6c3-2 6-2 9-1m7-3c-2 0-5-1-7-5"/>',
  court: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M3 12h18"/>',
  chart: '<path d="M3 3v18h18M8 16v-4m5 4V7m5 9V4"/>',
  history: '<path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-5v5l3 2"/>',
  trophy: '<path d="M8 21h8m-4-4v4M7 3h10v8a5 5 0 0 1-10 0V3ZM7 5H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m10 3-.6 2.2-2 .9-2.1-1.1-2 2 1.1 2.1-.9 2L1 12l2.5 1 .9 2-1.1 2.1 2 2 2.1-1.1 2 .9.6 2.1h4l.6-2.1 2-.9 2.1 1.1 2-2-1.1-2.1.9-2 2.5-1-2.5-.9-.9-2 1.1-2.1-2-2-2.1 1.1-2-.9L14 3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', undo: '<path d="M9 5l-5 5 5 5M4 10h10a5 5 0 0 1 0 10h-3"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>', chevron: '<path d="m9 18 6-6-6-6"/>',
  zap: '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  shield: '<path d="m12 22 1.5-.8C18 18.6 20 15.4 20 10V6l-8-4-8 4v4c0 5.4 2 8.6 6.5 11.2L12 22Z"/><path d="m8 12 3 3 5-6"/>',
  flame: '<path d="M12 22c-4 0-7-3-7-7 0-3 2-5 4-7 0 3 2 4 2 4 3-3 4-5 3-10 5 4 7 8 7 12a8 8 0 0 1-9 8Z"/>',
  hand: '<path d="M8 13V7a2 2 0 0 1 4 0v4-7a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v8a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3l-3-5a2 2 0 0 1 3-2l2 2"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12 5 5L20 7"/>',
  up: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.7-7.9 6 6 0 0 1 11.7-1.6A4.8 4.8 0 0 1 17 18Z"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 1 1 8 0v4"/>',
};

const icon = (name, size = 20) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const key = 'volleyball-command-v1';
const read = (storageKey, fallback) => {
  try { return JSON.parse(localStorage.getItem(storageKey)) ?? fallback; }
  catch { return fallback; }
};
const $ = selector => document.querySelector(selector);
let events = mergeEvents(read(key, []));
let settings = read(key + '-settings', {});
let selected = sessionStorage.getItem(key + '-match');
let view = 'live';
let saveError = false;
let season = '';
let metric = 'accuracy';
let installPrompt;
let syncStatus = settings.token ? 'Checking sync' : 'Saved on device';
let syncing = false;
let syncTimer;
let lastTime = 0;
let noticeTimer;
const { exchange } = createGitHubSync();

function persist(storageKey, value) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function saveEvents() {
  saveError = !persist(key, events);
}

function notify(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('shown');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => toast.classList.remove('shown'), 3200);
}

function event(type, details = {}) {
  const time = Math.max(Date.now(), lastTime + 1, (events.at(-1)?.time ?? 0) + 1);
  lastTime = time;
  events = mergeEvents(events, [{ id: crypto.randomUUID(), time, type, ...details }]);
  saveEvents();
  scheduleSync();
}

function scheduleSync(delay = 1200) {
  if (!settings.token) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, delay);
}

async function sync() {
  if (!settings.token || syncing) return;
  if (!navigator.onLine) {
    syncStatus = 'Offline · saved on device';
    updateStatus();
    return;
  }
  const connection = settings;
  syncing = true;
  syncStatus = 'Syncing…';
  updateStatus();
  try {
    await exchange(connection, () => events, merged => {
      if (settings !== connection) return;
      const previous = events;
      events = mergeEvents(events, merged);
      if (events.length !== previous.length) {
        saveEvents();
        if (document.activeElement?.tagName !== 'INPUT') render();
      }
      if (events.length !== merged.length) scheduleSync();
    });
    if (settings === connection) syncStatus = 'Family synced';
  } catch (error) {
    if (settings === connection) syncStatus = error.message === 'Failed to fetch'
      ? 'Sync unavailable · saved on device' : error.message;
  } finally {
    syncing = false;
    updateStatus();
  }
}

function updateStatus() {
  const label = saveError ? 'Device storage is full or unavailable' : syncStatus;
  document.querySelectorAll('[data-save-status]').forEach(node => {
    node.textContent = label;
    node.title = label;
  });
}

const pages = [
  ['live', 'court', 'Match Center', 'Match'],
  ['stats', 'chart', 'Player Stats', 'Stats'],
  ['history', 'history', 'Season History', 'History'],
  ['badges', 'trophy', 'Achievements', 'Badges'],
  ['settings', 'settings', 'Settings', 'Settings'],
];
const heading = Object.fromEntries(pages.map(([id, , label]) => [id, label]));
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const formatDate = value => dateFormat.format(new Date(value + 'T12:00:00'));
const pct = value => value === null ? '—' : Math.round(value * 100) + '%';
const statIcons = { ace: 'zap', serve: 'target', serveError: 'x', kill: 'flame', dig: 'shield', block: 'hand', assist: 'up', error: 'x' };

function context() {
  const { player, matches } = derive(events);
  const active = matches.find(match => match.id === selected) ?? matches.find(match => match.winner === null) ?? matches[0];
  const year = String(new Date().getFullYear());
  const years = [...new Set([year, ...matches.map(match => match.date.slice(0, 4))])].sort().reverse();
  const current = season || year;
  const completed = matches.filter(match => match.winner !== null && match.date.startsWith(current));
  return { player, matches, active, years, current, completed };
}

function navigation(mobile) {
  return pages.map(([id, glyph, title, short]) => `
    <button type="button" class="nav-link ${view === id ? 'current' : ''}" data-view="${id}" ${view === id ? 'aria-current="page"' : ''}>
      ${icon(glyph, 19)}<span>${mobile ? short : title}</span>
    </button>`).join('');
}

function render() {
  const data = context();
  const focus = document.activeElement?.dataset?.action;
  $('#sidebar').innerHTML = `
    <a class="brand" href="#live" aria-label="Volleyball Command Center home">
      <span class="brand-icon">${icon('ball', 24)}</span><span>VOLLEYBALL<small>COMMAND CENTER</small></span>
    </a>
    <nav aria-label="Main navigation">${navigation(false)}</nav>
    <button class="sidebar-status" data-view="settings">${icon('lock', 16)}<span>Family workspace<small data-save-status></small></span>${icon('chevron', 15)}</button>`;
  $('#mobile-nav').innerHTML = navigation(true);
  $('#topbar').innerHTML = `<a class="mobile-brand" href="#live" aria-label="Volleyball Command Center home"><span class="brand-icon">${icon('ball', 22)}</span><span>VOLLEYBALL<small>COMMAND CENTER</small></span></a>
    <span class="top-location">${heading[view]}</span>
    <button class="save-pill" type="button" data-view="settings"><span class="green-dot"></span><span data-save-status></span></button>`;
  const renderers = { live: livePage, stats: statsPage, history: historyPage, badges: badgesPage, settings: settingsPage };
  $('#main').innerHTML = renderers[view](data);
  updateStatus();
  if (focus && focus !== 'sync') {
    [...document.querySelectorAll('[data-action]')].find(node => node.dataset.action === focus && !node.disabled)?.focus({ preventScroll: true });
  }
}

function title(name, subtitle, action = '') {
  return `<div class="page-heading"><div><h1>${name}</h1><p>${subtitle}</p></div>${action}</div>`;
}

function newMatchButton() {
  return `<button class="button primary" data-action="new">${icon('plus', 18)} New Match</button>`;
}

function scoreboard(active) {
  const finished = active?.winner != null;
  const showScore = active ? (finished ? active.scores.at(-1) : active.points) : [0, 0];
  const set = active ? (finished ? active.scores.length : active.scores.length + 1) : 1;
  const team = escape(active?.team ?? 'Our team');
  const opponent = escape(active?.opponent ?? 'Opponent');
  return `<section class="panel scoreboard" aria-label="Scoreboard">
    <div class="score-head"><div class="score-heading"><div class="live-label"><span></span>${finished ? 'FINAL SCORE' : active ? 'LIVE MATCH' : 'MATCH SCOREBOARD'}</div>
      <h2>${finished ? (active.winner === 0 ? 'Match won' : 'Match lost') : 'Live Score'}</h2></div>
      <div class="set-pill">${active ? `Set ${set} of ${active.bestOf}` : 'Ready to play'}</div></div>
    <div class="score-grid">
      <div class="team home"><span class="team-name">${team}</span><strong aria-label="${team} score ${showScore[0]}">${String(showScore[0]).padStart(2, '0')}</strong><span class="set-count">${active?.sets[0] ?? 0} sets won</span></div>
      <span class="score-divider">–</span>
      <div class="team away"><span class="team-name">${opponent}</span><strong aria-label="${opponent} score ${showScore[1]}">${String(showScore[1]).padStart(2, '0')}</strong><span class="set-count">${active?.sets[1] ?? 0} sets won</span></div>
    </div>
    ${active && !finished ? `<div class="score-actions"><button class="button primary" data-action="point-0" aria-label="Add point for ${team}">${icon('plus', 18)} Point</button><button class="button dark" data-action="point-1" aria-label="Add point for ${opponent}">${icon('plus', 18)} Point</button></div>`
      : active ? '<div class="score-footer">Saved to season history</div>' : '<div class="score-footer">Start a match to begin scoring</div>'}
    ${active?.scores.length ? `<div class="set-scores">${active.scores.map(([a,b], index) => `<span>SET ${index + 1} <b>${a}–${b}</b></span>`).join('')}</div>` : ''}
  </section>`;
}

function badgeRows(matches, limit = badges.length) {
  const summary = summarize(matches);
  return badges.slice(0, limit).map(badge => {
    const count = Math.min(badge.goal, badge.count(summary, matches));
    return `<div class="badge-row ${count === badge.goal ? 'unlocked' : ''}"><span class="badge-icon">${icon(badge.icon, 18)}</span>
      <div><strong>${badge.name}</strong><small>${badge.description}</small></div>
      ${count === badge.goal ? `<span class="earned" aria-label="Unlocked">${icon('check', 16)}</span>` : `<span class="progress-count">${count}/${badge.goal}</span>`}</div>`;
  }).join('');
}

function seasonCard(completed, current) {
  const { wins, losses } = summarize(completed);
  return `<section class="panel side-card"><div class="card-heading"><div class="section-icon">${icon('chart', 18)}</div><h2>Season Record</h2><span class="year">${current}</span></div>
    <div class="record-grid"><div><strong class="win">${wins}</strong><span>Wins</span></div><div><strong class="loss">${losses}</strong><span>Losses</span></div><div><strong>${wins + losses ? pct(wins / (wins + losses)) : '—'}</strong><span>Win rate</span></div></div>
    <button class="text-button" data-view="history">View season history ${icon('arrow', 16)}</button>
  </section>`;
}

function livePage({ player, active, completed, current, matches }) {
  const name = player ? escape(player) + '’s' : 'Player';
  return `${title('Match Center', 'Score the match and track player performance.', newMatchButton())}
    ${matches.filter(match => match.winner === null || match.id === active?.id).length > 1
      ? `<label class="switch-match">Match <select id="active-match">${matches.filter(match => match.winner === null || match.id === active?.id).map(match => `<option value="${escape(match.id)}"${match.id === active.id ? ' selected' : ''}>${escape(match.team)} vs. ${escape(match.opponent)} · ${formatDate(match.date)}</option>`).join('')}</select></label>` : ''}
    <div class="dashboard">
      <div class="main-column">
        ${scoreboard(active)}
        <section class="panel tracking">
          <div class="card-heading"><div class="section-icon">${icon('zap', 18)}</div><div><h2>${name} Stat Tracker</h2><p>Tap to record a play</p></div>
          <button class="button subtle undo" data-action="undo" ${active?.actions.length ? '' : 'disabled'}>${icon('undo', 17)} Undo</button></div>
          <div class="stat-grid">${Object.entries(statLabels).map(([id, label]) => `<button class="stat-button ${id === 'ace' ? 'stat-ace' : ''}" data-action="stat-${id}" ${active ? '' : 'disabled'}><span class="stat-icon">${icon(statIcons[id], 18)}</span><b>${active?.stats[id] ?? 0}</b><span>${label}</span></button>`).join('')}</div>
          <div class="accuracy"><span>${icon('target', 17)} Serving accuracy</span><div class="meter"><i style="width:${(active ? accuracy(active.stats) ?? 0 : 0) * 100}%"></i></div><b>${pct(active ? accuracy(active.stats) : null)}</b></div>
        </section>
      </div>
      <aside class="side-column">
        ${seasonCard(completed, current)}
        <section class="panel side-card"><div class="card-heading"><div class="section-icon gold">${icon('trophy', 18)}</div><h2>Achievements</h2></div>
          <div class="badge-list">${badgeRows(matches, 3)}</div>
          <button class="text-button" data-view="badges">View all badges ${icon('arrow', 16)}</button>
        </section>
      </aside>
    </div>`;
}

function yearSelect(years, current) {
  return `<label class="season-filter">Season <select id="season">${years.map(year => `<option${current === year ? ' selected' : ''}>${year}</option>`).join('')}</select></label>`;
}

function statsPage({ player, completed, current, years }) {
  const { totals, records, bestAccuracy } = summarize(completed);
  const options = { accuracy: 'Serving accuracy', ace: 'Aces', kill: 'Kills', dig: 'Digs', block: 'Blocks', assist: 'Assists', errors: 'Errors' };
  const series = [...completed].reverse().slice(-12).map(match => ({
    value: metric === 'accuracy' ? accuracy(match.stats)
      : metric === 'errors' ? match.stats.error + match.stats.serveError : match.stats[metric],
    label: match.opponent,
    date: formatDate(match.date),
  })).filter(item => item.value !== null);
  const max = metric === 'accuracy' ? 1 : Math.max(1, ...series.map(item => item.value));
  const display = value => metric === 'accuracy' ? pct(value) : value;
  const bestErrors = Math.max(0, ...completed.map(match => match.stats.error + match.stats.serveError));
  return `${title(player ? `${escape(player)}’s Stats` : 'Player Stats', 'Performance across completed matches.', yearSelect(years, current))}
    <div class="totals-grid">${Object.entries(options).map(([id, label]) => `<section class="panel total"><span>${icon(statIcons[id] ?? (id === 'accuracy' ? 'target' : 'x'), 18)} ${label}</span>
      <strong>${id === 'accuracy' ? pct(accuracy(totals)) : id === 'errors' ? totals.error + totals.serveError : totals[id]}</strong></section>`).join('')}</div>
    <section class="panel content-card"><div class="card-heading"><h2>Performance Trend</h2><label class="season-filter"><span class="sr-only">Chart metric</span><select id="metric">${Object.entries(options).map(([id,label]) => `<option value="${id}"${metric === id ? ' selected' : ''}>${label}</option>`).join('')}</select></label></div>
      ${series.length ? `<div class="chart" aria-label="${options[metric]} for recent matches">${series.map(item => `<div class="chart-row"><span title="${item.date}">${escape(item.label)}</span><div class="meter"><i style="width:${item.value / max * 100}%"></i></div><b>${display(item.value)}</b></div>`).join('')}</div>` : '<p class="empty">Record this stat in a completed match to see a trend.</p>'}</section>
    <section class="panel content-card"><div class="card-heading"><div class="section-icon gold">${icon('trophy',18)}</div><h2>Personal Records</h2></div>
      <div class="personal-records">${Object.entries(options).map(([id,label]) => `<div><span>${label}</span><b>${id === 'accuracy' ? pct(bestAccuracy) : id === 'errors' ? bestErrors : records[id]}</b></div>`).join('')}</div></section>`;
}

function historyPage({ completed, current, years }) {
  return `${title('Season History', 'Review results and set scores from completed matches.', yearSelect(years, current))}
    <div class="dashboard"><section class="panel content-card"><div class="card-heading"><div class="section-icon">${icon('history',18)}</div><h2>Completed Matches</h2><span class="year">${completed.length}</span></div>
      ${completed.length ? completed.map(match => `<button class="match-row" data-action="details" data-match="${escape(match.id)}">
        <span class="result ${match.winner === 0 ? 'won' : 'lost'}">${match.winner === 0 ? 'W' : 'L'}</span>
        <span><strong>${escape(match.team)} vs. ${escape(match.opponent)}</strong><small>${formatDate(match.date)}</small></span><b>${match.sets.join('–')}</b>${icon('chevron', 16)}</button>`).join('')
      : '<p class="empty">Completed matches will appear here.</p>'}</section><aside>${seasonCard(completed, current)}</aside></div>`;
}

function badgesPage({ matches }) {
  const summary = summarize(matches);
  const earned = badges.filter(badge => badge.count(summary, matches) >= badge.goal).length;
  return `${title('Achievements', 'Celebrate your milestones on the court.')}
    <section class="panel content-card"><div class="card-heading"><div class="section-icon gold">${icon('trophy',18)}</div><h2>Milestone Badges</h2><span class="year">${earned} / ${badges.length} earned</span></div>
    <div class="all-badges">${badgeRows(matches)}</div></section>`;
}

function settingsPage({ player }) {
  return `${title('Settings', 'Manage your player profile, family sync, and installation.')}
    <div class="settings-grid">
      <section class="panel content-card"><h2>Player Profile</h2><p>Set the name shown on the stat tracker.</p>
        <form id="profile-form" class="settings-form"><label>Player name<input name="player" maxlength="40" value="${escape(player)}" placeholder="Enter player name" required></label><button class="button primary">Save Profile</button></form>
      </section>
      <section class="panel content-card"><div class="card-heading"><div class="section-icon">${icon('download',18)}</div><h2>Install the App</h2></div><p>On Android, open this site in Chrome and choose <b>Install app</b> or <b>Add to Home screen</b> from the browser menu.</p><button class="button dark" data-action="install">${icon('download',18)} Install App</button></section>
      <section class="panel content-card family"><div class="card-heading"><div class="section-icon">${icon('lock',18)}</div><h2>Private Family Sync</h2></div>
        <p>Connect each family device to the same private GitHub repository. Use a fine-grained token limited to that repository with <b>Contents: Read and write</b>. The token is stored in this browser. Connect only trusted devices, and keep the data repository private.</p>
        <p class="sync-state" data-save-status></p>
        ${settings.token ? `<p>Connected to <b>${escape(settings.repo)}</b></p><div class="form-actions"><button class="button primary" data-action="sync">Sync Now</button><button class="button dark" data-action="disconnect">Disconnect</button></div>` :
          `<form id="sync-form" class="settings-form"><label>Private repository<input name="repo" placeholder="owner/Volleyball-family-data" autocomplete="off" autocapitalize="off" required></label><label>GitHub token<input name="token" type="password" autocomplete="off" required></label><button class="button primary">Connect Family Sync</button></form>`}
      </section>
    </div>`;
}

function openDialog(title, body) {
  const dialog = $('#dialog');
  dialog.innerHTML = `<div class="dialog-heading"><h2>${title}</h2><button type="button" class="icon-button" data-action="close" aria-label="Close">${icon('x')}</button></div>${body}`;
  dialog.showModal();
}

function newMatch() {
  const { active, player } = context();
  const now = new Date();
  const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  openDialog('New Match', `<form id="match-form" class="settings-form">
    ${active && active.winner === null ? '<p class="form-note">Your current match stays available in the match selector.</p>' : ''}
    ${player ? '' : '<label>Player name<input name="player" maxlength="40" placeholder="Enter player name"></label>'}
    <label>Our team<input name="team" maxlength="48" value="${escape(active?.team ?? '')}" placeholder="Our team"></label>
    <label>Opponent<input name="opponent" maxlength="48" placeholder="Opponent name" required></label>
    <div class="form-columns"><label>Match date<input name="date" type="date" value="${date}" required></label>
    <label>Format<select name="bestOf"><option value="3">Best of 3</option><option value="5">Best of 5</option><option value="1">Single set</option></select></label></div>
    <button class="button primary">${icon('plus',18)} Start Match</button>
    </form>`);
}

function chooseMatch(id) {
  selected = id;
  sessionStorage.setItem(key + '-match', id);
}

function showDetails(match) {
  openDialog(`${escape(match.team)} vs. ${escape(match.opponent)}`,
    `<p class="form-note">${formatDate(match.date)} · ${match.winner === 0 ? 'Win' : 'Loss'} · ${match.sets.join('–')}</p>
    <div class="set-scores">${match.scores.map(([a,b], index) => `<span>SET ${index + 1} <b>${a}–${b}</b></span>`).join('')}</div>
    <div class="personal-records">${Object.entries(statLabels).map(([key,label]) => `<div><span>${label}</span><b>${match.stats[key]}</b></div>`).join('')}
    <div><span>Serving accuracy</span><b>${pct(accuracy(match.stats))}</b></div></div>
    <button type="button" class="button dark" data-action="open-match" data-match="${escape(match.id)}">Open in Match Center ${icon('arrow',16)}</button>`);
}

function readRoute() {
  const hash = location.hash.slice(1);
  view = Object.hasOwn(heading, hash) ? hash : 'live';
  render();
  window.scrollTo(0, 0);
}

function navigate(id) {
  if (location.hash === '#' + id) readRoute();
  else location.hash = id;
}

document.addEventListener('click', async eventClick => {
  const button = eventClick.target.closest('button');
  if (!button || button.disabled) return;
  if (button.dataset.view) {
    navigate(button.dataset.view);
    return;
  }
  const action = button.dataset.action;
  if (!action) return;
  const { active, matches } = context();
  if (action === 'new') newMatch();
  if (action === 'close') $('#dialog').close();
  if (action === 'details') showDetails(matches.find(match => match.id === button.dataset.match));
  if (action === 'open-match') {
    chooseMatch(button.dataset.match);
    $('#dialog').close();
    navigate('live');
  }
  if (action.startsWith('point-') && active?.winner === null) {
    event('point', { match: active.id, value: Number(action.at(-1)) });
    render();
  }
  if (action.startsWith('stat-') && active) {
    const stat = action.slice(5);
    event('stat', { match: active.id, value: stat });
    render();
    notify(`${statLabels[stat]} recorded`);
  }
  if (action === 'undo' && active?.actions.length) {
    const last = active.actions.at(-1);
    event('undo', { match: active.id, target: last.id });
    render();
    notify(last.type === 'point' ? 'Point undone' : `${statLabels[last.value]} undone`);
  }
  if (action === 'install') {
    if (installPrompt) {
      await installPrompt.prompt();
      installPrompt = null;
    } else {
      notify('Open Chrome’s menu and choose Install app or Add to Home screen.');
    }
  }
  if (action === 'sync') await sync();
  if (action === 'disconnect') {
    if (!persist(key + '-settings', {})) {
      notify('Could not remove the token from this browser.');
      return;
    }
    settings = {};
    clearTimeout(syncTimer);
    syncStatus = 'Saved on device';
    render();
    notify('Family sync disconnected. Match data stays on this device.');
  }
});

document.addEventListener('submit', async submit => {
  submit.preventDefault();
  const form = submit.target;
  const values = new FormData(form);
  const field = name => String(values.get(name) ?? '').trim();
  if (form.id === 'match-form') {
    if (!field('opponent')) {
      notify('Enter an opponent name.');
      return;
    }
    if (field('player')) event('player', { value: field('player') });
    const id = crypto.randomUUID();
    event('start', { match: id, value: {
      team: field('team') || 'Our team', opponent: field('opponent'),
      date: field('date'), bestOf: Number(field('bestOf')),
    } });
    chooseMatch(id);
    $('#dialog').close();
    render();
  }
  if (form.id === 'profile-form') {
    if (!field('player')) {
      notify('Enter a player name.');
      return;
    }
    event('player', { value: field('player') });
    render();
    notify('Profile saved');
  }
  if (form.id === 'sync-form') {
    const connection = { repo: field('repo'), token: field('token') };
    const button = form.querySelector('button');
    button.disabled = true;
    const status = $('.sync-state');
    status.textContent = 'Connecting…';
    try {
      await exchange(connection, () => events, merged => {
        events = mergeEvents(events, merged);
        saveEvents();
      });
      if (!persist(key + '-settings', connection)) throw new Error('Could not save the connection in this browser.');
      settings = connection;
      syncStatus = 'Family synced';
      scheduleSync();
      render();
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  }
});

document.addEventListener('change', change => {
  if (change.target.id === 'season') season = change.target.value;
  else if (change.target.id === 'metric') metric = change.target.value;
  else if (change.target.id === 'active-match') chooseMatch(change.target.value);
  else return;
  const id = change.target.id;
  render();
  document.getElementById(id)?.focus({ preventScroll: true });
});

window.addEventListener('hashchange', readRoute);
window.addEventListener('beforeinstallprompt', eventPrompt => {
  eventPrompt.preventDefault();
  installPrompt = eventPrompt;
});
window.addEventListener('online', () => scheduleSync(0));
window.addEventListener('offline', () => {
  if (settings.token) syncStatus = 'Offline · saved on device';
  updateStatus();
});
window.addEventListener('storage', change => {
  if (change.key !== key || !change.newValue) return;
  const incoming = JSON.parse(change.newValue);
  const merged = mergeEvents(events, incoming);
  const changed = merged.length !== events.length;
  events = merged;
  if (merged.length !== incoming.length) saveEvents();
  if (changed) {
    if (document.activeElement?.tagName !== 'INPUT') render();
    scheduleSync();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) scheduleSync(0);
});
setInterval(() => {
  if (!document.hidden) scheduleSync(0);
}, 30000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
readRoute();
scheduleSync(0);
