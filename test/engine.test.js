import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../engine.js';
import { readPack } from '../mask.js';

const cpns = readPack(readFileSync(new URL('../packs/cpns-skd.dat', import.meta.url)));

const pack = {
  sections: [
    { id: 'A', count: 2, pass: 5, points: [5, 0], reviewBelow: 5, topics: [{ id: 'a', name: 'a', count: 2 }] },
    { id: 'B', count: 1, pass: 4, points: [5, 4, 1], reviewBelow: 4, topics: [{ id: 'b', name: 'b', count: 1 }] },
  ],
  questions: [
    { id: 'a1', t: 'a', o: ['x', 'y'] },
    { id: 'a2', t: 'a', o: ['x', 'y'] },
    { id: 'b1', t: 'b', o: ['x', 'y', 'z'] },
  ],
};
const items = E.buildTryout(pack);

test('scores both scoring styles and requires every section to pass', () => {
  const r = E.scoreTryout(pack, items, { a1: 0, a2: 1, b1: 1 }, { a1: 1000 });
  assert.deepEqual(r.sections.map((s) => s.score), [5, 4]);
  assert.equal(r.passed, true);
  assert.deepEqual(r.mistakes, ['a2']);
  const f = E.scoreTryout(pack, items, { a1: 0, a2: 0, b1: 2 });
  assert.equal(f.total, 11);
  assert.equal(f.passed, false);
});

test('blank answers score zero and become mistakes', () => {
  const r = E.scoreTryout(pack, items, {});
  assert.equal(r.total, 0);
  assert.equal(r.sections[0].blank, 2);
  assert.equal(r.mistakes.length, 3);
});

test('reviews come back after 1, 3, 7, 14 days, then finish', () => {
  let m = E.newMistake({ id: 'a1' }, '2026-12-28', '2027-12-31');
  assert.equal(m.due, '2026-12-29');
  m = E.reviewMistake(m, true, '2026-12-29', '2027-12-31');
  assert.equal(m.due, '2027-01-01');
  m = E.reviewMistake(m, true, '2027-01-01', '2027-12-31');
  assert.equal(m.due, '2027-01-08');
  assert.equal(E.reviewMistake(m, false, '2027-01-08', '2027-12-31').due, '2027-01-09');
  m = E.reviewMistake(m, true, '2027-01-08', '2027-12-31');
  assert.equal(m.due, '2027-01-22');
  assert.equal(E.reviewMistake(m, true, '2027-01-22', '2027-12-31').done, true);
});

test('review gaps shrink near the exam', () => {
  assert.equal(E.scheduleReview(3, '2027-01-27', '2027-02-02'), '2027-01-29');
  assert.equal(E.scheduleReview(3, '2027-02-01', '2027-02-02'), '2027-02-02');
});

test('daily plan: first tryout, then weak topics, then rest', () => {
  const base = { pack, history: [], mistakes: [], tryouts: [], examDate: '2027-02-02' };
  assert.deepEqual(E.dailyPlan({ ...base, today: '2026-12-28' }), [{ type: 'tryout', first: true }]);
  const history = Array(3).fill({ t: 'a', pts: 0, max: 5 });
  const tryouts = [{ date: '2026-12-28' }];
  assert.deepEqual(E.dailyPlan({ ...base, history, tryouts, today: '2026-12-29' }).map((p) => p.type), ['topic']);
  assert.deepEqual(E.dailyPlan({ ...base, history, tryouts, today: '2027-01-04' }).map((p) => p.type), ['tryout', 'topic']);
  assert.deepEqual(E.dailyPlan({ ...base, history, tryouts, today: '2027-02-01' }).map((p) => p.type), ['rest']);
});

test('a big backlog is reviewed in batches', () => {
  const mistakes = Array.from({ length: 78 }, (_, i) => E.newMistake({ id: `x${i}`, t: 'a' }, '2026-12-28', '2027-02-02'));
  const [p] = E.dailyPlan({ pack, history: [], mistakes, tryouts: [], today: '2026-12-29', examDate: '2027-02-02' });
  assert.deepEqual(p, { type: 'review', count: 20, due: 78 });
});

test('CPNS pack is complete and consistent', () => {
  const p = cpns;
  assert.equal(new Set(p.questions.map((q) => q.id)).size, p.questions.length);
  assert.equal(new Set(p.questions.map((q) => q.q)).size, p.questions.length);
  for (const q of p.questions) {
    const s = E.sectionOf(p, q);
    assert.ok(s, q.id);
    assert.equal(q.o.length, s.points.length, q.id);
    assert.equal(new Set(q.o).size, q.o.length, q.id);
    assert.ok(q.q && q.e, q.id);
  }
  for (const s of p.sections) assert.equal(s.topics.reduce((n, t) => n + t.count, 0), s.count, s.id);
  const t = E.buildTryout(p);
  assert.equal(t.length, 110);
  const best = E.scoreTryout(p, t, Object.fromEntries(t.map((i) => [i.id, 0])));
  assert.deepEqual(best.sections.map((s) => s.max), [150, 175, 225]);
  assert.equal(best.total, 550);
  assert.ok(new Set(t.map((i) => i.order.indexOf(0))).size === 5);
});

test('every CPNS topic has study material with sources', () => {
  for (const t of cpns.sections.flatMap((s) => s.topics)) {
    assert.ok(t.lesson.length && t.lesson.every((b) => b.h && b.p.length), t.id);
    assert.ok(t.sources.length && t.sources.every((s) => s.name && s.url.startsWith('https://')), t.id);
  }
});

test('three tryouts in a row share no questions, and exercises prefer unseen ones', () => {
  const p = cpns;
  const first = E.buildTryout(p);
  const history = first.map((i) => ({ id: i.id }));
  const seen = new Set(first.map((i) => i.id));
  assert.equal(E.buildExercise(p, 'nas', history).filter((i) => seen.has(i.id)).length, 0);
  for (let n = 2; n <= 3; n++) {
    const t = E.buildTryout(p, history);
    assert.equal(t.filter((i) => seen.has(i.id)).length, 0);
    t.forEach((i) => { seen.add(i.id); history.push({ id: i.id }); });
  }
});

test('TKP cannot be passed by always picking the longest or shortest option', () => {
  const p = cpns;
  const s = p.sections.find((x) => x.id === 'TKP');
  const qs = p.questions.filter((q) => E.sectionOf(p, q) === s);
  for (const sign of [1, -1]) {
    const pts = qs.map((q) => s.points[q.o.map((o, i) => [sign * o.length, i]).sort((a, b) => b[0] - a[0])[0][1]]);
    assert.ok((pts.reduce((a, b) => a + b) / qs.length) * s.count < s.pass);
  }
});

test('the published pack file cannot be read as plain text', () => {
  const raw = readFileSync(new URL('../packs/cpns-skd.dat', import.meta.url), 'latin1');
  for (const word of ['Pancasila', 'questions', 'TWK']) assert.ok(!raw.includes(word), word);
});
