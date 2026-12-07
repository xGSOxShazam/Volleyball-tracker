export const statLabels = {
  ace: 'Ace', serve: 'Serve in', serveError: 'Serve error',
  kill: 'Kill', dig: 'Dig', block: 'Block', assist: 'Assist', error: 'Error',
};

export function mergeEvents(...logs) {
  return [...new Map(logs.flat().map(event => [event.id, event])).values()]
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}

export function accuracy(stats) {
  const attempts = stats.ace + stats.serve + stats.serveError;
  return attempts ? (stats.ace + stats.serve) / attempts : null;
}

export function derive(log) {
  const undone = new Set(log.filter(event => event.type === 'undo').map(event => event.target));
  const matches = new Map();
  let player = '';
  for (const event of log) {
    if (undone.has(event.id)) continue;
    const { type, time, match: matchId, value } = event;
    if (type === 'player') player = value;
    if (type === 'start') {
      matches.set(matchId, {
        ...value, id: matchId, time, points: [0, 0], sets: [0, 0],
        scores: [], stats: Object.fromEntries(Object.keys(statLabels).map(key => [key, 0])),
        actions: [], winner: null,
      });
    }
    const match = matches.get(matchId);
    if (!match) continue;
    if (type === 'stat' && Object.hasOwn(statLabels, value)) {
      match.stats[value]++;
      match.actions.push(event);
    }
    if (type !== 'point' || match.winner !== null || (value !== 0 && value !== 1)) continue;
    match.actions.push(event);
    match.points[value]++;
    const target = match.bestOf > 1 && match.scores.length === match.bestOf - 1 ? 15 : 25;
    if (match.points[value] >= target && match.points[value] - match.points[1 - value] >= 2) {
      match.sets[value]++;
      match.scores.push(match.points);
      match.points = [0, 0];
      if (match.sets[value] === (match.bestOf + 1) / 2) match.winner = value;
    }
  }
  return { player, matches: [...matches.values()].reverse() };
}

export function summarize(matches) {
  const totals = Object.fromEntries(Object.keys(statLabels).map(key => [key, 0]));
  const records = { ...totals };
  let wins = 0;
  let losses = 0;
  let bestAccuracy = null;
  for (const match of matches) {
    if (match.winner === 0) wins++;
    if (match.winner === 1) losses++;
    for (const key of Object.keys(totals)) {
      totals[key] += match.stats[key];
      records[key] = Math.max(records[key], match.stats[key]);
    }
    const rate = accuracy(match.stats);
    if (rate !== null) bestAccuracy = Math.max(bestAccuracy ?? 0, rate);
  }
  return { wins, losses, totals, records, bestAccuracy };
}

export const badges = [
  { icon: 'zap', name: 'First Ace', description: 'Serve your first ace', goal: 1, count: s => s.totals.ace },
  { icon: 'shield', name: 'Dig Machine', description: 'Record 25 digs', goal: 25, count: s => s.totals.dig },
  { icon: 'target', name: 'On Target', description: 'Land 50 serves', goal: 50, count: s => s.totals.ace + s.totals.serve },
  { icon: 'trophy', name: 'Win Streak', description: 'Win 3 matches in a row', goal: 3, count: (_, matches) => {
    let run = 0;
    let best = 0;
    for (const match of matches.toReversed()) {
      if (match.winner === null) continue;
      run = match.winner === 0 ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best;
  } },
  { icon: 'flame', name: 'Floor Hammer', description: 'Record 50 kills', goal: 50, count: s => s.totals.kill },
  { icon: 'hand', name: 'The Wall', description: 'Record 10 blocks', goal: 10, count: s => s.totals.block },
];
