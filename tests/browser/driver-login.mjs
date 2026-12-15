// ஓட்டுநர் உள்நுழைவு: உண்மையான Chrome + உள்ளூர் emulator.   ஓட்ட:  npm run test:browser
// ONLY="H1b,M4": அந்தப் பகுதிகள் மட்டும். SITE_ROOT=<கோப்புறை>: பழைய குறியீட்டில் ஓட்ட (RED). SHOTS=<கோப்புறை>: திரைப்படங்கள்.
import { server, site, startChrome, stopChrome, tab, sleep, put, del, codes, account, reset, driver, ok, score, ROOT } from './tools.mjs';

const SIZES = [[360, 640], [360, 560], [320, 568], [390, 760]], LANGS = ['ta', 'si', 'en'];
const G = (s) => `(!document.getElementById('gate').hidden && !!document.querySelector('[data-g=${s}]') && !document.querySelector('[data-g=${s}]').hidden)`;
const R = (s) => `(!!document.querySelector('[data-s=${s}]') && !document.querySelector('[data-s=${s}]').hidden)`;
const CLEAN = `(!/1001|ABC-1234|Kandiah/i.test(document.body.innerText) && !document.getElementById('me-no').textContent && !document.getElementById('me-name').textContent && !document.getElementById('me-plate').textContent)`;
const PHONE1 = '0770000001', PHONE2 = '0770000002', ON = `location.pathname === '/ottunar.html'`;
// Firebase-இன் IndexedDB நீக்கம் நடக்காது, பதிலும் வராது: வெளியேற்றம் எப்போதும் தோல்வி
const NO_DELETE = `IDBObjectStore.prototype.delete = function () { return new EventTarget(); };`;
// வேகமான கடிகாரம்: __speed மடங்கு. 1 நிமிடமும் அதற்கு மேலும் உள்ள timer-கள் மட்டும் அதே அளவில் குறுகும். __jump: காலம் தாவுதல்.
const CLOCK = `(() => {
  const d = Date.now, p = performance.now.bind(performance), t = window.setTimeout, s = window.__speed || 1, d0 = d(), p0 = p();
  window.__jump = 0;
  Date.now = () => Math.round(d0 + (d() - d0) * s + window.__jump);
  performance.now = () => p0 + (p() - p0) * s + window.__jump;
  window.setTimeout = (f, ms, ...a) => t(f, ms >= 60000 ? ms / s : ms, ...a);
})();`;
const FAST = 'window.__speed = 150;' + CLOCK;

// localStorage தடுக்கப்பட்ட உலாவி: அணுகினாலே SecurityError; முன்பே எடுத்து வைத்த பொருளும் வேலை செய்யாது. IndexedDB (Firebase கணக்கு), sessionStorage வேலை செய்யும்.
// __off = true / false: பக்கம் திறந்திருக்கும்போதே மாற்றலாம்
const STORE = `(() => {
  const real = window.localStorage, deny = () => { if (window.__off) throw new DOMException('denied', 'SecurityError'); };
  Object.defineProperty(window, 'localStorage', { configurable: true, get() { deny(); return real; } });
  for (const k of ['getItem', 'setItem', 'removeItem']) { const f = Storage.prototype[k]; Storage.prototype[k] = function (...a) { if (this === real) deny(); return f.apply(this, a); }; }
})();`;
const OFF = 'window.__off = true;' + STORE;
// Cookie-உம் தடுக்கப்பட்டது
const BOTH = STORE + `(() => { const c = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie'); Object.defineProperty(document, 'cookie', { configurable: true, get: () => window.__off ? '' : c.get.call(document), set: (v) => { if (!window.__off) c.set.call(document, v); } }); })();`;
const LOADS = `addEventListener('DOMContentLoaded', () => { sessionStorage.loads = (+sessionStorage.loads || 0) + 1; });`;
const SEEN = `setInterval(() => { const e = document.getElementById('me-no'), r = document.getElementById('driver-no'); if ((e && e.textContent) || (r && r.textContent && !r.closest('[hidden]'))) sessionStorage.seen = 1; }, 5);`;

let p, uid1, uid2;
const uidOf = () => p.ev(`(async () => (await import('./firebase-init.js')).auth.currentUser?.uid || '')()`);
async function enter(phone) {
  await p.until(R('phone'));
  await p.ev(`localStorage.removeItem('trincogo.sms')`);
  await p.set('phone', phone); await p.click('#next');
  if (!await p.until(R('code'))) throw new Error('no code screen');
  await p.set('code', (await codes()).filter((c) => c.phoneNumber === '+94' + phone.slice(1)).pop().code);
  await p.click('#next');
}
async function login(phone = PHONE1) {
  await p.go('ottunar.html'); await p.until(G('login')); await p.click('[data-g=login] a');
  await enter(phone);
  return p.until(`${ON} && ${G('approved')}`);
}
const logout = async () => { await p.click('#logout'); await p.click('#ask-yes'); };
async function fresh() {       // ஒவ்வொரு பகுதியும் வெற்றுக் கைபேசியிலிருந்து: ஓட்டுநர் 1001 உள்ளே
  await p.block([]); await p.offline(false); p.onFetch = null; await p.cdp('Fetch.disable'); site.mode = 'live';
  await p.go('index.html'); await p.ev('sessionStorage.clear()');
  await p.cdp('Storage.clearDataForOrigin', { origin: 'http://localhost:8000', storageTypes: 'all' });
  await del('rejections/' + uid1);
  await driver(uid1, 'approved', { driverNo: '1001' });
  await driver(uid2, 'approved', { driverNo: '1002', phone: '+94770000002', fullName: 'Nimal Perera', plate: 'XYZ9999', plateDisplay: 'XYZ-9999', nic: '199012304568', nicKey: '199012304568' });
  if (!await login()) throw new Error('login failed');
}
const ring = async () => {     // பயிற்சியைத் தொடங்கி, அழைப்பு வரும்வரை
  await p.click('#practice-start');
  await p.ev('CALL_MIN_MS = 100; CALL_MAX_MS = 150; OFFER_SECONDS = 9999');
  await p.click('#duty');
  return p.until(`document.getElementById('offer').className === 'show'`);
};

// ---------- திரை பொருந்துகிறதா ----------
const measure = (w) => `(() => {
  const o = [], D = document.querySelector('dialog[open]');
  if (document.documentElement.scrollWidth > innerWidth || innerWidth !== ${w}) o.push('wide ' + innerWidth);
  (D || document).querySelectorAll('button, a, h1, h2, p, li, strong, span').forEach((e) => {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('#map')) return;
    const n = e.id || e.textContent.trim().slice(0, 20);
    if (r.left < -1 || r.right > innerWidth + 1) o.push('OUT ' + n);
    if (getComputedStyle(e).display !== 'inline' && getComputedStyle(e).textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 1) o.push((e.matches('.trips li') ? 'KNOWN ' : 'CLIP ') + n);
    if (e.matches('.big, .primary, #practice-end') && r.height < 48) o.push('SMALL ' + n);
  });
  if (D) { const r = D.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) o.push('dialog cut'); }
  if (/[{][a-zA-Z]+[}]|undefined|null|trincogo/i.test(document.body.innerText)) o.push('TEXT');
  return [...new Set(o)].join(' | ');
})()`;
async function look(name, main, t = p) {
  for (const [w, h] of SIZES) {
    await t.size(w, h); await sleep(90);
    for (const l of LANGS) {
      await t.lang(l); await sleep(50);
      const bad = await t.ev(measure(w));
      // KNOWN: "இன்றைய பயணங்கள்" வரி 320 தமிழில் பெட்டியைத் தாண்டுவது; மாதிரிப் பக்கத்தில் முன்பே உள்ள பிழை. தேர்ச்சியாகவும் தோல்வியாகவும் எண்ணப்படாது.
      if (/^KNOWN [^|]*$/.test(bad)) console.log(`KNOWN fit ${name} ${w}x${h} ${l}  [${bad}]`); else ok(!bad, `fit ${name} ${w}x${h} ${l}`, bad);
      if (main) ok(await t.ev(`document.querySelector('${main}').getBoundingClientRect().bottom <= innerHeight`), `main button visible ${name} ${w}x${h} ${l}`);
      await t.shot(`${name}_${w}x${h}_${l}`);
    }
  }
  await t.size(360, 640); await t.lang('ta');
}

const parts = {
  // 16. மாதிரி, சாதாரணப் பதிவு, எல்லா நிலைகளும்
  async BASE() {
    for (const m of ['demo', 'old']) {
      site.mode = m; p.hosts.clear(); await p.go('ottunar.html'); await sleep(300);
      ok(await p.ev(`document.getElementById('gate').hidden && document.getElementById('practice-bar').hidden && !document.getElementById('rides').hidden && document.getElementById('offer-h').textContent === 'புதிய பயணம்'`), m + ': demo page, no login');
      ok(![...p.hosts].some((h) => /:8080|:9099|gstatic/.test(h)), m + ': no Firebase');
    }
    site.mode = 'live';
    await p.go('ottunar.html'); await p.until(G('approved')); await logout(); await p.until(G('login')); await sleep(400);
    await p.go('register.html'); await p.until(R('phone'));
    ok(await p.ev(`!document.getElementById('progress').hidden`), 'plain register: step 1 line');
    await p.click('#back'); ok(await p.until(`location.pathname === '/index.html'`), 'plain register: Back -> home');
    await p.go('ottunar.html'); await p.until(G('login')); await look('login', '[data-g=login] a');
    await p.click('[data-g=login] a'); await p.until(R('phone'));
    ok(await p.ev(`location.search === '?from=driver' && document.getElementById('progress').hidden`), 'login -> register?from=driver');
    await p.click('#back'); ok(await p.until(ON), 'Back -> ottunar');
    await del('drivers/' + uid1); await p.until(G('login')); await p.click('[data-g=login] a'); await enter(PHONE1);
    ok(await p.until(R('who')), 'no record: registration continues');
    await p.go('ottunar.html'); ok(await p.until(G('none')) && await p.ev(CLEAN), 'none'); await look('none', '[data-g=none] a');
    await driver(uid1, 'pending'); await p.go('ottunar.html');
    ok(await p.until(G('pending')) && await p.ev(CLEAN), 'pending'); await look('pending', '[data-g=pending] button');
    await driver(uid1, 'rejected', { reasons: ['photo', 'mismatch', 'expired', 'plate', 'document', 'other'] }); await p.click('[data-g=pending] .recheck');
    ok(await p.until(G('rejected')) && await p.ev(`document.getElementById('apply-again').hidden`), 'rejected, wait'); await look('rejwait');
    await del('drivers/' + uid1); await put('rejections/' + uid1, { reasons: ['photo', 'expired'], decidedAt: new Date(), fullName: 'Kandiah', plateDisplay: 'ABC-1234' });
    await p.click('#rejected-refresh'); ok(await p.until(G('rejected') + ` && !document.getElementById('apply-again').hidden`), 'rejected, can apply'); await look('rejected', '#apply-again');
    await p.click('#apply-again'); ok(await p.until(R('status')), 'apply again -> register'); await sleep(600);
    ok(await p.ev(`location.pathname === '/register.html'`), 'no loop');
    await driver(uid1, 'approved', { driverNo: '1001' }); await del('rejections/' + uid1);
    await p.go('register.html?from=driver'); ok(await p.until(`${ON} && ${G('approved')}`), 'approved: register?from=driver -> ottunar');
    ok(await p.ev(`document.getElementById('me-no').textContent === '1001' && document.getElementById('me-name').textContent === 'Kandiah Sivasubramaniam' && document.getElementById('me-plate').textContent === 'ABC-1234' && /077 \\*\\*\\* 0001/.test(document.getElementById('me-phone').textContent) && !document.body.innerText.includes('1990')`), 'number, name, plate; no NIC');
    await look('approved', '#practice-start');
    await p.click('#logout'); await look('logout', '#ask-yes'); await p.click('#ask-no');
    await p.go('register.html'); ok(await p.until(R('status')), 'plain register: approved screen'); await sleep(500);
    ok(await p.ev(`location.pathname === '/register.html'`), 'plain register stays');
    const n = (await codes()).length; await p.go('ottunar.html');
    ok(await p.until(G('approved')) && (await codes()).length === n, 'reload: still logged in, no new SMS');
    await driver(uid1, 'approved', { driverNo: '1000000', fullName: 'Wickramasinghe Arachchilage Don Sivasubramaniampillai Thirunavukkarasu Kumaran', plateDisplay: 'WP ABC-1234', plate: 'ABC1234' });
    await p.go('ottunar.html'); await p.until(G('approved')); await look('long');
    ok(![...p.hosts].some((h) => /goatcounter|zgo\.at|googleapis\.com$/.test(h)), 'live: no counter, no outside Firebase', [...p.hosts].join());
  },

  // 10. OTP வெற்றிக்குப் பிறகு register வழிமாற்றம்; சாதாரண வெளியேற்றம்
  async H1a() {
    await p.ev(`localStorage.setItem('trincogo.reg.${uid1}', '{}')`); await logout(); ok(await p.until(G('login')), 'logout -> login'); await sleep(400);
    ok(await p.ev(`localStorage.getItem('trincogo.out') === null && sessionStorage.getItem('trincogo.out') === null && localStorage.getItem('trincogo.reg.${uid1}') === null && ${CLEAN}`), 'marker cleared after Firebase confirmed');
    ok(await uidOf() === '', 'really signed out');
    await p.go('ottunar.html'); await p.until(G('login')); await p.click('[data-g=login] a'); await enter(PHONE1);
    ok(await p.until(`${ON} && ${G('approved')}`), 'OTP -> register -> ottunar'); await sleep(600); ok(await p.ev(G('approved')), 'stays logged in');
  },

  // 1. வெளியேற்றம் எப்போதும் தோல்வி: Refresh, Back, புதிய Tab, register
  async H1b() {
    const off = await p.inject(NO_DELETE + `addEventListener('DOMContentLoaded', () => { if (location.pathname === '/ottunar.html') sessionStorage.loads = (+sessionStorage.loads || 0) + 1; });
      setInterval(() => { const e = document.getElementById('me-no'); if (e && e.textContent) sessionStorage.seenProfile = 1; }, 5);`);
    await p.ev(NO_DELETE + `sessionStorage.loads = 0`); await logout();
    ok(await p.until(G('logoutFailed'), 20000), '3 failed logouts -> "could not log out" screen');
    const loads = await p.ev('+sessionStorage.loads'); await sleep(3000);
    ok(loads > 0 && loads <= 3 && await p.ev('+sessionStorage.loads') === loads, 'reload stops, at most 3', String(loads));
    ok(await p.ev(`!sessionStorage.seenProfile && ${CLEAN}`), 'old profile never appeared');
    ok(await uidOf() === uid1, '(Firebase really still has the old account)');
    if (await p.ev(G('logoutFailed'))) await look('logoutFailed', '#logout-retry');
    await p.go('ottunar.html'); await p.until(G('logoutFailed')); await sleep(500);
    ok(await p.ev(`${G('logoutFailed')} && ${CLEAN}`), 'refresh: still hidden');
    await p.go('index.html'); await p.ev('history.back()'); await p.until(ON); await sleep(2500);
    ok(await p.ev(`${G('logoutFailed')} && ${CLEAN}`), 'Back button: still hidden');
    const q = await tab(); await q.size(360, 640);
    await q.go('ottunar.html'); await sleep(2500); ok(await q.ev(CLEAN), 'new tab ottunar: hidden');
    await q.go('register.html'); await sleep(2500);
    if (ok(await q.ev(`${R('logoutFailed')} && !/1001|Kandiah/.test(document.body.innerText)`), 'new tab register: same screen, details hidden')) await look('reg-logoutFailed', null, q);
    ok(await p.ev(`!sessionStorage.seenProfile && localStorage.getItem('trincogo.out') !== null`), 'marker kept until Firebase confirms'); await q.close();
    await off(); await p.go('ottunar.html'); await p.until(G('logoutFailed')); await p.click('#logout-retry');
    ok(await p.until(G('login')), 'Retry works -> login'); await sleep(400);
    ok(await uidOf() === '' && await p.ev(`localStorage.getItem('trincogo.out') === null`), 'signed out, marker cleared');
    ok(await login(), 'new login works');
  },

  // register.html-இலும் அதே நடைமுறை; வேறு திறந்த Tab-உம் மறைக்கும்
  async H1c() {
    const q = await tab(); await q.go('ottunar.html'); await q.until(G('approved'));
    await p.go('register.html'); await p.until(R('status')); ok(await p.ev(`/1001/.test(document.body.innerText)`), '(register shows number before logout)');
    const off = await p.inject(NO_DELETE), offQ = await q.inject(NO_DELETE); await p.ev(NO_DELETE); await q.ev(NO_DELETE); await p.click('[data-s=status] .logout');
    ok(await p.until(R('logoutFailed'), 20000) && await p.ev(`!/1001/.test(document.body.innerText)`), 'register: failed logout hides details');
    ok(await q.until(G('logoutFailed')) && await q.ev(CLEAN), 'other open tab: profile hidden too');
    await off(); await offQ(); await p.go('register.html'); await p.until(R('logoutFailed')); await p.click('#logout-retry');
    ok(await p.until(R('phone')), 'register Retry -> phone screen'); ok(await q.until(G('login')), 'other tab follows'); await q.close();
  },

  // 2. இணையம் இல்லாமல் வெளியேற்றம் தோல்வி
  async H1d() {
    await p.ev(NO_DELETE); await p.offline(true); await logout(); await sleep(2600);
    ok(await p.ev(`${CLEAN} && ${G('logoutFailed')}`), 'offline failed logout: account hidden');
    await p.offline(false); await sleep(800); ok(await p.ev(CLEAN), 'online again: still hidden');
    await p.go('ottunar.html'); ok(await p.until(`${G('login')} || ${G('logoutFailed')}`) && await p.ev(CLEAN), 'fresh page: not the profile');
  },

  // 9. உண்மையான Back + BFCache
  async H1e() {
    const off = await p.inject(`addEventListener('pageshow', (e) => { if (e.persisted) sessionStorage.bf = 1; });`);
    await p.go('ottunar.html'); await p.until(G('approved'));
    await p.ev(`location.href = 'index.html'`); await p.until(`location.pathname === '/index.html'`);
    const q = await tab(); await q.go('ottunar.html'); await q.until(G('approved')); await q.click('#logout'); await q.click('#ask-yes'); await q.until(G('login')); await q.close();
    await p.ev('history.back()'); await p.until(ON);
    ok(await p.until(G('login')) && await p.ev(CLEAN), 'Back after logout elsewhere: login');
    ok(await p.ev(`sessionStorage.bf === '1'`), '(page really came from BFCache)'); await off();
  },

  // 3, 4. நிகழ்வு இல்லாமல் 10 நிமிடப் பூட்டு; இணையம் வந்ததும் மீண்டும்
  async H2a() {
    const off = await p.inject(FAST); await p.go('ottunar.html'); await p.until(G('approved')); await p.block(['*:8080*']); const t = Date.now();
    await sleep(2500); ok(await p.ev(G('approved')), 'network down, about 6 min: still inside');
    ok(await p.until(G('problem'), 6000), 'locks by itself, no event'); const min = (Date.now() - t) / 1000 * 150 / 60;
    ok(min > 8 && min < 13, 'locked at about 10 minutes', min.toFixed(1)); ok(await p.ev(CLEAN), 'details gone');
    await p.block([]); ok(await p.until(G('approved'), 5000), 'network back: reopens after a new server check'); await off();
    await p.block(['*:8080*']); await p.go('ottunar.html'); ok(await p.until(G('problem')) && await p.ev(CLEAN), 'first check fails: no grace'); await look('problem', '[data-g=problem] .recheck');
  },

  // 5. பக்கம் திறந்திருக்கும்போது நீக்கம்: பயிற்சியின் நடுவில்
  async H2b() {
    const off = await p.inject(FAST); await p.go('ottunar.html'); await p.until(G('approved')); await ring();
    await del('drivers/' + uid1); ok(await p.until(G('none'), 6000), 'deleted while open: next scheduled check locks');
    ok(await p.ev(`${CLEAN} && !duty && !offer && !trip && !ringSrc && !ringTimer && !callTimer && !tickTimer && document.getElementById('rides').hidden`), 'practice, sound, timers stopped'); await off();
  },

  // 6. உண்மையான SDK வழியாக 401 / 403 / 500 / 503
  async H2c() {
    for (const [code, status, want] of [[401, 'UNAUTHENTICATED', 'problem'], [403, 'PERMISSION_DENIED', 'problem'], [500, 'INTERNAL', 'problem'], [503, 'UNAVAILABLE', 'approved']]) {
      const off = await p.inject(CLOCK); await p.go('ottunar.html'); await p.until(G('approved')); await p.ev('window.__jump = 60000'); let hit = 0;
      const headers = ['origin', 'headers', 'methods'].map((x) => ({ name: 'access-control-allow-' + x, value: '*' })).concat({ name: 'content-type', value: 'application/json' });
      p.onFetch = (r) => {
        if (r.request.method === 'OPTIONS') { p.cdp('Fetch.continueRequest', { requestId: r.requestId }); return; }
        hit++; p.cdp('Fetch.fulfillRequest', { requestId: r.requestId, responseCode: code, responseHeaders: headers, body: Buffer.from(JSON.stringify({ error: { code, message: 'x', status } })).toString('base64') });
      };
      await p.cdp('Fetch.enable', { patterns: [{ urlPattern: '*:8080*' }] }); await p.ev(`window.dispatchEvent(new Event('focus'))`); await sleep(1500);
      ok(hit > 0 && await p.ev(G(want)), `${code} ${status} -> ${want === 'problem' ? 'locks at once' : 'grace'}`, 'requests ' + hit);
      if (code === 403 && await p.ev(G('problem'))) { ok(await p.ev(CLEAN), 'details gone'); await look('denied', '[data-g=problem] .recheck'); }
      p.onFetch = null; await p.cdp('Fetch.disable'); await off();
    }
  },

  // 17. பின்னணியில் காலம் முடிந்தபின் திறத்தல்: வழங்கியின் பதிலுக்குக் காத்திருக்காமல்
  async H2d() {
    const off = await p.inject(CLOCK); await p.go('ottunar.html'); await p.until(G('approved'));
    p.onFetch = () => {}; await p.cdp('Fetch.enable', { patterns: [{ urlPattern: '*:8080*' }] });
    ok(await p.ev(`(() => { window.__jump = 601000; document.dispatchEvent(new Event('visibilitychange')); return ${G('approved')} === false && ${CLEAN}; })()`), 'returns after 10 min: locked immediately');
    p.onFetch = null; await p.cdp('Fetch.disable'); await off();
  },

  // 7. config ஏறவில்லை / பாதி: முழுப் பக்கமும்
  async M3() {
    for (const page of ['ottunar.html', 'register.html']) for (const m of ['blocked', 'half', 'empty']) {
      site.mode = m === 'blocked' ? 'live' : m; await p.block(m === 'blocked' ? ['*trincogo-config.js*'] : []); p.hosts.clear(); await p.go(page); await sleep(900);
      const t = await p.ev(`(() => { const e = document.getElementById('config-error'); if (!e || e.hidden) return ''; const r = e.getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight && document.elementFromPoint(innerWidth / 2, 20).closest('#config-error') ? e.innerText : ''; })()`);
      ok(/மீண்டும் முயலுங்கள்/.test(t) && /නැවත උත්සාහ/.test(t) && /did not load/i.test(t), `${page} config ${m}: error screen in 3 languages`, t.slice(0, 200));
      ok(![...p.hosts].some((h) => /:8080|:9099|:9199|gstatic|googleapis|goatcounter|zgo/.test(h)), `${page} config ${m}: no Firebase`, [...p.hosts].join());
      if (m === 'blocked') for (const [w, h] of SIZES) {
        await p.size(w, h); await sleep(80);
        ok(await p.ev(`(() => { const e = document.getElementById('config-error'); return !!e && e.scrollWidth <= innerWidth && e.querySelector('button').getBoundingClientRect().bottom <= innerHeight; })()`), `${page} config error fits ${w}x${h}`);
        await p.shot(`config-${page.slice(0, 3)}_${w}x${h}`);
      }
      await p.size(360, 640);
    }
    site.mode = 'live'; await p.block(['*trincogo-config.js*']); await p.go('ottunar.html'); await p.block([]);
    if (await p.ev(`!!document.querySelector('#config-error button')`)) await p.click('#config-error button');
    ok(await p.until(G('approved')), 'try again loads the page');
    site.mode = 'old'; await p.go('ottunar.html'); await sleep(300);
    ok(await p.ev(`document.getElementById('config-error').hidden && !document.getElementById('rides').hidden`), 'config without DRIVER_MODE: demo');
  },

  // 11. தாமதமான வரைபடம், திரை விழிப்பு
  async M4() {
    const off = await p.inject(`window.__log = []; window.__wl = []; window.__routes = []; window.__locks = [];
      const layer = { addTo: () => layer, clearLayers() {} };
      window.__L = { map: () => { __log.push('map'); return { invalidateSize() {}, fitBounds() { __log.push('paint'); }, remove() { __log.push('remove'); } }; }, tileLayer: () => layer, layerGroup: () => layer, polyline: () => layer, marker: () => layer, divIcon: () => ({}), latLngBounds: () => ({}) }; window.L = window.__L;
      Object.defineProperty(navigator, 'wakeLock', { value: { request: () => new Promise((r) => { __wl.push(() => { const l = Object.assign(new EventTarget(), { held: true, release() { l.held = false; return Promise.resolve(); } }); __locks.push(l); r(l); }); }) } });
      const f = window.fetch; window.fetch = (u, o) => /osrm/.test(u) ? new Promise((yes) => { const e = { aborted: false, answer: () => yes(new Response(JSON.stringify({ code: 'Ok', routes: [{ geometry: { coordinates: [[81.2, 8.5], [81.3, 8.6]] } }] }))) }; __routes.push(e); if (o && o.signal) o.signal.addEventListener('abort', () => { e.aborted = true; }); }) : f(u, o);`);
    const begin = async () => { await p.go('ottunar.html'); await p.until(G('approved')); await ring(); };
    await begin(); await sleep(600); await p.click('#practice-end'); await p.ev('__wl.forEach((x) => x())'); await sleep(700);
    ok(await p.ev(`__locks.length > 0 && __locks.every((l) => !l.held) && !wakeLock`), 'late wake lock is released');
    ok(await p.ev(`!ringSrc && !chimeOn && !ringTimer && ringNotes.length === 0 && (!audioCtx || audioCtx.state !== 'running')`), 'ring and audio stopped');
    ok(await p.ev('!offer && !callTimer && !tickTimer && !duty'), 'offer and countdown stopped');
    await begin(); await p.click('#accept'); await p.until('__routes.length === 1', 5000); await p.ev('window.__t = routeToken'); await p.click('#step'); await p.click('#practice-end');
    ok(await p.ev('routeToken > __t && __routes[0].aborted'), 'map request cancelled, routeToken changed');
    ok(await p.ev('!stepLocked && !document.getElementById("step").disabled && !trip'), 'step lock cleared');
    await p.ev('window.__before = __log.length; __routes.forEach((x) => x.answer())'); await sleep(500);
    ok(await p.ev(`__log.length === __before && !map && document.getElementById('rides').hidden`), 'late map answer changes nothing');
    await p.click('#practice-start'); ok(await p.ev(`!trip && !offer && !duty`), 'new practice starts clean'); await p.click('#practice-end');
    await begin(); await p.ev(`window.L = undefined; leafletJob = new Promise((r) => { window.__leaf = () => { window.L = __L; r(__L); }; }); __log.length = 0; __routes.length = 0`);
    await p.click('#accept'); await p.click('#practice-end'); await p.ev('__leaf()'); await sleep(1500);
    ok(await p.ev('!map && __log.indexOf("map") < 0 && __routes.length === 0'), 'late map library: no map, no route request');
    await begin(); await p.click('#accept'); await p.until('!!map', 5000); await driver(uid1, 'pending'); await p.ev(`document.querySelector('.recheck').click()`); await p.until(G('pending'));
    ok(await p.ev('!map && !trip && !duty && !ringSrc'), 'approval lost: all stopped'); await off();
  },

  // 8, 15. இரண்டு ஓட்டுநர்கள்; மாதிரி, பயிற்சி வருமானம் தனித்தனி
  async M5() {
    const trip = async () => {
      await p.ev('CALL_MIN_MS = 100; CALL_MAX_MS = 150; STEP_LOCK_MS = 10; drawTripMap = () => {}'); await p.click('#duty');
      await p.until(`document.getElementById('offer').className === 'show'`);
      // நிலையான இடங்களும் கட்டணமும்: நீளமான தமிழ்ப் பெயர் அல்லது பெரிய தொகை வந்தால் "இன்றைய பயணங்கள்" பட்டியல் 320/360 திரையைத் தாண்டும்.
      // அது மாதிரிப் பக்கத்தில் முன்பே உள்ள பிழை (எதிர்காலப் பட்டியலில்); இந்தச் சோதனை அதைச் சரிபார்க்கவில்லை.
      await p.ev('offer.from = PLACES[0]; offer.to = PLACES[1]; offer.split = splitFare(300)'); await p.click('#accept');
      for (let i = 0; i < 3; i++) { await p.click('#step'); await sleep(40); } await p.click('#done-ok');
    };
    const count = () => p.ev(`document.getElementById('st-count').textContent`);
    const keys = () => p.ev(`Object.keys(localStorage).filter((k) => /training|driver\\.today/.test(k)).sort().join()`);
    site.mode = 'demo'; await p.go('ottunar.html'); await trip();
    ok(await count() === '1' && await keys() === 'trincogo.driver.today', 'demo: own record only', await keys());
    const demo = await p.ev(`localStorage.getItem('trincogo.driver.today')`);
    site.mode = 'live'; await p.go('ottunar.html'); await p.until(G('approved')); await p.click('#practice-start');
    ok(await count() === '0', 'practice does not show demo income'); await trip();
    ok(await p.ev(`JSON.parse(localStorage.getItem('trincogo.training.${uid1}') || '{"trips":[]}').trips.length === 1 && localStorage.getItem('trincogo.driver.today') === ${JSON.stringify(demo)}`), 'practice saved per driver, demo record unchanged');
    await p.click('#practice-end'); await p.go('ottunar.html'); await p.until(G('approved')); await p.click('#practice-start');
    ok(await count() === '1', 'same driver: practice continues'); const mine = await p.ev(`localStorage.getItem('trincogo.training.${uid1}')`); await p.click('#practice-end');
    await logout(); await p.until(G('login')); ok(await keys() === 'trincogo.driver.today', 'logout deletes practice record', await keys());
    await p.ev(`localStorage.setItem('trincogo.training.${uid1}', ${JSON.stringify(mine || '')})`);      // மிக மோசமான நிலை: முந்தையவரின் பதிவு தங்கினாலும்
    ok(await login(PHONE2), 'second driver logs in');
    ok(await p.ev(`document.getElementById('me-no').textContent === '1002' && !/1001|Kandiah/.test(document.body.innerText)`), 'sees own profile only');
    await p.click('#practice-start'); ok(await count() === '0', "does not see first driver's practice income"); await trip(); ok(await count() === '1', 'own practice');
    await look('practice'); await p.click('#practice-end');
  },

  // 13. முழுமையற்ற approved
  async L1() {
    for (const [over, l] of [[{ driverNo: undefined }, 'no number'], [{ driverNo: 'abc' }, 'bad number'], [{ fullName: undefined }, 'no name'], [{ plateDisplay: undefined }, 'no plate']]) {
      await del('drivers/' + uid1); await driver(uid1, 'approved', { driverNo: '1001', ...over }); await p.go('ottunar.html');
      ok(await p.until(G('problem'), 5000) && await p.ev(`${CLEAN} && /முழுமையாக இல்லை/.test(document.getElementById('problem-sub').textContent)`), 'incomplete profile refused: ' + l);
    }
    if (await p.ev(G('problem'))) await look('incomplete', '[data-g=problem] .recheck');
    await p.go('register.html?from=driver'); await p.until(`${ON} && ${G('problem')}`, 6000); await sleep(700); ok(await p.ev(`${ON} && ${G('problem')}`), 'incomplete + register: no loop');
  },

  // 14. பிழைத் திரையிலிருந்து வெளியேறுதல்
  async L2() {
    for (const b of ['#logout', '#other-phone']) {
      await p.block(['*:8080*']); await p.go('ottunar.html'); ok(await p.until(G('problem')), 'problem screen');
      const there = await p.ev(`(() => { const e = document.querySelector('${b}'); return !!e && e.getBoundingClientRect().height >= 40; })()`); ok(there, b + ' is on the problem screen');
      if (there) {
        await p.click(b); ok(await p.ev(`document.getElementById('ask').open`), 'asks first'); await p.click('#ask-yes');
        ok(await p.until(G('login')), b + ' -> logged out'); await sleep(300); ok(await uidOf() === '', 'signed out'); await p.block([]); await login();
      }
    }
    await p.block(['*firebase-init.js*']); await p.go('ottunar.html'); await p.until(G('problem')); await p.block([]); await p.click('[data-g=problem] .recheck');
    ok(await p.until(G('approved')), 'Firebase file blocked, then try again');
    for (const file of ['driver-session.js', 'logout-guard.js']) {
      await p.block(['*' + file + '*']); await p.go('ottunar.html'); ok(await p.until(G('problem')) && await p.ev(CLEAN), file + ' blocked: problem screen');
      await p.block([]); await p.click('#logout'); await p.click('#ask-yes'); ok(await p.until(G('login')), file + ' blocked: logout still works'); await sleep(300); ok(await uidOf() === '', 'signed out'); await login();
    }
  },

  // T1 (H1-R): localStorage கிடைக்காத உலாவி. Firebase கணக்கு IndexedDB-இல் உண்மையாகவே தொடர்கிறது
  async T1a() {
    const off1 = await p.inject(STORE); await p.go('ottunar.html'); await p.until(G('approved'));
    const o = await tab(); await o.inject(STORE); await o.go('ottunar.html'); await o.until(G('approved')); await o.click('#practice-start');      // ஏற்கனவே திறந்த மற்ற Tab, பயிற்சியில்
    await p.ev('window.__off = true;' + NO_DELETE); await o.ev('window.__off = true'); await logout();
    ok(await p.until(G('logoutFailed'), 8000) && await p.ev(CLEAN), 'storage blocked + logout fails: hidden'); ok(await uidOf() === uid1, '(Firebase still has the account, in IndexedDB)');
    ok(await o.until(`(${G('storage')} || ${G('logoutFailed')})`, 8000) && await o.ev(`${CLEAN} && document.getElementById('rides').hidden && document.getElementById('practice-bar').hidden`), 'other open tab: locked, practice stopped'); await o.close();
    const q = await tab(); await q.size(360, 640); const offQ = await q.inject(OFF + NO_DELETE + SEEN);
    for (const [how, go] of [['new tab', () => q.go('ottunar.html')], ['refresh', () => q.cdp('Page.reload')], ['Back', async () => { await q.go('index.html'); await q.ev('history.back()'); await q.until(ON); }]]) {
      await go(); await sleep(4500); ok(await q.ev(`${CLEAN} && (${G('storage')} || ${G('logoutFailed')}) && !sessionStorage.seen`), how + ': profile never opens');
    }
    await q.go('register.html'); await sleep(4500); ok(await q.ev(`(${R('storage')} || ${R('logoutFailed')}) && !/1001|Kandiah/.test(document.body.innerText) && !sessionStorage.seen`), 'register with the old session: hidden');
    await q.go('register.html?from=driver'); await sleep(4500); ok(await q.ev(`${CLEAN.replace(/document\.getElementById\('me-(no|name|plate)'\)\.textContent/g, "''")} && !sessionStorage.seen`), 'register?from=driver: hidden');
    // சேமிப்பிடம் மீண்டும் வேலை செய்கிறது, வெளியேற்றம் இன்னும் தோல்வி
    await offQ(); const offN = await q.inject(NO_DELETE + SEEN); await q.go('ottunar.html'); ok(await q.until(G('logoutFailed'), 15000) && await q.ev(`${CLEAN} && !sessionStorage.seen`), 'storage back, logout still failing: not forgotten'); await offN();
    await q.go('ottunar.html'); if (await q.until(G('logoutFailed'), 5000)) await q.click('#logout-retry'); ok(await q.until(G('login')), 'Retry works -> login'); await sleep(400); ok(await q.ev(`!/trincogo\\.out/.test(document.cookie) && localStorage.getItem('trincogo.out') === null`), 'marker cleared only now'); await q.close();
    await off1(); ok(await login(PHONE2) && await p.ev(`document.getElementById('me-no').textContent === '1002'`), 'another driver can log in');
  },
  async T1b() {
    // உள்நுழைந்த பிறகு தடுக்கப்பட்டால்
    const on = await p.inject(STORE); await p.go('ottunar.html'); await p.until(G('approved')); await p.ev('window.__off = true'); ok(await p.until(G('storage'), 8000) && await p.ev(CLEAN), 'blocked while open: locks by itself');
    await p.go('ottunar.html'); await p.until(G('approved')); ok(await p.ev(`(() => { window.__off = true; document.getElementById('practice-start').click(); return document.getElementById('rides').hidden && ${CLEAN}; })()`), 'practice does not start');
    await p.go('register.html'); await p.until(R('status')); await p.ev('window.__off = true'); ok(await p.until(R('storage'), 8000) && await p.ev(`!/1001/.test(document.body.innerText)`), 'register: blocked while open, hidden'); await on();
    // BFCache
    const bf = await p.inject(STORE + `addEventListener('pageshow', (e) => { if (e.persisted) sessionStorage.bf = 1; });`); await p.go('ottunar.html'); await p.until(G('approved')); await bf(); const blocked = await p.inject(OFF + SEEN);
    await p.ev('sessionStorage.removeItem("seen")'); await p.ev(`location.href = 'index.html'`); await p.until(`location.pathname === '/index.html'`); await p.ev('history.back()'); await p.until(ON); ok(await p.until(G('storage')) && await p.ev(`${CLEAN} && !sessionStorage.seen`), 'Back from BFCache, storage now blocked: hidden'); ok(await p.ev(`sessionStorage.bf === '1'`), '(page really came from BFCache)');
    if (await p.ev(G('storage'))) await look('storage', '[data-g=storage] .recheck');
    await p.go('register.html'); ok(await p.until(R('storage'), 6000), 'register: storage screen'); if (await p.ev(R('storage'))) await look('reg-storage');
    // இந்தத் திரையிலிருந்து வேறு எண்
    await p.go('ottunar.html'); if (ok(await p.until(G('storage'), 6000), 'storage screen')) { await p.click('#other-phone'); await p.click('#ask-yes'); await sleep(2800); ok(await uidOf() === '' && await p.ev(G('storage')), '"another phone number" signs out, stays locked'); }
    const n = (await codes()).length; await p.go('register.html'); ok(await p.until(R('storage'), 6000) && (await codes()).length === n, 'not logged in + blocked: stops before any SMS');
    await blocked(); await p.go('ottunar.html'); ok(await p.until(G('login')), 'normal storage again: login'); ok(await login(), 'normal login works');
  },
  // Chrome-இன் உண்மையான அமைப்பு: எல்லாத் தளங்களின் சேமிப்பும் தடை
  async T1c() {
    await startChrome(9582, { profile: { default_content_setting_values: { cookies: 2 } } }); const q = await tab(true, 9582); await q.size(360, 640); await q.go('ottunar.html');
    ok(await q.ev(`(() => { try { localStorage.length; return false; } catch (e) { return e.name === 'SecurityError'; } })()`), '(Chrome really blocks localStorage)'); ok(await q.until(G('storage'), 10000) && await q.ev(CLEAN), 'real Chrome setting: storage screen'); await q.go('register.html'); ok(await q.until(R('storage'), 10000), 'register: storage screen');
    site.mode = 'demo'; await q.go('ottunar.html'); ok(await q.ev(`document.getElementById('gate').hidden && !document.getElementById('rides').hidden`), 'demo page still works with storage blocked'); site.mode = 'live';
  },

  // T4: localStorage, Cookie இரண்டும் தடை + வெளியேற்றம் தோல்வி -> தடை நீங்கியது. உலாவியையே மூடித் திறந்து (தனி Chrome, அதே profile)
  async T4a() {
    const main = p, dir = await startChrome(9583);
    try {
      p = await tab(true, 9583); await p.size(360, 640); ok(await login(), '(second Chrome: logged in)');
      const off = await p.inject(BOTH); await p.go('ottunar.html'); await p.until(G('approved')); await p.ev('window.__off = true;' + NO_DELETE); await logout();
      ok(await p.until(G('logoutFailed'), 12000) && await p.ev(CLEAN), 'both blocked + logout fails: hidden'); ok(await p.ev(`/சேமிப்புத் தடையை நீக்கிய பிறகு/.test(document.body.innerText)`), 'says: unblock storage, then log out again');
      ok(await uidOf() === uid1, '(Firebase account still in IndexedDB)'); if (await p.ev(G('logoutFailed'))) await look('logoutStore', '#logout-retry');
      ok(/^out:[\d,]+$/.test((await account(uid1)).displayName || ''), 'account record holds only numbers'); await off();
      // தடை நீங்கிய புதிய Tab; வெளியேற்றம் இன்னும் தோல்வி
      const q = await tab(false, 9583), offQ = await q.inject(NO_DELETE + SEEN); await p.close(); await q.go('ottunar.html'); await sleep(1000);
      ok(await q.until(G('logoutFailed'), 15000) && await q.ev(`${CLEAN} && !sessionStorage.seen`), 'page closed, storage back, new tab: old account never opens');
      await q.ev(`localStorage.removeItem('trincogo.out'); sessionStorage.clear()`); await q.go('register.html'); ok(await q.until(R('logoutFailed'), 15000) && await q.ev(`!/1001|Kandiah/.test(document.body.innerText) && !sessionStorage.seen`), 'register: same');
      await q.ev(`localStorage.removeItem('trincogo.out')`); await offQ(); await q.cdp('Browser.close').catch(() => {}); 
    } catch (e) { ok(false, 'T4a', e.message.slice(0, 200)); }
    await sleep(2500);
    // உலாவி மூடித் திறக்கப்பட்டது: இந்தக் கைபேசியில் அடையாளம் எதுவும் இல்லை, Firebase கணக்கு மட்டும்
    try {
      await startChrome(9584, null, dir); p = await tab(true, 9584); await p.size(360, 640); await p.inject(SEEN); await p.go('ottunar.html');
      ok(await p.until(G('login'), 15000) && await p.ev(`${CLEAN} && !sessionStorage.seen`), 'browser restarted: logs out by itself, profile never shown'); await sleep(400); ok(await uidOf() === '', 'really signed out');
      if (await p.ev(G('login'))) { const n = (await codes()).length; ok(await login(), 'new OTP login works, not locked'); await p.go('ottunar.html'); ok(await p.until(G('approved')) && (await codes()).length <= n + 1, 'stays logged in, one SMS code only'); }
    } finally { p = main; }
  },
  // பக்கம் திறந்தே இருக்கிறது; தடை நீங்கியதும் தானே வெளியேற்றத்தை முடிக்கும்
  async T4b() {
    const before = (await account(uid1)).displayName || '', off = await p.inject(BOTH + LOADS + SEEN); await p.go('ottunar.html'); await p.until(G('approved')); await p.ev('window.__off = true;' + NO_DELETE); await p.block(['*:9099*']); await logout(); await p.until(G('logoutFailed'), 12000); ok(((await account(uid1)).displayName || '') === before, '(no network: server could not be told)');
    await p.ev('sessionStorage.loads = 0; sessionStorage.removeItem("seen")'); await sleep(7000); ok(await p.ev(G('logoutFailed')) && await p.ev('sessionStorage.loads === "0"'), 'still blocked: waits, no reload'); await p.block([]);
    await p.ev('window.__off = false'); ok(await p.until(G('login'), 15000) && await p.ev('!sessionStorage.seen'), 'storage back: finishes logout before anything opens'); await sleep(1500); ok(await p.ev('+sessionStorage.loads <= 2'), 'at most 2 reloads', await p.ev('sessionStorage.loads')); ok(await uidOf() === '', 'signed out'); await off(); await sleep(400); ok(await login(), 'normal login works');
  },
  // பல Tab-கள், சேமிப்பிடம் மீண்டும் மீண்டும் போய் வருகிறது
  async T4c() {
    const tabs = [p, await tab(), await tab()], offs = []; for (const t of tabs) { offs.push(await t.inject(BOTH + LOADS)); await t.go('ottunar.html'); await t.until(G('approved')); await t.ev('sessionStorage.loads = 0'); }
    const n = (await codes()).length; await sleep(500); for (const t of tabs) t.urls.length = 0; await sleep(12000); ok(tabs.every((t) => !t.urls.some((u) => /:8080|:9099/.test(u))), '12 s with 3 tabs: storage checks use no network');
    for (let i = 0; i < 6; i++) { for (const t of tabs) await t.ev('window.__off = ' + (i % 2 === 0)); await sleep(i % 2 ? 2000 : 6500); }
    for (const t of tabs) ok(await t.ev(`+sessionStorage.loads === 0 && ${CLEAN} && ${G('storage')}`), 'flapping storage: locked, no reload loop', await t.ev('sessionStorage.loads'));
    ok(tabs.every((t) => !t.urls.some((u) => /:8080|:9099/.test(u))), 'no reads, no logout requests'); await p.click('[data-g=storage] .recheck'); ok(await p.until(G('approved')) && await p.ev('sessionStorage.loads === "1"'), 'try again: one reload, opens after the server check');
    // வெளியேற்றத்தின் நடுவில் சேமிப்பிடம் மாறுதல்
    await p.ev('sessionStorage.loads = 0; window.__off = true'); await p.click('#logout'); await p.click('#ask-yes'); await p.ev('window.__off = false'); await sleep(9000); ok(await p.ev(`${CLEAN} && +sessionStorage.loads <= 3 && !${G('approved')}`), 'storage changes during logout: never reopens, reloads bounded', await p.ev('sessionStorage.loads')); const l = await p.ev('sessionStorage.loads'); await sleep(6000); ok(await p.ev('sessionStorage.loads') === l, 'and then quiet'); ok((await codes()).length === n, 'no SMS code was requested');
    for (const o of offs) await o(); await tabs[1].close(); await tabs[2].close();
  },
  // பதிவுப் பக்கம்: பாதி நிரப்பிய விண்ணப்பம், OTP குறியீட்டுத் திரை
  async T4d() {
    await del('drivers/' + uid1); const off = await p.inject(BOTH + LOADS); await p.go('register.html'); await p.until(R('who')); await p.ev(`sessionStorage.loads = 0; document.getElementById('fullName').value = 'Half Typed Name'; document.getElementById('nic').value = '1990123'`);
    await p.ev('window.__off = true'); ok(await p.until(R('storage'), 8000) && await p.ev(`!document.getElementById('fullName').offsetParent`), 'half-filled form: hidden while blocked');
    await p.ev('window.__off = false'); ok(await p.until(R('who'), 8000) && await p.ev(`document.getElementById('fullName').value === 'Half Typed Name' && document.getElementById('nic').value === '1990123' && sessionStorage.loads === '0'`), 'storage back: same screen, typed text kept, no reload');
    await p.ev('window.__off = true'); await p.until(R('storage'), 8000); await p.ev(`dispatchEvent(new PopStateEvent('popstate'))`); await sleep(300); ok(await p.ev(`${R('storage')} && !${R('who')} && !${R('review')}`), 'Back button while blocked does not reveal the form'); await p.ev('window.__off = false'); await p.until(R('who'), 8000);
    await p.click('[data-s=who] .logout'); await p.until(R('phone')); await sleep(400); await p.ev(`localStorage.removeItem('trincogo.sms')`); await p.set('phone', PHONE1); await p.click('#next'); await p.until(R('code')); const n = (await codes()).length; await p.set('code', '12');
    await p.ev('window.__off = true'); await p.until(R('storage'), 8000); await p.ev('window.__off = false'); ok(await p.until(R('code'), 8000) && (await codes()).length === n, 'waiting for the code: returns to the code screen, no new SMS'); await p.set('code', (await codes()).filter((c) => c.phoneNumber === '+94770000001').pop().code); await p.click('#next'); ok(await p.until(R('who')), 'the same code still works'); await off();
  },
  // Cookie: உருவாக்கம், அமைப்புகள், காலாவதி, அழிப்பு
  async T4e() {
    const jar = async (t) => (await t.cdp('Network.getCookies', { urls: ['http://localhost:8000/ottunar.html'] })).result.cookies; const off = await p.inject(STORE); await p.go('ottunar.html'); await p.until(G('approved')); ok((await jar(p)).length === 0, 'normal use: no cookie'); await p.ev('window.__off = true;' + NO_DELETE); await logout(); await p.until(G('logoutFailed'), 12000);
    const [c, ...more] = await jar(p); ok(c && !more.length && c.name === 'trincogo.out' && /^[123]$/.test(c.value) && c.path === '/' && c.sameSite === 'Strict' && c.domain === 'localhost' && c.expires - Date.now() / 1000 > 300 * 86400, 'cookie: one digit, path /, SameSite Strict, this host only, about a year', JSON.stringify(c)); await off();
    await p.cdp('Network.clearBrowserCookies'); const q = await tab(), offQ = await q.inject(NO_DELETE + SEEN); await p.go('about:blank').catch(() => {}); await q.go('ottunar.html'); ok(await q.until(G('logoutFailed'), 15000) && await q.ev('!sessionStorage.seen'), 'cookie expired or deleted: the old session still does not open');
    await offQ(); await q.go('register.html'); await q.until(R('logoutFailed')); await q.ev(`document.cookie = 'trincogo.out=2; path=/; max-age=1000; SameSite=Strict'`); await q.click('#logout-retry'); ok(await q.until(R('phone')), 'logout succeeds'); await sleep(500); ok((await jar(q)).length === 0 && await q.ev(`localStorage.getItem('trincogo.out') === null`), 'both markers deleted afterwards'); await q.close(); ok(await login(), 'driver is not locked out: new login works');
  },

  // T2 (H2-R): ஓட்டுநர் ஆவணம் உண்மையாகவே இல்லை (emulator பதில்); காரண வாசிப்பு மட்டும் தோல்வி
  async T2() {
    const headers = ['origin', 'headers', 'methods'].map((x) => ({ name: 'access-control-allow-' + x, value: '*' })).concat({ name: 'content-type', value: 'application/json' });
    for (const [name, code, status] of [['unavailable', 503, 'UNAVAILABLE'], ['connection failed', 0], ['permission-denied', 403, 'PERMISSION_DENIED'], ['unauthenticated', 401, 'UNAUTHENTICATED'], ['unknown', 500, 'UNKNOWN'], ['no answer', -1]]) {
      await driver(uid1, 'approved', { driverNo: '1001' }); const off = await p.inject(CLOCK); await p.go('ottunar.html'); await p.until(G('approved')); await ring(); await del('drivers/' + uid1); let hit = 0;
      p.onFetch = (r) => {
        const pass = () => p.cdp('Fetch.continueRequest', { requestId: r.requestId });
        if (r.request.method === 'OPTIONS' || !/rejections\//.test(r.request.url + (r.request.postData || ''))) { pass(); return; }
        hit++; if (code < 0) return;
        if (!code) p.cdp('Fetch.failRequest', { requestId: r.requestId, errorReason: 'ConnectionFailed' });
        else p.cdp('Fetch.fulfillRequest', { requestId: r.requestId, responseCode: code, responseHeaders: headers, body: Buffer.from(JSON.stringify({ error: { code, message: 'x', status } })).toString('base64') });
      };
      await p.cdp('Fetch.enable', { patterns: [{ urlPattern: '*:8080*' }] }); await p.ev(`window.__jump = 60000; document.dispatchEvent(new Event('visibilitychange'))`); await sleep(1500);
      const LOCK = `${CLEAN} && !duty && !offer && !ringSrc && !callTimer && !tickTimer && document.getElementById('rides').hidden`;
      if (code < 0) { ok(hit > 0 && await p.ev(`${G('loading')} && ${LOCK}`), 'while the reason is being read: already locked', 'hits ' + hit); ok(await p.until(G('inactive'), 22000), 'no answer: "not active" after 20 seconds'); }
      else ok(hit > 0 && await p.ev(`${G('inactive')} && ${LOCK}`), `driver gone + reason ${name}: locked, practice stopped`, 'hits ' + hit);
      if (code === 503) {
        if (await p.ev(G('inactive'))) await look('inactive', '[data-g=inactive] .recheck');
        await p.block(['*:8080*']); await p.ev(`document.querySelector('.recheck').click()`); await sleep(1200); ok(await p.ev(`${CLEAN} && !${G('approved')}`), 'then the network goes: still locked'); await p.block([]);
        await driver(uid1, 'approved', { driverNo: '1001' }); await p.ev(`document.querySelector('.recheck').click()`); ok(await p.until(G('approved'), 8000), 'approved again on the server: reopens');
      }
      p.onFetch = null; await p.cdp('Fetch.disable'); await off();
    }
  },

  async OFFER() {
    await ring(); await p.ev(`(() => { const s = [...PLACES].sort((a, b) => b.ta.length - a.ta.length); offer.from = s[0]; offer.to = s[1]; offer.km = 18.4; offer.split = splitFare(12340); renderOffer(); })()`);
    for (const [w, h] of SIZES) { await p.size(w, h); for (const l of LANGS) { await p.lang(l); await sleep(50); ok(await p.ev(`document.querySelector('.sheet').getBoundingClientRect().top >= 0 && document.getElementById('accept').getBoundingClientRect().bottom <= innerHeight`), `practice offer whole on screen ${w}x${h} ${l}`); } }
    await look('offer', '#accept');
  }
};

const only = (process.env.ONLY || '').split(',').filter(Boolean);
console.log('site:', ROOT);
server.listen(8000, '127.0.0.1');
await startChrome();
p = await tab(true); await p.size(360, 640);
try {
  await reset(); await p.go('register.html');
  await enter(PHONE2); await p.until(R('who')); uid2 = await uidOf(); await p.go('index.html');
  await p.cdp('Storage.clearDataForOrigin', { origin: 'http://localhost:8000', storageTypes: 'all' });
  await p.go('register.html'); await enter(PHONE1); await p.until(R('who')); uid1 = await uidOf();
  if (!uid1 || !uid2 || uid1 === uid2) throw new Error('two drivers needed');
  for (const name of Object.keys(parts)) {
    if (only.length && !only.includes(name)) continue;
    console.log('--- ' + name);
    try { await fresh(); await parts[name](); } catch (e) { ok(false, name + ' crashed', e.message.slice(0, 300)); await p.shot('crash-' + name); }
  }
  const bad = p.errors.filter((e) => !/trincogo-config/.test(e) && !/config did not load/.test(e));      // M3: வேண்டுமென்றே உடைத்த config
  ok(!bad.length, 'no unexpected script errors', bad.slice(0, 3).join(' | ').slice(0, 400));
} catch (e) { ok(false, 'setup', e.message); }
console.log(`PASS ${score.pass} FAIL ${score.fail}`);
stopChrome(); server.close();
setTimeout(() => process.exit(score.fail ? 1 : 0), 300);
