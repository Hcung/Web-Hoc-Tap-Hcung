import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const script = name => readFileSync(new URL(`../docs/${name}.js`,import.meta.url),'utf8');
function storage() {
  const rows = new Map();
  return {getItem:key=>rows.get(key) ?? null,setItem:(key,value)=>rows.set(key,value),removeItem:key=>rows.delete(key)};
}
function load(sessionStorage = storage()) {
  const user = {username:'lan',server:false};
  const c = vm.createContext({window:{addEventListener(){}}, Accounts:{current:()=>user,hasLocalUser:()=>true},crypto,sessionStorage,
    localStorage:storage(),console,setTimeout,clearTimeout,clearInterval,document:{getElementById:()=>null}});
  for(const name of ['data/vocab','data/grammar','data/bank','data','core','study','practice','question-nav','app']) {
    vm.runInContext(script(name), c, {filename:name});
  }
  return {user, sessionStorage, ...vm.runInContext(`paint = () => {}; toast = () => {};
    ({ QuestionRun, Data, Nav, State, Progress, ExamDraft, makeVocabQuiz, englishRun, openLesson, startExam, saveExamDraft, awardEnglish })`, c)};
}
function quiz(s, level) {
  const pool = s.Data.vocab().filter(q => !level || q.level === level);
  return s.englishRun('quiz',level,pool,(q,seed)=>s.makeVocabQuiz(q,pool,seed));
}

test('Một lượt A2 không lặp từ; Câu trước và Làm lại giữ nguyên từ và phương án', () => {
  const s=load();
  const run=quiz(s,'A2');
  assert.equal(run.move(-1),false);
  const q=run.question;
  assert.equal(q.level,'A2');
  const before=JSON.stringify(q);
  run.finish(q.answer,true);
  assert.equal(run.finish('B',false),false);
  assert.equal(run.correct,1);
  assert.ok(run.move(1));
  assert.notEqual(run.question.word,q.word);
  assert.equal(run.current,undefined);
  run.finish('C',false);
  run.move(0);
  assert.equal(run.current.value,q.answer);
  assert.equal(run.current.state,'right');
  run.retry();
  assert.equal(JSON.stringify(run.question),before);
  assert.equal(run.correct,0);
  assert.equal(run.records.get(1).state,'wrong');
  const words = new Set();
  for(let i=0;i<run.items.length;i++) {
    run.move(i);
    const x=run.question;
    assert.equal(x.options[x.answer],x.meaning);
    assert.equal(new Set(Object.values(x.options)).size,4);
    words.add(x.word);
  }
  assert.equal(words.size,run.items.length);
  assert.equal(run.move(words.size),false);
  assert.equal(run.index,words.size-1);
});

test('Làm lại câu sai không xoá câu đúng hay câu đang gõ. Làm lại tất cả không xoá điểm', () => {
  const s=load(), run=quiz(s,'B1');
  const word=run.question;
  const progress=s.Progress.load();
  progress.points=3.12;
  run.finish(word.answer,true);
  run.move(8); run.finish('B',false);
  run.move(3); run.finish('D',false);
  run.move(4); run.draft('Đ?S?');
  run.move(5); run.finish('',null);
  assert.ok(run.retry('wrong'));
  assert.equal(run.index,3);
  assert.equal(run.records.get(4).value,'Đ?S?');
  assert.equal(run.count('seen'),1);
  assert.equal(run.correct,1);
  assert.equal(run.count('wrong'),0);
  run.retry('all');
  assert.equal(run.records.size,0);
  assert.equal(run.index,0);
  assert.equal(run.question.word,word.word);
  assert.equal(s.Progress.load().points,3.12);
});

test('Nhớ vị trí, lựa chọn và câu gõ dở theo bộ lọc, người dùng, nguồn và lần tải lại trong tab', () => {
  const s=load(), run=quiz(s,'A2');
  run.move(21);
  const q=run.question;
  run.finish(q.answer,true);
  const grammar=new s.QuestionRun([{id:'m1',answer:'are'},{id:'m2',answer:'did'}],{scope:'grammar'});
  grammar.move(1); grammar.draft('di');
  assert.equal(quiz(s,'B1').index,0);
  assert.equal(quiz(s,'A2').index,21);
  const reloaded=load(s.sessionStorage);
  const again=quiz(reloaded,'A2');
  assert.equal(again.index,21);
  assert.equal(JSON.stringify(again.question),JSON.stringify(q));
  assert.equal(again.current.value,q.answer);
  const copy=new reloaded.QuestionRun(grammar.items,{scope:'grammar'});
  assert.equal(copy.current.value,'di');
  assert.equal(copy.checked,false);
  assert.equal(new reloaded.QuestionRun([{id:'m3',answer:'will'}],{scope:'grammar'}).index,0);
  reloaded.user.username='mai';
  assert.equal(quiz(reloaded,'A2').records.size,0);
  reloaded.user.username='lan'; reloaded.user.server=true;
  assert.equal(quiz(reloaded,'A2').records.size,0);
});

test('Bài theo chủ đề chuyển tuần tự, đúng số thứ tự, giữ riêng bài và chương', () => {
  const s=load();
  Object.assign(s.Nav,{track:'tonghop',stage:'lesson',subject:'hoa'});
  const topic=s.Data.topicsOf('hoa')[1].topic;
  s.openLesson('hoa',topic);
  const run=s.State.reviewQueue;
  assert.ok(run.items.length>1);
  assert.equal(run.question,s.State.question);
  run.draft('Đ???'); run.move(1); run.draft('??S?'); run.move(0);
  assert.equal(run.current.value,'Đ???');
  run.retry(); run.move(1);
  assert.equal(run.current.value,'??S?');
  s.Nav.stage='chapter'; s.openLesson('hoa',topic);
  assert.equal(s.State.reviewQueue.index,0);
  assert.equal(s.State.reviewQueue.records.size,0);
});

test('Bản nháp đề lưu câu đang xem, từ chối vị trí nằm ngoài đề', () => {
  const s=load();
  Object.assign(s.Nav,{track:'tonghop',stage:'basic',subject:'toan'});
  const paper={id:'test',title:'Đề kiểm tra',tier:'basic',subject:'toan',questions:s.Data.questionsFor('toan').slice(0,5)};
  s.startExam(paper);
  s.State.exam.index=3;
  assert.ok(s.saveExamDraft());
  const d=s.ExamDraft.read();
  assert.equal(d.currentIndex,3);
  s.State.exam=null;
  s.startExam(paper,d);
  assert.equal(s.State.exam.index,3);
  s.State.exam.index=99;
  s.saveExamDraft();
  assert.equal(s.ExamDraft.read(),null);
});
