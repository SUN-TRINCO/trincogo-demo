// ஓட்டுநர் உள்நுழைவு நிலை: driver-session.js-ஐப் போலியான Firebase-உடனும், நாமே நகர்த்தும் கடிகாரத்துடனும் இயக்கிப் பார்க்கும் சோதனைகள்.
// H1, H2, M3, M5, L1, L2: படி 1 பாதுகாப்பு ஆய்வின் குறை எண்கள். உண்மையான உலாவிச் சோதனைகள்: tests/browser/.
import { test, mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stateOf, maskPhone, createSession } from '../driver-session.js';

mock.method(console, 'warn', () => {});
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const MIN = 60000, GRACE = 10 * MIN, EVERY = 5 * MIN;
// server: Firebase Auth வழங்கியில் உள்ள கணக்குப் பதிவு (displayName). person: ஓர் உள்நுழைவு; at = OTP போட்ட நேரம் (auth_time)
const server = { names: {}, down: false };
const person = (uid, phoneNumber, at) => ({ uid, phoneNumber, at, displayName: null,
  async reload() { if (server.down) throw { code: 'auth/network-request-failed' }; this.displayName = server.names[uid] || null; },
  async getIdTokenResult(force) { if (force && server.down) throw { code: 'auth/network-request-failed' }; return { claims: { auth_time: this.at, iat: Math.round(clock / 1000) } }; } });
const updateProfile = async (u, { displayName }) => { if (server.down) throw { code: 'auth/network-request-failed' }; server.names[u.uid] = u.displayName = displayName; if (server.reissue) u.at = Math.round(clock / 1000) + 1; };
const ASHA = person('a', '+94770000001', 1000), RAVI = person('r', '+94770000002', 1000), ashaAgain = () => person('a', '+94770000001', Math.round(clock / 1000) + 2);      // உடனே புதிய OTP: பூட்டப்படக் கூடாது
const OK = { status: 'approved', driverNo: '1001', fullName: 'ஆஷா', plate: 'ABC1234', plateDisplay: 'ABC-1234', nic: '199012304567' };
const OFFLINE = { code: 'unknown', message: 'Request failed with error: Failed to fetch' };      // Firestore Lite: இணையம் இல்லாதபோது Chrome-இல் உண்மையில் வருவது
const store = () => { const m = new Map(); return { m, getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

let clock = 0;
beforeEach(() => { server.names = {}; server.down = server.reissue = false; ASHA.at = 1000; mock.timers.reset(); mock.timers.enable({ apis: ['setTimeout'] }); clock = 1e12; });
const pass = async (ms, step = 1000) => { for (let t = 0; t < ms; t += step) { const s = Math.min(step, ms - t); clock += s; mock.timers.tick(s); await flush(); } };

// phone: ஒரே கைபேசியின் சேமிப்பிடங்களும் Firebase கணக்கும் (பக்கம் மீண்டும் ஏறினாலும் தொடரும்)
const device = (user = ASHA) => ({ auth: { currentUser: user }, session: store(), local: store(), docs: { 'drivers/a': OK }, stuck: false, online: true });
async function open(d = device(), { load } = {}) {
  const p = { d, screens: [], fail: null, hold: null, reloads: 0, reads: 0, signOuts: 0, visible: true };
  let tell = () => {};
  const fb = {
    auth: d.auth, db: {}, doc: (_, ...x) => x.join('/'),
    getDoc: async (path) => { p.reads++; const rej = path.startsWith('rejections/'), fail = rej && p.rejFail || p.fail, data = d.docs[path], hold = rej && p.rejHold || p.hold; if (hold) await hold; if (fail) throw fail; return { exists: () => !!data, data: () => data }; },
    updateProfile,
    onAuthStateChanged: (_, f) => { tell = f; f(d.auth.currentUser); },
    // stuck: 'keep' = முடிந்தது என்கிறது, ஆனால் கணக்கு நீங்கவில்லை; 'hang' = பதிலே இல்லை; 'error' = பிழை
    signOut: () => { p.signOuts++; if (d.stuck === 'hang') return new Promise(() => {}); if (d.stuck === 'error') return Promise.reject({ code: 'auth/internal-error' }); if (!d.stuck) d.auth.currentUser = null; return Promise.resolve(); }
  };
  const s = createSession({ load: load || (async () => fb), show: (state, info) => p.screens.push({ state, ...info }), online: () => d.online, reload: () => p.reloads++, now: () => clock, mono: () => clock, visible: () => p.visible, session: d.session, local: d.local, jar: d.jar, firstNo: 1001 });
  p.s = s; p.user = async (u) => { d.auth.currentUser = u; tell(u); await flush(); };
  p.at = () => p.screens[p.screens.length - 1]; p.state = () => p.at().state; p.opened = () => p.screens.some((x) => x.state === 'approved');
  p.leave = async () => { const j = s.leave(); await flush(); mock.timers.tick(2000); await flush(); await j; };
  await s.start(); await flush();
  return p;
}
// பக்கம் தானாக மீண்டும் ஏறுவதை, அது நிற்கும் வரை பின்தொடர்
async function follow(p) { const pages = [p]; while (p.reloads && pages.length < 12) { p = await open(p.d); await flush(); mock.timers.tick(2000); await flush(); pages.push(p); } return pages; }

// ---------- அடிப்படை ----------
test('சரியாக "approved" என்றால் மட்டும் உள்ளே; தெரியாத எந்த நிலையும் pending', async () => {
  assert.equal(stateOf(OK, null), 'approved');
  for (const status of [undefined, null, '', 'Approved', 'APPROVED', 'approved ', ' approved', 'blocked', 'unknown', true, 1, ['approved'], { approved: true }, 'pending'])
    assert.equal(stateOf({ ...OK, status }, null), 'pending', JSON.stringify(status));
  assert.equal(stateOf({ status: 'pending' }, { reasons: ['photo'] }), 'pending');
  assert.equal(stateOf(null, OK), 'rejected'); assert.equal(stateOf(null, null), 'none');
});

test('ஒவ்வொரு நிலையும்: approved, pending, rejected, பதிவு இல்லை, உள்நுழையவில்லை', async () => {
  const see = async (docs, user) => { const d = device(user); d.docs = docs; const { uid, ...x } = (await open(d)).at(); return x; };
  const phone = '077 *** 0001';
  assert.deepEqual(await see({ 'drivers/a': OK }), { state: 'approved', phone, driverNo: '1001', fullName: 'ஆஷா', plate: 'ABC-1234' });       // NIC இல்லை
  assert.deepEqual(await see({ 'drivers/a': { status: 'pending' } }), { state: 'pending', phone });
  assert.deepEqual(await see({ 'drivers/a': { ...OK, status: 'blocked' } }), { state: 'pending', phone });                                    // எண், பெயர் திரைக்கே போகாது
  assert.deepEqual(await see({ 'drivers/a': { status: 'rejected', reasons: ['photo'] } }), { state: 'rejected', phone, reasons: ['photo'], again: false });
  assert.deepEqual(await see({ 'rejections/a': { reasons: ['expired'] } }), { state: 'rejected', phone, reasons: ['expired'], again: true });
  assert.deepEqual(await see({}), { state: 'none', phone });
  assert.deepEqual(await see({}, null), { state: 'login' });
  assert.equal(maskPhone('+94771234567'), '077 *** 4567'); assert.equal(maskPhone(null), '');
});

test('முதல் சரிபார்ப்பில் எந்தப் பிழையும்: உள்ளே விடாது, சலுகை இல்லை, "பதிவு இல்லை" என்றும் சொல்லாது', async () => {
  for (const fail of [OFFLINE, { code: 'unavailable' }, { code: 'permission-denied' }, { code: 'internal' }, {}, null].map((x) => x || new Error('x'))) {
    const p = await open(device(null)); p.fail = fail; await p.user(ASHA);
    assert.equal(p.state(), 'problem'); assert.ok(!p.screens.some((x) => ['approved', 'none'].includes(x.state)));
    p.fail = null; p.s.check(); await flush(); assert.equal(p.state(), 'approved');
  }
  const p = await open(device(), { load: async () => { throw new TypeError('blocked'); } });      // firebase-init.js ஏறவில்லை
  assert.equal(p.state(), 'problem'); p.s.check(); assert.equal(p.reloads, 1);
});

test('பதில் வராமலே இருந்தால் 20 வினாடியில் "சரிபார்க்க முடியவில்லை"', async () => {
  const p = await open(device(null)); p.hold = new Promise(() => {}); await p.user(ASHA);
  await pass(19999); assert.equal(p.state(), 'loading'); await pass(1); assert.equal(p.state(), 'problem');
});

// ---------- H1: வெளியேறுதல் ----------
for (const stuck of ['keep', 'hang', 'error'])
  test('H1 வெளியேற்றம் எப்போதும் தோல்வி (' + stuck + '): பழைய சுயவிபரம் ஒருபோதும் திறக்காது; 3 முயற்சிக்குப் பின் Reload நிற்கும்', async () => {
    const d = device(), p = await open(d); d.stuck = stuck; await p.leave();
    assert.notEqual(p.state(), 'approved');
    const pages = await follow(p);
    assert.equal(pages.length, 4, 'Reload நிற்க வேண்டும்'); pages.slice(1).forEach((x) => assert.ok(!x.opened(), 'சுயவிபரம் தெரியக் கூடாது'));
    const last = pages[3]; assert.equal(last.state(), 'logoutFailed'); assert.equal(last.reads, 0);
    for (const go of [() => last.s.seen(), () => last.s.check(), () => pass(GRACE + EVERY, 5000)]) { await go(); await flush(); await pass(1000); assert.equal(last.state(), 'logoutFailed'); }
    for (let i = 0; i < 3; i++) { const again = await open(d); await flush(); assert.equal(again.state(), 'logoutFailed', 'Refresh / புதிய Tab'); assert.equal(again.reloads, 0); }
    d.session = store(); assert.equal((await open(d)).state(), 'logoutFailed', 'புதிய Tab: sessionStorage வெற்று');
    d.stuck = false; await last.leave(); const end = (await follow(last)).pop();                    // Retry, இம்முறை வெற்றி
    assert.equal(end.state(), 'login'); assert.ok(!end.opened());
    await end.user(ASHA); assert.equal(end.state(), 'approved', 'உறுதியான பிறகு புதிய உள்நுழைவு தடையில்லை'); assert.equal(end.signOuts, 0);
  });

test('H1 இணையம் இல்லாமல் வெளியேற்றம் தோல்வி: பழைய கணக்கு மறைக்கப்படும், அடுத்த முறை திறந்தாலும் தெரியாது', async () => {
  for (const stuck of ['keep', 'hang', 'error']) {
    const d = device(), p = await open(d); d.stuck = stuck; d.online = false; await p.leave();
    assert.equal(p.reloads, 0); assert.equal(p.state(), 'logoutFailed', stuck); p.s.seen(); await flush(); assert.equal(p.state(), 'logoutFailed');
    const q = await open(d); await flush(); mock.timers.tick(2000); await flush(); assert.ok(!q.opened()); assert.equal(q.state(), 'logoutFailed');
  }
  const d = device(), p = await open(d); d.online = false; await p.leave(); assert.equal(p.state(), 'login'); assert.equal((await open(d)).state(), 'login');      // வெற்றி
});

test('H1 உறுதியாகும் வரை அடையாளம் அழியாது; உறுதியானதும் அழியும்; இரண்டு சேமிப்பிடமும் இல்லாவிட்டாலும் திறக்காது', async () => {
  const d = device(), p = await open(d); d.stuck = 'keep'; await p.leave(); const has = () => d.local.getItem('trincogo.out') !== null;
  assert.ok(has()); await follow(p); assert.ok(has()); d.auth.currentUser = null; const q = await open(d); assert.equal(q.state(), 'login'); assert.ok(!has());
  const no = { getItem() { throw 1; }, setItem() { throw 1; }, removeItem() { throw 1; } };
  const x = { ...device(), local: no, session: no, stuck: 'keep' }, r = await open(x); await r.leave(); assert.equal(r.reloads, 0, 'அடையாளம் வைக்க முடியாவிட்டால் Reload ஆபத்து'); assert.equal(r.state(), 'logoutFailed');
});

test('H1 Firebase ஏறும் முன் வெளியேறுதல்; மெதுவான பழைய பதில்; இருமுறை அழுத்தல்', async () => {
  const d = device(), b = await open(d, { load: async () => { throw new Error('x'); } }); b.s.leave(); await flush(); assert.equal(b.reloads, 1);
  const n = await open(d); await flush(); assert.ok(!n.opened()); assert.equal(n.signOuts, 1);
  const p = await open(); let free; p.hold = new Promise((r) => { free = r; }); p.s.check(); await flush();
  const j = [p.s.leave(), p.s.leave()]; free(); await flush(); await Promise.all(j); assert.equal(p.signOuts, 1); assert.equal(p.state(), 'loading');
});

// ---------- H2: 10 நிமிடச் சலுகை ----------
test('H2 எந்தப் புதிய நிகழ்வும் இல்லாமல், இணையம் இல்லாதபோது 10 நிமிடத்தில் தானாகப் பூட்டும்', async () => {
  const p = await open(); p.fail = OFFLINE;
  await pass(GRACE - 1000); assert.equal(p.state(), 'approved'); await pass(1000); assert.equal(p.state(), 'problem');
  p.fail = null; await pass(MIN); assert.equal(p.state(), 'approved', 'இணையம் வந்தபின் புதிய சரிபார்ப்புக்குப் பிறகே');
});

test('H2 பதிலே வராத வழங்கி: சலுகை முடிந்ததும் பூட்டும்', async () => {
  const p = await open(); p.hold = new Promise(() => {}); await pass(GRACE); assert.equal(p.state(), 'problem');
});

test('H2 தொடர்ச்சியான இணையப் பிழைகள் காலத்தை நீட்டிக்காது; கடைசி வெற்றியிலிருந்தே கணக்கு', async () => {
  const p = await open(); await pass(4 * MIN); p.s.check(); await flush(); p.fail = { code: 'unavailable' };      // கடைசி வெற்றி: 4ஆம் நிமிடம்
  for (let i = 0; i < 19; i++) { await pass(30000); p.s.seen(); await flush(); assert.equal(p.state(), 'approved', i); }
  await pass(30000); assert.equal(p.state(), 'problem');
});

test('H2 உண்மையான இணையப் பிழைகளுக்கு மட்டும் சலுகை; மற்ற எல்லாவற்றுக்கும் உடனடிப் பூட்டு', async () => {
  for (const fail of [OFFLINE, { code: 'unavailable' }, { code: 'deadline-exceeded' }, { code: 'auth/network-request-failed' }, { code: 'unknown', message: 'Request failed with error: NetworkError when attempting to fetch resource.' }, { code: 'unknown', message: 'Request failed with error: Load failed' }]) {
    const p = await open(); p.fail = fail; await pass(EVERY); assert.equal(p.state(), 'approved', JSON.stringify(fail));
  }
  for (const fail of [{ code: 'unauthenticated' }, { code: 'permission-denied' }, { code: 'auth/user-token-expired' }, { code: 'auth/user-disabled' }, { code: 'internal' }, { code: 'resource-exhausted' }, { code: 'unknown' }, { code: 'unknown', message: 'Request failed with error: Server Error' }, {}, new TypeError('x')]) {
    const p = await open(); p.fail = fail; await pass(EVERY); assert.equal(p.state(), 'problem', JSON.stringify(fail));
    p.fail = OFFLINE; p.s.check(); await flush(); assert.equal(p.state(), 'problem', 'சலுகை ரத்து: பிறகு இணையப் பிழை வந்தாலும் திறக்காது');
  }
});

test('H2 பக்கம் திறந்திருக்கும்போது ஓட்டுநர் நீக்கப்பட்டால், திட்டமிட்ட மறுசரிபார்ப்பில் பூட்டும்', async () => {
  for (const [docs, want] of [[{}, 'none'], [{ 'drivers/a': { ...OK, status: 'pending' } }, 'pending'], [{ 'rejections/a': { reasons: [] } }, 'rejected'], [{ 'drivers/a': { ...OK, status: 'blocked' } }, 'pending']]) {
    const p = await open(); p.d.docs = docs; await pass(EVERY); assert.equal(p.state(), want); assert.equal(p.at().driverNo, undefined);
  }
});

test('H2 பின்னணியில் சலுகை முடிந்த பிறகு திறந்தால்: பதிலுக்குக் காத்திருக்காமல் உடனே பூட்டும்', async () => {
  const p = await open(); p.visible = false; clock += GRACE + 1; p.hold = new Promise(() => {});      // கைபேசி உறங்கியது: timer ஓடவில்லை
  p.visible = true; p.s.seen(); assert.equal(p.state(), 'problem');
  const q = await open(); clock -= 5 * MIN; q.hold = new Promise(() => {}); q.s.seen(); assert.equal(q.state(), 'problem', 'கடிகாரத்தைப் பின்னே தள்ளினால்');
});

test('H2 பூட்டிய பிறகு வரும் பழைய பதில் திறக்காது; கணக்கு மாறினால் முந்தையவரின் பதிலும் சலுகையும் செல்லாது', async () => {
  const p = await open(); let free; await pass(EVERY - 1000); p.hold = new Promise((r) => { free = r; }); clock += GRACE; p.s.check(); await flush();
  mock.timers.tick(GRACE); await flush(); assert.equal(p.state(), 'problem'); p.hold = new Promise(() => {}); free(); await flush(); assert.equal(p.state(), 'problem');
  const q = await open(); q.hold = new Promise((r) => { free = r; }); q.s.check(); await flush(); q.hold = null;
  await q.user(RAVI); assert.equal(q.state(), 'none'); assert.equal(q.at().phone, '077 *** 0002'); free(); await flush(); assert.equal(q.state(), 'none');
  q.fail = OFFLINE; q.s.check(); await flush(); assert.equal(q.state(), 'problem', 'ஆஷாவின் சலுகை ரவிக்கு இல்லை'); await q.user(null); assert.equal(q.state(), 'login');
});

test('H2 வாசிப்புகள்: 5 நிமிடத்துக்கு ஒன்று; மறைந்த பக்கத்தில் இல்லை; 30 வினாடிக்குள் மீண்டும் பார்த்தால் இல்லை; திரை மின்னாது', async () => {
  const p = await open(); assert.equal(p.reads, 1); await pass(60 * MIN, 5000); assert.equal(p.reads, 13); assert.equal(p.state(), 'approved');
  assert.equal(p.screens.filter((x) => x.state === 'loading').length, p.screens.findIndex((x) => x.state === 'approved'), 'தொடக்கத்தில் மட்டும்');
  for (let i = 0; i < 20; i++) { p.s.seen(); await flush(); await pass(1000); } assert.equal(p.reads, 13);
  p.visible = false; await pass(9 * MIN, 5000); assert.equal(p.reads, 13);
  p.visible = true; p.s.seen(); await flush(); assert.equal(p.reads, 14); assert.equal(p.state(), 'approved');
});

// ---------- L1: சுயவிபரம் முழுமை ----------
test('L1 எண், பெயர், வாகன எண்: ஒன்று இல்லாவிட்டாலும் தவறாக இருந்தாலும் சுயவிபரம் இல்லை, பிழைத் திரை', async () => {
  const bad = { driverNo: [undefined, null, '', 1001, '0', '1000', '01001', '10 01', 'TG1001', '1'.repeat(16)], fullName: [undefined, null, '', '  ', 'ab', ' ஆஷா', 5, 'x'.repeat(81), '1234'], plateDisplay: [undefined, '', 'XYZ-9999', 12, 'A'.repeat(17)], plate: [undefined, '', 'ABC-1234', 'A1'] };
  for (const k in bad) for (const v of bad[k]) { const d = device(); d.docs = { 'drivers/a': { ...OK, [k]: v } }; const p = await open(d); assert.equal(p.state(), 'problem', k + '=' + v); assert.ok(!p.opened()); }
  for (const good of [{ driverNo: '10000' }, { fullName: 'Wickramasinghe Arachchilage Don' }, { plateDisplay: 'EP ABC-1234' }, { plate: '2034567', plateDisplay: '203-4567' }]) { const d = device(); d.docs = { 'drivers/a': { ...OK, ...good } }; assert.equal((await open(d)).state(), 'approved', JSON.stringify(good)); }
});

// ---------- T1 (H1-R): பொதுவான சேமிப்பிடம் கிடைக்காதபோது ----------
// off = true: உலாவி சேமிப்பைத் தடுக்கிறது. 'mute': பிழை தராமல் எதையும் சேமிக்காது; 'full': படிக்கலாம், எழுத முடியாது
const faulty = (off) => { const m = new Map(), f = { off, m }, deny = (w) => { if (f.off === true || (w && f.off === 'full')) throw Object.assign(new Error('x'), { name: 'SecurityError' }); };
  return Object.assign(f, { getItem: (k) => { deny(); return f.off === 'mute' ? null : m.get(k) ?? null; }, setItem: (k, v) => { deny(1); if (!f.off) m.set(k, String(v)); }, removeItem: (k) => { deny(); if (f.off !== 'mute') m.delete(k); } }); };
const jar = () => { const j = { n: null, get: () => j.n, set: (n) => { j.n = String(n); }, remove: () => { j.n = null; } }; return j; };
const blockedDevice = (off) => ({ ...device(), local: faulty(off), jar: jar() });
const settle = async (p) => { for (let i = 0; i < 4; i++) { mock.timers.tick(2000); await flush(); } return p; };

test('T1 localStorage இல்லை + வெளியேற்றம் தோல்வி + அதே Firebase கணக்குடன் புதிய Tab: சுயவிபரம் திறக்காது', async () => {
  for (const off of [true, 'mute', 'full']) for (const stuck of ['keep', 'hang', 'error']) for (const withJar of [true, false]) {
    server.names = {}; const d = blockedDevice(false); if (!withJar) d.jar = null; const p = await open(d); assert.equal(p.state(), 'approved');
    d.local.off = off; d.stuck = stuck; await p.leave(); assert.equal(p.state(), 'logoutFailed'); assert.equal(p.reloads, 0);
    for (let i = 0; i < 3; i++) { d.session = store(); const q = await settle(await open(d)); assert.ok(!q.opened(), 'புதிய Tab ' + off + stuck + withJar); assert.ok(['storage', 'logoutFailed'].includes(q.state()), q.state()); assert.equal(q.reads, 0); }
  }
});
test('T1 உள்நுழையும்போதே சேமிப்பிடம் இல்லை; sessionStorage வேலை செய்தாலும் திறக்காது', async () => {
  for (const off of [true, 'mute', 'full']) {
    const d = blockedDevice(off), p = await open(d); assert.equal(p.state(), 'storage'); assert.equal(p.reads, 0); assert.equal(p.s.ready?.(), false);
    for (const go of [() => p.s.seen(), () => p.s.check(), () => pass(GRACE, 5000)]) { await go(); await flush(); assert.equal(p.state(), 'storage'); }
    assert.ok(!p.opened()); assert.equal(p.reloads, 0);
    d.local.off = false; p.s.check(); await flush(); assert.equal(p.reloads, 1); assert.equal((await open(d)).state(), 'approved', 'சேமிப்பிடம் திரும்பியது, வெளியேறச் சொல்லவில்லை');
  }
  const d = { ...device(), local: null, jar: null }; assert.equal((await open(d)).state(), 'storage', 'local = null');
  assert.equal((await open({ ...blockedDevice(true), auth: { currentUser: null } })).state(), 'storage', 'உள்நுழையாதவர்');
});
test('T1 உள்நுழைந்த பிறகு தடுக்கப்பட்டால்: நிகழ்வு இல்லாமலே 5 வினாடியில், பார்த்ததும், பயிற்சி தொடங்கும்போதும் உடனே பூட்டும்', async () => {
  const p = await open(blockedDevice(false)); p.d.local.off = true; await pass(5000); assert.equal(p.state(), 'storage'); assert.equal(p.reads, 1, 'வாசிப்பு தேவையில்லை');
  const q = await open(blockedDevice(false)); q.d.local.off = true; q.s.seen(); assert.equal(q.state(), 'storage');
  const r = await open(blockedDevice(false)); assert.equal(r.s.ready(), true); r.d.local.off = true; assert.equal(r.s.ready(), false); assert.equal(r.state(), 'storage');
});
test('T1 ஏற்கனவே திறந்த மற்ற Tab: அடையாளம் வைக்க முடியாத வெளியேற்றமும் தெரியும்', async () => {
  const d = blockedDevice(false), a = await open(d), b = await open(d); d.local.off = 'full'; d.stuck = 'keep'; await a.leave(); d.local.off = false;      // b பார்க்கும்போது சேமிப்பிடம் மீண்டும் வேலை செய்கிறது
  await pass(5000); assert.equal(b.state(), 'logoutFailed');
});
test('T1 சேமிப்பிடம் பிறகு திரும்பினாலும், உறுதியாகாத வெளியேற்றம் மறக்காது; உறுதியான பிறகே அடையாளம் அழியும்', async () => {
  const d = blockedDevice(false), p = await open(d); d.local.off = true; d.stuck = 'keep'; await p.leave(); assert.equal(d.jar.n, '1');
  d.local.off = false; const q = await open(d); await follow(q); assert.ok(!q.opened()); const last = (await follow(await open(d))).pop(); assert.equal(last.state(), 'logoutFailed'); assert.ok(d.jar.n !== null || d.local.getItem('trincogo.out') !== null);
  d.stuck = false; await last.leave(); const end = (await follow(last)).pop(); assert.equal(end.state(), 'login'); assert.equal(d.jar.n, null); assert.equal(d.local.getItem('trincogo.out'), null);
  await end.user(ashaAgain()); assert.equal(end.state(), 'approved');
});
test('T1 சேமிப்பிடம் இல்லாதபோது Firebase "யாரும் இல்லை" என்றாலும் அடையாளம் அழியாது', async () => {
  const d = blockedDevice(false), p = await open(d); d.local.off = true; d.stuck = 'keep'; await p.leave(); d.auth.currentUser = null; const q = await open(d); assert.equal(q.state(), 'storage'); assert.equal(d.jar.n, '1');
  d.auth.currentUser = ASHA; d.local.off = false; const r = await settle(await open(d)); assert.ok(!r.opened(), 'பழைய கணக்கு IndexedDB-இலிருந்து திரும்பினால்');
});
test('T1 Retry: தோல்வி, பிறகு வெற்றி; வேறு ஓட்டுநர்; தாமதமான பழைய பதில்', async () => {
  const d = blockedDevice(false), p = await open(d); d.docs['drivers/r'] = { ...OK, driverNo: '1002' }; d.local.off = true; d.stuck = 'error'; await p.leave(); await p.leave(); assert.equal(p.state(), 'logoutFailed');
  d.stuck = false; await p.leave(); assert.equal(d.auth.currentUser, null); assert.equal(p.state(), 'storage');
  await p.user(RAVI); assert.notEqual(p.state(), 'approved', 'சேமிப்பிடம் இல்லாமல் வேறு ஓட்டுநரும் நுழைய முடியாது'); assert.ok(!p.screens.some((x) => x.driverNo === '1002'));
  d.auth.currentUser = null; d.local.off = false; const q = await open(d); assert.equal(q.state(), 'login'); await q.user(RAVI); assert.equal(q.at().driverNo, '1002');
  server.names = {}; let free; const x = await open(blockedDevice(false)); x.hold = new Promise((r) => { free = r; }); x.s.check(); await flush(); x.d.local.off = true; await pass(5000); assert.equal(x.state(), 'storage'); free(); await flush(); assert.equal(x.state(), 'storage');
});

// ---------- T4: localStorage, Cookie இரண்டும் தடை + வெளியேற்றம் தோல்வி, பிறகு தடை நீங்குதல் ----------
const bare = () => ({ ...blockedDevice(false), jar: null });      // Cookie-உம் இல்லை
test('T4 பக்கம் மூடி, தடை நீங்கிய பிறகு பழைய Firebase கணக்கு திரும்பினால்: திறக்காது, தானே வெளியேற்றும்; புதிய OTP உள்நுழைவு பூட்டப்படாது', async () => {
  for (const stuck of ['keep', 'hang', 'error']) for (const reissue of [false, true]) {
    ASHA.at = 1000; server.names = {}; server.reissue = reissue; const d = bare(), p = await open(d); assert.equal(p.state(), 'approved'); d.local.off = true; d.stuck = stuck; await p.leave(); assert.equal(p.state(), 'logoutFailed');
    d.local.off = false; const pages = await follow(await settle(await open(d)));                  // புதிய Tab / உலாவியை மூடித் திறத்தல்: நினைவில் எதுவும் இல்லை
    pages.forEach((x) => assert.ok(!x.opened(), stuck + reissue)); assert.equal(pages.pop().state(), 'logoutFailed'); assert.ok(pages.length < 6, 'Reload நிற்கும்');
    d.stuck = false; const q = await open(d); await q.leave(); const end = (await follow(q)).pop(); assert.equal(end.state(), 'login');
    await end.user(ashaAgain()); assert.equal(end.state(), 'approved', 'புதிய உள்நுழைவு'); assert.equal((await open(d)).state(), 'approved');
  }
});
test('T4 அதே ஓட்டுநரின் வேறு கைபேசி பாதிக்கப்படாது; பதிவில் நேர எண்கள் மட்டும்', async () => {
  const d = bare(), p = await open(d), other = bare(); other.auth = { currentUser: person('a', '+94770000001', 2000) }; d.local.off = true; d.stuck = 'keep'; await p.leave();
  assert.equal(server.names.a, 'out:1000'); assert.equal((await open(other)).state(), 'approved');
});
test('T4 பக்கம் திறந்தே இருந்தால்: தடை நீங்கியதும், எதையும் திறக்கும் முன், தானே வெளியேற்றும்', async () => {
  const d = bare(), p = await open(d); server.down = true; d.local.off = true; d.stuck = 'keep'; await p.leave(); assert.equal(p.state(), 'logoutFailed'); assert.equal(p.at().storage, true, 'தடையை நீக்கச் சொல்லும் செய்தி');
  const n = p.screens.length; await pass(MIN, 5000); assert.equal(p.signOuts, 1, 'தடை இருக்கும்வரை மீண்டும் மீண்டும் முயலாது'); assert.equal(p.screens.length, n);
  d.stuck = false; d.local.off = false; await pass(5000); await pass(2000); assert.equal(d.auth.currentUser, null); assert.equal(p.reloads, 1); assert.ok(!p.screens.slice(1).slice(n - 1).some((x) => x.state === 'approved')); assert.equal((await open(d)).state(), 'login');
});
test('T4 இணையமும் இல்லை: வெளியேறிவிட்டதாகச் சொல்லாது; இணையம் வந்ததும் கணக்கில் பதிக்கும்', async () => {
  const d = bare(), p = await open(d); server.down = true; d.local.off = true; await p.leave(); assert.equal(p.state(), 'logoutFailed', 'Firebase முடிந்தது என்றாலும் எங்கும் பதியவில்லை');
  server.down = false; await pass(MIN + 5000, 5000); assert.match(server.names.a || '', /^out:/); assert.equal(p.signOuts, 1);
  d.auth.currentUser = ASHA; d.local.off = false; assert.ok(!(await settle(await open(d))).opened(), 'IndexedDB-இலிருந்து பழைய கணக்கு திரும்பினாலும்');
});
test('T4 கணக்கின் நிலை தெரியாவிட்டால் திறக்காது; திறந்திருந்தால் சாதாரண 10 நிமிடச் சலுகை', async () => {
  server.down = true; const p = await open(); assert.equal(p.state(), 'problem'); server.down = false; await pass(MIN); assert.equal(p.state(), 'approved');
  server.down = true; await pass(GRACE - MIN); assert.equal(p.state(), 'approved'); await pass(2 * MIN); assert.equal(p.state(), 'problem');
});
test('T4 தடை மீண்டும் மீண்டும் வந்து போனாலும்: முடிவில்லா Reload, வெளியேற்றம், வாசிப்பு இல்லை', async () => {
  const d = bare(), p = await open(d); for (let i = 0; i < 60; i++) { d.local.off = i % 2 === 0; await pass(5000); } assert.equal(p.state(), 'storage'); assert.equal(p.reloads, 0); assert.equal(p.reads, 1); assert.equal(p.signOuts, 0);
  const e = bare(), q = await open(e); e.stuck = 'keep'; e.local.off = true; await q.leave(); for (let i = 0; i < 60; i++) { e.local.off = i % 2 === 1; await pass(5000); } assert.ok(q.signOuts <= 3, 'signOuts ' + q.signOuts); assert.ok(q.reloads <= 2); assert.equal(q.reads, 1); assert.ok(!q.screens.slice(3).some((x) => x.state === 'approved'));
});
test('T4 Cookie: பெயர், மதிப்பு, அமைப்புகள்; உருவாக்குவதும் அழிப்பதும் ஒரே Path; Firebase முகவரி firebase-init.js உடன் ஒன்றே', () => {
  const s = read('logout-guard.js'), src = s.match(/^const COOKIE = [\s\S]*?^};/m)[0].replace('export ', ''), run = (protocol) => { const set = [], c = vm.createContext({ OUT_KEY: 'trincogo.out', location: { protocol }, document: { get cookie() { return 'a=1; trincogo.out=2; xtrincogo.out=9'; }, set cookie(v) { set.push(v); } } }); vm.runInContext(src + ';cookieJar.set(1);cookieJar.remove();this.got=cookieJar.get()', c); assert.equal(c.got, '2'); return set; };
  assert.deepEqual(run('https:'), ['trincogo.out=1; max-age=31536000; path=/; SameSite=Strict; Secure', 'trincogo.out=; max-age=0; path=/; SameSite=Strict; Secure']);
  assert.deepEqual(run('http:'), ['trincogo.out=1; max-age=31536000; path=/; SameSite=Strict', 'trincogo.out=; max-age=0; path=/; SameSite=Strict']);
  assert.ok(read('firebase-init.js').includes("'" + s.match(/AUTH_URL = '([^']+)'/)[1] + "'"));
});

// ---------- T2 (H2-R): ஓட்டுநர் ஆவணம் இல்லை என்பது உறுதியான பிறகு ----------
test('T2 ஓட்டுநர் இல்லை + காரணத்தைப் படிப்பதில் எந்தப் பிழையும்: approved இல்லை, சலுகை இல்லை', async () => {
  for (const fail of [{ code: 'unavailable' }, OFFLINE, { code: 'timeout' }, { code: 'deadline-exceeded' }, { code: 'permission-denied' }, { code: 'unauthenticated' }, { code: 'unknown' }, { code: 'internal' }, {}, new TypeError('x')]) {
    const p = await open(); p.d.docs = {}; p.rejFail = fail; p.s.check(); await flush(); assert.equal(p.state(), 'inactive', JSON.stringify(fail)); assert.equal(p.at().driverNo, undefined); assert.equal(p.s.ready(), false);
    const n = p.screens.length; p.fail = OFFLINE; await pass(GRACE, 5000); p.s.seen(); p.s.check(); await flush(); assert.ok(!p.screens.slice(n).some((x) => x.state === 'approved'), 'தொடர்ச்சியான இணையப் பிழை');
  }
  const p = await open(device(null)); p.d.docs = {}; p.rejFail = OFFLINE; await p.user(ASHA); assert.equal(p.state(), 'inactive', 'முதல் சரிபார்ப்பிலும்');
});
test('T2 காரணம் படிக்கப்படும்போதே பூட்டியிருக்கும்; பதில் வராவிட்டால் 20 வினாடியில் "செயலில் இல்லை"', async () => {
  const p = await open(); p.d.docs = {}; p.rejHold = new Promise(() => {}); await pass(EVERY); assert.equal(p.state(), 'loading'); assert.equal(p.at().driverNo, undefined); assert.equal(p.s.ready(), false);
  p.s.seen(); await flush(); assert.equal(p.reads, 3, 'ஓடும் சரிபார்ப்பு இரட்டிக்காது'); await pass(19000); assert.equal(p.state(), 'loading'); await pass(1000); assert.equal(p.state(), 'inactive');
});
test('T2 நீக்கம் உறுதியான பிறகு வரும் பழைய "approved" பதில் திறக்காது', async () => {
  const p = await open(); let free; p.hold = new Promise((r) => { free = r; }); p.s.check(); await flush(); p.hold = null;      // பழைய வாசிப்பு (approved) நிற்கிறது
  p.d.docs = {}; p.rejFail = OFFLINE; p.s.check(); await flush(); assert.equal(p.state(), 'inactive'); free(); await flush(); assert.equal(p.state(), 'inactive'); p.fail = OFFLINE; p.s.check(); await flush(); assert.notEqual(p.state(), 'approved');
});
test('T2 புதிய அங்கீகாரம் கிடைத்ததும் மீளும், புதிய 10 நிமிடத்துடன்; சாதாரணச் சலுகை அப்படியே', async () => {
  const p = await open(); p.d.docs = {}; p.rejFail = OFFLINE; p.s.check(); await flush(); assert.equal(p.state(), 'inactive'); await pass(3 * MIN); assert.equal(p.state(), 'inactive');
  p.d.docs = { 'drivers/a': OK }; await pass(MIN); assert.equal(p.state(), 'approved'); p.fail = OFFLINE; await pass(GRACE - MIN); assert.equal(p.state(), 'approved'); await pass(MIN); assert.equal(p.state(), 'problem');
  const q = await open(); q.d.docs = { 'rejections/a': { reasons: ['photo'] } }; q.s.check(); await flush(); assert.equal(q.state(), 'rejected'); const n = await open(); n.d.docs = {}; n.s.check(); await flush(); assert.equal(n.state(), 'none');
});

// ---------- M5, L2 ----------
test('M5 வெளியேறினால் அந்த ஓட்டுநரின் பயிற்சிப் பதிவும் பாதி விண்ணப்பமும் அழியும்; மற்றவை அப்படியே', async () => {
  const p = await open(), s = p.d.local; for (const k of ['trincogo.training.a', 'trincogo.reg.a', 'trincogo.training.r', 'trincogo.driver.today', 'trincogo.lang']) s.setItem(k, 'x');
  assert.equal(p.at().uid, 'a'); await p.leave(); assert.deepEqual([...s.m.keys()].filter((k) => k !== 'trincogo.out').sort(), ['trincogo.driver.today', 'trincogo.lang', 'trincogo.training.r']);
});

test('L2 பிழைத் திரையிலிருந்து வெளியேறலாம்', async () => {
  const p = await open(device(null)); p.fail = { code: 'permission-denied' }; await p.user(ASHA); assert.equal(p.state(), 'problem');
  await p.leave(); assert.equal((await follow(p)).pop().state(), 'login');
});

// ---------- பக்கங்கள் ----------
const live = (config) => { const c = vm.createContext({}); vm.runInContext(config + '\n' + read('ottunar.html').match(/^ *var LIVE = .*$/m)[0], c); return c.LIVE; };
test('DRIVER_MODE இல்லை, அல்லது "live" தவிர வேறெது என்றாலும் demo; வெளியாகும் கோப்பில் demo', () => {
  assert.equal(live(''), false);
  for (const v of ["'demo'", "''", "'Live'", "'LIVE'", 'true', '1', 'null', 'undefined', "['live']"]) assert.equal(live('var DRIVER_MODE = ' + v + ';'), false, v);
  assert.equal(live("var DRIVER_MODE = 'live';"), true); assert.equal(live(read('trincogo-config.js')), false);
});

test('from=driver என்றால் register-இன் "பின்" ottunar-க்கு; இல்லையென்றால் பழையபடி முகப்புக்கு', () => {
  const s = read('register.html'), from = s.match(/^const fromDriver = .*$/m)[0], back = s.match(/^function goBack\(\) \{[\s\S]*?\n\}/m)[0];
  const press = (search) => { const c = vm.createContext({ location: { search, href: '' }, URLSearchParams, busy: false, cur: 'phone', backTo: () => null }); vm.runInContext(from + '\n' + back + '\ngoBack();', c); return c.location.href; };
  assert.equal(press('?from=driver'), 'ottunar.html');
  for (const q of ['', '?from=', '?from=Driver', '?from=https://evil.example', '?x=driver']) assert.equal(press(q), 'index.html', q);
});

test('சுழற்சி இல்லை: ottunar தானாக register-க்குப் போகாது; register approved என்றால் மட்டும் திரும்பும்', () => {
  for (const f of ['ottunar.html', 'driver-session.js']) assert.doesNotMatch(read(f), /location\.(href|replace|assign)\b/, f);
  const s = read('register.html'); assert.equal(s.split('ottunar.html\')').length - 1, 1);
  assert.match(s, /if \(fromDriver && status === 'approved'\) \{ location\.replace\('ottunar\.html'\); return; \}/);
});

// config முழுமையாக உள்ளதா: இரு பக்கங்களிலும் அதே வரி
const configOk = (file, config) => { const m = read(file).match(/^ *var CONFIG_OK = [\s\S]*?;$/m); assert.ok(m, file + ': CONFIG_OK இல்லை'); const c = vm.createContext({}); try { vm.runInContext(config, c); } catch (e) {} vm.runInContext(m[0], c); return c.CONFIG_OK; };
test('M3 config இல்லை / பாதி / பழையது: CONFIG_OK = false; DRIVER_MODE மட்டும் இல்லை என்றால் true', () => {
  const full = read('trincogo-config.js'), cut = (name) => full.replace(new RegExp('^(var|function) ' + name + '\\b', 'm'), '$1 _$&'.replace('_$&', 'x_' + name));
  for (const f of ['ottunar.html', 'register.html']) {
    assert.equal(configOk(f, full), true, f); assert.equal(configOk(f, full.replace(/^var DRIVER_MODE.*$/m, '')), true, f);
    assert.equal(configOk(f, ''), false, f); assert.equal(configOk(f, full.slice(0, full.length / 2)), false, f);
    for (const n of ['BRAND_NAME', 'START_CITY', 'fillNames', 'DRIVER_ID_START', 'REJECT_REASONS', 'applyCaseSetting', 'whatsappLocal']) assert.equal(configOk(f, cut(n)), false, f + ' ' + n);
  }
  for (const n of ['FARE', 'COMMISSION', 'calcFare', 'splitFare', 'POPULAR_PLACES']) assert.equal(configOk('ottunar.html', cut(n)), false, n);
});
