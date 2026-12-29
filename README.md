# Exam Trainer

A mobile-friendly website for practising timed exams. It runs full tryouts, remembers every mistake, and tells you what to study each day until the exam.

The first exam is **SKD CPNS 2026**, the computer-based screening test for Indonesian civil servants. The interface is in Indonesian. The engine works with any multiple-choice exam that fits the [pack format](#add-questions-or-another-exam).

> **Draft question bank.** All 376 questions and the study notes were written by AI and have not been reviewed by an expert. The TKP scoring in particular is an estimate. Use scores to find weak topics, not to predict whether you will pass.

## Run it

You need Python 3 to serve the files. There is nothing to install or build.

```bash
npm start
```

Then open <http://localhost:4173>. Opening `index.html` directly does not work, because browsers block the module and data loading it needs.

`npm start` also makes the site reachable by other devices on your network. To keep it on your own computer:

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

Run the tests with Node.js (used with version 16):

```bash
npm test
```

## How to study with it

1. Open **Nilai** and set your exam date. The default, 2 February 2027, is only the first day of the test period.
2. Take the first **Tryout**. Its result shapes the daily plan.
3. Tag the reason for each mistake: didn't know, careless, or ran out of time.
4. Each day, follow **Hari ini** from top to bottom.
5. Download a backup from **Nilai** regularly.

| Menu | What it does |
|---|---|
| Hari ini | Today's plan and the latest score |
| Tryout | A full timed exam that saves every answer |
| Belajar | Study notes for each topic with links to their sources, then ten questions explained after each answer |
| Buku Salah | Mistakes waiting for review, including ones you add from other tryouts |
| Nilai | Score history, theme, exam date, personal targets, app lock, and backups |

The app opens in its light theme. Tap the sun/moon button on **Hari ini** to switch, or go to **Nilai → Tampilan** to follow the phone's setting instead. Animations are off during a timed tryout, and everywhere if the phone is set to reduce motion.

### What decides the daily plan

- **Mistakes first.** Up to 20 due questions a day. A mistake returns after 1, 3, 7, then 14 days, and is finished after four correct reviews in a row. A wrong answer restarts it. The gaps shrink as the exam approaches.
- **Tryouts.** One every 7 days, then every 3 days in the last 16 days, and none in the last 2.
- **Weak topics.** The two lowest-scoring topics, based on the last 20 answers in each. This stops 5 days before the exam.

## The CPNS pack

A tryout has 110 questions in 100 minutes. You must reach the pass mark in **every** section; a high total does not make up for a failed one.

| Section | Questions per tryout | Pass mark | Maximum | Points per question | In the bank |
|---|---|---|---|---|---|
| TWK | 30 | 65 | 150 | 5 or 0 | 120 |
| TIU | 35 | 80 | 175 | 5 or 0 | 121 |
| TKP | 45 | 166 | 225 | 1 to 5 | 135 |

The pass marks come from [news coverage of the 2026 rules](https://www.detik.com/edu/detikpedia/d-8806303/nilai-minimum-skd-cpns-cek-ketentuan-lulusan-cum-laude-dan-diaspora) for general applicants, not from the decree itself. Check the official announcement for your own category.

Known limits of the bank:

- **Sources:** 99 of the 120 TWK questions name a source in their explanation. No TIU or TKP question does, but every topic's study notes link to their sources.
- **TKP answer order:** the official weights are not published. The rankings in the questions and study notes are estimates.
- **Repeats:** questions you have seen least come first. Three tryouts in a row share no questions, if no topic exercises are done in between. Exercises use the same questions.
- **No real exam questions:** the bank contains no leaked or recalled questions. [Sharing SKD questions is reportedly banned](https://economy.okezone.com/read/2024/10/29/320/3079868/bocorkan-soal-skd-cpns-langsung-didiskualifikasi?page=all) and can lead to disqualification, so please don't contribute any.

## Your data

Progress stays in your browser's `localStorage`. There is no account, server database, or tracking. Clearing browser data or changing phones erases it, so use **Unduh cadangan** to save a copy and **Pulihkan cadangan** to restore it.

### App lock

**Nilai → Kunci aplikasi** makes the app ask for the phone's fingerprint, face, or PIN when it opens, and again after 5 minutes away. It is off by default, and each device has its own lock.

- **It is a screen lock, not access control.** It deters someone holding the phone. It does not encrypt saved data, and anyone with the web address can still open the app on their own device. Restricting who can open the site has to be done by the web host.
- **It needs HTTPS**, or `http://localhost:4173` on your own computer. It is not available through a plain `http://` network address or `127.0.0.1`.
- **If it can't be unlocked**, the only way back in is to erase the app's data in that browser and restore a backup. Download one before turning the lock on.

## Project structure

| File | Purpose |
|---|---|
| `engine.js` | Scoring, question selection, review schedule, and daily plan. Knows nothing about CPNS. |
| `app.js` | Screens, saved data, and user actions |
| `lock.js` | Fingerprint, face, or PIN lock |
| `mask.js`, `tools/mask-pack.js` | Scramble and unscramble the question pack |
| `packs/cpns-skd.dat` | Exam rules, study notes, and questions, scrambled |
| `art.js`, `art/` | Illustrations and the code that plays them |
| `vendor/` | The lottie-web animation player |
| `test/engine.test.js` | Tests for the engine and the CPNS pack |
| `index.html`, `style.css` | Page shell and styling |

It is plain JavaScript with nothing to install or build, so any static web host can serve it. The animation player is included, so the site loads nothing from other companies.

## Add questions or another exam

The app loads a scrambled pack, so questions can't be read at a glance or picked up by search engines. **This is masking, not encryption:** the key is in `mask.js`, and anyone technical can undo it.

1. Run `npm run unmask` to create a readable `packs/cpns-skd.json`. Git ignores this file, so it is never published.
2. Edit it.
3. Run `npm run mask` to update `packs/cpns-skd.dat`, then `npm test`.

`unmask` overwrites the `.json`, so don't run it if you have edits you haven't masked yet.

Each entry in `questions` looks like this:

```json
{
  "id": "nas1",
  "t": "nas",
  "q": "Ikrar Sumpah Pemuda pada 28 Oktober 1928 merupakan hasil dari ...",
  "o": ["Kongres Pemuda II", "Kongres Pemuda I", "Kongres Budi Utomo", "Sidang BPUPKI", "Rapat PPKI"],
  "e": "Kongres Pemuda II berlangsung 27–28 Oktober 1928 dan menghasilkan Sumpah Pemuda.",
  "s": "Wikipedia bahasa Indonesia: Kongres Pemuda"
}
```

| Field | Meaning |
|---|---|
| `id` | Unique ID. Never change or remove one people have used; saved progress refers to it. |
| `t` | Topic ID |
| `q` | Question text |
| `o` | Options, **best answer first**. The app shuffles them on screen. |
| `e` | Explanation |
| `s` | Source (optional) |

Each section sets the rules:

| Field | Meaning |
|---|---|
| `count` | Questions per tryout. Must equal the sum of its topics' `count` values. |
| `points` | Points for each option, in the same order as `o`: `[5,0,0,0,0]` for one right answer, `[5,4,3,2,1]` for ranked answers |
| `pass`, `target` | Pass mark and the default personal target |
| `reviewBelow` | Answers earning fewer points than this go to Buku Salah |
| `minutes` | Suggested time, shown as guidance only |

Each topic has its study notes:

| Field | Meaning |
|---|---|
| `lesson` | A list of blocks, each with a heading `h` and a list of points `p`. Plain text only. |
| `sources` | A list of links, each with a `name` and an `https` `url` |

Write notes in your own words and link to the source instead of copying it.

At the top level, `minutes` is the real time limit, `defaultExamDate` is the starting exam date, and `"reviewed": false` shows the draft warning.

For another exam, create a new `.json` file in `packs/` with its own `id`, run `npm run mask`, and point `PACK_URL` in `app.js` to the new `.dat` file. The app loads one pack at a time; there is no exam picker yet. Questions are text only, with no images.

Run `npm test` after every change to the CPNS pack. It checks for duplicates, missing fields, wrong option counts, and topics without study notes, and that always picking the longest or shortest TKP answer cannot pass. It does not check whether an answer or a study note is correct.

## Not built yet

- Expert review of the questions, study notes, and TKP scoring
- An AI tutor that uses your own model key
- More exams and an exam picker

## License

The **code** is under the [Apache License 2.0](LICENSE). Three parts are not (see [NOTICE](NOTICE)):

- **Question bank and study notes** (`packs/`): all rights reserved. Please don't copy, publish, or sell them.
- **Illustrations** (`art/`): by Boltbite, Ravi Sharma, and Spencer Lalonde on LottieFiles, under the [Lottie Simple License](art/LICENSE.md).
- **lottie-web** (`vendor/`): under the [MIT License](vendor/lottie-web-LICENSE.md).
