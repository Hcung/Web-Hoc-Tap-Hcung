import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {createContext,runInContext} from 'node:vm';
const file=name=>readFileSync(new URL('../docs/'+name+'.js',import.meta.url),'utf8');
function fixture() {
  const session={username:'lan',server:true};
  const c=createContext({window:{addEventListener(){}},document:{},console,
    Accounts:{current:()=>session,token:()=>session.username},
    $:()=>null,Lexicon:{},PaperPicker:{},State:{},Nav:{tab:'home'},enState:{runs:new Map()},
    TRACKS:{hk1:{term:'hk1',subjects:['toan']},hk2:{term:'hk2',subjects:['toan']},tonghop:{term:'',subjects:['toan']}}});
  for(const name of ['data/bank','data/vocab','data','classroom'])runInContext(file(name),c);
  return {...runInContext('({Classroom, Data, TRACKS})',c),c,session};
}
test('Chỉ nhận phần sửa, thêm và ẩn; khôi phục danh mục khi rời tài khoản',()=>{
  const {Classroom:school,Data:d,TRACKS}=fixture();
  const first=d.bank()[0], second=d.bank()[1],word=d.vocab()[0];
  const patch={version:4,questions:[{key:first.id,version:3,item:{...first,explain:'Mới',figure:'<img>'}},
    {key:second.id,item:null},{key:'class-new',item:{...first,id:'class-new',subject:'van',term:'hk2'}}],
    vocabulary:[{key:word.word,item:{...word,meaning:'nghĩa mới'}}]};
  school.apply(patch);
  assert.equal(d.question(first.id).explain,'Mới');
  assert.equal(d.question(first.id).figure,first.figure);
  assert.equal(d.question(second.id),null);
  assert.equal(d.vocab()[0].meaning,'nghĩa mới');
  assert.ok(TRACKS.tonghop.subjects.includes('van') && TRACKS.hk2.subjects.includes('van') && !TRACKS.hk1.subjects.includes('van'));
  school.leave();
  assert.equal(d.vocab()[0].meaning,word.meaning);
  assert.equal(d.question(first.id),first);assert.equal(d.question(second.id),second);
  assert.ok(!TRACKS.tonghop.subjects.includes('van'));
});
test('Không ghép lời giải sang đề khác, từ chối thay đổi có mã sai',()=>{
  const {Classroom:school,Data:d}=fixture();
  const q={id:'one',type:'mcq',stem:'Mẫu',answer:'A',options:{A:'Một',B:'Hai'}};
  school.apply({version:1,vocabulary:[],questions:[{key:'one',item:{...q,paper:'exam-1',answer:'B',explain:'Hai'},version:1}]});
  const papers=school.papers([{id:'exam-1',questions:[q]},{id:'exam-2',questions:[q]}]);
  assert.equal(papers[0].questions[0].answer,'B');assert.equal(papers[1].questions[0].answer,'A');
  assert.equal(q.answer,'A');assert.equal(d.question('one'),null);
  assert.throws(()=>school.apply({version:2,vocabulary:[{key:'another',item:d.vocab()[0]}],questions:[]}));
  assert.equal(school.version,1);
});
test('Không thay nội dung bài đang làm hoặc giữ phản hồi muộn sau khi thoát',async()=>{
  const {Classroom:school,Data:d,c,session}=fixture();
  const original=d.bank()[0];
  const update={ok:true,version:3,vocabulary:[],questions:[{key:original.id,version:3,item:{...original,stem:'Đề đã sửa'}}]};
  c.Accounts.request=async()=>({ok:true,data:update});c.State.exam={};
  await school.fetchEdits();assert.equal(d.bank()[0],original);assert.ok(school.pending);
  c.State.exam=null;school.beforeHome();assert.equal(d.bank()[0].stem,'Đề đã sửa');
  let finish;c.Accounts.request=()=>new Promise(resolve=>finish=resolve);
  const loading=school.fetchEdits();school.leave();session.username='hoa';finish({ok:true,data:update});
  await loading; assert.equal(school.pending,null);assert.equal(d.bank()[0],original);
});
