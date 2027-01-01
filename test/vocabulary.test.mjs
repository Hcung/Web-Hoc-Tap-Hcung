import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compileVocabulary, sources, validateVocabulary } from '../scripts/vocabulary.mjs';

const rows = JSON.parse(await readFile(new URL('../data/vocab.json',import.meta.url),'utf8'));
const refs = await sources();

test('Đầu từ, từ loại, cấp độ và phiên âm khớp dòng nguồn; bộ xuất chính là bộ đang học', async () => {
  const counts = await compileVocabulary();
  assert.equal(Object.values(counts).reduce((sum,n) => sum+n,0), rows.length);
  assert.ok(Object.values(counts).every(n => n >= 50));
  assert.equal(rows.some(r => ['claude','kanye','josef','faber','sony','jones','alison'].includes(r.word)),false);
  for (const row of rows) {
    assert.equal(row.example.toLowerCase().includes(row.word), true, row.word);
    if (row.pos === 'v') assert.ok(row.pattern?.includes(row.word), `${row.word}: thiếu cấu trúc`);
  }
});

test('Không đưa lại tên riêng, cấp độ ngoài nguồn hoặc phiên âm tự thay đổi', () => {
  for (const patch of [{word:'claude'}, {level:'C2'}, {pos:'name'}, {sourceLine:-1}, {ipa:'/wrong/'}, {meaning:'tên riêng'}]) {
    assert.throws(() => validateVocabulary([{...rows[0],...patch}, ...rows.slice(1)], refs));
  }
});

test('Cách dùng phân biệt từ loại, dạng -ing và to V; IPA đa cách đọc theo ngữ cảnh', () => {
  const words = new Map(rows.map(q=>[q.word, q]));
  for (const [head,pos,level] of [['avoid','v','A2'],['hope','v','B1'],['attribute','v','B2'],['comprise','v','C1']]) {
    const entry = words.get(head);
    assert.deepEqual([entry.pos, entry.level],[pos,level]);
  }
  assert.match(words.get('consider').pattern,/V-ing/);
  assert.match(words.get('decide').pattern,/to V/);
  assert.match(words.get('responsible').pattern,/for/);
  assert.match(words.get('lead').ipa,/id\/$/);
  assert.match(words.get('permit').ipa,/ˈmɪt\/$/);
  assert.equal(words.get('project').pos,'n');
  assert.match(words.get('project').ipa,/^\/ˈ/);
});

import { createContext, runInContext } from 'node:vm';
async function browserModules() {
  const profiles = new Map();
  const c = createContext({ window:{addEventListener(){}}, Progress:{
    storageKey: () => c.owner,
    load: () => {
      if (!profiles.has(c.owner)) profiles.set(c.owner,{});
      return profiles.get(c.owner);
    }, save() {},
  }, owner:'test:an' });
  for (const name of ['study','question-nav','vocabulary','app']) {
    runInContext(await readFile(new URL(`../docs/${name}.js`,import.meta.url),'utf8'),c,{filename:name});
  }
  return { c, ...runInContext('({ Lexicon, makeVocabQuiz })',c) };
}

test('Tìm không dấu theo nghĩa, cụm, mẫu và từ loại. Sổ riêng từng người và bộ lọc không lẫn nhau', async () => {
  const {c,Lexicon:lex} = await browserModules();
  const query = state => lex.filter(rows,state,lex.flags()).map(r=>r.word);
  assert.equal(query({search:'consider'})[0],'consider');
  assert.ok(query({search:'can nhac',level:'A2',pos:'v'}).includes('consider'));
  assert.ok(!query({search:'can nhac',level:'C1'}).includes('consider'));
  assert.ok(query({search:'avoid + V-ing'}).includes('avoid'));
  assert.ok(query({search:'crazy about'}).includes('crazy'));
  assert.equal(query({search:'claude'}).length,0);
  lex.mark('consider',{saved:true});lex.mark('consider',{status:'known'});
  assert.equal(query({status:'saved'})[0],'consider');
  assert.equal(query({status:'known'}).length,1);
  lex.mark('consider',{status:'again'});
  assert.equal(query({status:'known'}).length,0);
  assert.equal(query({status:'again'}).length,1);
  lex.context().search='consider';
  c.owner='test:binh';
  assert.equal(lex.context().search,'');
  assert.equal(query({status:'saved'}).length,0);
  assert.equal(query({status:'new'}).length,rows.length);
});

test('Tất cả các mức sinh 4 phương án khác nhau và giữ nghĩa đúng, có liên kết tới dòng tham chiếu', async () => {
  const {Lexicon:lex,makeVocabQuiz:make} = await browserModules();
  for (const level of lex.levels) {
    const pool=rows.filter(q=>!level || q.level===level);
    for(const [i,row] of pool.entries()) {
      const q=make(row,pool,i+4981);
      assert.equal(q.options[q.answer],row.meaning);
      assert.equal(new Set(Object.values(q.options)).size,4);
      const urls=lex.urls(row);
      assert.ok(urls.level.endsWith('#L'+row.sourceLine));
      assert.ok(urls.ipa.endsWith('#L'+row.ipaLine));
      assert.ok(urls.dictionary.endsWith('/'+row.word));
      assert.equal(typeof q.id,'undefined','Không thay mã thưởng cũ en_vocab:<word>');
    }
  }
});

test('Nút nghe không tự phát; đổi từ dừng giọng cũ; trình duyệt không hỗ trợ vẫn tra từ được', async () => {
  const {c,Lexicon:lex}=await browserModules();
  let playing, cancelled=0;
  c.document = { createElement:()=>({setAttribute(k,v){this[k]=v;},addEventListener(k,handler){this[k]=handler;}}) };
  assert.ok(lex.speaker('study').disabled);
  c.setTimeout=setTimeout; c.clearTimeout=clearTimeout;
  c.SpeechSynthesisUtterance=c.window.SpeechSynthesisUtterance=class { constructor(text){this.text=text;} };
  c.window.speechSynthesis={getVoices:()=>[{lang:'en-US',localService:true}],speak:voice=>{playing=voice;},cancel:()=>{cancelled++;}};
  const first=lex.speaker('lead'), second=lex.speaker('consider');
  assert.equal(playing,undefined);
  first.click();
  const original=playing;
  assert.equal(original.text,'lead');
  second.click();
  original.onend({type:'end'});
  assert.equal(cancelled,1);
  assert.equal(first['aria-pressed'],'false');
  assert.equal(second['aria-pressed'],'true');
  assert.equal(playing.text,'consider');
  assert.equal(playing.voice.lang,'en-US');
  lex.release();
  assert.equal(second['aria-pressed'],'false');
  assert.equal(cancelled,2);
});
