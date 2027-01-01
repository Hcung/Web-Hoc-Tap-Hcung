import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
function study() {
  const sandbox = vm.createContext({SUBJ:{vatly:[]}, window:{ addEventListener() {} }});
  for (const file of ['core', 'revision']) vm.runInContext(readFileSync(new URL(`../docs/${file}.js`,import.meta.url),'utf8'),sandbox);
  return vm.runInContext('({ Revision, Grade })',sandbox);
}
const item = { id:'rev-0123456789abcdef01234567', period:'gk2', subject:'vatly', sections:['Cơ học','Nhiệt học'], title:'Ôn giữa kỳ', questions:[
  {type:'mcq',stem:'A?',options:{A:'a',B:'b'},answer:'B',topic:'Cơ học',figure:'not an internal diagram'},
  {type:'true_false',stem:'B?',answer:'ĐSĐS',topic:'Cơ học'},
  {type:'short_answer',stem:'C?',answer:'12',acceptedAnswers:['12 m/s'],tolerance:0.01,topic:'Nhiệt học'},
] };
test('Luyện riêng không cộng điểm, mã nháp không trùng đề đầy đủ, chỉ giữ hình ở luồng cho phép', () => {
  const {Revision:r,Grade:g} = study();
  const paper = r.paper(item), a = r.paper(item,0), b = r.paper(item,1);
  assert.equal(paper.practiceOnly,false);
  assert.equal(a.practiceOnly,true);
  assert.equal(a.questions.length,2);
  assert.notEqual(a.id,b.id);
  assert.equal(a.questions[0].figure,undefined);
  const [one,two,three]=paper.questions;
  assert.equal(g.paper(paper.questions,{[one.id]:'B',[two.id]:'ĐSĐS',[three.id]:'12 m/s'}).raw,10);
  assert.equal(g.matchesQuestion(three,'12,008'),true);
  assert.equal(g.matchesQuestion(three,'12,04'),false);
  assert.equal(r.paper(item,3),null);
});
test('Đường dẫn đợt và môn, tiếp tục đúng một phần; không khôi phục nhầm sau đổi dữ liệu', async () => {
  const { Revision:r } = study();
  r.route('ck2','vatly');
  assert.equal(r.url(),'#library/ck2/vatly');
  r.read = async () => item;
  const part = r.paper(item,0);
  const draft = { id:part.id,subject:'vatly',total:2,ids:part.questions.map(q=>q.id) };
  assert.equal((await r.restore(draft)).title,part.title);
  assert.equal(await r.restore({...draft,ids:['wrong','order']}),null);
  assert.equal(await r.restore({...draft,id:'unknown'}),null);
});
