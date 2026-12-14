// =====================================================================
//  EASTERNGO Firebase இணைப்பு. register.html, admin.html, waitlist.html மூன்றும் இதைப் பயன்படுத்துகின்றன.
//  admin.html இதை './firebase-init.js?admin' என்று திறக்கிறது: அப்போது நிர்வாகியின்
//  உள்நுழைவு தனியாக இருக்கும் (ஓட்டுநர் உள்நுழைவைப் பாதிக்காது), பக்கத்தை மூடினால் வெளியேறும்.
//  கீழே உள்ள web config ரகசியம் அல்ல. ஆனால் வேறு எந்த ரகசியத்தையும்
//  (service account key, கடவுச்சொல்) இந்தக் கோப்பில் வைக்கக் கூடாது.
//
//  localhost-இல் திறந்தால் எப்போதும் உள்ளூர் emulator மட்டும் (demo-trincogo).
//  உண்மையான Firebase-ஐ அங்கிருந்து தொட முடியாது.
// =====================================================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import {
  initializeAuth, connectAuthEmulator, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
// Firestore Lite: சிறியது, வேகமாக ஏறும். இணையம் இல்லாதபோது எழுதியதை வைத்திருந்து பிறகு தானாக அனுப்பும் வசதி (offline queue) இதில் இல்லை.
// பக்கம் காத்திருப்பதை நிறுத்தினாலும் (timeout) அனுப்பிய கோரிக்கை ரத்து ஆகாது; அது வழங்கியில் நிறைவேறியிருக்கலாம்.
import { getFirestore, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore-lite.js';
import { getStorage, connectStorageEmulator } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-storage.js';

export { RecaptchaVerifier, signInWithPhoneNumber, PhoneAuthProvider, signInWithCredential, signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
export { doc, getDoc, getDocs, setDoc, collection, writeBatch, runTransaction, updateDoc, deleteDoc, getCount, serverTimestamp, Timestamp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore-lite.js';
export { ref, uploadBytesResumable, listAll, getMetadata, getDownloadURL, deleteObject } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-storage.js';

const firebaseConfig = {
  apiKey: 'AIzaSyA_eX3CY7x4mzOt2vYdIfsRZwlAZDK2CpE',
  authDomain: 'trincogo.firebaseapp.com',
  projectId: 'trincogo',
  storageBucket: 'trincogo.firebasestorage.app',
  messagingSenderId: '282396397575',
  appId: '1:282396397575:web:aeb52512608cc6614e9aa2'
};

// App Check: எங்கள் இணையதளத்திலிருந்து வரும் கோரிக்கைகளை மட்டும் Firebase ஏற்க (நிரல்கள் நேரடியாக அனுப்புவதைக் குறைக்க).
// இது reCAPTCHA Enterprise site key: ரகசியம் அல்ல, எங்கள் domain-இல் மட்டும் வேலை செய்யும். வெற்றாக ('') இருந்தால் App Check செயல்படாது.
// இப்போது கண்காணிப்பு மட்டும் (console-இல் "Enforce" அழுத்தவில்லை): அடையாளம் இல்லாத கோரிக்கைகளும் ஏற்கப்படும்.
const APP_CHECK_KEY = '6LdBY0YuAAAAAM87GlDLugvQ9F8RGYjNaTFuNvxm';
const APP_CHECK_WAIT = 8000;          // அடையாளத்துக்கு அதிகபட்சக் காத்திருப்பு. பக்கங்களின் 15-20 வினாடி வரம்பைவிடக் குறைவாக இருக்க வேண்டும்

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

const isAdminPage = new URL(import.meta.url).searchParams.has('admin');

const app = initializeApp(isLocal
  ? { apiKey: 'demo-key', projectId: 'demo-trincogo', storageBucket: 'demo-trincogo.appspot.com', appId: 'demo-app' }
  : firebaseConfig, isAdminPage ? 'admin' : undefined);

// App Check எந்தக் காரணத்தால் வேலை செய்யாவிட்டாலும் (தடுக்கப்பட்டது, மெதுவான இணையம்) பக்கம் நிற்கக் கூடாது.
// நேரம் முடிந்தால் அடையாளம் இல்லாமலே கோரிக்கை போகும்.
const tooSlow = (time) => new Promise((_, no) => { setTimeout(() => no(new Error('App Check: slow')), time); });
async function startAppCheck() {
  const ac = await Promise.race([import('https://www.gstatic.com/firebasejs/13.5.0/firebase-app-check.js'), tooSlow(APP_CHECK_WAIT)]);
  let running = null, late = false;   // late: ஒருமுறை தாமதமானால், அடுத்த கோரிக்கைகள் ஒவ்வொன்றும் மீண்டும் 8 வினாடி காத்திருக்காது
  class Provider extends ac.ReCaptchaEnterpriseProvider {
    async getToken(limited) {
      if (!running) {
        const stop = new AbortController();
        setTimeout(() => stop.abort(), 60000);
        running = super.getToken(limited, stop.signal);       // பின்னணியில் தொடரும்; தாமதமாக வந்தாலும் அடுத்த கோரிக்கைக்குப் பயன்படும்
      }
      const mine = running;
      mine.catch(() => { if (running === mine) running = null; });
      try {
        const token = await Promise.race([mine, tooSlow(late ? 50 : APP_CHECK_WAIT)]);
        late = false; if (running === mine) running = null;
        return token;
      } catch (e) { late = true; throw e; }                   // SDK இதைப் பிடித்து, அடையாளம் இல்லாமல் கோரிக்கையை அனுப்பும்
    }
  }
  ac.initializeAppCheck(app, { provider: new Provider(APP_CHECK_KEY), isTokenAutoRefreshEnabled: true });
}
if (APP_CHECK_KEY && !isLocal) {
  try { await startAppCheck(); } catch (e) { console.warn('App Check', e.message); }
}

// ஓட்டுநர்: உள்நுழைவு இந்தக் கைபேசியிலேயே நினைவில் இருக்கும்: OTP ஒருமுறை மட்டும்
export const auth = initializeAuth(app, {
  persistence: isAdminPage ? browserSessionPersistence : [indexedDBLocalPersistence, browserLocalPersistence]
});
export const db = getFirestore(app);
export const storage = getStorage(app);
storage.maxUploadRetryTime = 30000;   // 30 வினாடியில் முடியாவிட்டால் "மீண்டும் முயற்சி" காட்டு

if (isLocal) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
}
