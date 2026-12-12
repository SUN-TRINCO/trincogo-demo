// =====================================================================
//  TRINCOGO Firebase இணைப்பு. register.html இதைப் பயன்படுத்துகிறது.
//  கீழே உள்ள web config ரகசியம் அல்ல. ஆனால் வேறு எந்த ரகசியத்தையும்
//  (service account key, கடவுச்சொல்) இந்தக் கோப்பில் வைக்கக் கூடாது.
//
//  localhost-இல் திறந்தால் எப்போதும் உள்ளூர் emulator மட்டும் (demo-trincogo).
//  உண்மையான Firebase-ஐ அங்கிருந்து தொட முடியாது.
// =====================================================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import {
  initializeAuth, connectAuthEmulator, indexedDBLocalPersistence, browserLocalPersistence
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore-lite.js';
import { getStorage, connectStorageEmulator } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-storage.js';

export { RecaptchaVerifier, signInWithPhoneNumber, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
export { doc, getDoc, writeBatch, serverTimestamp, Timestamp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore-lite.js';
export { ref, uploadBytesResumable } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-storage.js';

const firebaseConfig = {
  apiKey: 'AIzaSyA_eX3CY7x4mzOt2vYdIfsRZwlAZDK2CpE',
  authDomain: 'trincogo.firebaseapp.com',
  projectId: 'trincogo',
  storageBucket: 'trincogo.firebasestorage.app',
  messagingSenderId: '282396397575',
  appId: '1:282396397575:web:aeb52512608cc6614e9aa2'
};

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

const app = initializeApp(isLocal
  ? { apiKey: 'demo-key', projectId: 'demo-trincogo', storageBucket: 'demo-trincogo.appspot.com', appId: 'demo-app' }
  : firebaseConfig);

// உள்நுழைவு இந்தக் கைபேசியிலேயே நினைவில் இருக்கும்: OTP ஒருமுறை மட்டும்
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
export const db = getFirestore(app);
export const storage = getStorage(app);
storage.maxUploadRetryTime = 30000;   // 30 வினாடியில் முடியாவிட்டால் "மீண்டும் முயற்சி" காட்டு

if (isLocal) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
}
