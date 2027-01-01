import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function setup() {
  const store = new Map();
  const me = { username: 'anh', server: true, points: 0.41, cls: '12A1' };
  const sandbox = vm.createContext({
    Accounts: { current: () => me, api: 'https://school.example', BOARD_LIMIT: 500 },
    Progress: { load: () => ({ points: 0.37 }), KEY: 'study' },
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    Data: { index: () => [] }, sname: id => id,
  });
  for (const file of ['ranking', 'profile']) {
    vm.runInContext(readFileSync(new URL(`../docs/${file}.js`, import.meta.url), 'utf8'), sandbox);
  }
  return { ...vm.runInContext('({Rankings,Profile,Accounts,currentPoints})', sandbox), store, me };
}
const people = [
  { username: 'linh', display: 'Linh', points: '0.20', lessons: 3, cls: '12A1' },
  { username: 'bao', display: 'Bảo', points: 0.20, lessons: 2, cls: '12A2' },
  { username: 'anh', display: 'Anh', points: 0.41, lessons: 4, cls: '12A1' },
  { username: 'bao', display: 'Bảo', points: 0.20, lessons: 2, cls: '12A2' },
  { username: 'minh', display: 'Minh', points: 0.20, lessons: 3, cls: '12A1' },
  { username: 'waiting', status: 'pending', points: 7, cls: '12A1' },
];

test('Không cộng sổ máy vào điểm tài khoản, tổng tính theo 1/100 điểm', () => {
  const { Rankings: r, me, currentPoints } = setup();
  assert.equal(currentPoints(), 0.41);
  me.server = false;
  assert.equal(currentPoints(), 0.37);
  assert.equal(r.total([{points: 0.10}, {points: 0.20}]), 0.30);
  assert.equal(r.format('2.5'), '2.50');
  assert.equal(r.format(NaN), '0.00');
  assert.equal(r.format(Infinity), '0.00');
});

test('Điểm, số bài rồi tên; loại bản ghi trùng và chưa duyệt; xếp lại trong lớp', () => {
  const { Rankings: r } = setup();
  const rows = r.people(people);
  assert.equal(rows.map(row => row.display).join(','), 'Anh,Bảo,Linh,Minh');
  assert.equal(r.total(rows), 1.01);
  const home = r.people(people, '12A1');
  assert.equal(home[1].rank, 2);
  assert.equal(home[1].display, 'Linh');
  assert.equal(r.total(home), 0.81);
  const classes = r.classes(rows);
  assert.equal(classes.length, 2);
  assert.equal(classes[0].members, 3);
  assert.equal(classes[0].average, 0.27);
  assert.equal(r.total(classes), 1.01);
});

test('Bảng chỉ một người vẫn có điểm; ngoại tuyến đọc đúng từng kho tiến độ, không cộng hai lần', async () => {
  const { Rankings: r, Accounts: a, store, me } = setup();
  a.offline = true;
  me.server = false;
  a.db = () => ({ users: { anh: { cls:'12A1', points: 99 }, bao: { cls:'12A2', points: 3 } } });
  store.set('study:bao', JSON.stringify({ points: 0.67, lessons: { a:1 }, best: { toan: 9 } }));
  const mine = await r.load('class', '12A1');
  assert.equal(mine.rows[0].points, 0.37);
  assert.equal(mine.rows[0].rank, 1);
  assert.equal(mine.total, 0.37);
  const all = await r.load('all');
  assert.equal(all.total, 1.04);
  assert.equal(all.rows[0].best, 9);
});

test('Lỗi mạng mới dùng bộ đệm cùng lớp. Không thay bảng trống thật bằng điểm cũ', async () => {
  const { Rankings: r, Accounts: a } = setup();
  a.boardOfClass = async () => people;
  await r.load('class', '12A1');
  a.boardOfClass = async () => null;
  assert.equal((await r.load('class', '12A1')).stale, true);
  assert.equal(await r.load('class', '12A2'), null);
  a.boardOfClass = async () => [];
  assert.equal((await r.load('class', '12A1')).count, 0);
});

test('Không nhầm tổng top với tổng toàn bảng khi API cắt danh sách', async () => {
  const { Rankings: r, Accounts: a } = setup();
  a.BOARD_LIMIT = 2;
  a.boardAll = async () => r.people(people).slice(0, 2);
  a.classSummary = async () => null;
  const partial = await r.load('all');
  assert.equal(partial.total, 0.61);
  assert.ok(partial.capped && !partial.fromClasses);
  a.classSummary = async () => r.classes(r.people(people));
  const full = await r.load('all');
  assert.equal(full.total, 1.01);
  assert.equal(full.count, 4);
  assert.ok(full.fromClasses);
});

test('Hồ sơ tách theo tài khoản và nguồn, chỉ lưu trường cá nhân cho phép', () => {
  const { Profile: p, me, store } = setup();
  assert.equal(p.initials('Trần Minh Anh'), 'TA');
  p.save(me, { color:p.colors[1], bio:'  Học Toán  ', goal:20, points:500 });
  assert.equal(p.preferences(me).bio, 'Học Toán');
  assert.equal(p.preferences(me).goal, 20);
  assert.ok(!store.get(p.key(me)).includes('points'));
  assert.equal(p.preferences({ ...me, server:false }).goal, null);
  assert.equal(p.preferences({ ...me, username:'bao' }).bio, '');
  assert.throws(() => p.save({ ...me, username:'bao' }, {}), /Phiên đã thay đổi/);
  assert.throws(() => p.save(me, { color:p.colors[0], goal:-2 }), /Mục tiêu/);
});

test('Lịch sử gộp các nguồn và sắp theo thời điểm làm, không theo thứ tự khoá', () => {
  const { Profile } = setup();
  const items = Profile.activity({
    papers: { old: { at:'2026-12-29', score:9 }, new: { at:'2026-12-31', score:8 } },
    lessons: { 'hoa|Axit': '2026-12-30' },
    sprints: [{ subject:'hoa', at:'2027-01-01', correct:8, total:10 }],
  });
  assert.equal(items[0].result, '8/10 đúng');
  assert.equal(items[1].result, '8.00/10');
  assert.equal(items[2].title, 'Axit');
});
