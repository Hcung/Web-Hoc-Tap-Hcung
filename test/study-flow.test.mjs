import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInContext, createContext } from 'node:vm';

const file = (name) => readFileSync(new URL(`../docs/${name}.js`, import.meta.url), 'utf8');
const data = (name) => {
  const source = file(`data/${name}`);
  return JSON.parse(source.slice(source.indexOf('['), source.lastIndexOf(']') + 1));
};
const bank = data('bank');
const index = data('exam-index');
const papers = ['hoa', 'sinh', 'toan', 'vatly'].flatMap((subject) => data(`exam-${subject}`));

// Run the same classic scripts as the static app. No network, real account or browser storage.
function study() {
  const store = new Map();
  const account = { username: 'hoc-sinh', server: false };
  const scripts = [];
  const sandbox = createContext({
    crypto, console, setTimeout, clearTimeout, clearInterval,
    localStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    Accounts: { current: () => account, hasLocalUser: () => true },
    window: { BANK: bank, EXAM_INDEX: index, addEventListener() {} },
    document: { createElement: () => ({}), head: { appendChild: (s) => scripts.push(s) }, getElementById: () => null },
  });
  for (const name of ['data', 'core', 'paper-a4', 'ranking', 'study', 'practice', 'question-nav', 'app']) runInContext(file(name), sandbox, { filename: name });
  const api = runInContext(`
    paint = () => {}; toast = () => {};
    ({ Grade, Progress, Proctor, Data, PaperA4, ExamDraft, Nav, State, prepareForExam, generateExam,
       restorePaper, resumeExamDraft, startExam, saveExamDraft, reviewQuestions, openWrongReview, advanceReview, openLesson })
  `, sandbox);
  return { ...api, scripts, account, store, sandbox };
}

test('all source questions grade their answer, including E, trailing dots and separated true/false', () => {
  const { Grade, prepareForExam } = study();
  const questions = [...bank, ...papers.flatMap((p) => p.questions)];
  const normalize = (q) => q.type === 'mcq' ? q.answer.trim()[0] : q.type === 'true_false' ? q.answer.replaceAll('-', '') : q.answer;
  for (const q of questions) {
    assert.equal(Grade.check(q.type, q.answer, normalize(q)), true, q.id);
    assert.equal(Grade.check(q.type, q.answer, ''), false, q.id);
    if (q.type !== 'mcq') continue;
    const before = JSON.stringify(q);
    const shuffled = prepareForExam(q, true);
    assert.equal(shuffled.options[shuffled.answer], q.options[normalize(q)], q.id);
    assert.equal(Grade.check(q.type, shuffled.answer, shuffled.answer), true);
    assert.equal(JSON.stringify(q), before);
  }
  for (const paper of papers) {
    const correct = Object.fromEntries(paper.questions.map((q) => [q.id, normalize(q)]));
    assert.equal(Grade.paper(paper.questions, correct).raw, 10, paper.id);
    assert.equal(Grade.paper(paper.questions, {}).raw, 0, paper.id);
  }
  assert.equal(Grade.check('mcq', 'E.', 'e'), true);
  assert.equal(Grade.check('true_false', 'Đ-S-Đ-S', 'DSDSĐ'), false);
  const duplicate = { type: 'mcq', options: { A: 'same', B: 'same', C: 'other' }, answer: 'B.' };
  assert.equal(prepareForExam(duplicate, false, 'CAB').answer, 'C');
});

test('short responses compare quantities, not prefixes of fractions, lists or ratios', () => {
  const { Grade } = study();
  for (const [expected, input] of [['≈ 9,8 (m/s²)', '9.8'], ['20%', '20'], ['0', 0], ['−12,5', '-12.5'], ['100 phút', '100.4 phút']]) {
    assert.equal(Grade.check('short_answer', expected, input), true, expected);
  }
  for (const [expected, input] of [['1/4', '1'], ['10^8', '10'], ['1:1', '1'], ['2,4,5,6', '2.4'], ['(1), (6)', '(1), (5)'], ['0.001', '0'], ['10', '10kg'], ['100 phút', '100 giây'], ['', ''], ['9,8 (m/s²)', '9,8 (kg)']]) {
    assert.equal(Grade.check('short_answer', expected, input), false, expected);
  }
});

test('paper loader deduplicates, survives A → B → A, and retries after failed loads', async () => {
  const { Data, scripts, sandbox } = study();
  const first = Data.loadPapers('hoa');
  const same = Data.loadPapers('hoa');
  const second = Data.loadPapers('sinh');
  assert.equal(scripts.length, 2);
  const chemistry = papers.filter((p) => p.subject === 'hoa');
  const biology = papers.filter((p) => p.subject === 'sinh');
  sandbox.window.EXAM_PART = chemistry;
  scripts[0].onload();
  sandbox.window.EXAM_PART = biology;
  scripts[1].onload();
  assert.equal(await first, chemistry);
  assert.equal(await same, chemistry);
  assert.equal(await second, biology);
  assert.equal(await Data.loadPapers('hoa'), chemistry);
  assert.equal(Data.paper(chemistry[0].id), chemistry[0]);
  assert.equal(Data.paper(biology[0].id), biology[0]);
  const failed = Data.loadPapers('toan');
  scripts[2].onerror();
  await assert.rejects(failed);
  const wrongSubject = Data.loadPapers('toan');
  scripts[3].onload();
  await assert.rejects(wrongSubject);
  const retried = Data.loadPapers('toan');
  sandbox.window.EXAM_PART = papers.filter((p) => p.subject === 'toan');
  scripts[4].onload();
  assert.equal((await retried)[0].subject, 'toan');
  assert.equal((await Data.loadPapers('su')).length, 0);
});

test('A4 keeps answer choices, all four statements and the short-answer section', () => {
  const { PaperA4 } = study();
  const sample = [bank.find((q) => q.answer === 'E'), bank.find((q) => q.type === 'true_false'), bank.find((q) => q.type === 'short_answer')];
  const html = PaperA4.render({ questions: sample });
  assert.equal(html.match(/a4-opt-key/g).length, 5);
  assert.equal(html.match(/a4-tf-k/g).length, 4);
  assert.ok(html.includes('a4-answer-line'));
  const pages = PaperA4.buildPlan({ questions: Array(24).fill(sample[0]) });
  assert.ok(pages.every((page) => page.reduce((n, part) => n + (part.items?.length ?? 1), 0) <= 12));
});

test('progress separates local and server accounts, awards only once, and counts per subject', () => {
  const { Progress, store, account, sandbox } = study();
  const legacy = Progress.storageKey();
  assert.equal(Progress.finishLesson('toan', 'Góc', true), 0.2);
  assert.equal(Progress.finishLesson('toan', 'Góc', true), 0);
  assert.equal(Progress.finishLesson('toan', 'Số', false), 0);
  account.server = true;
  assert.notEqual(Progress.storageKey(), legacy);
  assert.equal(Progress.load().points, 0);
  assert.equal(Progress.recordPaper('one', 'hoa', 'basic', 10, true).outOf10, 6);
  assert.equal(Progress.state('hoa').advancedOpen, false);
  assert.equal(Progress.finishPaper('one', 6), 0.6);
  Progress.recordPaper('one', 'hoa', 'basic', 8.5, false);
  assert.equal(Progress.finishPaper('one', 8.5), 0);
  assert.equal(Progress.state('hoa').advancedOpen, true);
  Progress.recordPaper('two', 'toan', 'advanced', 10, false);
  assert.equal(Progress.state('toan').advancedOpen, false);
  assert.equal(Progress.state('hoa').papers, 1);
  assert.equal(Progress.state('').papers, 2);
  account.server = false;
  assert.equal(Progress.save(), false);
  assert.equal(Progress.load().points, 0.2);
  assert.equal(Progress.state('').papers, 0);
  account.username = 'older-online';
  account.server = true;
  sandbox.Accounts.hasLocalUser = () => false;
  const old = `${Progress.KEY}:${account.username}`;
  store.set(old, JSON.stringify({ points: 1.75, papers: { [index[0].id]: { score: '7.5' } } }));
  assert.equal(Progress.state(index[0].subject).papers, 1);
  assert.equal(Progress.load().points, 1.75);
  assert.equal(store.has(old), false);
  assert.equal(store.has(Progress.storageKey()), true);
});

test('a generated paper survives reload with the exact order, answers and monitoring state', async () => {
  const { State, Nav, account, ExamDraft, Proctor, generateExam, saveExamDraft, resumeExamDraft, restorePaper, Progress } = study();
  Object.assign(Nav, { track: 'tn', subject: 'hoa', stage: 'basic' });
  State.genCount = 40;
  generateExam('hoa', 'basic');
  const original = State.exam;
  const ids = original.paper.questions.map((q) => q.id);
  assert.equal(new Set(ids).size, 40);
  const first = original.paper.questions[0];
  const partial = first.type === 'true_false';
  original.answers[first.id] = partial ? 'Đ?S?' : first.type === 'mcq' ? 'A' : '0';
  Proctor.signals.hidden = 4;
  assert.equal(saveExamDraft(), true);
  const draft = ExamDraft.read();
  assert.equal(draft.answered, partial ? 0 : 1);
  assert.equal(draft.total, 40);
  assert.equal(JSON.stringify(draft).includes('"stem"'), false);
  assert.equal(await restorePaper({ ...draft, ids: ['obsolete', ...ids.slice(1)] }), null);
  account.username = 'another-pupil';
  assert.equal(ExamDraft.read(), null);
  assert.equal(saveExamDraft(), false);
  account.username = 'hoc-sinh';
  State.exam = null;
  Nav.track = Nav.subject = Nav.stage = '';
  Proctor.reset();
  await resumeExamDraft();
  assert.equal(Nav.track, 'tn');
  assert.equal(JSON.stringify(State.exam.paper), JSON.stringify(original.paper));
  assert.equal(JSON.stringify(State.exam.answers), JSON.stringify(original.answers));
  assert.equal(State.exam.started, original.started);
  assert.equal(Proctor.flagged(), true);
  assert.equal(ExamDraft.clear({ id: 'different', started: draft.started }), false);
  Progress.reset();
  assert.equal(ExamDraft.read(), null);
  assert.equal(saveExamDraft(), false, 'an old tab cannot revive a cleared draft');
});

test('fixed paper restores partial true/false marks and rejects a changed question list', async () => {
  const { State, Nav, Data, ExamDraft, saveExamDraft, startExam, restorePaper, resumeExamDraft, sandbox } = study();
  const paper = papers.find((p) => p.tier === 'basic' && p.questions.some((q) => q.type === 'true_false'));
  const tf = paper.questions.find((q) => q.type === 'true_false');
  Object.assign(Nav, { track: 'tonghop', subject: paper.subject, stage: paper.tier });
  Data.loaded[paper.subject] = [paper];
  startExam(paper);
  State.exam.answers[tf.id] = '?SĐ?';
  assert.equal(saveExamDraft(), true);
  const d = ExamDraft.read();
  assert.equal(d.answered, 0);
  assert.equal(await restorePaper({ ...d, ids: d.ids.toReversed() }), null);
  State.exam = null;
  sandbox.confirm = () => false;
  startExam(papers.find((p) => p.id !== d.id && p.tier === 'basic'));
  assert.equal(State.exam, null);
  await resumeExamDraft();
  assert.equal(State.exam.paper, paper);
  assert.equal(State.exam.answers[tf.id], '?SĐ?');
  assert.ok(ExamDraft.clear(d));
});

test('chapter and wrong-question review use a finite queue in the active subject and term', () => {
  const { State, Nav, Progress, reviewQuestions, openWrongReview, advanceReview, openLesson } = study();
  Object.assign(Nav, { track: 'hk1', subject: 'toan', stage: 'chapter' });
  const sample = bank.filter((q) => q.subject === 'toan' && q.term === 'hk1').slice(0, 2);
  const others = [bank.find((q) => q.subject === 'toan' && q.term === 'hk2'), bank.find((q) => q.subject === 'hoa')];
  for (const q of [...sample, ...others]) Progress.markWrong(q, q.subject, q.topic);
  Progress.markWrong({ id: 'obsolete' }, 'toan', 'Số');
  assert.equal(reviewQuestions('toan').length, 2);
  openWrongReview('toan');
  const first = State.question;
  Progress.markWrong(first, first.subject, first.topic);
  advanceReview();
  assert.notEqual(first.id, State.question.id);
  Progress.clearWrong(State.question.id, State.question.subject, State.question.topic);
  advanceReview();
  assert.equal(State.question, null);
  assert.equal(State.wrongMode, false);
  assert.equal(reviewQuestions('toan').length, 1);
  openLesson('toan', first.topic);
  const queue = State.reviewQueue.items;
  assert.ok(queue.every((q) => q.term === 'hk1' && q.topic === first.topic));
  assert.equal(new Set(queue.map((q) => q.id)).size, queue.length);
  for (const q of queue) { assert.equal(State.question.id, q.id); advanceReview(); }
  assert.equal(State.question, null);
});

// Leave reward producers and the outgoing queue intact; only replace the DOM and the receiving transport.
function rewards() {
  const fixture = study();
  const { sandbox, account } = fixture;
  const node = () => ({
    classList: { add() {}, remove() {}, toggle() {} },
    listeners: {}, children: [], style: {},
    appendChild(child) { this.children.push(child); return child; },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    click() { this.listeners.click?.(); },
    setAttribute(key, value) { this[key] = value; },
    querySelectorAll() { return []; },
  });
  const root = node();
  sandbox.document.createElement = node;
  sandbox.document.querySelector = () => root;
  sandbox.document.body = node();
  sandbox.window.scrollTo = () => {};
  sandbox.confirm = () => true;
  Object.assign(account, { server: true, points: 5 });
  Object.assign(sandbox.Accounts, { token: () => 'test', offline: false, api: 'test' });
  runInContext(file('sync'), sandbox);
  const api = runInContext(`
    ServerSync.schedule = () => {}; paintPoints = () => {};
    ({ ServerSync, answer, submitExam, startSprint, finishSprint, awardEnglish, enPointKey, currentPoints, renderPaperQuestion })
  `, sandbox);
  return { ...fixture, ...api };
}

test('mastery, sprint and English points match stable outbound events and are not added twice', async () => {
  const { sandbox, account, State, Nav, Progress, ServerSync, ExamDraft, answer, startExam, submitExam,
    startSprint, finishSprint, awardEnglish, currentPoints } = rewards();
  const question = bank.find((q) => q.type === 'short_answer');
  State.question = question;
  answer(question.answer);
  State.answered = false;
  answer(question.answer);
  const paper = papers.find((p) => p.tier === 'basic');
  Object.assign(Nav, { track: 'tonghop', subject: paper.subject, stage: 'basic' });
  for (let attempt = 0; attempt < 2; attempt++) {
    startExam(paper);
    for (const q of paper.questions) State.exam.answers[q.id] = q.type === 'mcq' ? q.answer[0] : q.answer;
    submitExam({});
    submitExam({});
    assert.equal(ExamDraft.read(), null);
    assert.equal(Progress.load().papers[paper.id].mastery, 1);
  }
  startSprint('toan');
  assert.equal(State.sprint.seconds, 240);
  assert.equal(State.sprint.questions.length, 10);
  for (const q of State.sprint.questions) State.sprintAnswers[q.id] = q.answer;
  finishSprint();
  finishSprint();
  assert.equal(Progress.load().sprints.length, 1);
  const term = data('vocab')[0];
  const grammar = data('grammar')[0];
  for (const [item, kind] of [[term, 'vocab'], [grammar, 'grammar']]) {
    assert.equal(awardEnglish(item, kind), 0.05);
    assert.equal(awardEnglish(item, kind), 0);
  }
  assert.equal(Progress.load().points, 2.3);
  assert.equal(currentPoints(), 5, 'only confirmed points are ranked');
  assert.equal(ServerSync.queue().length, 5);
  assert.equal(ServerSync.queue().reduce((n, event) => n + Math.round(event.value * 100), 0), 230);
  sandbox.Accounts.pushProgress = async () => null;
  await ServerSync.flush();
  assert.equal(currentPoints(), 5);
  assert.equal(ServerSync.queue().length, 5, 'no acknowledgement means the batch is still pending');
  const batch = [];
  sandbox.Accounts.pushProgress = async (payload) => {
    batch.push(payload);
    account.points = 7.3;
    return { points: account.points, resultsAcknowledged: payload.results.map(r => r.id) };
  };
  await ServerSync.flush();
  assert.equal(batch.length, 1);
  const [{ events, lessons, papers: submitted, best }] = batch;
  assert.deepEqual([lessons, submitted, best], [1, 1, 10]);
  assert.deepEqual(Array.from(events, (e) => [e.kind, e.subject, e.id, e.value]), [
    ['lesson', question.subject, `lesson:${question.subject}:${question.topic}`, 0.2],
    ['paper', paper.subject, `paper:${paper.id}`, 1],
    ['sprint', 'toan', `sprint:toan:${Progress.load().sprints[0].at}`, 1],
    ['english', 'anh', `en_vocab:${term.word}`, 0.05],
    ['english', 'anh', `en_grammar:${grammar.id}`, 0.05],
  ]);
  assert.equal(ServerSync.queue().length, 0);
  assert.equal(currentPoints(), 7.3);
  assert.equal(Progress.load().points, 2.3, 'local study history does not get added again');
  await ServerSync.flush();
  assert.equal(batch.length, 1);
});

test('English reward IDs stay unique after truncation and the shared daily cap is 2 points', () => {
  const { Progress, ServerSync, awardEnglish, enPointKey } = rewards();
  const vocab = data('vocab');
  const grammar = data('grammar');
  const keys = [...vocab.map((q) => enPointKey('vocab', q.word)), ...grammar.map((q) => enPointKey('grammar', q.id))];
  assert.equal(new Set(keys).size, keys.length);
  const ids = new Set([...keys, ...index.map((p) => `paper:${p.id}`),
    ...bank.map((q) => `lesson:${q.subject}:${q.topic}`)]);
  assert.equal(new Set([...ids].map((id) => id.slice(0, 64))).size, ids.size, 'server trims event IDs to 64 characters');
  for (const q of vocab.slice(0, 20)) awardEnglish(q, 'vocab');
  for (const q of grammar.slice(0, 21)) awardEnglish(q, 'grammar');
  assert.equal(Progress.load().enToday.points, 2);
  assert.equal(Progress.load().points, 2);
  assert.equal(ServerSync.queue().length, 40);
});

test('restored answer controls are selected, and partial true/false entries retain existing marks', () => {
  const { renderPaperQuestion } = rewards();
  const q = bank.find((q) => q.type === 'true_false');
  let latest;
  const item = renderPaperQuestion(q, 0, '?SĐ?', (answer) => { latest = answer; });
  const rows = item.children.at(-1).children;
  const choices = (n) => rows[n].children.at(-1).children;
  assert.equal(choices(1)[1]['aria-pressed'], 'true');
  assert.equal(choices(2)[0]['aria-pressed'], 'true');
  choices(0)[0].click();
  choices(3)[1].click();
  assert.equal(latest, 'ĐSĐS');
  const five = bank.find((q) => q.answer === 'E');
  const mcq = renderPaperQuestion(five, 1, 'E', (answer) => { latest = answer; });
  const buttons = mcq.children.at(-1).children;
  assert.equal(buttons[4]['aria-pressed'], 'true');
  buttons[0].click();
  assert.equal(latest, 'A');
  assert.equal(buttons[4]['aria-pressed'], 'false');
  const input = renderPaperQuestion(bank.find((q) => q.type === 'short_answer'), 2, '0', () => {});
  assert.equal(input.children.at(-1).value, '0');
});

test('all generated sizes and tiers use distinct questions with available diagrams', () => {
  const { Nav, State, Progress, generateExam, sandbox } = study();
  const examPool = runInContext('examPool', sandbox);
  for (const subject of ['hoa', 'sinh', 'toan', 'vatly']) {
    Progress.recordPaper(`base-${subject}`, subject, 'basic', 8.5, false);
    const sprint = examPool(subject, true);
    assert.ok(sprint.length >= 10 && sprint.every((q) => q.type !== 'true_false' && !q.needsFigure));
    for (const stage of ['basic', 'advanced']) {
      Object.assign(Nav, { track: 'tn', subject, stage });
      for (const count of [10, 20, 30, 40]) {
        State.genCount = count;
        State.genShuffle = false;
        generateExam(subject, stage);
        const { questions } = State.exam.paper;
        assert.equal(questions.length, count);
        assert.equal(new Set(questions.map((q) => q.id)).size, count);
        for (const q of questions) {
          assert.equal(q.subject, subject);
          assert.ok(!q.needsFigure);
          assert.equal(q.answer, bank.find((source) => source.id === q.id).answer);
        }
      }
    }
  }
});

test('a partial true/false response is unanswered and mixed weights share one denominator', () => {
  const { Grade } = study();
  const qs = ['mcq', 'true_false', 'short_answer'].map((type) => bank.find((q) => q.type === type));
  const answers = { [qs[0].id]: qs[0].answer, [qs[1].id]: 'ĐS?S', [qs[2].id]: qs[2].answer };
  const result = Grade.paper(qs, answers);
  assert.equal(result.answered, 2);
  assert.equal(result.correct, 2);
  assert.equal(result.raw, (0.5 + 0.75) / (0.5 + 1 + 0.75) * 10);
});

test('generator and arena labels match selectable questions and available lengths', () => {
  const { sandbox } = rewards();
  const { renderExamGenerator, renderArena, examPool } = runInContext('({ renderExamGenerator, renderArena, examPool })', sandbox);
  const arena = sandbox.document.createElement('div');
  renderArena(arena);
  const picks = arena.children.find((n) => n.className === 'pick-row').children;
  for (const [i, subject] of ['hoa', 'sinh', 'toan', 'vatly'].entries()) {
    const generator = sandbox.document.createElement('div');
    renderExamGenerator(generator, subject, 'basic');
    const available = examPool(subject).length;
    const sprint = examPool(subject, true).length;
    assert.ok(generator.children.some((n) => n.innerHTML?.includes(`>${available} câu môn `)), subject);
    assert.ok(picks[i].innerHTML.includes(`>${sprint} câu<`), subject);
    const sizes = generator.children[0].children[0].children.map((b) => Number.parseInt(b.innerHTML, 10));
    assert.deepEqual(sizes, [10, 20, 30, 40]);
    assert.ok(sizes.every((n) => n <= available));
  }
});
