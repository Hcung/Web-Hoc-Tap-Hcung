import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const file = (name) => readFileSync(new URL(`../docs/${name}.js`, import.meta.url), 'utf8');
function dataset(name) {
  const js = file(`data/${name}`);
  return JSON.parse(js.slice(js.indexOf('['), js.lastIndexOf(']') + 1));
}
const bank = dataset('bank');
const index = dataset('exam-index');

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.events = {};
    this.selectors = {};
    this.isConnected = true;
    this.value = '';
    this.innerHTML = '';
  }
  appendChild(n) { this.children.push(n); return n; }
  replaceChildren(...children) { this.children = children; }
  addEventListener(name, callback) { this.events[name] = callback; }
  setAttribute(name, value) { this[name] = value; }
  querySelector(key) { return this.selectors[key] ||= new Element(key); }
  querySelectorAll(key) { return key === 'button' ? this.children : []; }
  get childElementCount() { return this.children.length; }
  focus() { this.focused = true; }
  scrollIntoView() { this.scrolled = true; }
}

function fixture() {
  const c = createContext({
    window: { addEventListener() {}, EXAM_INDEX: index, BANK: bank },
    document: { createElement: (tag) => new Element(tag) },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, crypto,
  });
  for (const name of ['data', 'core', 'study', 'practice', 'app']) runInContext(file(name), c, { filename: name });
  const api = runInContext('({Practice, PaperPicker, Grade, Nav, Data, Progress, ExamDraft, prepareForExam, loadPapers})', c);
  return { ...api, c };
}

test('feedback chỉ giải thích các ý đúng phần người học làm sai, lời giải đầy đủ nằm trong disclosure', () => {
  const { Practice } = fixture();
  const q = { type: 'true_false', answer: 'Đ-S-Đ-S', statements: [...'abcd'].map((key) => ({ key })),
    explain: 'a) Đúng: Nhiệt độ tăng.\nb) Sai: Áp suất giảm vì thể tích tăng.\nc) Đúng: Khí nhận nhiệt.\nd) Sai: Nhiệt độ không đổi.' };
  const panel = Practice.feedback(q, 'ĐĐĐĐ', false);
  const [, answer, disclosure] = panel.children;
  assert.equal(answer.children[1].children.length, 4);
  assert.match(answer.children.at(-1).innerHTML, /b\) Sai: Áp suất giảm/);
  assert.match(answer.children.at(-1).innerHTML, /d\) Sai: Nhiệt độ không đổi/);
  assert.ok(!answer.children.at(-1).innerHTML.includes('Nhiệt độ tăng'));
  assert.equal(disclosure.childElementCount, 1);
  disclosure.open = true;
  disclosure.events.toggle();
  disclosure.events.toggle();
  assert.equal(disclosure.childElementCount, 2);
  assert.equal(disclosure.children[1].innerHTML, q.explain);
});

test('MCQ explanation focuses on the selected option instead of the whole source paragraph', () => {
  const { Practice } = fixture();
  const q = { type: 'mcq', answer: 'A', options: {
    A: 'Bành trướng là chiếm một phần thể tích của bình chứa.',
    B: 'Khi áp suất tăng thì thể tích giảm.', C: 'Chất khí dễ nén.', D: 'Khối lượng riêng nhỏ.'
  }, explain: 'Tính chất bành trướng của chất khí là luôn chiếm toàn bộ thể tích của bình chứa (không phải chỉ chiếm một phần). Các ý còn lại đều đúng.' };
  const result = Practice.solution(q, 'A');
  assert.match(result.short, /chiếm toàn bộ thể tích/);
  assert.doesNotMatch(result.short, /Các ý còn lại/);
  assert.ok(result.source.includes('Các ý còn lại'));
});

test('response labels follow the actual shuffled option, not letters in formulas or gene names', () => {
  const { Practice, prepareForExam } = fixture();
  const source = { type: 'mcq', options: { A: 'x', B: 'y', C: 'z', D: 't' }, answer: 'B.',
    explain: 'Đáp án đúng là B. Gene B không đổi. Phương án C dùng $A + B$.',
    optionExplanations: { B: 'Lý do dành cho B.', C: 'Giải thích khác.' } };
  const mixed = prepareForExam(source, true, 'BCDA');
  const result = Practice.solution(mixed, 'D');
  assert.equal(result.answer, 'A. y');
  assert.equal(result.given, 'D. x');
  assert.equal(result.source, 'Đáp án đúng là A. Gene B không đổi. Phương án B dùng $A + B$.');
  assert.equal(Object.keys(result.notes).length, 1);
  assert.equal(Practice.solution(source, 'C').short, 'Phương án bạn chọn (C): Giải thích khác.');
  assert.equal(Practice.solution(prepareForExam(source, false), 'C').notes.C, source.optionExplanations.C);
  assert.equal(source.answer, 'B.');
});

test('math is never sliced into a partial expression and long or blank solutions are not invented', () => {
  const { Practice } = fixture();
  const formula = '$$a = 2.5 \\cdot b. \\quad c = d$$';
  assert.equal(Practice.excerpt(`Kết quả ${formula}.\nBước sau.`), `Kết quả ${formula}.`);
  const long = `$${'a+'.repeat(120)}b$`;
  const result = Practice.solution({ type: 'short_answer', answer: '1', explain: long }, '');
  assert.equal(result.short, '');
  assert.equal(result.more, true);
  assert.equal(result.source, long);
  const noSource = Practice.solution({ type: 'mcq', answer: 'A.', options: { A: 'Có' }, explain: '...' }, '');
  assert.equal(noSource.answer, 'A. Có');
  assert.equal(noSource.short, '');
  assert.equal(noSource.more, false);
  for (const q of bank) {
    const { short, more, source } = Practice.solution(q, '');
    assert.equal((short.match(/\$/g) || []).length % 2, 0, q.id);
    assert.ok(short.length <= 210, q.id);
    assert.ok(short || more || !source, q.id);
  }
});

test('grammar error identifies the erroneous part and vocabulary uses the supplied example', () => {
  const { Practice } = fixture();
  const grammar = dataset('grammar').find((g) => g.shell === 'error');
  const answer = Practice.feedback(grammar, '', null);
  assert.match(answer.children[1].children[0].innerHTML, /Phần có lỗi/);
  assert.ok(!answer.className.includes('bad'));
  const vocabulary = { word: 'river', answer: 'A', options: { A: 'sông', B: 'biển' }, example: 'A & B crossed the river.' };
  const panel = Practice.feedback(vocabulary, 'B', false);
  assert.ok(panel.children[1].children[0].innerHTML.includes('A. sông'));
  assert.ok(panel.children[1].children[1].innerHTML.includes('A &amp; B crossed the river.'));
});

test('Vietnamese search handles accents, punctuation, author, topic and status together', () => {
  const { PaperPicker: p } = fixture();
  const rows = [
    { id: 'a', title: 'Đề số 02 – Chương IV', subject: 'hoa', term: 'hk1', author: 'Cô Thảo', topic: 'Dẫn xuất' },
    { id: 'b', title: 'Đề số 01', subject: 'hoa', term: 'hk1', author: 'Cô Thảo' },
    { id: 'c', title: 'Đề số 02', subject: 'hoa', term: 'hk2', author: 'Thầy Bá' },
  ];
  const entries = p.entries(rows, { b: { score: 0 }, c: { score: 8 } }, { id: 'c', subject: 'hoa', answered: 3 });
  assert.equal(p.page(entries, { query: 'THAO chuong-iv de 02 dan xuat', term: 'hk1', status: 'new' }).rows[0].paper.id, 'a');
  assert.equal(p.page(entries, { query: 'ĐỀ', status: 'done' }).rows[0].paper.id, 'b');
  assert.equal(p.page(entries, { query: 'hoc ky 2', status: 'draft' }).rows[0].paper.id, 'c');
  const none = p.page(entries, { query: 'Chưa có đề này' });
  assert.deepEqual([none.total, none.first, none.last, none.page, none.pages], [0, 0, 0, 0, 0]);
});

test('all catalog pages have exact counts without duplicate or inaccessible papers', () => {
  const { PaperPicker: p } = fixture();
  for (const subject of new Set(index.map((item) => item.subject))) {
    for (const tier of ['basic', 'advanced']) {
      const papers = index.filter((item) => item.subject === subject && item.tier === tier);
      const entries = p.entries(papers, {}, null);
      const last = p.page(entries, { page: 999 });
      assert.equal(last.page, Math.ceil(papers.length / 12));
      assert.equal(last.last, papers.length);
      const ids = [];
      for (let page = 1; page <= last.page; page++) {
        const result = p.page(entries, { page });
        assert.equal(result.first, ids.length + 1);
        assert.equal(result.rows.length, result.last - result.first + 1);
        ids.push(...result.rows.map(({ paper }) => paper.id));
      }
      assert.deepEqual(ids, papers.map((paper) => paper.id));
    }
  }
});

test('picker filters and pages without fetching full papers; resume opens the stored attempt', async () => {
  const { c, Data, Nav, ExamDraft, Progress, loadPapers } = fixture();
  const papers = index.filter((p) => p.subject === 'hoa' && p.tier === 'basic');
  const draft = { id: papers[1].id, subject: 'hoa', answered: 3, started: 100 };
  ExamDraft.read = () => draft;
  Progress.load().papers[papers[0].id] = { score: 7 };
  let loads = 0, resumes = 0, started = '';
  Data.loadPapers = async () => { loads++; return papers.map((p) => ({ ...p, questions: [{}] })); };
  c.startExam = (p) => { started = p.id; };
  c.resumeExamDraft = () => { resumes++; };
  const picker = new Element('section');
  const pager = picker.querySelector('.paper-pager');
  pager.children = [new Element('prev'), new Element('next')];
  Nav.track = 'tonghop';
  await loadPapers(picker, 'hoa', 'basic', '');
  assert.equal(loads, 0);
  const grid = picker.querySelector('.paper-grid');
  assert.equal(grid.children.length, 12);
  pager.children[1].events.click();
  assert.equal(pager.querySelector('select').value, '2');
  const status = picker.querySelector('#paper-status');
  status.value = 'draft';
  status.events.change();
  assert.equal(grid.children.length, 1);
  assert.ok(grid.children[0].innerHTML.includes('Làm tiếp'));
  await grid.children[0].events.click();
  assert.equal(resumes, 1);
  assert.equal(loads, 0);
  status.value = 'done';
  status.events.change();
  assert.equal(grid.children.length, 1);
  assert.ok(grid.children[0].innerHTML.includes('7.00/10'));
  await grid.children[0].events.click();
  assert.equal(loads, 1);
  assert.equal(started, papers[0].id);
  picker.querySelector('.paper-reset').events.click();
  assert.equal(status.value, '');
  assert.equal(grid.children.length, 12);
  assert.equal(pager.querySelector('select').value, '1');
});
