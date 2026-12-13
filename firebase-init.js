// =====================================================================
//  TRINCOGO Firebase இணைப்பு. register.html, admin.html, waitlist.html மூன்றும் இதைப் பயன்படுத்துகின்றன.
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
// வெற்றாக இருந்தால் செயல்படாது. Firebase console-இல் App Check அமைத்த பிறகு, அங்கு வரும் reCAPTCHA Enterprise site key-ஐ இங்கே எழுதவும்.
// site key ரகசியம் அல்ல. console-இல் "Enforce" அழுத்தும் முன் இந்த மாற்றம் push ஆகியிருக்க வேண்டும்.
const APP_CHECK_KEY = '';

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

const isAdminPage = new URL(import.meta.url).searchParams.has('admin');

const app = initializeApp(isLocal
  ? { apiKey: 'demo-key', projectId: 'demo-trincogo', storageBucket: 'demo-trincogo.appspot.com', appId: 'demo-app' }
  : firebaseConfig, isAdminPage ? 'admin' : undefined);

if (APP_CHECK_KEY && !isLocal) {
  const ac = await import('https://www.gstatic.com/firebasejs/13.5.0/firebase-app-check.js');
  ac.initializeAppCheck(app, { provider: new ac.ReCaptchaEnterpriseProvider(APP_CHECK_KEY), isTokenAutoRefreshEnabled: true });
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
