// =====================================================================
//  பாதுகாப்பான வெளியேற்றம்: register.html, ottunar.html (driver-session.js) இரண்டும் இதையே பயன்படுத்துகின்றன.
//
//  "வெளியேறு" அழுத்தியதும் trincogo.out என்ற அடையாளம் வைக்கப்படும். Firebase வெளியேற்றத்தை உறுதிப்படுத்தும் வரை
//  அது அழியாது. அடையாளம் இருக்கும் வரை எந்தப் பக்கமும் (Refresh, Back, புதிய Tab) ஓட்டுநரின் விபரங்களைக் காட்டக் கூடாது.
//  localStorage-இல் இருப்பதால் எல்லா Tab-களுக்கும் பொது. அது வேலை செய்யாவிட்டால் (safe() = false) வெளியேற்றத்தை மற்ற Tab-களுக்குச்
//  சொல்ல வழியில்லை; Firebase-இன் கணக்கோ IndexedDB-இல் தொடரலாம். அதனால் அப்போது எந்தப் பக்கமும் விபரங்களைக் காட்டக் கூடாது.
//  சில உலாவிகளில் (Samsung Internet) Firebase-இன் வெளியேற்றம்
//  பதில் தராமல் நிற்கும்; அதனால் பக்கத்தை மீண்டும் ஏற்றி, 3 முறை வரை முயல்கிறோம்.
// =====================================================================
//  உலாவியில் எங்குமே எழுத முடியாதபோது: Firebase கணக்கிலேயே (displayName) "இந்த உள்நுழைவு வெளியேறச் சொன்னது" என்று பதிக்கிறோம் (note).
//  தடை நீங்கிய பிறகு பழைய கணக்கு IndexedDB-இலிருந்து திரும்பினாலும், எந்தப் பக்கமும் விபரம் காட்டும் முன் அதைப் பார்க்கும் (ended).
//  பதிவில் நேர எண்கள் மட்டும்; அது பூட்டுவதற்கு மட்டும், அனுமதி தருவதற்கு அல்ல. புதிய OTP உள்நுழைவின் நேரம் வேறு என்பதால் அதைப் பூட்டாது.
export const OUT_KEY = 'trincogo.out';
const MAX = 3, WAIT_MS = 2000, NOTE_MS = 5000, NOTE_AGAIN_MS = 60000;
const AUTH_URL = 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';      // firebase-init.js-இல் உள்ள அதே முகவரி (ஏற்கனவே ஏறியது); சோதனை இரண்டையும் ஒப்பிடும்

// "out:A,B": வெளியேறிய உள்நுழைவுகளின் நேரங்கள் (auth_time: OTP போட்ட நேரம், வழங்கியின் கடிகாரம், வினாடி). கடைசி 5 மட்டும்.
const notes = (name) => (/^out:[\d,]+$/.test(name || '') ? name.slice(4).split(',') : []);

// உலாவி சேமிப்பிடத்தைத் தடுத்திருந்தால் null
export const storage = (name) => { try { return window[name]; } catch (e) { return null; } };

// localStorage-இல் எழுத முடியாதபோது அடையாளத்தின் இரண்டாவது இடம்: சேமிப்பு பிறகு மீண்டும் வேலை செய்தாலும் "வெளியேறச் சொன்னார்" என்பது மறக்காமல் இருக்க.
// அனுமதி தருவதற்கு ஒருபோதும் பயன்படாது (safe() இதைப் பார்ப்பதில்லை); பூட்டுவதற்கு மட்டும்.
// உருவாக்கவும் அழிக்கவும் அதே அமைப்புகள் (இல்லையென்றால் அழியாது). Domain இல்லை: இந்தத் தளத்துக்கு மட்டும். மதிப்பு: முயற்சி எண் (1-3) மட்டும்.
const COOKIE = '; path=/; SameSite=Strict' + (typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '');
export const cookieJar = {
  get: () => { const m = document.cookie.match(/(?:^|; )trincogo\.out=(\d+)/); return m && m[1]; },
  set: (n) => { document.cookie = OUT_KEY + '=' + n + '; max-age=31536000' + COOKIE; },
  remove: () => { document.cookie = OUT_KEY + '=; max-age=0' + COOKIE; }
};

// local: சேமிப்பிடம், அல்லது அதைத் தரும் செயல் (பக்கம் திறந்திருக்கும்போதே உலாவி அதைத் தடுக்கலாம்; அதனால் ஒவ்வொரு முறையும் புதிதாகக் கேட்கிறோம்).
// எதிர்கால Android / iPhone App: இதே மூன்று செயல்கள் உள்ள (getItem, setItem, removeItem) வேறு சேமிப்பிடத்தைத் தரலாம்.
export function createGuard({ local, jar, now = () => Date.now() }) {
  const box = () => typeof local === 'function' ? local() : local;
  let memory = null;                                          // எழுத முடியாதபோது இந்தப் பக்கத்தில் மட்டும்
  let unsaved = false;                                        // இந்தப் பக்கம் கேட்ட வெளியேற்றத்தை localStorage-இல் பதிக்க முடியவில்லை
  let who = null, told = false, toldAt = 0;                   // வெளியேறும் கணக்கு; அதில் பதித்தாயிற்றா
  const k = OUT_KEY + '.test.' + Math.random().toString(36).slice(2);      // ஒவ்வொரு பக்கத்துக்கும் தனி: இரண்டு Tab ஒரே நேரத்தில் சோதித்தாலும் குழப்பமில்லை
  // எழுதி, படித்து, அழித்துப் பார்: மூன்றும் நடந்தால் மட்டும் பாதுகாப்பு
  function safe() {
    try { const s = box(); s.setItem(k, '1'); const got = s.getItem(k); s.removeItem(k); return got === '1' && s.getItem(k) === null; } catch (e) { return false; }
  }
  // திறந்த பக்கம் அடிக்கடி பார்க்க: படிக்க முடிகிறதா என்று மட்டும் (எழுதாது; கைபேசியின் நினைவகத்துக்கு வேலை இல்லை)
  function readable() { try { box().getItem(OUT_KEY); return true; } catch (e) { return false; } }
  const from = (f) => { try { const v = f(); return v === undefined ? null : v; } catch (e) { return null; } };
  const tries = () => { const v = from(() => box().getItem(OUT_KEY)) ?? from(() => jar.get()) ?? memory; return v == null ? 0 : +v >= 1 ? +v : 1; };
  function mark(n) {
    try { const s = box(); s.setItem(OUT_KEY, n); if (s.getItem(OUT_KEY) === String(n)) { unsaved = false; return true; } } catch (e) {}
    unsaved = true; memory = n; try { jar.set(n); } catch (e) {}
    return false;
  }
  // சேமிப்பிடம் வேலை செய்யாதபோது Firebase "யாரும் இல்லை" என்பதும் உறுதியல்ல (அதன் சேமிப்பும் தடுக்கப்பட்டிருக்கலாம்): அடையாளம் இருக்கட்டும்
  function clear() {
    if (!safe()) return;
    unsaved = told = false; who = null; memory = null; box().removeItem(OUT_KEY); try { jar.remove(); } catch (e) {}
  }

  // இந்த ஓட்டுநர் இந்தக் கைபேசியில் விட்டவை: பாதி விண்ணப்பம், பயிற்சி வருமானம்
  function forget(uid) { for (const k of ['trincogo.reg.', 'trincogo.training.']) { try { box().removeItem(k + uid); } catch (e) {} } }

  async function note(fb) {
    if (told || !who) return;
    toldAt = now(); const user = who; let timer;
    try {
      await Promise.race([(async () => {
        const update = fb.updateProfile || (await import(AUTH_URL)).updateProfile;
        const time = async () => String((await user.getIdTokenResult()).claims.auth_time);
        // பதிக்கும்போது Firebase புதிய அடையாளம் தந்து நேரம் மாறினால் அதையும் சேர்; நிலைக்காவிட்டால் "பதியவில்லை"
        for (let i = 0; i < 3; i++) {
          const at = await time(); if (!+at) break;
          await update(user, { displayName: 'out:' + [...notes(user.displayName).filter((x) => x !== at), at].slice(-5).join(',') });
          if (notes(user.displayName).includes(await time())) return;
        }
        throw { code: 'no-auth-time' };
      })(), new Promise((_, no) => { timer = setTimeout(() => no({ code: 'timeout' }), NOTE_MS); })]);
      told = who === user;
    } catch (e) { console.warn('logout note', e && e.code); }
    clearTimeout(timer);
  }
  // இந்த உள்நுழைவு ஏற்கனவே வெளியேறச் சொல்லப்பட்டதா? வழங்கியிடம் கேட்கும் (Firestore வாசிப்பு அல்ல, கட்டணம் இல்லை). பிழை வந்தால் "தெரியாது": அழைப்பவர் திறக்கக் கூடாது
  async function ended(user) {
    await user.reload();
    const at = Number((await user.getIdTokenResult()).claims.auth_time);
    if (!at) throw { code: 'no-auth-time' };
    return notes(user.displayName).includes(String(at));
  }
  // "வெளியேற முடியவில்லை" திரையில் அவ்வப்போது: சேமிப்பிடம் திரும்பியதா (true: உடனே மீண்டும் வெளியேற்று)? இல்லையென்றால் கணக்கிலாவது பதிக்க முயல்
  function due(fb, online) {
    if (!unsaved) return false;
    if (safe()) { unsaved = false; return true; }
    if (online && !told && now() - toldAt > NOTE_AGAIN_MS) note(fb);
    return false;
  }

  // வெளியேற முயல். fresh: பயனரே அழுத்தியது (எண்ணிக்கை புதிதாக). முடிவு:
  //   'reload'  பக்கம் மீண்டும் ஏறுகிறது; அங்கே Firebase "யாரும் இல்லை" என்றால் மட்டும் clear()
  //   'out'     மீண்டும் ஏற்ற முடியாது (இணையமோ சேமிப்பிடமோ இல்லை), ஆனால் Firebase வெளியேற்றத்தை உறுதிப்படுத்தியது
  //   'failed'  முடியவில்லை: விபரங்களை மறைத்தே வைத்து "மீண்டும் முயற்சி" காட்ட வேண்டும்
  async function run(fb, { fresh, online, reload }) {
    const n = fresh ? 1 : tries() + 1;
    if (n > MAX) return 'failed';
    who = fb.auth.currentUser || who;
    const kept = mark(n); let out = false, timer;
    if (!kept) await note(fb);                                // வெளியேறிய பிறகு பதிக்க முடியாது: அதனால் முதலில்
    await Promise.race([
      Promise.resolve().then(() => fb.signOut(fb.auth)).then(() => { out = !fb.auth.currentUser; }, (e) => console.warn('logout', e && e.code)),
      new Promise((r) => { timer = setTimeout(r, WAIT_MS); })
    ]);
    clearTimeout(timer);
    if (kept && online()) { reload(); return 'reload'; }
    if (out && (kept || told)) { clear(); return 'out'; }      // எங்கும் பதிக்க முடியாவிட்டால் Firebase "முடிந்தது" என்றாலும் உறுதியல்ல
    return 'failed';
  }
  return { pending: () => tries() > 0, safe, readable, ended, due, unsaved: () => unsaved, mark, clear, forget, run };
}

// வேறு Tab-இல் வெளியேற்றம் தொடங்கினாலோ முடிந்தாலோ இங்கேயும் உடனே தெரிய; Back மூலம் நினைவிலிருந்து வந்த பழைய பக்கத்தைப் புதிதாக ஏற்ற.
// hide: விபரங்களை உடனே மறைக்கும் செயல்
export function watch(hide) {
  window.addEventListener('storage', (e) => {
    if ((e.key === OUT_KEY && (e.oldValue === null) !== (e.newValue === null)) || e.key === null) { hide(); location.reload(); }
  });
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
}
