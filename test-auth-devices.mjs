/**
 * Kiểm ba điều về đăng nhập, chạy trên máy chủ thật (Render):
 *
 *   1. Đăng nhập từ hai "thiết bị" (hai client) không làm chết phiên của nhau.
 *   2. Thưởng đăng nhập chỉ cộng MỘT lần mỗi tài khoản mỗi ngày, dù vào từ máy nào.
 *   3. Token cũ không chết chỉ vì đăng nhập ở nơi khác.
 *
 * Chạy: TEST_USER=... TEST_PASS=... node test-auth-devices.mjs
 */
const API = 'https://sh12-license-server.onrender.com';
const USER = process.env.TEST_USER || '';
const PASS = process.env.TEST_PASS || '';

if (!USER || !PASS) {
  console.log('Thiếu TEST_USER / TEST_PASS. Đặt rồi chạy lại:');
  console.log('  $env:TEST_USER="ten"; $env:TEST_PASS="matkhau"; node test-auth-devices.mjs');
  process.exit(0);
}

const post = async (path, body, token) => {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { 'x-account-token': token } : {}) },
    body: JSON.stringify(body || {}),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

const get = async (path, token) => {
  const res = await fetch(API + path, {
    headers: token ? { 'x-account-token': token } : {},
    cache: 'no-store',
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'OK  ' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

// 0. đăng nhập "thiết bị A" (PC)
const a = await post('/api/quiz/auth/login', { username: USER, password: PASS });
if (a.status !== 200) {
  console.log('Không đăng nhập được:', a.status, a.data.error || JSON.stringify(a.data).slice(0, 200));
  process.exit(1);
}
const tokenA = a.data.token;
check('đăng nhập PC trả token', !!tokenA);
check('PC nhận được thông tin thưởng', a.data.dailyBonus !== undefined, JSON.stringify(a.data.dailyBonus || null));
const bonusA = Number(a.data.dailyBonus?.gained || 0);

// 1. đăng nhập "thiết bị B" (điện thoại)
const b = await post('/api/quiz/auth/login', { username: USER, password: PASS });
const tokenB = b.data.token;
check('đăng nhập điện thoại trả token', !!tokenB);
check('hai token KHÁC nhau', tokenA !== tokenB, 'cùng token nghĩa là máy chủ tái sử dụng');

// 2. token PC vẫn sống sau khi điện thoại đăng nhập
const stillA = await get('/api/quiz/auth/session', tokenA);
check('phiên PC KHÔNG mất khi điện thoại đăng nhập', stillA.status === 200, 'HTTP ' + stillA.status);
const stillB = await get('/api/quiz/auth/session', tokenB);
check('phiên điện thoại cũng sống', stillB.status === 200, 'HTTP ' + stillB.status);

// 3. thưởng không cộng lần hai trong cùng ngày
const bonusB = Number(b.data.dailyBonus?.gained || 0);
check(
  'thưởng KHÔNG cộng lần hai cho cùng tài khoản trong cùng ngày',
  bonusB === 0,
  bonusA > 0 ? `PC +${bonusA.toFixed(2)}, điện thoại +${bonusB.toFixed(2)}` : `PC đã nhận hôm nay, điện thoại +${bonusB.toFixed(2)}`
);

// 4. lần ba: vẫn không cộng, cả hai token vẫn sống
const c = await post('/api/quiz/auth/login', { username: USER, password: PASS });
check('lần đăng nhập thứ ba cũng không cộng thưởng', Number(c.data.dailyBonus?.gained || 0) === 0);
const aliveA = await get('/api/quiz/auth/session', tokenA);
const aliveB = await get('/api/quiz/auth/session', tokenB);
check('token PC vẫn sống sau 3 lần đăng nhập', aliveA.status === 200);
check('token điện thoại vẫn sống sau 3 lần đăng nhập', aliveB.status === 200);

// 5. token rác bị từ chối
const junk = await get('/api/quiz/auth/session', 'abc.def');
check('token rác bị từ chối', junk.status === 401, 'HTTP ' + junk.status);

// 6. phiên trả điểm tài khoản
const sess = await get('/api/quiz/auth/session', tokenA);
const pts = Number(sess.data?.account?.points || 0);
check('phiên trả điểm của tài khoản', Number.isFinite(pts), 'points=' + pts);

console.log('\n=== TỔNG ===');
const bad = results.filter((r) => !r.ok);
console.log(`${results.length - bad.length}/${results.length} đạt`);
if (bad.length) {
  console.log('Cần sửa:');
  bad.forEach((r) => console.log(' - ' + r.name + (r.detail ? ' — ' + r.detail : '')));
}
process.exit(bad.length ? 1 : 0);
