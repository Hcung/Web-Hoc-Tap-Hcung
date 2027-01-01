// Xuất riêng vì kho JSON thô và bản đã biên tập trên Pages không tương đương.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function exportPreview() {
  const dest = join(root, 'dist', 'from-source', 'data');
  const read = async name => {
    const list = JSON.parse(await readFile(join(root, 'data', name + '.json'), 'utf8'));
    if (!Array.isArray(list) || !list.length) throw new Error(`Dữ liệu ${name} trống.`);
    return list;
  };
  const [bank, vocab, grammar, papers] = await Promise.all(['bank', 'vocab', 'grammar', 'exam'].map(read));
  const index = papers.map(({ id, title, subject, term, topic, author = '', tier = 'basic', questions }) => {
    if (!/^[a-z0-9]+$/.test(subject) || !Array.isArray(questions)) throw new Error(`Đề ${id} không hợp lệ.`);
    return { id, title, subject, term, topic, author, tier, count: questions.length };
  });
  const outputs = [['bank', 'BANK', bank], ['vocab', 'VOCAB', vocab], ['grammar', 'GRAMMAR', grammar], ['exam-index', 'EXAM_INDEX', index]];
  for (const [subject, group] of Object.entries(Object.groupBy(papers, p => p.subject))) {
    outputs.push([`exam-${subject}`, 'EXAM_PART', group]);
  }
  await mkdir(dest, { recursive: true });
  await Promise.all(outputs.map(([name, key, data]) => writeFile(join(dest, name + '.js'), `window.${key} = ${JSON.stringify(data)};\n`)));
  return `Đã xuất ${outputs.length} tệp vào dist/from-source/data/: ${bank.length} câu, ${papers.length} đề, ${vocab.length} từ, ${grammar.length} câu ngữ pháp. Không thay đổi bản đang học.`;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) console.log(await exportPreview());
