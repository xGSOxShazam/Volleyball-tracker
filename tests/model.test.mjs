import test from 'node:test';
import assert from 'node:assert/strict';
import { accuracy, badges, derive, mergeEvents, summarize } from '../docs/model.mjs';

const start = { id: 'start', time: 0, type: 'start', match: 'm', value: { bestOf: 3, date: '2026-01-01' } };
const log = [start];
const add = (type, value) => {
  const event = { id: String(log.length), time: log.length, type, match: 'm', value };
  log.push(event);
  return event;
};
const points = (count, side) => {
  for (let point = 0; point < count; point++) add('point', side);
};
const match = () => derive(log).matches[0];

test('tracks deuce, a deciding set, completed result and undo', () => {
  points(24, 0);
  points(24, 1);
  points(1, 0);
  assert.deepEqual(match().points, [25, 24]);
  points(1, 0);
  assert.deepEqual(match().scores, [[26, 24]]);
  points(25, 1);
  assert.deepEqual(match().sets, [1, 1]);
  points(14, 0);
  points(14, 1);
  points(2, 0);
  assert.equal(match().winner, 0);
  assert.deepEqual(match().scores, [[26,24], [0,25], [16,14]]);
  assert.equal(summarize([match()]).wins, 1);
  const target = log.at(-1).id;
  log.push({ id: 'undo', time: log.length, type: 'undo', match: 'm', target });
  assert.equal(match().winner, null);
  assert.deepEqual(match().points, [15, 14]);
});

test('merges records once and calculates serving percentage and badges', () => {
  const events = [
    { id: 'a', time: 1, type: 'stat', match: 'm', value: 'ace' },
    { id: 'e', time: 2, type: 'stat', match: 'm', value: 'serveError' },
    { id: 's', time: 3, type: 'stat', match: 'm', value: 'serve' },
  ];
  const matches = derive(mergeEvents([events[2], start], events)).matches;
  assert.equal(accuracy(matches[0].stats), 2 / 3);
  const summary = summarize(matches);
  assert.equal(summary.totals.ace, 1);
  assert.equal(summary.records.ace, 1);
  assert.equal(badges[0].count(summary, matches), badges[0].goal);
});
