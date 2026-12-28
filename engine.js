// Exam-independent logic. Everything specific to one exam lives in packs/*.json.
// In a pack, a question's options are written best-first: option i earns section.points[i].

export const INTERVALS = [1, 3, 7, 14];
export const REVIEW_BATCH = 20; // about 20-30 minutes

export function dateStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

export function addDays(date, n) {
  return new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
}

export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const sectionOf = (pack, question) =>
  pack.sections.find((s) => s.topics.some((t) => t.id === question.t));

export const maxPoints = (section) => Math.max(...section.points);

export function pointsFor(pack, question, option) {
  return option == null ? 0 : sectionOf(pack, question).points[option];
}

// An answer goes to the mistake notebook when it earns less than the section's reviewBelow.
export function isMistake(pack, question, option) {
  return pointsFor(pack, question, option) < sectionOf(pack, question).reviewBelow;
}

// Each item keeps the display order of its options, so repeats can't be memorised by position.
const toItem = (q, rand) => ({ id: q.id, order: shuffle(q.o.map((_, i) => i), rand) });

// Questions answered least often come first, in random order among equals.
function pickLeastSeen(pack, topicId, count, history, rand) {
  const seen = {};
  history.forEach((h) => { seen[h.id] = (seen[h.id] || 0) + 1; });
  return shuffle(pack.questions.filter((q) => q.t === topicId), rand)
    .sort((a, b) => (seen[a.id] || 0) - (seen[b.id] || 0))
    .slice(0, count);
}

export function buildTryout(pack, history = [], rand = Math.random) {
  return pack.sections.flatMap((s) =>
    shuffle(s.topics.flatMap((t) => pickLeastSeen(pack, t.id, t.count, history, rand)), rand).map((q) => toItem(q, rand))
  );
}

export function buildExercise(pack, topicId, history = [], count = 10, rand = Math.random) {
  return pickLeastSeen(pack, topicId, count, history, rand).map((q) => toItem(q, rand));
}

export function buildReview(pack, ids, rand = Math.random) {
  return ids.map((id) => toItem(pack.questions.find((q) => q.id === id), rand));
}

// answers: { [questionId]: optionIndex }, times: { [questionId]: ms }
export function scoreTryout(pack, items, answers, times = {}) {
  const byId = new Map(pack.questions.map((q) => [q.id, q]));
  const sections = pack.sections.map((s) => {
    const qs = items.map((i) => byId.get(i.id)).filter((q) => sectionOf(pack, q) === s);
    const score = qs.reduce((n, q) => n + pointsFor(pack, q, answers[q.id]), 0);
    return {
      id: s.id,
      score,
      max: qs.length * maxPoints(s),
      pass: s.pass,
      passed: score >= s.pass,
      blank: qs.filter((q) => answers[q.id] == null).length,
      ms: qs.reduce((n, q) => n + (times[q.id] || 0), 0),
    };
  });
  return {
    sections,
    total: sections.reduce((n, s) => n + s.score, 0),
    max: sections.reduce((n, s) => n + s.max, 0),
    passed: sections.every((s) => s.passed),
    mistakes: items.map((i) => i.id).filter((id) => isMistake(pack, byId.get(id), answers[id])),
  };
}

// Gaps grow 1, 3, 7, 14 days, but shrink so an item returns about three times before the exam.
export function scheduleReview(step, today, examDate) {
  const left = daysBetween(today, examDate);
  let gap = INTERVALS[Math.min(step, INTERVALS.length - 1)];
  if (left > 0) gap = Math.min(gap, Math.max(1, Math.floor(left / 3)));
  return addDays(today, gap);
}

export function newMistake(fields, today, examDate) {
  return { ...fields, step: 0, due: scheduleReview(0, today, examDate), done: false };
}

// Right answers move an item forward; after the last interval it is finished. Wrong ones restart it.
export function reviewMistake(m, correct, today, examDate) {
  if (!correct) return { ...m, step: 0, due: scheduleReview(0, today, examDate), done: false };
  const step = m.step + 1;
  if (step >= INTERVALS.length) return { ...m, step, done: true };
  return { ...m, step, due: scheduleReview(step, today, examDate) };
}

export const dueMistakes = (mistakes, today) => mistakes.filter((m) => !m.done && m.due <= today).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));

// history: [{ id: questionId, t: topicId, pts, max }], oldest first. Only the last 20 answers per topic count.
export function topicStats(pack, history) {
  return pack.sections.flatMap((s) =>
    s.topics.map((t) => {
      const rows = history.filter((h) => h.t === t.id).slice(-20);
      const max = rows.reduce((n, r) => n + r.max, 0);
      return {
        id: t.id,
        name: t.name,
        section: s.id,
        n: rows.length,
        pct: max ? Math.round((100 * rows.reduce((n, r) => n + r.pts, 0)) / max) : null,
      };
    })
  );
}

export function weakestTopics(stats, count = 2) {
  return stats.filter((s) => s.n >= 3).sort((a, b) => a.pct - b.pct).slice(0, count);
}

export function dailyPlan({ pack, history, mistakes, tryouts, today, examDate }) {
  const left = daysBetween(today, examDate);
  const plan = [];
  const last = tryouts.length ? tryouts[tryouts.length - 1].date : null;
  const due = dueMistakes(mistakes, today).length;
  if (due) plan.push({ type: 'review', count: Math.min(due, REVIEW_BATCH), due });
  if (left < 0) return plan;
  if (!last) return [...plan, { type: 'tryout', first: true }];
  // Weekly tryouts, twice a week in the last 16 days, none in the last 2.
  const every = left <= 16 ? 3 : 7;
  if (left > 2 && daysBetween(last, today) >= every) plan.push({ type: 'tryout', first: false });
  if (left > 5) weakestTopics(topicStats(pack, history)).forEach((t) => plan.push({ type: 'topic', topic: t }));
  else plan.push({ type: 'rest' });
  return plan;
}
