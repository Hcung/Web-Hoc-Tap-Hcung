import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

function storage() {
  const values = new Map();
  return { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) };
}
function client() {
  const context = vm.createContext({ localStorage: storage(), sessionStorage: storage(), crypto: webcrypto,
    TextEncoder, AbortController, setTimeout, clearTimeout, window: {}, console,
    Progress: { state: () => ({ lessons: 2, papers: 1 }) },
    FileReader: class { readAsDataURL() { this.result = 'data:text/plain;base64,YQ=='; this.onload(); } },
  });
  for (const file of ['accounts', 'sync', 'feedback']) {
    vm.runInContext(readFileSync(new URL(`../docs/${file}.js`, import.meta.url), 'utf8'), context);
  }
  vm.runInContext('Object.assign(globalThis, { Accounts, ServerSync, Feedback })', context);
  context.ServerSync.schedule = () => {};
  return context;
}
function result(status, data) { return { status, ok: status === 200, json: async () => data }; }

test('Tài khoản trên máy tạo phiên thật, không dùng hồ sơ lưu chung để vào lại', async () => {
  const { Accounts: auth, localStorage, sessionStorage } = client();
  localStorage.setItem(auth.ME, '{"username":"old"}');
  assert.equal(auth.current(), null);
  const profile = await auth.register({ username: 'mai', cls: '12a1', password: 'abcdef' });
  assert.equal(profile.local, true);
  assert.equal(auth.current().username, 'mai');
  assert.equal(profile.cls, '12A1');
  assert.ok(!sessionStorage.getItem(auth.ME).includes('pass'));
  await auth.changePassword('abcdef', 'abcdefg');
  auth.logout();
  assert.equal(auth.current(), null);
  await assert.rejects(auth.login('mai', 'abcdef'));
  assert.equal((await auth.login('mai', 'abcdefg')).username, 'mai');
});

test('Tài khoản máy chủ: 403, mở lại, hết hạn và thoát trong lúc làm mới', async () => {
  const c = client(), a = c.Accounts;
  c.window.HCUNG_API = 'https://accounts.example';
  c.fetch = async () => result(200, { classes: [] });
  await a.init();
  c.fetch = async () => result(200, { token: 'tab-demo', account: { username: 'linh' } });
  assert.ok((await a.login('linh', 'example')).server);
  c.fetch = async () => result(403, { moderation: { kind: 'timeout' } });
  await a.refresh();
  assert.equal(a.moderation.kind, 'timeout');
  c.fetch = async () => result(200, { account: { username: 'linh', points: 1.2 } });
  await a.refresh();
  assert.equal(a.moderation, null);
  assert.equal(a.current().points, 1.2);
  const refresh = a.refresh();
  a.clear();
  await refresh;
  assert.equal(a.current(), null);
  a.setToken('again');
  c.sessionStorage.setItem(a.SEEN, Date.now() - a.IDLE_MS - 1);
  a.touch();
  assert.equal(a.token(), '');
});

test('Đồng bộ: tách người dùng, không nuốt sự kiện trong khi chờ phản hồi, gửi tối đa 40 mục mỗi lần', async () => {
  const c = client(), a = c.Accounts, q = c.ServerSync;
  a.offline = false;
  a.setToken('tab');
  const choose = username => a._cacheProfile({ username, server: true });
  choose('lan');
  q.push({ id: 'question:lan', value: 0.2 });
  choose('tam');
  assert.equal(q.queue().length, 0);
  q.push({ id: 'paper', value: 0.4 }, { best: 4 });
  let release;
  a.pushProgress = () => new Promise(resolve => { release = resolve; });
  const running = q.flush();
  q.push({ id: 'paper', value: 0 }, { best: 8 });
  q.push({ id: 'new', value: 0.2 });
  release({ points: 0.4 });
  await running;
  assert.equal(q.queue().length, 2);
  assert.equal(q.queue()[0].value, 0);
  for (let i = 0; i < 63; i++) q.push({ id: `more:${i}`, value: 0.05 });
  const batches = [];
  a.pushProgress = async data => { batches.push(data); return { points: 1 }; };
  await q.flush(); await q.flush();
  assert.deepEqual(batches.map(b => b.events.length), [40, 25]);
  assert.equal(batches[0].best, 8);
  assert.equal(q.queue().length, 0);
  choose('lan');
  assert.equal(q.queue()[0].id, 'question:lan');
});

test('Góp ý: giới hạn tổng các tệp trong cùng một lần chọn', async () => {
  const { Feedback: fb } = client();
  const file = { name: 'ghi-chu.txt', type: 'text/plain', size: 3 * 1024 * 1024 };
  const errors = await fb.addFiles([file, file]);
  assert.equal(errors.length, 1);
  assert.equal(fb.totalSize(), file.size);
});

test('Góp ý: không báo thành công giả, không mất bản chờ khi gặp 429 hoặc mất mạng', async () => {
  const c = client(), fb = c.Feedback;
  c.window.HCUNG_API = 'https://accounts.example';
  for (const text of ['one', 'two', 'three']) fb.enqueue({ text });
  c.fetch = async () => result(429, {});
  assert.equal(await fb.flushQueue(), 0);
  assert.equal(fb.queue().length, 3);
  let calls = 0;
  c.fetch = async () => {
    if (calls++) throw new Error('offline');
    fb.enqueue({ text: 'four' });
    return result(200, { ok: true });
  };
  assert.equal(await fb.flushQueue(), 1);
  assert.equal(fb.queue().map(x => x.text).join(','), 'two,three,four');
  c.localStorage.setItem = () => { throw new Error('quota'); };
  assert.equal((await fb.submit({ text: 'five' })).saved, false);
});

test('Điểm xác nhận từ API khác điểm tạm: không tự cộng, không để phản hồi cũ kéo lùi điểm mới', async () => {
  const c = client();
  vm.runInContext(readFileSync(new URL('../docs/ranking.js', import.meta.url), 'utf8'), c);
  const { Rankings, currentPoints } = vm.runInContext('({ Rankings, currentPoints })', c);
  const auth = c.Accounts;
  c.Progress.load = () => ({ points: 42 });
  c.paintPoints = () => {};
  c.window.HCUNG_API = 'https://accounts.example';
  const profile = { username: 'anh', display: 'Minh Anh', cls: '12A1', points: 4.25 };
  let release;
  c.fetch = async (url, init) => {
    const route = new URL(url);
    switch (route.pathname.split('/').pop()) {
      case 'classes': return result(200, { classes: [{ code:'12A1', name:'12A1' }] });
      case 'login': return result(200, { token:'tab-1', account:profile });
      case 'session': return new Promise(resolve => { release = () => resolve(result(200, { account:profile })); });
      case 'progress': {
        assert.equal(JSON.parse(init.body).events.length, 1);
        return result(200, { ok:true, points:4.32, lessons:2, papers:1, best:9 });
      }
      case 'board': {
        assert.equal(route.searchParams.get('limit'), '500');
        assert.equal(route.searchParams.get('cls'), '12A1');
        return result(200, { rows:[{ ...profile, points:4.32, lessons:2, best:9 },
          { username:'bao', cls:'12A1', display:'Bảo', points:1.22, lessons:1 }] });
      }
      default: throw new Error('Unexpected request');
    }
  };
  await auth.init();
  await auth.login('anh', 'example');
  const revision = auth._revision;
  const refreshing = auth.refresh();
  let updates = 0;
  c.ServerSync.onConfirmed = () => { updates++; };
  c.ServerSync.push({ id:'lesson:toan:test', kind:'lesson', value:0.20 });
  assert.equal(currentPoints(), 4.25);
  await Promise.all([c.ServerSync.flush(), c.ServerSync.flush()]);
  assert.equal(updates, 1);
  release();
  await refreshing;
  Rankings.reconcile(auth.current(), { rows:[profile] }, revision);
  assert.equal(currentPoints(), 4.32);
  const report = await Rankings.load('class', '12A1');
  assert.equal(report.total, 5.54);
  assert.equal(report.rows[0].points, currentPoints());
  assert.equal(c.ServerSync.queue().length, 0);
});

test('Đổi người trong lúc gửi: phản hồi của tài khoản cũ không cập nhật tài khoản mới', async () => {
  const c = client();
  const a = c.Accounts;
  a.offline = false;
  a.setToken('tab-a');
  a._cacheProfile({ username:'lan', points:2, server:true });
  c.ServerSync.push({ id:'lesson:hoa:axe', value:0.2 });
  const old = c.ServerSync.key();
  let finish;
  c.fetch = () => new Promise(resolve => { finish = resolve; });
  const sending = c.ServerSync.flush();
  a.clear();
  a.setToken('tab-b');
  a._cacheProfile({ username:'mai', points:1, server:true });
  finish(result(200, { points:2.20 }));
  await sending;
  assert.equal(a.current().points, 1);
  assert.equal(a.current().username, 'mai');
  assert.equal(c.ServerSync.queue().length, 0);
  assert.equal(c.ServerSync.queue(old).length, 1);
});


test('Không tự tạo tài khoản trên máy khi đăng ký trực tuyến gặp mất mạng hoặc thiếu xác nhận', async () => {
  const c = client(), a = c.Accounts;
  c.window.HCUNG_API = 'https://school.example';
  c.fetch = async () => result(200, { classes: [null, { code:'12A1' }] });
  await a.init();
  assert.equal(a.classes().length, 1);
  const fields = {username:'minh', display:'Minh A', cls:'12A1', password:'sample-only'};
  c.fetch = async () => { throw new Error('network unavailable'); };
  await assert.rejects(a.register(fields));
  assert.equal(a.hasLocalUser(fields.username), false);
  assert.equal(a.current(), null);
  c.fetch = async () => result(200, { ok:true });
  await assert.rejects(a.register(fields), /chưa xác nhận/);
  c.fetch = async () => result(200, { ok:true, status:'pending', username:'minh' });
  assert.equal((await a.register(fields)).pending, true);
  assert.equal(a.current(), null);
  c.fetch = async () => result(429, { retryAfterSec:24 });
  await assert.rejects(a.login('minh',fields.password), error => error.retryAfterSec === 24);
});


test('Mỗi lần nộp giữ mã riêng dù cùng đề, lô đang gửi không nuốt lượt làm lại', async () => {
  const c=client(), a=c.Accounts, q=c.ServerSync;
  a.offline=false; a.setToken('fixture'); a._cacheProfile({username:'thao',server:true});
  const event={id:'paper:test',kind:'paper',value:.5,subject:'toan'};
  const result={id:'first',title:'Toán',score:5,correct:1,total:2};
  q.push(event,{result});
  const batches=[];
  let respond;
  a.pushProgress = data => {batches.push(data);return new Promise(resolve=>{respond=resolve;});};
  const sending=q.flush();
  q.push({...event,value:0},{result:{...result,id:'second'}});
  respond({points:1,resultsAcknowledged:['first']});await sending;
  assert.equal(q.queue()[0].value,0);
  assert.equal(q.queue()[0].results[0].id,'second');
  a.pushProgress=async data=>{batches.push(data);return {points:1,resultsAcknowledged:['second']};};
  await q.flush();
  assert.deepEqual(batches.map(b=>b.results[0].id),['first','second']);
  assert.deepEqual(batches.map(b=>b.events[0].value),[.5,0]);
  assert.equal(q.queue().length,0);
});

test('Chỉ xoá kết quả máy chủ xác nhận; bản cũ không tự đẩy lại theo nhịp', async () => {
  const c=client(), a=c.Accounts, q=c.ServerSync;
  a.offline=false; a.setToken('fixture'); a._cacheProfile({username:'thao',server:true});
  let schedules=0;
  q.schedule=()=>{schedules++;};
  const event={id:'paper:a',kind:'paper',value:.5,subject:'toan'};
  q.push(event,{result:{id:'first',title:'Toán',score:5,correct:1,total:2}});
  q.push(event,{result:{id:'second',title:'Toán',score:0,correct:0,total:2}});
  schedules=0;
  const sent=[];
  // Bản cũ trả điểm nhưng không có danh sách xác nhận: giữ nguyên kết quả, không đoán.
  a.pushProgress=async data=>{sent.push(data);return {points:1};};
  await q.flush();
  assert.deepEqual([...sent[0].results.map(r=>r.id)],['first','second']);
  assert.deepEqual([...q.queue()[0].results.map(r=>r.id)],['first','second']);
  assert.equal(schedules,0,'Không tự gửi lại khi máy chủ chưa xác nhận kết quả');
  assert.equal(q.queue()[0].value,0,'Máy chủ đã nhận điểm nên lần thử lại không gửi thưởng');
  a.pushProgress=async ()=>({points:1,resultsAcknowledged:[]});
  await q.flush();
  assert.equal(schedules,0);
  assert.equal(q.queue()[0].results.length,2);
  // Phản hồi chỉ xác nhận một mã: giữ mã còn lại để thử lại thủ công.
  a.pushProgress=async data=>{sent.push(data);return {points:1,resultsAcknowledged:['second']};};
  await q.flush();
  assert.deepEqual([...sent[1].results.map(r=>r.id)],['first','second']);
  assert.deepEqual([...q.queue()[0].results.map(r=>r.id)],['first']);
  assert.equal(schedules,0);
  a.pushProgress=async data=>{sent.push(data);return {points:1,resultsAcknowledged:['first']};};
  await q.flush();
  assert.equal(q.queue().length,0);
  // Mất phản hồi cũng giữ nguyên cả điểm và lượt nộp.
  q.push(event,{result:{id:'third',title:'Toán',score:2,correct:1,total:2}});
  schedules=0;
  a.pushProgress=async ()=>null;
  await q.flush();
  assert.equal(q.queue()[0].results.length,1);
  assert.equal(q.queue()[0].value,.5);
  assert.equal(schedules,0,'Lô lỗi chờ mạng, không tự lặp ngay');
});
