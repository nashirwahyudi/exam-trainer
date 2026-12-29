import * as E from './engine.js';
import { canLock, createLock, checkLock } from './lock.js';
import { readPack } from './mask.js';
import { playArt, stopArt } from './art.js';

const PACK_URL = 'packs/cpns-skd.dat';
const pack = readPack(await (await fetch(PACK_URL)).arrayBuffer());
const KEY = `exam-trainer:${pack.id}`;
const LOCK_KEY = `${KEY}:lock`; // kept out of backups, because a lock only works on the device that made it
const THEME_KEY = 'exam-trainer:theme'; // also read in index.html
const THEMES = { light: 'Terang', dark: 'Gelap', auto: 'Ikuti HP' };
const RELOCK_MS = 5 * 60000;
const lockable = await canLock();
const byId = new Map(pack.questions.map((q) => [q.id, q]));
const topics = pack.sections.flatMap((s) => s.topics.map((t) => ({ ...t, section: s.id })));
const topicName = (id) => topics.find((t) => t.id === id).name;
const REASONS = { tahu: 'Tidak tahu', ceroboh: 'Ceroboh', waktu: 'Kehabisan waktu' };

const fresh = () => ({
  packId: pack.id,
  examDate: pack.defaultExamDate,
  targets: Object.fromEntries(pack.sections.map((s) => [s.id, s.target])),
  history: [], // every answer: { id, t, pts, max }
  tryouts: [], // { date, source, scores, passed }
  mistakes: [], // { id, t, reason, step, due, done, text?, answer? }
  run: null, // tryout in progress; saved on every answer so a reload loses nothing
});
let db = JSON.parse(localStorage.getItem(KEY)) || fresh();
let view = 'home';
let session = null; // exercise or review in progress
let lesson = null; // topic whose study material is open
let result = null;
let timerId = null;
let locked = !!localStorage.getItem(LOCK_KEY);
let hiddenAt = 0;

const save = () => localStorage.setItem(KEY, JSON.stringify(db));
const today = () => E.dateStr();
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
    .replace(/[←↑→↓↖↗↘↙◀▶▲▼■●○]/g, '$&\uFE0E'); // keep symbols as text, not emoji
const fmtDate = (d) => new Date(d + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function go(v) {
  view = v;
  render();
  $('#app').classList.add('enter'); // only on arrival, so answering doesn't replay it
  scrollTo(0, 0);
}
// Both icons are always there; style.css shows the one for the theme you would switch to.
const themeButton = `<button class="icon" data-do="flipTheme" aria-label="Ganti tema terang atau gelap">
  <svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>
  <svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/></svg></button>`;
// A title with an illustration beside it.
const hero = (art, title, text = '') =>
  `<div class="hero"><div class="grow"><h1>${title}</h1>${text}</div><div class="art" data-art="${art}" aria-hidden="true"></div></div>`;

// ---------- recording ----------
function record(q, option) {
  const s = E.sectionOf(pack, q);
  db.history.push({ id: q.id, t: q.t, pts: E.pointsFor(pack, q, option), max: E.maxPoints(s) });
}
function addMistake(q, reason) {
  const m = E.newMistake({ id: q.id, t: q.t, reason }, today(), db.examDate);
  db.mistakes = [...db.mistakes.filter((x) => x.id !== q.id), m];
}

// ---------- home ----------
function home() {
  const left = E.daysBetween(today(), db.examDate);
  const plan = E.dailyPlan({ pack, ...db, today: today() });
  const last = db.tryouts[db.tryouts.length - 1];
  const items = plan.map((p) => {
    if (p.type === 'review') return planCard(`Ulangi ${p.count} soal dari Buku Salah`, p.due > p.count ? `Kerjakan ini lebih dulu. Total antrean ${p.due} soal.` : 'Kerjakan ini lebih dulu.', 'review');
    if (p.type === 'tryout')
      return planCard(p.first ? 'Kerjakan tryout pertama' : 'Kerjakan satu tryout penuh', p.first ? 'Hasilnya menentukan rencana harian.' : `${pack.minutes} menit tanpa jeda.`, 'nav:tryout');
    if (p.type === 'topic') return planCard(`Pelajari ${p.topic.name}`, `Topik terlemah: ${p.topic.pct}% dari nilai maksimal. Baca materinya, lalu kerjakan soalnya.`, `lesson:${p.topic.id}`);
    return `<div class="card"><b>Jaga kondisi</b><p class="mute">Cukup ulangi kesalahan lama. Tidak perlu materi baru.</p></div>`;
  });
  return `<div class="row"><b>Latihan Ujian</b>${themeButton}</div>${hero('study', left > 0 ? `${left} hari menuju ujian` : left === 0 ? 'Ujian hari ini. Semoga lancar!' : 'Tanggal ujian sudah lewat',
    `<p class="mute">${esc(pack.name)}, ${fmtDate(db.examDate)}. Ubah tanggal di menu Nilai.</p>`)}
  ${db.run ? `<div class="note">Ada tryout yang belum selesai.</div><button class="primary full" data-do="resume">Lanjutkan tryout</button>` : ''}
  <h2>Rencana hari ini</h2>${items.join('') || '<div class="card">Tidak ada tugas wajib hari ini. Pilih latihan bebas bila sempat.</div>'}
  ${last ? `<h2>Tryout terakhir</h2><div class="card"><p class="mute">${esc(last.source)}, ${fmtDate(last.date)}</p>${bars(last.scores)}</div>` : ''}`;
}
const explain = (q) => `<p>${esc(q.e)}</p>${q.s ? `<p class="mute">Sumber: ${esc(q.s)}</p>` : ''}`;
const planCard = (title, sub, act) =>
  `<div class="card row"><div class="grow"><b>${esc(title)}</b><p class="mute">${esc(sub)}</p></div><button class="primary" data-do="${act}">Mulai</button></div>`;

function bars(scores) {
  return pack.sections.map((s) => {
    const max = s.count * E.maxPoints(s);
    const v = scores[s.id];
    return `<div class="row"><b>${s.id}</b><span class="${v >= s.pass ? 'pass' : 'fail'}">${v} / ${max} ${v >= s.pass ? 'Lolos' : 'Belum lolos'}</span></div>
    <div class="bar"><i style="width:${(100 * v) / max}%"></i><b style="left:${(100 * s.pass) / max}%"></b></div>
    <p class="mute">Ambang ${s.pass}, target pribadi ${db.targets[s.id]}</p>`;
  }).join('');
}

// ---------- tryout ----------
const draftNote = pack.reviewed ? '' : `<div class="note">Soal di aplikasi ini adalah draf buatan AI dan belum diperiksa ahli. Bobot TKP hanya perkiraan. Jangan jadikan skor sebagai prediksi kelulusan.</div>`;

function tryoutIntro() {
  return `<h1>Tryout ${esc(pack.name)}</h1>${draftNote}
  <div class="card">${pack.sections.map((s) => `<div class="row"><span>${esc(s.name)}</span><b>${s.count} soal, ±${s.minutes} menit</b></div>`).join('')}</div>
  <p>Waktu ${pack.minutes} menit dan terus berjalan walau halaman ditutup. Jawaban tersimpan otomatis. Isi semua soal karena jawaban salah tidak mengurangi nilai.</p>
  ${db.run ? '<button class="primary full" data-do="resume">Lanjutkan tryout</button>' : '<button class="primary full" data-do="start">Mulai tryout</button>'}`;
}
function startTryout() {
  db.run = { items: E.buildTryout(pack, db.history), answers: {}, times: {}, flags: {}, at: 0, end: Date.now() + pack.minutes * 60000, seen: Date.now() };
  save();
  go('run');
}
function trackTime() {
  const r = db.run;
  const now = Math.min(Date.now(), r.end);
  const id = r.items[r.at].id;
  r.times[id] = (r.times[id] || 0) + Math.max(0, now - r.seen);
  r.seen = now;
}
function options(item, chosen, act, reveal) {
  const q = byId.get(item.id);
  const pts = E.sectionOf(pack, q).points;
  const ranked = pts.filter((p) => p > 0).length > 1;
  return item.order.map((o, i) => {
    let cls = o === chosen ? 'on' : '';
    if (reveal) cls = o === 0 ? 'good' : o === chosen && E.isMistake(pack, q, o) ? 'wrong' : '';
    const tag = reveal ? `${ranked ? ` <b>(${pts[o]} poin)</b>` : ''}${o === chosen ? ' <b>Jawaban Anda</b>' : ''}` : '';
    return `<button class="opt ${cls}" ${reveal ? 'disabled style="opacity:1"' : `data-do="${act}:${o}"`} aria-pressed="${o === chosen}">${'ABCDE'[i]}. ${esc(q.o[o])}${tag}</button>`;
  }).join('');
}
function runView() {
  const r = db.run;
  const item = r.items[r.at];
  const q = byId.get(item.id);
  const n = Object.keys(r.answers).length;
  return `<div class="top row"><span>${E.sectionOf(pack, q).id} · Soal ${r.at + 1}/${r.items.length}</span><span class="timer" id="timer">${fmtTime(r.end - Date.now())}</span></div>
  <p class="q">${esc(q.q)}</p>${options(item, r.answers[q.id], 'answer')}
  <div class="row"><button data-do="move:-1" ${r.at === 0 ? 'disabled' : ''}>Sebelumnya</button><button data-do="flag" aria-pressed="${!!r.flags[q.id]}" class="${r.flags[q.id] ? 'on' : ''}">Ragu</button><button class="primary" data-do="move:1" ${r.at === r.items.length - 1 ? 'disabled' : ''}>Berikutnya</button></div>
  <h2>${n} dari ${r.items.length} terjawab</h2>
  <div class="grid">${r.items.map((x, i) => `<button data-do="jump:${i}" aria-label="Soal ${i + 1}${r.answers[x.id] == null ? ', kosong' : ', terjawab'}" class="${r.answers[x.id] != null ? 'on' : ''} ${r.flags[x.id] ? 'flag' : ''}" ${i === r.at ? 'style="outline:3px solid var(--main)"' : ''}>${i + 1}</button>`).join('')}</div>
  <p></p><button class="full" data-do="finish">Selesai dan lihat nilai</button>`;
}
function finish() {
  trackTime();
  const { items, answers, times } = db.run;
  const r = E.scoreTryout(pack, items, answers, times);
  items.forEach((i) => record(byId.get(i.id), answers[i.id]));
  r.mistakes.forEach((id) => addMistake(byId.get(id), answers[id] == null ? 'waktu' : 'tahu'));
  db.tryouts.push({ date: today(), source: 'Aplikasi ini', scores: Object.fromEntries(r.sections.map((s) => [s.id, s.score])), passed: r.passed });
  result = { ...r, items, answers };
  db.run = null;
  save();
  go('result');
}
function resultView() {
  const scores = Object.fromEntries(result.sections.map((s) => [s.id, s.score]));
  return `${hero(result.passed ? 'trophy' : 'book', `Nilai ${result.total} dari ${result.max}`,
    `<p class="${result.passed ? 'pass' : 'fail'}">${result.passed ? 'Semua ambang batas terlampaui.' : 'Ada bagian yang belum mencapai ambang batas.'}</p>`)}
  <div class="card">${bars(scores)}</div>
  <div class="card">${result.sections.map((s) => `<div class="row"><b>${s.id}</b><span>${Math.round(s.ms / 60000)} menit (saran ${pack.sections.find((x) => x.id === s.id).minutes}), ${s.blank} kosong</span></div>`).join('')}</div>
  <h2>${result.mistakes.length} soal masuk Buku Salah</h2><p class="mute">Tandai penyebabnya agar terlihat apa yang perlu diperbaiki.</p>
  ${result.mistakes.map((id) => {
    const item = result.items.find((i) => i.id === id);
    const q = byId.get(id);
    return `<div class="card"><p class="mute">${esc(topicName(q.t))}</p><p class="q">${esc(q.q)}</p>${options(item, result.answers[id], '', true)}${explain(q)}${reasonButtons(id)}</div>`;
  }).join('')}<button class="primary full" data-do="nav:home">Selesai</button>`;
}
function reasonButtons(id) {
  const m = db.mistakes.find((x) => x.id === id);
  return m ? `<div class="row wrap" data-reasons="${id}">${Object.entries(REASONS).map(([k, v]) => `<button data-do="reason:${id}:${k}" aria-pressed="${m.reason === k}" class="${m.reason === k ? 'on' : ''}">${v}</button>`).join('')}</div>` : '';
}

// ---------- exercise and review ----------
function practiceView() {
  const stats = E.topicStats(pack, db.history);
  return `<h1>Materi dan latihan</h1><p class="mute">Pilih topik untuk membaca ringkasan materi dan mengerjakan soalnya.</p>${pack.sections.map((s) => `<h2>${esc(s.name)}</h2>${stats.filter((t) => t.section === s.id).map((t) =>
    `<button class="card full row" data-do="lesson:${t.id}"><span>${esc(t.name)}</span>${t.pct == null ? '<span class="mute">Belum dicoba</span>' : `<span class="ring" style="--p:${t.pct}">${t.pct}%</span>`}</button>`).join('')}`).join('')}`;
}
function lessonView() {
  const t = topics.find((x) => x.id === lesson);
  const start = `<button class="primary full" data-do="exercise:${t.id}">Latihan 10 soal</button>`;
  return `<div class="row"><span>${esc(pack.sections.find((s) => s.id === t.section).name)}</span><button data-do="nav:practice">Kembali</button></div>
  <h1>${esc(t.name)}</h1><p>${start}</p>
  ${t.lesson.map((b) => `<section class="card"><h2>${esc(b.h)}</h2><ul>${b.p.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`).join('')}
  <section class="card"><h2>Sumber bacaan</h2><ul>${t.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a></li>`).join('')}</ul></section>
  ${pack.reviewed ? '' : '<div class="note">Ringkasan ini dibuat AI dan belum diperiksa ahli. Bila ada yang meragukan, ikuti sumbernya.</div>'}${start}`;
}
function startExercise(topic) {
  session = { kind: 'exercise', title: topicName(topic), items: E.buildExercise(pack, topic, db.history), at: 0, good: 0, chosen: null };
  go('session');
}
function startReview() {
  const due = E.dueMistakes(db.mistakes, today()).slice(0, E.REVIEW_BATCH);
  const items = due.map((m) => (m.text ? { manual: m.id } : E.buildReview(pack, [m.id])[0]));
  session = { kind: 'review', title: 'Buku Salah', items, at: 0, good: 0, chosen: null };
  go('session');
}
function sessionView() {
  const s = session;
  if (s.at >= s.items.length)
    return `${hero(s.good === s.items.length ? 'trophy' : 'book', 'Selesai', `<p>${s.good} dari ${s.items.length} ${s.kind === 'review' ? 'sudah dikuasai pada ulangan ini' : 'dijawab dengan baik'}.</p>`)}<button class="primary full" data-do="nav:home">Kembali ke rencana</button>`;
  const item = s.items[s.at];
  const head = `<div class="row"><span>${esc(s.title)} · ${s.at + 1}/${s.items.length}</span><button data-do="nav:home">Keluar</button></div>`;
  if (item.manual) {
    const m = db.mistakes.find((x) => x.id === item.manual);
    return `${head}<p class="mute">${esc(topicName(m.t))}</p><p class="q">${esc(m.text)}</p>${s.chosen == null
      ? '<button class="primary full" data-do="reveal">Lihat jawaban</button>'
      : `<div class="card good"><p class="q">${esc(m.answer)}</p></div><div class="row"><button class="grow" data-do="self:0">Belum ingat</button><button class="grow primary" data-do="self:1">Ingat</button></div>`}`;
  }
  const q = byId.get(item.id);
  const open = s.chosen == null;
  return `${head}<p class="mute">${esc(topicName(q.t))}</p><p class="q">${esc(q.q)}</p>${options(item, s.chosen, 'pick', !open)}
  ${open ? '' : `<div class="card">${explain(q)}${E.isMistake(pack, q, s.chosen) ? reasonButtons(q.id) : ''}</div><button class="primary full" data-do="next">Berikutnya</button>`}`;
}
function settle(id, correct) {
  if (correct) session.good++;
  db.mistakes = db.mistakes.map((m) => (m.id === id ? E.reviewMistake(m, correct, today(), db.examDate) : m));
}
function pick(o) {
  const q = byId.get(session.items[session.at].id);
  const bad = E.isMistake(pack, q, o);
  session.chosen = o;
  record(q, o);
  if (session.kind === 'review') settle(q.id, !bad);
  else if (bad) addMistake(q, 'tahu');
  else session.good++;
  save();
  render();
}
function next() {
  session.at++;
  session.chosen = null;
  go('session');
}

// ---------- mistake notebook ----------
function mistakesView() {
  const open = db.mistakes.filter((m) => !m.done).sort((a, b) => (a.due < b.due ? -1 : 1));
  const due = E.dueMistakes(db.mistakes, today()).length;
  const count = (k) => open.filter((m) => m.reason === k).length;
  return `${hero('book', 'Buku Salah', `<p>${open.length} soal aktif, ${db.mistakes.length - open.length} sudah dikuasai.</p>`)}
  <button class="primary full" data-do="review" ${due ? '' : 'disabled'}>${due ? `Ulangi ${Math.min(due, E.REVIEW_BATCH)} dari ${due} soal` : 'Tidak ada yang jatuh tempo hari ini'}</button>
  ${open.length ? `<h2>Penyebab</h2><div class="card">${Object.entries(REASONS).map(([k, v]) => `<div class="row"><span>${v}</span><b>${count(k)}</b></div>`).join('')}</div>` : ''}
  <details class="card"><summary>Tambah soal dari tryout lain</summary><form data-form="mistake"><p></p>
  <label>Soal<textarea name="text" rows="3" required></textarea></label><label>Jawaban benar dan alasannya<textarea name="answer" rows="2" required></textarea></label>
  <label>Topik<select name="t">${pack.sections.map((s) => `<optgroup label="${s.id}">${s.topics.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>
  <label>Penyebab<select name="reason">${Object.entries(REASONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label><button class="primary full">Simpan</button></form></details>
  <h2>Daftar</h2>${open.map((m) => `<div class="card"><p>${esc(m.text || byId.get(m.id).q)}</p><div class="row"><span class="mute">${esc(topicName(m.t))}, ${REASONS[m.reason].toLowerCase()}. Ulangi ${fmtDate(m.due)}</span>${m.text ? `<button class="danger" data-do="remove:${m.id}">Hapus</button>` : ''}</div></div>`).join('') || '<p class="mute">Masih kosong. Kesalahan dari tryout dan latihan akan masuk otomatis.</p>'}`;
}

// ---------- scores and settings ----------
function scoresView() {
  const theme = localStorage.getItem(THEME_KEY) || 'light';
  return `<h1>Nilai</h1>${db.tryouts.map((t) => `<div class="card"><div class="row"><b>${fmtDate(t.date)}</b><span class="${t.passed ? 'pass' : 'fail'}">${t.passed ? 'Lolos ambang' : 'Belum lolos'}</span></div><p class="mute">${esc(t.source)}</p><p>${pack.sections.map((s) => `${s.id} ${t.scores[s.id]}`).join(' · ')} · Total ${pack.sections.reduce((n, s) => n + t.scores[s.id], 0)}</p></div>`).reverse().join('') || '<p class="mute">Belum ada tryout.</p>'}
  <details class="card"><summary>Catat nilai tryout lain</summary><form data-form="score"><p></p><label>Sumber<input name="source" required maxlength="60"></label><label>Tanggal<input type="date" name="date" value="${today()}" max="${today()}" required></label>
  ${pack.sections.map((s) => `<label>${s.id}<input type="number" name="${s.id}" min="0" max="${s.count * E.maxPoints(s)}" required></label>`).join('')}<button class="primary full">Simpan nilai</button></form></details>
  <h2>Tampilan</h2><div class="switch">${Object.entries(THEMES).map(([k, v]) => `<button data-do="theme:${k}" aria-pressed="${k === theme}" class="${k === theme ? 'on' : ''}">${v}</button>`).join('')}</div>
  <h2>Pengaturan</h2><form class="card" data-form="settings"><label>Tanggal ujian<input type="date" name="examDate" value="${db.examDate}" required></label>
  ${pack.sections.map((s) => `<label>Target ${s.id} (ambang ${s.pass})<input type="number" name="${s.id}" min="${s.pass}" max="${s.count * E.maxPoints(s)}" value="${db.targets[s.id]}" required></label>`).join('')}<button class="full">Simpan pengaturan</button></form>
  ${lockSettings()}
  <h2>Cadangan</h2><p class="mute">Data hanya ada di browser ini. Unduh cadangan secara berkala, terutama sebelum ganti HP atau membersihkan browser.</p>
  <div class="row wrap"><button data-do="export">Unduh cadangan</button><button data-do="import">Pulihkan cadangan</button></div><input type="file" id="file" accept=".json,application/json" hidden>
  <p class="mute credit">Ilustrasi oleh Boltbite, Ravi Sharma, dan Spencer Lalonde di LottieFiles.</p>`;
}
function lockSettings() {
  const on = localStorage.getItem(LOCK_KEY);
  return `<h2>Kunci aplikasi</h2>${on || lockable
    ? `<p class="mute">${on ? 'Kunci aktif.' : 'Minta sidik jari, wajah, atau PIN HP saat aplikasi dibuka.'} Aplikasi terkunci lagi setelah ditinggal 5 menit. Kunci ini hanya berlaku di HP ini dan tidak mengenkripsi data.</p>
  ${on ? '' : '<p class="mute">Unduh cadangan lebih dulu, untuk berjaga-jaga bila kunci tidak bisa dibuka.</p>'}<button class="full" data-do="${on ? 'lockOff' : 'lockOn'}">${on ? 'Matikan kunci' : 'Aktifkan kunci'}</button>`
    : '<p class="mute">Tidak tersedia di sini. Perlu alamat https dan HP yang memakai sidik jari, wajah, atau PIN.</p>'}`;
}
function lockView() {
  return `<h1>Aplikasi terkunci</h1><p>Gunakan sidik jari, wajah, atau PIN HP ini.</p>
  <button class="primary full" data-do="unlock">Buka kunci</button>
  <details class="card"><summary>Tidak bisa membuka?</summary><p>Satu-satunya cara lain adalah menghapus semua data di browser ini, lalu memulihkannya dari berkas cadangan di menu Nilai.</p>
  <button class="danger full" data-do="lockReset">Hapus semua data</button></details>`;
}
function exportData() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }));
  a.download = `cadangan-${pack.id}-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function importData(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  if (!data || data.packId !== pack.id || !Array.isArray(data.mistakes)) return alert('Berkas ini bukan cadangan yang cocok.');
  if (!confirm('Ganti semua data di browser ini dengan isi cadangan?')) return;
  db = data;
  save();
  go('home');
}

// ---------- shell ----------
const NAV = { home: 'Hari ini', tryout: 'Tryout', practice: 'Belajar', mistakes: 'Buku Salah', scores: 'Nilai' };
const ICONS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  tryout: 'M12 5a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9v4l3 2M9 2h6',
  practice: 'M12 7c-2-2-5-2-8-2v13c3 0 6 0 8 2 2-2 5-2 8-2V5c-3 0-6 0-8 2zM12 7v13',
  mistakes: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 9h6M9 13h4',
  scores: 'M5 20v-7M12 20V5M19 20V10',
};
const VIEWS = { home, tryout: tryoutIntro, run: runView, result: resultView, practice: practiceView, lesson: lessonView, session: sessionView, mistakes: mistakesView, scores: scoresView };

function render() {
  clearInterval(timerId);
  stopArt();
  $('#app').className = '';
  $('#app').dataset.view = locked ? 'lock' : view;
  if (locked) {
    $('#app').innerHTML = lockView();
    $('#nav').innerHTML = '';
    return;
  }
  if (view === 'run' && Date.now() >= db.run.end) return finish();
  $('#app').innerHTML = VIEWS[view]();
  $('#nav').innerHTML = NAV[view] ? Object.entries(NAV).map(([k, v]) => `<button data-do="nav:${k}" class="${k === view ? 'on' : ''}" ${k === view ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>${v}</button>`).join('') : '';
  playArt();
  if (view === 'run')
    timerId = setInterval(() => {
      if (Date.now() >= db.run.end) finish();
      else $('#timer').textContent = fmtTime(db.run.end - Date.now());
    }, 500);
}
function moveTo(i) {
  trackTime();
  db.run.at = i;
  save();
  go('run');
}
const ACTIONS = {
  nav: go,
  start: startTryout,
  // Time away from the page counts toward the clock, but not toward the open question.
  resume: () => { db.run.seen = Math.min(Date.now(), db.run.end); go('run'); },
  answer: (o) => { db.run.answers[db.run.items[db.run.at].id] = Number(o); trackTime(); save(); render(); },
  flag: () => { const id = db.run.items[db.run.at].id; db.run.flags[id] = !db.run.flags[id]; save(); render(); },
  move: (d) => moveTo(db.run.at + Number(d)),
  jump: (i) => moveTo(Number(i)),
  finish: () => {
    const blank = db.run.items.length - Object.keys(db.run.answers).length;
    if (confirm(blank ? `Masih ada ${blank} soal kosong. Tetap selesai?` : 'Selesaikan tryout?')) finish();
  },
  reason: (id, k) => {
    db.mistakes.find((m) => m.id === id).reason = k;
    save();
    document.querySelector(`[data-reasons="${id}"]`).outerHTML = reasonButtons(id);
  },
  lesson: (topic) => { lesson = topic; go('lesson'); },
  exercise: startExercise,
  review: startReview,
  pick: (o) => pick(Number(o)),
  next,
  reveal: () => { session.chosen = 0; render(); },
  self: (ok) => { settle(session.items[session.at].manual, ok === '1'); save(); next(); },
  remove: (id) => { if (confirm('Hapus soal ini dari Buku Salah?')) { db.mistakes = db.mistakes.filter((m) => m.id !== id); save(); render(); } },
  theme: (k) => {
    localStorage.setItem(THEME_KEY, k);
    applyTheme();
    render();
  },
  flipTheme: () => {
    localStorage.setItem(THEME_KEY, document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    applyTheme();
  },
  export: exportData,
  import: () => $('#file').click(),
  lockOn: async () => {
    try { localStorage.setItem(LOCK_KEY, await createLock(document.title)); } catch { return alert('Kunci belum aktif. Coba lagi.'); }
    render();
  },
  lockOff: async () => {
    try { await checkLock(localStorage.getItem(LOCK_KEY)); } catch { return alert('Kunci tetap aktif.'); }
    localStorage.removeItem(LOCK_KEY);
    render();
  },
  unlock: async () => {
    try { await checkLock(localStorage.getItem(LOCK_KEY)); } catch { return alert('Belum terbuka. Coba lagi.'); }
    locked = false;
    render();
  },
  lockReset: () => {
    if (!confirm('Hapus semua nilai, riwayat, dan Buku Salah di browser ini? Tindakan ini tidak bisa dibatalkan.')) return;
    localStorage.removeItem(KEY);
    localStorage.removeItem(LOCK_KEY);
    location.reload();
  },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (!b || b.disabled) return;
  const [name, ...args] = b.dataset.do.split(':');
  ACTIONS[name](...args);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (localStorage.getItem(LOCK_KEY) && Date.now() - hiddenAt >= RELOCK_MS) {
    locked = true;
    render();
  }
});
document.addEventListener('change', (e) => { if (e.target.id === 'file' && e.target.files[0]) importData(e.target.files[0]); });
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const nums = () => Object.fromEntries(pack.sections.map((s) => [s.id, Number(f[s.id])]));
  const kind = e.target.dataset.form;
  if (kind === 'mistake') db.mistakes.push(E.newMistake({ id: `m${Date.now()}`, ...f }, today(), db.examDate));
  if (kind === 'score') {
    const scores = nums();
    db.tryouts.push({ date: f.date, source: f.source, scores, passed: pack.sections.every((s) => scores[s.id] >= s.pass) });
    db.tryouts.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }
  if (kind === 'settings') { db.examDate = f.examDate; db.targets = nums(); }
  save();
  go(kind === 'settings' ? 'home' : view);
});

render();
