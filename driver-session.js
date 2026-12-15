// =====================================================================
//  ஓட்டுநர் உள்நுழைவு நிலை (ottunar.html, DRIVER_MODE = 'live' என்றால் மட்டும் ஏறும்).
//
//  OTP இங்கே இல்லை: அது register.html-இல் மட்டும். இரு பக்கங்களும் அதே firebase-init.js-ஐப்
//  பயன்படுத்துவதால் அங்கே நுழைந்தவர் இங்கேயும் நுழைந்தவரே.
//
//  கவனம்: இது எந்தத் திரையைக் காட்டுவது என்பதை மட்டும் முடிவு செய்கிறது. பாதுகாப்புப் பூட்டு அல்ல;
//  உண்மையான பூட்டு firestore.rules-இல் உள்ளது.
//
//  இணையம் இல்லாதபோது 10 நிமிடச் சலுகை (GRACE_MS) சுயவிபரத்துக்கும் பயிற்சிக்கும் மட்டும்.
//  Booking, Wallet, Commission, பணம் எதற்கும் இதைப் பயன்படுத்தக் கூடாது: அவை ஒவ்வொரு முறையும் வழங்கியிலேயே சரிபார்க்கப்பட வேண்டும்.
// =====================================================================
import { createGuard, storage, cookieJar, watch } from './logout-guard.js';

const READ_MS = 20000;                 // ஒரு சரிபார்ப்புக்கு அதிகபட்சக் காத்திருப்பு
const GRACE_MS = 10 * 60000;           // கடைசியாக வழங்கி "approved" என்று உறுதிப்படுத்தியதிலிருந்து; இணையப் பிழைக்கு மட்டும்
const EVERY_MS = 5 * 60000;            // பக்கம் திறந்திருக்கும்போது மறுசரிபார்ப்பு (ஒவ்வொன்றும் ஒரு Firestore வாசிப்பு)
const AGAIN_MS = 60000;                // இணையப் பிழைக்குப் பின் அடுத்த முயற்சி
const STORE_MS = 5000;                 // சுயவிபரம் திறந்திருக்கும்போது சேமிப்பிடமும் வெளியேறும் அடையாளமும் (இணையம் தேவையில்லை, வாசிப்பு இல்லை)
const FRESH_MS = 30000;                // இதற்குள் சரிபார்த்திருந்தால், பக்கத்தை மீண்டும் பார்ப்பதற்காக மட்டும் வாசிக்காது

// விண்ணப்பமும் நிராகரிப்பும் -> எந்தத் திரை. சரியாக 'approved' என்றால் மட்டுமே உள்ளே; தெரியாத எந்த நிலையும் pending.
export function stateOf(driver, rejection) {
  if (driver) return driver.status === 'approved' || driver.status === 'rejected' ? driver.status : 'pending';
  return rejection ? 'rejected' : 'none';
}

// உண்மையான இணைய இணைப்புப் பிழையா? சந்தேகம் இருந்தால் இல்லை (உடனே பூட்டும்).
// Firestore Lite இணையம் இல்லாதபோது தனிக் குறியீடு தருவதில்லை: 'unknown' + உலாவியின் fetch செய்தி. வழங்கியின் பிழைகளில் அந்தச் செய்தி வராது.
export function isNetwork(e) {
  const c = (e && e.code) || '';
  return ['timeout', 'unavailable', 'deadline-exceeded', 'auth/network-request-failed'].includes(c)
    || (c === 'unknown' && /^Request failed with error: (Failed to fetch|NetworkError when attempting|Load failed|The network connection was lost|The Internet connection appears to be offline)/.test(e.message || ''));
}

// சுயவிபரம் காட்டத் தேவையானவை சரியாக உள்ளனவா? (firestore.rules-இன் அதே வடிவங்கள்)
export function validProfile(d, firstNo) {
  const text = (v, min, max) => typeof v === 'string' && v.trim() === v && v.length >= min && v.length <= max;
  if (!text(d.driverNo, 1, 15) || !/^[1-9]\d*$/.test(d.driverNo) || +d.driverNo < firstNo) return false;
  if (!text(d.fullName, 3, 80) || !/\p{L}/u.test(d.fullName)) return false;
  if (!text(d.plate, 6, 7) || !/^([A-Z]{2,3}\d{4}|\d{6,7})$/.test(d.plate) || !text(d.plateDisplay, 6, 16)) return false;
  return d.plateDisplay.replace(/[ -]/g, '').replace(/^(WP|CP|SP|NP|EP|NW|NC|UP|SG)(?=.{6})/, (m, p, i, all) => all === d.plate ? m : '') === d.plate;
}

// திரையில் காட்ட: +94771234567 -> 077 *** 4567 (register.html போலவே)
export const maskPhone = (p) => String(p || '').replace(/^\+94(\d\d)\d{3}(\d{4})$/, '0$1 *** $2');

// env: { load, show(state, info), online(), reload(), now(), mono(), visible(), local, jar, firstNo }      உலாவிக்கே உரியவை எல்லாம் இங்கிருந்து மட்டும்
export function createSession(env) {
  const guard = createGuard(env);
  let fb = null, user = null, leaving = false, turn = 0, state = null;
  let began = null, busy = false;      // ஓடும் சரிபார்ப்பு தொடங்கிய நேரம்
  let okAt = null, readAt = null;      // கடைசி "approved" உறுதி; கடைசியாக வழங்கி பதில் தந்தது
  let lockTimer = 0, pollTimer = 0, storeTimer = 0;
  const show = (s, info) => {
    state = s;
    if (s === 'logoutFailed') { info = { storage: !guard.safe() }; watchStore(); }
    env.show(s, info || {});
  };

  // இரண்டு கடிகாரங்கள்: கைபேசியின் நேரத்தை மாற்றினாலோ, உறக்கத்தில் ஒன்று நின்றாலோ ஏமாறாமல். நேரம் பின்னே போனால் "காலாவதி".
  const stamp = () => ({ w: env.now(), m: env.mono() });
  const since = (s) => { const w = env.now() - s.w; return w < -60000 ? Infinity : Math.max(w, env.mono() - s.m); };

  function revoke() { okAt = null; clearTimeout(lockTimer); clearTimeout(pollTimer); clearTimeout(storeTimer); }
  // வெளியேறும் அடையாளம் உள்ளது, அல்லது பொதுவான சேமிப்பிடம் வேலை செய்யவில்லை: எதையும் காட்டாமல் பூட்டு. ஓடும் சரிபார்ப்பின் பதிலும் செல்லாது (turn)
  function locked(test = guard.safe) {
    const out = guard.pending();
    if (!out && test()) return false;
    turn++; busy = false; revoke(); show(out ? 'logoutFailed' : 'storage', { account: !!user });
    return true;
  }
  // சுயவிபரம் திறந்திருக்கும்போது, அல்லது வெளியேற்றத்தை இன்னும் எங்கும் பதிக்க முடியாதபோது மட்டும் ஓடும்
  function watchStore() {
    clearTimeout(storeTimer);
    storeTimer = setTimeout(() => {
      if (state === 'approved') { if (!locked(guard.readable)) watchStore(); return; }
      if (leaving || state !== 'logoutFailed' || !guard.unsaved()) return;
      if (guard.due(fb, env.online())) leave(false); else watchStore();      // சேமிப்பிடம் திரும்பியது: எதையும் திறக்கும் முன் வெளியேற்றத்தை முடி
    }, STORE_MS);
  }
  function poll(ms) { clearTimeout(pollTimer); pollTimer = setTimeout(() => { if (env.visible()) check(true); }, ms); }      // மறைந்திருந்தால்: seen() கவனிக்கும்
  // சலுகை முடிந்தது: ஓடும் சரிபார்ப்பின் பதிலும் இனிச் செல்லாது (turn). புதிய சரிபார்ப்பு மட்டுமே மீண்டும் திறக்கும்.
  function expire() {
    if (!okAt || state !== 'approved') return;
    const left = GRACE_MS - since(okAt);
    if (left > 0) { arm(left); return; }
    turn++; busy = false; revoke(); show('problem', { why: 'net', phone: maskPhone(user && user.phoneNumber) }); poll(AGAIN_MS);
  }
  function arm(ms) { clearTimeout(lockTimer); lockTimer = setTimeout(expire, ms); }

  function limit(job) {
    let timer;
    return Promise.race([job, new Promise((_, no) => { timer = setTimeout(() => no({ code: 'timeout' }), READ_MS); })]).finally(() => clearTimeout(timer));
  }
  const read = async (kind, uid) => { const s = await fb.getDoc(fb.doc(fb.db, kind, uid)); return s.exists() ? s.data() : null; };

  // quiet: திரையை மாற்றாமல் மறுசரிபார்ப்பு. முடிவு மாறினால் மட்டும் திரை மாறும்.
  async function check(quiet) {
    if (leaving) return;
    if (state === 'storage') { if (guard.safe()) env.reload(); return; }      // சேமிப்பிடம் திரும்பியது: Firebase கணக்கும் அடையாளமும் புதிதாகப் படிக்கப்படட்டும்
    if (guard.pending() && state !== null && state !== 'loading') { turn++; revoke(); show('logoutFailed'); return; }
    if (!fb) { env.reload(); return; }                       // firebase-init.js ஏறவே இல்லை: மீண்டும் ஏற்றுவதே வழி
    if (!guard.safe()) { turn++; busy = false; revoke(); show('storage', { account: !!user }); return; }
    if (!user) { show('login'); return; }
    expire();
    const me = user, mine = ++turn, start = stamp(), phone = maskPhone(me.phoneNumber);      // turn: பழைய சரிபார்ப்பின் தாமதமான பதில் செல்லாது
    busy = true; began = start; clearTimeout(pollTimer);
    if (!quiet && state !== 'approved') show('loading');
    let driver, rejection = null, error = null;
    try { driver = await limit(read('drivers', me.uid)); } catch (e) { error = e || {}; }
    if (mine !== turn || leaving || locked()) return;
    // பதில் கிடைக்கவில்லை (ஓட்டுநர் ஆவணம், அல்லது கணக்கின் நிலை)
    const lost = () => {
      busy = false;
      // பிழையை "பதிவு இல்லை" என்று காட்டக் கூடாது; சரிபார்க்காமல் உள்ளேயும் விடக் கூடாது
      console.warn('driver status', error.code);
      const net = isNetwork(error);
      if (net && state === 'approved' && okAt && since(okAt) < GRACE_MS) { poll(AGAIN_MS); return; }      // okAt மாறாது: காலம் நீளாது
      revoke(); show('problem', { why: net ? 'net' : 'denied', phone }); if (net) poll(AGAIN_MS);
    };
    if (error) { lost(); return; }
    // ஓட்டுநர் இல்லை என்று வழங்கியே சொன்னது: அங்கீகாரமும் சலுகையும் இங்கேயே முடிந்தன. காரணத்தை (rejections) படிக்க முடிகிறதா என்பது அதை மாற்றாது.
    if (!driver) {
      revoke(); if (state === 'approved') show('loading');
      began = stamp();
      try { rejection = await limit(read('rejections', me.uid)); } catch (e) { error = e || {}; }
      if (mine !== turn || leaving || locked()) return;
      if (error) { busy = false; console.warn('rejection', error.code); show('inactive', { phone }); if (isNetwork(error)) poll(AGAIN_MS); return; }
    }
    const s = stateOf(driver, rejection), d = driver || rejection || {}, good = s === 'approved' && validProfile(d, env.firstNo);
    if (!good) { revoke(); if (state === 'approved') show('loading'); }
    // எதையும் காட்டும் முன்: இந்த உள்நுழைவு ஏற்கனவே வெளியேறச் சொல்லப்பட்டதா (logout-guard.js: note)?
    let ended = false; began = stamp();
    try { ended = await limit(guard.ended(me)); } catch (e) { error = e || {}; }
    if (mine !== turn || leaving || locked()) return;
    if (error) { lost(); return; }
    busy = false;
    if (ended) { leave(false); return; }
    readAt = stamp();
    if (!good) {
      if (s === 'approved') show('problem', { why: 'profile', phone });
      else show(s, s === 'rejected' ? { phone, reasons: d.reasons || [], again: !driver } : { phone });      // again: இப்போதே மீண்டும் விண்ணப்பிக்கலாம்
      return;
    }
    okAt = start; arm(GRACE_MS - since(start)); poll(EVERY_MS); watchStore();
    show(s, { uid: me.uid, phone, driverNo: d.driverNo, fullName: d.fullName, plate: d.plateDisplay });
  }

  // பக்கம் மீண்டும் பார்க்கப்படுகிறது / இணையம் மீண்டும் வந்தது
  function seen() {
    if (leaving || !fb || (!user && !guard.pending() && state !== 'storage')) return;
    if (state === 'approved' && locked()) return;
    expire();                                                // வாசிப்புக்குக் காத்திருக்காமல் முதலில் காலவரம்பு
    if (busy && since(began) < READ_MS) return;
    if (state !== 'problem' && state !== 'inactive' && state !== 'storage' && readAt && since(readAt) < FRESH_MS) { if (state === 'approved') poll(EVERY_MS - since(okAt)); return; }
    check(true);
  }

  function onUser(u) {
    if (leaving) return;
    if (u && guard.pending()) { leave(false); return; }      // வெளியேற்றம் இன்னும் உறுதியாகவில்லை: விபரங்களைக் காட்டாமல் மீண்டும் முயல்
    if (!u) guard.clear();                                   // Firebase உறுதிப்படுத்தியது: யாரும் உள்நுழைந்திருக்கவில்லை
    if (u && user && u.uid === user.uid) return;
    user = u; turn++; busy = false; readAt = null; revoke(); state = null;
    check();
  }

  // வெளியேறுதல் (logout-guard.js). fresh: பயனரே அழுத்தியது
  async function leave(fresh = true) {
    if (leaving) return;
    leaving = true; turn++; busy = false; revoke(); show('loading');
    const uid = (user || (fb && fb.auth.currentUser) || {}).uid;
    if (uid) guard.forget(uid);
    if (!fb) { if (guard.mark(1)) { env.reload(); return; } leaving = false; show('logoutFailed'); return; }      // ஏறியதும் onUser வெளியேற்றும்
    const end = await guard.run(fb, { fresh, online: env.online, reload: env.reload });
    if (end === 'reload') return;
    leaving = false; user = end === 'out' ? null : user;
    show(end !== 'out' ? 'logoutFailed' : guard.safe() ? 'login' : 'storage');
  }

  return {
    check: () => check(false), seen, leave: () => leave(true),
    ready: () => { expire(); return state === 'approved' && !locked(); },      // பயிற்சி தொடங்கும் முன்
    start: async () => {
      show('loading');
      try { fb = await env.load(); fb.onAuthStateChanged(fb.auth, onUser); }
      catch (e) { console.warn('load', e); show(guard.pending() ? 'logoutFailed' : guard.safe() ? 'problem' : 'storage', { why: 'net' }); }
    }
  };
}

if (typeof window !== 'undefined' && window.driverGate) {
  const s = createSession({
    load: () => import('./firebase-init.js'), show: window.driverGate.show, firstNo: window.DRIVER_ID_START,
    online: () => navigator.onLine, reload: () => location.reload(), visible: () => document.visibilityState === 'visible',
    now: () => Date.now(), mono: () => performance.now(),
    local: () => storage('localStorage'), jar: cookieJar
  });
  window.driverGate.ready = s.ready; window.driverGate.check = s.check; window.driverGate.leave = s.leave;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') s.seen(); });
  for (const e of ['online', 'focus']) window.addEventListener(e, s.seen);
  watch(() => window.driverGate.show('loading', {}));
  s.start();
}
