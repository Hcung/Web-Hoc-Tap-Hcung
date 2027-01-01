import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

function journal() {
  const store = new Map();
  const ctx = createContext({
    sname:id => ({ toan:'Toán', anh:'Tiếng Anh', van:'Ngữ văn' })[id],
    esc:text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;'),
    sessionStorage:{ getItem:key => store.get(key) ?? null, setItem:(k,v) => store.set(k,v) },
    Progress:{ storageKey:() => 'student-1' },
    State:{}, Nav:{ tab:'home', track:'hk1', subject:'toan', stage:'chapter' },
    TRACKS:{ hk1:{ name:'Học kỳ 1', term:'hk1', subjects:['toan'] } },
    enState:{}, Data:{ questionsFor:(s,t) => s === 'toan' && t === 'hk1' ? [{topic:'Số'}] : [],
      vocab:() => [{level:'A2'}], grammar:() => [{group:'voice'}], topicsOf:() => [{topic:'Số',n:1},{topic:'Góc',n:3}] },
  });
  runInContext(readFileSync(new URL('../docs/study.js',import.meta.url),'utf8'),ctx);
  return { ctx, store, book:runInContext('StudyJournal',ctx) };
}

test('activity tracks seven local calendar dates across year boundaries, ignoring invalid/future dates', () => {
  const { book } = journal();
  const now = new Date(2027,0,2,13,15);
  const iso = (day,hour=12) => new Date(2027,0,day,hour).toISOString();
  const result = book.activity({ lessons:{'toan|A':iso(2,0),'toan|B':iso(1,23),'anh|C':'bad'},
    papers:{ one:{subject:'toan',at:iso(-4)}, two:{subject:'toan',at:iso(-5)}, three:{subject:'van',at:iso(2,14)} },
    sprints:[{subject:'anh',at:iso(1)}, {subject:'anh',at:iso(1)}, null] }, ['toan','anh'],now);
  assert.equal(result.week.length,7);
  assert.deepEqual(Array.from(result.week,x => x.total), [1,0,0,0,0,3,1]);
  assert.equal(result.week.at(-1).title,'T7, 2/1');
  assert.deepEqual(Array.from(result.subjects,x => x.total),[4,2]);
  const svg = book.plot(result.week,'week');
  assert.match(svg,/role="img"/);
  assert.match(svg,/1 bài, 0 đề, 2 lượt đấu/);
  assert.ok(!/NaN|Infinity|height="-/.test(svg));
});

test('empty activity has no invented bars and subject summaries include real literature papers', () => {
  const { book } = journal();
  const empty = book.activity({}, ['toan','anh']);
  assert.equal(empty.week.reduce((sum, d) => sum + d.total,0),0);
  const svg = book.plot(empty.week,'week');
  assert.doesNotMatch(svg,/<rect|NaN|Infinity/);
  const hasLiterature = book.activity({papers:{library:{subject:'van',at:'2020-01-01T09:00:00Z'}}},['toan']);
  assert.equal(hasLiterature.subjects.at(-1).title,'Ngữ văn');
  assert.equal(hasLiterature.subjects.at(-1).papers,1);
});

test('return to practice uses the original term and stage, with separate storage for each account', () => {
  const { ctx, store, book } = journal();
  const calls = [];
  ctx.go = (...args) => calls.push(args);
  ctx.openLesson = (...args) => calls.push(args);
  ctx.State.question = {topic:'Số'};
  book.remember();
  book.lastRoute().action();
  assert.deepEqual(calls,[['hk1','toan','chapter'],['toan','Số']]);
  ctx.Progress.storageKey = () => 'student-2';
  assert.equal(book.lastRoute(),null);
  store.set(book.routeKey(),JSON.stringify({track:'hk1',stage:'lesson',subject:'toan',topic:'Vắng'}));
  assert.equal(book.lastRoute(),null);
  store.set(book.routeKey(),'{');
  assert.equal(book.lastRoute(),null);
  ctx.Nav.tab = 'english'; ctx.enState.tab = 'quiz'; ctx.enState.quizLevel = 'A2';
  ctx.goTab = tab => calls.push([tab]);
  book.remember();
  ctx.enState.quizLevel = 'B2';
  book.lastRoute().action();
  assert.equal(ctx.enState.quizLevel,'A2');
  assert.deepEqual(calls.at(-1),['english']);
});

test('new pupils get a neutral entry; review and unstudied topics use real state', () => {
  const { book } = journal();
  assert.equal(book.resume({},['toan'],[]).label,'Chọn môn học');
  assert.equal(book.resume({},['toan'],[{subject:'toan'}]).label,'Ôn câu sai');
  assert.equal(book.resume({lessons:{'toan|Số':'2026-10-10T09:00:00Z'}},['toan'],[]).title,'Góc');
});
