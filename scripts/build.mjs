/* GitHub Pages phục vụ docs/ trực tiếp. Bản đóng gói chỉ gồm tài nguyên công khai,
   không lấy thư mục ảnh chụp, tệp sao lưu hoặc cấu hình máy chủ quản trị. */
import { readFile, mkdir, readdir, rm, copyFile, rename, mkdtemp } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import assert from 'node:assert/strict';
import { compileVocabulary } from './vocabulary.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const docs = join(root, 'docs');
const read = path => readFile(join(docs, path), 'utf8');
const manifest = new Set(['index.html']);
console.log('CEFR:', await compileVocabulary());
async function checkScript(file) {
  const source = await readFile(join(root, file), 'utf8');
  new Script(source, { filename: file });
}
for (const dir of ['docs', 'admin']) {
  const html = await readFile(join(root, dir, 'index.html'), 'utf8');
  for (const [, value] of html.matchAll(/(?:src|href)="([^"?#]+)(?:[?#][^"]*)?"/g)) {
    if (/^(?:\w+:|\/)/.test(value)) continue;
    assert.match(value, /^[a-zA-Z\d][\w./-]*$/);
    assert(!value.includes('..'), value);
    assert((await readFile(join(root, dir, value))).length, value);
    if (dir === 'docs') manifest.add(value);
  }
  for (const file of await readdir(join(root, dir))) {
    if (file.endsWith('.js')) await checkScript(join(dir, file));
  }
}
async function data(file, name) {
  const path = `data/${file}.js`;
  const source = await read(path);
  const start = new RegExp('window\\.' + name + '\\s*=\\s*').exec(source);
  assert(start, `${path}: thiếu window.${name}`);
  const rows = JSON.parse(source.slice(start.index + start[0].length).trim().replace(/;$/, ''));
  assert(Array.isArray(rows) && rows.length, path);
  manifest.add(path);
  return rows;
}
const [bank, vocab, grammar, index] = await Promise.all([
  data('bank', 'BANK'), data('vocab', 'VOCAB'), data('grammar', 'GRAMMAR'), data('exam-index', 'EXAM_INDEX'),
]);
let questions = 0;
for (const [subj, expected] of Object.entries(Object.groupBy(index, p => p.subject))) {
  assert.match(subj, /^[a-z0-9]+$/);
  const papers = await data('exam-' + subj, 'EXAM_PART');
  const counts = rows => rows.map(p => [p.id, p.subject, p.questions?.length ?? p.count]).sort();
  assert.deepEqual(counts(papers), counts(expected), `Mục lục không khớp: ${subj}`);
  questions += papers.reduce((n, p) => n + p.questions.length, 0);
}
for (const dir of ['fig', 'assets']) {
  for (const file of await readdir(join(docs, dir), { withFileTypes: true })) {
    if (file.isFile() && /\.(?:png|jpe?g|webp|svg|woff2|txt)$/i.test(file.name)) manifest.add(`${dir}/${file.name}`);
  }
}
console.log(`Hcung: ${bank.length} câu ôn tập, ${index.length} đề (${questions} câu), ${vocab.length} từ, ${grammar.length} câu ngữ pháp.`);
if (!process.argv.includes('--check')) {
  const dist = join(root, 'dist');
  await mkdir(dist, { recursive: true });
  const stage = await mkdtemp(join(dist, 'site-'));
  try {
    for (const file of manifest) {
      await mkdir(dirname(join(stage, file)), { recursive: true });
      await copyFile(join(docs, file), join(stage, file));
    }
    await rm(join(dist, 'site'), { recursive: true, force: true });
    await rename(stage, join(dist, 'site'));
  } finally { await rm(stage, { recursive: true, force: true }); }
  console.log(`dist/site: ${manifest.size} tệp công khai.`);
}
