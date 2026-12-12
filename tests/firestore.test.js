import { test, before, beforeEach, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, collection, query, where, limit, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp, Timestamp, setLogLevel
} from 'firebase/firestore';

setLogLevel('silent');          // மறுக்கப்படுவதே பல சோதனைகளின் நோக்கம்; அந்தச் செய்திகள் வேண்டாம்

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-trincogo',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') }
  });
});
beforeEach(() => env.clearFirestore());
after(() => env?.cleanup());

const A = { uid: 'driverA', phone: '+94770000001', nic: '901234567V', nicKey: '199012304567', plate: 'ABC1234' };
const B = { uid: 'driverB', phone: '+94770000002', nic: '197812345678', nicKey: '197812345678', plate: '2034567' };
const ITEMS = ['selfie', 'nic_front', 'nic_back', 'licence_front', 'licence_back', 'cr', 'revenue_licence', 'insurance'];
const days = (n) => Timestamp.fromMillis(Date.now() + n * 86400000);

const dbOf = (p) => env.authenticatedContext(p.uid, { phone_number: p.phone }).firestore();
const adminDb = () => env.authenticatedContext('boss', { email: 'admin@example.com' }).firestore();
const makeAdmin = () => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'admins/boss'), { ok: true }));

function application(p, over = {}) {
  return {
    phone: p.phone, fullName: 'Test Driver', nic: p.nic, nicKey: p.nicKey, plate: p.plate, plateDisplay: p.plate,
    licenceExpiry: days(100), revenueExpiry: days(200), insuranceExpiry: days(300),
    consentVersion: 1, docs: ITEMS, status: 'pending', createdAt: serverTimestamp(), ...over
  };
}
// register.html செய்வது போலவே: 4 ஆவணங்கள் ஒரே தொகுப்பில். skip: விட வேண்டிய ஆவணங்கள்
function apply(p, { over = {}, skip = [], lockUid = p.uid, lockExtra = {}, db = dbOf(p), uid = p.uid } = {}) {
  const b = writeBatch(db), d = application(p, over);
  if (!skip.includes('drivers')) b.set(doc(db, 'drivers', uid), d);
  if (!skip.includes('phones')) b.set(doc(db, 'phones', d.phone), { uid: lockUid, ...lockExtra });
  if (!skip.includes('nics')) b.set(doc(db, 'nics', d.nicKey), { uid: lockUid, ...lockExtra });
  if (!skip.includes('vehicles')) b.set(doc(db, 'vehicles', d.plate), { uid: lockUid, ...lockExtra });
  return b.commit();
}

test('விண்ணப்பம்: 4 ஆவணங்களும் சரியாக இருந்தால் அனுமதி', async () => {
  await assertSucceeds(apply(A));
  await assertSucceeds(apply(B));
});

test('விண்ணப்பம்: பழைய எண் வாகனங்களும் மாகாணக் குறியும் அனுமதி', async () => {
  await assertSucceeds(apply(A, { over: { plateDisplay: 'EP ABC-1234' } }));
  await assertSucceeds(apply(B, { over: { plate: '201234', plateDisplay: '20-1234' } }));
});

test('விண்ணப்பம்: தமிழ், சிங்களப் பெயர்கள் 80 எழுத்து வரை அனுமதி', async () => {
  await assertSucceeds(apply(A, { over: { fullName: 'கந்தையா சிவசுப்பிரமணியம் '.repeat(4).slice(0, 79) + 'ம' } }));
  await assertSucceeds(apply(B, { over: { fullName: 'සුනිල් පෙරේරා' } }));
});

test('இரட்டைப் பதிவு: அதே தொலைபேசி, அதே NIC, அதே வாகனம் தனித்தனியாக மறுப்பு', async () => {
  await assertSucceeds(apply(A));
  await assertFails(apply({ ...B, phone: A.phone }));
  await assertFails(apply({ ...B, nic: A.nic, nicKey: A.nicKey }));
  await assertFails(apply({ ...B, plate: A.plate }));
  await assertSucceeds(apply(B));                              // மூன்றும் வேறானால் அனுமதி
});

test('இரட்டைப் பதிவு: பழைய NIC-யால் பதிவு செய்தவர் 12 இலக்க NIC-யால் மீண்டும் முடியாது', async () => {
  await assertSucceeds(apply(A));
  await assertFails(apply({ ...B, nic: '199012304567', nicKey: '199012304567' }));
});

test('இரட்டைப் பதிவு: 12 இலக்க NIC முதலில், பழைய NIC பிறகு என்றாலும் முடியாது', async () => {
  await assertSucceeds(apply({ ...A, nic: '199012304567' }));
  await assertFails(apply({ ...B, nic: '901234567V', nicKey: '199012304567' }));
  await assertFails(apply({ ...B, nic: '901234567X', nicKey: '199012304567' }));
});

test('NIC பூட்டு எண்ணைப் பொய்யாகக் கொடுக்க முடியாது', async () => {
  await assertFails(apply(A, { over: { nicKey: '199012304568' } }));
  await assertFails(apply(A, { over: { nicKey: '901234567V' } }));
});

test('அதே ஓட்டுநர் இரண்டாவது முறை விண்ணப்பிக்க முடியாது', async () => {
  await assertSucceeds(apply(A));
  await assertFails(apply(A));
  await assertFails(apply(A, { over: { plate: 'XYZ9999', plateDisplay: 'XYZ9999' } }));
});

test('பூட்டு இல்லாத விண்ணப்பம் மறுப்பு (ஒவ்வொரு பூட்டும், மூன்றும்)', async () => {
  for (const skip of [['phones'], ['nics'], ['vehicles'], ['phones', 'nics', 'vehicles']]) await assertFails(apply(A, { skip }));
});

test('விண்ணப்பம் இல்லாத பூட்டு மறுப்பு (ஒவ்வொன்றும், மூன்றும்)', async () => {
  await assertFails(apply(A, { skip: ['drivers'] }));
  const db = dbOf(A);
  await assertFails(setDoc(doc(db, 'phones', A.phone), { uid: A.uid }));
  await assertFails(setDoc(doc(db, 'nics', A.nicKey), { uid: A.uid }));
  await assertFails(setDoc(doc(db, 'vehicles', A.plate), { uid: A.uid }));
});

test('பூட்டு: மற்றவர் uid, கூடுதல் புலம், விண்ணப்பித்த பிறகு கூடுதல் பூட்டு எல்லாம் மறுப்பு', async () => {
  await assertFails(apply(A, { lockUid: B.uid }));
  await assertFails(apply(A, { lockExtra: { note: 'x' } }));
  await assertSucceeds(apply(A));
  const db = dbOf(A);
  await assertFails(setDoc(doc(db, 'phones', B.phone), { uid: A.uid }));
  await assertFails(setDoc(doc(db, 'nics', B.nicKey), { uid: A.uid }));
  await assertFails(setDoc(doc(db, 'vehicles', B.plate), { uid: A.uid }));
});

test('பூட்டு: மாற்ற, நீக்க, பட்டியலிட முடியாது (சொந்தக்காரரும் நிர்வாகியும்)', async () => {
  await assertSucceeds(apply(A)); await makeAdmin();
  for (const db of [dbOf(A), dbOf(B), adminDb()]) {
    for (const path of ['phones/' + A.phone, 'nics/' + A.nicKey, 'vehicles/' + A.plate]) {
      await assertFails(updateDoc(doc(db, path), { uid: 'other' }));
      await assertFails(deleteDoc(doc(db, path)));
    }
    for (const c of ['phones', 'nics', 'vehicles']) {
      await assertFails(getDocs(collection(db, c)));
      await assertFails(getDocs(query(collection(db, c), where('uid', '==', A.uid))));
      await assertFails(getDocs(query(collection(db, c), limit(1))));
    }
  }
});

test('பூட்டு: உள்நுழைந்தவர் ஒரு NIC, ஒரு வாகனத்தை get செய்யலாம்; uid மட்டுமே தெரியும்', async () => {
  await assertSucceeds(apply(A));
  const db = dbOf(B);
  for (const path of ['nics/' + A.nicKey, 'vehicles/' + A.plate]) {
    const s = await assertSucceeds(getDoc(doc(db, path)));
    if (!s.exists() || Object.keys(s.data()).join() !== 'uid') throw new Error('uid மட்டும் இருக்க வேண்டும்: ' + path);
  }
  for (const path of ['nics/' + B.nicKey, 'vehicles/' + B.plate]) {       // பதிவில் இல்லாதது: அனுமதி, ஆனால் காலி
    if ((await assertSucceeds(getDoc(doc(db, path)))).exists()) throw new Error('இருக்கக் கூடாது: ' + path);
  }
  await assertFails(getDoc(doc(db, 'phones/' + A.phone)));                // தொலைபேசிப் பூட்டு: பக்கத்துக்குத் தேவையில்லை
  await assertFails(getDoc(doc(db, 'drivers/' + A.uid)));                 // uid தெரிந்தாலும் விண்ணப்பத்தைப் பார்க்க முடியாது
});

test('மற்றவர் பெயரில் அல்லது மற்றவர் தொலைபேசி எண்ணில் விண்ணப்பிக்க முடியாது', async () => {
  await assertFails(apply(A, { uid: B.uid }));
  await assertFails(apply(A, { over: { phone: B.phone } }));
  await assertFails(apply(A, { db: env.authenticatedContext(A.uid, { email: 'x@example.com' }).firestore() }));   // தொலைபேசி உள்நுழைவு இல்லை
});

test('status: "pending" தவிர வேறெதுவும் மறுப்பு; பிறகு தானே மாற்றவும் முடியாது', async () => {
  for (const status of ['approved', 'rejected', '', null]) await assertFails(apply(A, { over: { status } }));
  await assertSucceeds(apply(A));
  await assertFails(updateDoc(doc(dbOf(A), 'drivers', A.uid), { status: 'approved' }));
});

test('அனுப்பிய பின்: ஓட்டுநர் எதையும் திருத்தவோ நீக்கவோ முடியாது', async () => {
  await assertSucceeds(apply(A));
  const me = doc(dbOf(A), 'drivers', A.uid);
  await assertFails(updateDoc(me, { fullName: 'New Name' }));
  await assertFails(updateDoc(me, { licenceExpiry: days(900) }));
  await assertFails(deleteDoc(me));
});

test('படித்தல்: தன்னுடையது மட்டும்; மற்றவருடையதும் பட்டியலும் மறுப்பு', async () => {
  await assertSucceeds(getDoc(doc(dbOf(A), 'drivers', A.uid)));          // விண்ணப்பம் இல்லாதபோதும் கேட்கலாம்
  await assertSucceeds(apply(A)); await assertSucceeds(apply(B));
  await assertSucceeds(getDoc(doc(dbOf(A), 'drivers', A.uid)));
  await assertFails(getDoc(doc(dbOf(A), 'drivers', B.uid)));
  await assertFails(getDocs(collection(dbOf(A), 'drivers')));
});

test('தவறான தரவு: ஒவ்வொரு புலமும் மறுக்கப்படுகிறது', async () => {
  const bad = {
    'பெயர் சிறியது': { fullName: 'ab' }, 'பெயர் நீளம்': { fullName: 'x'.repeat(81) }, 'பெயர் எண்': { fullName: 12345 }, 'பெயர் வெற்றிடம்': { fullName: '     ' },
    'NIC வடிவம்': { nic: '90123456V' }, 'NIC சிறிய v': { nic: '901234567v' }, 'NIC நாள் 400': { nic: '904004567V', nicKey: '199040004567' }, 'NIC நாள் 000': { nic: '900004567V', nicKey: '199000004567' },
    'வாகனம் சிறிய எழுத்து': { plate: 'abc1234', plateDisplay: 'abc1234' }, 'வாகனம் நீளம்': { plate: 'ABCD1234', plateDisplay: 'ABCD1234' }, 'வாகனம் 8 எண்': { plate: '20345678', plateDisplay: '20345678' },
    'காட்டும் எண் வேறு': { plateDisplay: 'XYZ-9999' }, 'காட்டும் எண் நீளம்': { plateDisplay: 'EP   ABC  -  1234' },
    'காலாவதி: சாரதி': { licenceExpiry: days(-1) }, 'காலாவதி: வருமானம்': { revenueExpiry: days(-1) }, 'காலாவதி: காப்புறுதி': { insuranceExpiry: days(-1) },
    'திகதி எழுத்தாக': { licenceExpiry: '2030-01-01' }, 'திகதி மிகத் தொலைவு': { licenceExpiry: days(20000) },
    'சம்மதம் 0': { consentVersion: 0 }, 'சம்மதம் எழுத்தாக': { consentVersion: '1' },
    'படங்கள் 7': { docs: ITEMS.slice(1) }, 'படங்கள் வேறு பெயர்': { docs: [...ITEMS.slice(1), 'virus'] },
    'பொய் நேரம்': { createdAt: days(-5) }, 'கூடுதல் புலம்': { isAdmin: true }
  };
  for (const [name, over] of Object.entries(bad)) {
    await assert(assertFails(apply(A, { over })), name);
  }
  for (const k of Object.keys(application(A))) {                          // ஒவ்வொரு புலமாக விட்டுப் பார்
    if (['phone', 'nicKey', 'plate'].includes(k)) continue;              // இவை பூட்டின் பெயர்கள்; மேலே சோதிக்கப்பட்டன
    const db = dbOf(A), d = application(A); delete d[k];
    const b = writeBatch(db);
    b.set(doc(db, 'drivers', A.uid), d);
    b.set(doc(db, 'phones', A.phone), { uid: A.uid }); b.set(doc(db, 'nics', A.nicKey), { uid: A.uid }); b.set(doc(db, 'vehicles', A.plate), { uid: A.uid });
    await assert(assertFails(b.commit()), 'விடுபட்டது: ' + k);
  }
  await assertSucceeds(apply(A));                                         // மேலே எதுவும் பாதியில் சேமிக்கப்படவில்லை
});
async function assert(p, name) { try { await p; } catch (e) { throw new Error(name + ': ' + e.message); } }

test('உள்நுழையாதவர்: எல்லாம் மறுப்பு', async () => {
  await assertSucceeds(apply(A));
  const db = env.unauthenticatedContext().firestore();
  for (const path of ['drivers/' + A.uid, 'phones/' + A.phone, 'nics/' + A.nicKey, 'vehicles/' + A.plate, 'admins/boss', 'anything/x']) {
    await assertFails(getDoc(doc(db, path)));
    await assertFails(setDoc(doc(db, path), { uid: A.uid }));
    await assertFails(deleteDoc(doc(db, path)));
  }
  for (const c of ['drivers', 'phones', 'nics', 'vehicles', 'admins']) await assertFails(getDocs(collection(db, c)));
  await assertFails(apply(B, { db }));
});

test('நிர்வாகி: எல்லா விண்ணப்பங்களையும் பார்க்க, ஏற்க, நிராகரிக்க முடியும்', async () => {
  await assertSucceeds(apply(A)); await assertSucceeds(apply(B)); await makeAdmin();
  const db = adminDb();
  const all = await assertSucceeds(getDocs(collection(db, 'drivers')));
  if (all.size !== 2) throw new Error('2 விண்ணப்பங்கள் வர வேண்டும்');
  await assertSucceeds(getDoc(doc(db, 'drivers', A.uid)));
  await assertSucceeds(updateDoc(doc(db, 'drivers', A.uid), { status: 'approved' }));
  await assertSucceeds(updateDoc(doc(db, 'drivers', B.uid), { status: 'rejected' }));
});

test('நிர்வாகி: status தவிர வேறெதையும் மாற்ற முடியாது, நீக்கவும் முடியாது', async () => {
  await assertSucceeds(apply(A)); await makeAdmin();
  const d = doc(adminDb(), 'drivers', A.uid);
  await assertFails(updateDoc(d, { status: 'superstar' }));
  await assertFails(updateDoc(d, { status: 'approved', fullName: 'Changed' }));
  await assertFails(updateDoc(d, { note: 'x' }));
  await assertFails(deleteDoc(d));
});

test('admins: யாரும் தன்னை நிர்வாகியாக்க முடியாது', async () => {
  await assertFails(setDoc(doc(dbOf(A), 'admins', A.uid), { ok: true }));
  await assertFails(getDoc(doc(dbOf(A), 'admins', A.uid)));
  await makeAdmin();
  await assertFails(setDoc(doc(adminDb(), 'admins', 'friend'), { ok: true }));
  await assertFails(deleteDoc(doc(adminDb(), 'admins', 'boss')));
});

test('நிர்வாகி அல்லாத மின்னஞ்சல் பயனர்: விண்ணப்பங்களைப் பார்க்க முடியாது', async () => {
  await assertSucceeds(apply(A));
  await assertFails(getDoc(doc(adminDb(), 'drivers', A.uid)));
  await assertFails(updateDoc(doc(adminDb(), 'drivers', A.uid), { status: 'approved' }));
});

test('தெரியாத ஆவணங்கள்: உள்நுழைந்தவருக்கும் நிர்வாகிக்கும் மறுப்பு', async () => {
  await makeAdmin();
  for (const db of [dbOf(A), adminDb()]) {
    await assertFails(getDoc(doc(db, 'anything/x')));
    await assertFails(setDoc(doc(db, 'anything/x'), { a: 1 }));
    await assertFails(setDoc(doc(db, 'drivers/' + A.uid + '/sub/x'), { a: 1 }));
  }
});
