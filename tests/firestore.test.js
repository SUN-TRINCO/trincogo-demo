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
const ITEMS = ['selfie', 'nic_front', 'nic_back', 'licence_front', 'licence_back', 'cr', 'revenue_licence', 'insurance', 'vehicle_front'];
const days = (n) => Timestamp.fromMillis(Date.now() + n * 86400000);

const dbOf = (p) => env.authenticatedContext(p.uid, { phone_number: p.phone }).firestore();
const adminDb = () => env.authenticatedContext('boss', { email: 'admin@example.com' }).firestore();
const makeAdmin = () => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'admins/boss'), { ok: true }));

function application(p, over = {}) {
  return {
    phone: p.phone, fullName: 'Test Driver', nic: p.nic, nicKey: p.nicKey, plate: p.plate, plateDisplay: p.plate,
    licenceExpiry: days(100), revenueExpiry: days(200), insuranceExpiry: days(300),
    consentVersion: 3, docs: ITEMS, status: 'pending', createdAt: serverTimestamp(), ...over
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

test('விண்ணப்பம்: பழைய பக்கத்தைத் திறந்து வைத்திருந்தவரின் சம்மதம் 2-உம் ஏற்கப்படும்', async () => {
  await assertSucceeds(apply(A, { over: { consentVersion: 2 } }));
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
    'சம்மதம் 0': { consentVersion: 0 }, 'பழைய சம்மதம் 1': { consentVersion: 1 }, 'சம்மதம் எழுத்தாக': { consentVersion: '2' },
    'படங்கள் 8 (முகம் இல்லை)': { docs: ITEMS.slice(1) }, 'படங்கள் 8 (வாகனம் இல்லை)': { docs: ITEMS.slice(0, -1) }, 'படங்கள் வேறு பெயர்': { docs: [...ITEMS.slice(1), 'virus'] },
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
  for (const path of ['drivers/' + A.uid, 'phones/' + A.phone, 'nics/' + A.nicKey, 'vehicles/' + A.plate, 'admins/boss', 'counters/drivers', 'numbers/1001', 'rejections/' + A.uid, 'anything/x']) {
    await assertFails(getDoc(doc(db, path)));
    await assertFails(setDoc(doc(db, path), { uid: A.uid }));
    await assertFails(deleteDoc(doc(db, path)));
  }
  for (const c of ['drivers', 'phones', 'nics', 'vehicles', 'admins', 'numbers', 'rejections']) await assertFails(getDocs(collection(db, c)));
  await assertFails(apply(B, { db }));
});

// ===== நிர்வாகியின் முடிவுகள் (admin.html செய்வது போலவே) =====

const admin = async () => { await makeAdmin(); return adminDb(); };
const force = (path, data) => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), path), data, { merge: true }));
// skip: விட வேண்டிய ஆவணங்கள். n: கொடுக்கும் எண்
function approve(db, uid, n, { skip = [], driver = {}, number = {}, last = n, no = String(n) } = {}) {
  const b = writeBatch(db);
  if (!skip.includes('counter')) b.set(doc(db, 'counters/drivers'), { last });
  if (!skip.includes('number')) b.set(doc(db, 'numbers', no), { uid, by: 'boss', at: serverTimestamp(), ...number });
  if (!skip.includes('driver')) b.update(doc(db, 'drivers', uid), { status: 'approved', driverNo: no, decidedAt: serverTimestamp(), ...driver });
  return b.commit();
}
function reject(db, p, { skip = [], driver = {}, latest = {}, entry = {}, id = 'h1', reasons = ['photo', 'expired'] } = {}) {
  const b = writeBatch(db), decidedAt = serverTimestamp();
  if (!skip.includes('driver')) b.update(doc(db, 'drivers', p.uid), { status: 'rejected', reasons, decidedAt, ...driver });
  if (!skip.includes('latest')) b.set(doc(db, 'rejections', p.uid), { reasons, decidedAt, fullName: 'Test Driver', plateDisplay: p.plate, ...latest });
  if (!skip.includes('entry')) b.set(doc(db, 'rejections', p.uid, 'history', id), { fullName: 'Test Driver', phone: p.phone, nic: p.nic, plateDisplay: p.plate, reasons, note: 'ரகசியக் குறிப்பு', by: 'boss', decidedAt, ...entry });
  return b.commit();
}
function remove(db, p, { skip = [], rejections = false, history = [] } = {}) {
  const b = writeBatch(db);
  for (const x of ['drivers/' + p.uid, 'phones/' + p.phone, 'nics/' + p.nicKey, 'vehicles/' + p.plate]) if (!skip.includes(x.split('/')[0])) b.delete(doc(db, x));
  if (rejections) b.delete(doc(db, 'rejections', p.uid));
  history.forEach((h) => b.delete(doc(db, 'rejections', p.uid, 'history', h)));
  return b.commit();
}

test('நிர்வாகி: எல்லா விண்ணப்பங்களையும் பார்க்கலாம், ஏற்றால் 1001, 1002 என்று வரிசையாக', async () => {
  await assertSucceeds(apply(A)); await assertSucceeds(apply(B)); const db = await admin();
  const all = await assertSucceeds(getDocs(collection(db, 'drivers')));
  if (all.size !== 2) throw new Error('2 விண்ணப்பங்கள் வர வேண்டும்');
  await assertSucceeds(approve(db, A.uid, 1001));
  await assertSucceeds(approve(db, B.uid, 1002));
  const mine = (await assertSucceeds(getDoc(doc(dbOf(A), 'drivers', A.uid)))).data();      // ஓட்டுநருக்குத் தன் எண் தெரியும்
  if (mine.driverNo !== '1001' || mine.status !== 'approved') throw new Error('1001 வர வேண்டும்');
});

test('ஓட்டுநர் பக்கம் (ottunar.html): அங்கீகரிக்கப்பட்டவர் தன் விபரத்தை மட்டும் படிக்கலாம்; நிலையையும் எண்ணையும் தானே மாற்ற முடியாது', async () => {
  await assertSucceeds(apply(A)); await assertSucceeds(apply(B)); const db = await admin(), my = dbOf(A), me = doc(my, 'drivers', A.uid);
  for (const over of [{ status: 'approved' }, { driverNo: '1001' }, { status: 'approved', driverNo: '1001', decidedAt: serverTimestamp() }]) await assertFails(updateDoc(me, over));
  await assertSucceeds(approve(db, A.uid, 1001));
  await assertSucceeds(getDoc(me)); await assertSucceeds(getDoc(doc(my, 'rejections', A.uid)));
  for (const path of ['drivers/' + B.uid, 'rejections/' + B.uid, 'numbers/1001', 'counters/drivers']) await assertFails(getDoc(doc(my, path)));
  for (const over of [{ status: 'pending' }, { driverNo: '1002' }, { fullName: 'New Name' }, { plateDisplay: 'XYZ-9999' }]) await assertFails(updateDoc(me, over));
  await assertFails(deleteDoc(me)); await assertFails(getDocs(collection(my, 'drivers')));
});

test('ஓட்டுநர் எண்: ஒரே எண் இருவருக்கு, தாண்டிய எண், பழைய எண், தவறான வடிவம் எல்லாம் மறுப்பு', async () => {
  await assertSucceeds(apply(A)); await assertSucceeds(apply(B)); const db = await admin();
  for (const n of [0, 1, 2, 999, 1000, 1002, 10000]) await assert(assertFails(approve(db, A.uid, n)), 'முதல் எண் ' + n);
  for (const no of ['1', '0001', '01001', 'TG1001', 'TG0001', '1001 ', 'VIP']) await assert(assertFails(approve(db, A.uid, 1001, { no })), no);
  await assertFails(approve(db, A.uid, 1001, { driver: { driverNo: '1002' } }));
  await assertSucceeds(approve(db, A.uid, 1001));
  await assertFails(approve(db, B.uid, 1001)); await assertFails(approve(db, B.uid, 1003));
  await assertFails(approve(db, B.uid, 1001, { skip: ['counter', 'number'] }));               // A-இன் எண்ணை B-க்கு மட்டும் எழுதுதல்
  await assertFails(approve(db, A.uid, 1002));                                                // ஏற்கனவே ஏற்றவருக்கு இரண்டாவது எண்
  await assertSucceeds(approve(db, B.uid, 1002));
});

test('ஓட்டுநர் எண்: ஒரே தொகுப்பில் இருவருக்கும் ஒரே எண் கொடுக்க முடியாது', async () => {
  await assertSucceeds(apply(A)); await assertSucceeds(apply(B)); const db = await admin(), b = writeBatch(db);
  b.set(doc(db, 'counters/drivers'), { last: 1001 });
  b.set(doc(db, 'numbers/1001'), { uid: A.uid, by: 'boss', at: serverTimestamp() });
  for (const u of [A.uid, B.uid]) b.update(doc(db, 'drivers', u), { status: 'approved', driverNo: '1001', decidedAt: serverTimestamp() });
  await assertFails(b.commit());
});

test('ஓட்டுநர் எண்: எண்ணி, numbers, விண்ணப்பம் மூன்றும் சேர்ந்தே; ஒன்று விடுபட்டாலும் மறுப்பு', async () => {
  await assertSucceeds(apply(A)); const db = await admin();
  for (const skip of [['counter'], ['number'], ['driver'], ['counter', 'number'], ['number', 'driver'], ['counter', 'driver']]) await assert(assertFails(approve(db, A.uid, 1001, { skip })), skip.join());
  await assertFails(approve(db, A.uid, 1001, { number: { uid: B.uid } }));
  await assertFails(approve(db, A.uid, 1001, { number: { by: 'someone' } }));
  await assertFails(approve(db, A.uid, 1001, { number: { at: days(-1) } }));
  await assertFails(approve(db, A.uid, 1001, { driver: { decidedAt: days(-1) } }));
  await assertFails(approve(db, A.uid, 1001, { driver: { fullName: 'Changed' } }));
});

test('ஓட்டுநர் எண்: நீக்கப்பட்ட ஓட்டுநரின் எண் மீண்டும் வராது; எண்ணியைக் குறைக்க, எண்களை நீக்க முடியாது', async () => {
  await assertSucceeds(apply(A)); await assertSucceeds(apply(B)); const db = await admin();
  await assertSucceeds(approve(db, A.uid, 1001));
  await assertSucceeds(remove(db, A));
  await assertFails(deleteDoc(doc(db, 'numbers/1001'))); await assertFails(updateDoc(doc(db, 'numbers/1001'), { uid: B.uid }));
  await assertFails(deleteDoc(doc(db, 'counters/drivers')));
  for (const last of [0, 1, 2, 1000, 1001, 1002, -5, 1100, '1002']) await assert(assertFails(setDoc(doc(db, 'counters/drivers'), { last })), 'last ' + last);
  await assertFails(approve(db, B.uid, 1001));
  await assertSucceeds(approve(db, B.uid, 1002));
  await assertSucceeds(apply(A)); await assertSucceeds(approve(db, A.uid, 1003));              // நீக்கப்பட்டவர் மீண்டும் வந்தால் புதிய எண்
});

test('ஓட்டுநர் எண்: 9999-க்குப் பிறகும் தொடரும்: 10000, 10001 ... 100000, 1000000', async () => {
  const db = await admin();
  for (const last of [1009, 1099, 1999, 9998, 99999, 999999]) {
    await force('counters/drivers', { last });
    for (const n of [last + 1, last + 2]) {                                               // 9999, 10000 ... 100000, 100001 ...
      await assertSucceeds(apply(A));
      await assert(assertFails(approve(db, A.uid, n, { no: '0' + n })), '0' + n);
      await assert(assertSucceeds(approve(db, A.uid, n)), String(n)); await assertSucceeds(remove(db, A));
    }
  }
  await force('counters/drivers', { last: 9999 });
  await assertSucceeds(apply(A));
  for (const n of [1000, 1001, 9999, 10001]) await assert(assertFails(approve(db, A.uid, n)), 'அடுத்தது 10000 மட்டும்: ' + n);
});

test('ஓட்டுநர் எண்: பழைய சோதனை எண்ணி (1, 2, 3 ...) இருந்தாலும் முதல் எண் 1001', async () => {
  await assertSucceeds(apply(A)); await assertSucceeds(apply(B)); const db = await admin();
  await force('counters/drivers', { last: 3 });
  for (const n of [4, 1000, 1002]) await assert(assertFails(approve(db, A.uid, n)), String(n));
  await assertSucceeds(approve(db, A.uid, 1001)); await assertSucceeds(approve(db, B.uid, 1002));
});

test('ஓட்டுநர் எண்: நிர்வாகி தவிர யாராலும் கொடுக்கவோ பார்க்கவோ முடியாது', async () => {
  await assertSucceeds(apply(A)); await force('counters/drivers', { last: 1004 }); await force('numbers/1004', { uid: 'x' });
  for (const db of [dbOf(A), dbOf(B), adminDb() /* admins-இல் இல்லாத மின்னஞ்சல் */, env.unauthenticatedContext().firestore()]) {
    await assertFails(approve(db, A.uid, 1005));
    await assertFails(updateDoc(doc(db, 'drivers', A.uid), { driverNo: '1005' }));
    await assertFails(setDoc(doc(db, 'counters/drivers'), { last: 1005 })); await assertFails(getDoc(doc(db, 'counters/drivers')));
    await assertFails(setDoc(doc(db, 'numbers/1005'), { uid: A.uid })); await assertFails(getDoc(doc(db, 'numbers/1004'))); await assertFails(getDocs(collection(db, 'numbers')));
  }
  await assertFails(apply(B, { over: { driverNo: '1005' } }));                            // விண்ணப்பத்திலேயே எண் போட்டு அனுப்புதல்
});

test('நிர்வாகி: 9 படங்கள் இல்லாத பழைய விண்ணப்பத்தை ஏற்க முடியாது, நீக்கலாம்', async () => {
  await assertSucceeds(apply(A)); await force('drivers/' + A.uid, { docs: ITEMS.slice(0, 8), consentVersion: 1 }); const db = await admin();
  await assertFails(approve(db, A.uid, 1001));
  await assertSucceeds(remove(db, A));
});

test('நிர்வாகி: விண்ணப்பத்தின் விவரங்களை மாற்ற முடியாது; photosDeleted குறிப்பு ஏற்ற பிறகு மட்டும்', async () => {
  await assertSucceeds(apply(A)); const db = await admin(), d = doc(db, 'drivers', A.uid);
  for (const x of [{ status: 'superstar' }, { status: 'approved' }, { status: 'rejected' }, { note: 'x' }, { fullName: 'Changed' }, { photosDeleted: true }]) await assert(assertFails(updateDoc(d, x)), JSON.stringify(x));
  await assertSucceeds(approve(db, A.uid, 1001));
  await assertFails(updateDoc(d, { photosDeleted: false })); await assertFails(updateDoc(d, { photosDeleted: true, nic: 'x' })); await assertFails(updateDoc(d, { driverNo: '1009' }));
  await assertFails(updateDoc(d, { status: 'pending' })); await assertFails(reject(db, A));  // ஏற்றதை மாற்ற முடியாது
  await assertFails(updateDoc(doc(dbOf(A), 'drivers', A.uid), { photosDeleted: true }));
  await assertSucceeds(updateDoc(d, { photosDeleted: true }));
});

test('நிராகரிப்பு: காரணம் கட்டாயம், பட்டியலில் உள்ளவை மட்டும், வரலாற்றுடன் சேர்ந்தே', async () => {
  await assertSucceeds(apply(A)); const db = await admin();
  for (const reasons of [[], ['bad'], ['photo', 'bad'], 'photo', null, Array(7).fill('photo')]) await assert(assertFails(reject(db, A, { reasons })), JSON.stringify(reasons));
  for (const skip of [['driver'], ['latest'], ['driver', 'latest'], ['driver', 'entry']]) await assert(assertFails(reject(db, A, { skip })), skip.join());
  await assertFails(reject(db, A, { latest: { reasons: ['other'] } })); await assertFails(reject(db, A, { latest: { note: 'x' } }));
  for (const entry of [{ note: 'x'.repeat(301) }, { by: 'other' }, { nic: 'x' }, { phone: 'x' }, { extra: 1 }, { fullName: 'x' }]) await assert(assertFails(reject(db, A, { entry })), JSON.stringify(entry).slice(0, 40));
  await assertSucceeds(reject(db, A));
  await assertFails(reject(db, A, { id: 'h2' }));                                           // இரண்டாவது முறை
  await assertFails(approve(db, A.uid, 1001));
});

test('நிராகரிப்பு: காரணத்தை அந்த ஓட்டுநர் மட்டும் படிக்கலாம்; குறிப்பும் வரலாறும் நிர்வாகிக்கு மட்டும்', async () => {
  await assertSucceeds(apply(A)); const db = await admin(); await assertSucceeds(reject(db, A));
  const s = (await assertSucceeds(getDoc(doc(dbOf(A), 'rejections', A.uid)))).data();
  if (s.reasons.join() !== 'photo,expired' || 'note' in s) throw new Error('காரணம் மட்டும் வர வேண்டும்');
  if ('note' in (await getDoc(doc(dbOf(A), 'drivers', A.uid))).data()) throw new Error('குறிப்பு ஓட்டுநருக்குத் தெரியக் கூடாது');
  await assertSucceeds(getDoc(doc(dbOf(B), 'rejections', B.uid)));                           // இன்னும் இல்லாதது: அனுமதி, காலி
  for (const x of [dbOf(A), dbOf(B), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDocs(collection(x, 'rejections'))); await assertFails(getDocs(collection(x, 'rejections', A.uid, 'history'))); await assertFails(getDoc(doc(x, 'rejections', A.uid, 'history', 'h1')));
    await assertFails(setDoc(doc(x, 'rejections', A.uid), { reasons: ['other'] })); await assertFails(deleteDoc(doc(x, 'rejections', A.uid))); await assertFails(deleteDoc(doc(x, 'rejections', A.uid, 'history', 'h1')));
  }
  await assertFails(getDoc(doc(dbOf(B), 'rejections', A.uid)));
  if ((await assertSucceeds(getDocs(collection(db, 'rejections', A.uid, 'history')))).size !== 1) throw new Error('வரலாறு 1');
  await assertFails(updateDoc(doc(db, 'rejections', A.uid, 'history', 'h1'), { note: 'மாற்றம்' }));
  await assertFails(deleteDoc(doc(db, 'rejections', A.uid, 'history', 'h1')));
});

test('நிராகரித்து விடுவித்த பிறகு: அதே ஓட்டுநர் அதே எண்களுடன் மீண்டும் விண்ணப்பிக்கலாம்; வரலாறு சேர்கிறது', async () => {
  await assertSucceeds(apply(A)); const db = await admin();
  await assertSucceeds(reject(db, A)); await assertFails(apply(A));                          // விடுவிக்கும் முன் முடியாது
  await assertSucceeds(remove(db, A)); await assertSucceeds(apply(A));
  await assertSucceeds(reject(db, A, { id: 'h2', reasons: ['plate'] })); await assertSucceeds(remove(db, A));
  if ((await getDocs(collection(db, 'rejections', A.uid, 'history'))).size !== 2) throw new Error('வரலாறு 2');
  await assertSucceeds(apply({ ...B, plate: A.plate }));                                     // விடுவித்த வாகனத்தை வேறொருவரும் பதியலாம்
});

test('விடுவித்தல்: பூட்டை மட்டும், விண்ணப்பத்தை மட்டும், மற்றவர் பூட்டை நீக்க முடியாது', async () => {
  await assertSucceeds(apply(A)); await assertSucceeds(apply(B)); const db = await admin();
  for (const skip of [['drivers'], ['phones'], ['nics'], ['vehicles'], ['phones', 'nics', 'vehicles']]) await assert(assertFails(remove(db, A, { skip })), skip.join());
  await assertFails(remove(db, { ...A, plate: B.plate }));
  for (const x of [dbOf(A), dbOf(B), env.unauthenticatedContext().firestore()]) await assertFails(remove(x, A));
  await assertSucceeds(remove(db, A));
  await assertSucceeds(getDoc(doc(db, 'drivers', B.uid)));
});

test('முழு நீக்கம்: விண்ணப்பம், பூட்டுகள், நிராகரிப்பு வரலாறு எல்லாம் ஒரே தொகுப்பில்', async () => {
  await assertSucceeds(apply(A)); const db = await admin();
  await assertSucceeds(reject(db, A)); await assertFails(remove(db, A, { skip: ['drivers', 'phones', 'nics', 'vehicles'], rejections: true, history: ['h1'] }));
  await assertSucceeds(remove(db, A, { rejections: true, history: ['h1'] }));
  if ((await getDocs(collection(db, 'rejections'))).size) throw new Error('rejections காலியாக வேண்டும்');
});

test('மின்னஞ்சல் கணக்கு (OTP இல்லை): NIC, வாகனப் பூட்டுகளைக் கேட்கவோ தன் விண்ணப்பம் போடவோ முடியாது', async () => {
  await assertSucceeds(apply(A)); const db = env.authenticatedContext('mailer', { email: 'x@example.com' }).firestore();
  for (const path of ['nics/' + A.nicKey, 'vehicles/' + A.plate, 'drivers/mailer', 'rejections/mailer']) await assertFails(getDoc(doc(db, path)));
  await assertFails(apply({ ...B, uid: 'mailer' }, { db }));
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

// ---------- பயணிகள் காத்திருப்புப் பட்டியல் ----------
const P1 = '+94771234567';
const guestDb = () => env.unauthenticatedContext().firestore();
const waiting = (over = {}) => ({ name: 'குமார்', consentVersion: 3, createdAt: serverTimestamp(), ...over });
const join = (over, phone = P1, db = guestDb()) => setDoc(doc(db, 'waitlist', phone), waiting(over));

test('காத்திருப்பு: உள்நுழையாமலே சேரலாம், ஓட்டுநர் எண்ணுடனும் இல்லாமலும்', async () => {
  await assertSucceeds(join());
  await assertSucceeds(join({ driverNo: '1001', name: 'සුනිල් පෙරේරා' }, '+94701234567'));
  await assertSucceeds(join({ driverNo: '10000', name: "M.K. O'Neil S/O Siva-Raj" }, '+94781234567'));
  await assertSucceeds(join({ name: 'அ'.repeat(60) }, '+94751234567'));
  for (const [i, driverNo] of ['9999', '10001', '99999', '100000', '1234567'].entries()) await assert(assertSucceeds(join({ driverNo }, '+9477000001' + i)), driverNo);
  await assertSucceeds(join({ consentVersion: 2 }, '+94721234567'));      // பழைய பக்கத்தைத் திறந்து வைத்திருந்தவர்
  await assertSucceeds(join({}, '+94761234567', dbOf(A)));      // அதே கைபேசியில் ஓட்டுநராக உள்நுழைந்திருந்தாலும்
});

test('காத்திருப்பு: ஒரே எண் இரண்டாவது முறை மறுப்பு; முதல் பதிவும் முதல் ஓட்டுநர் எண்ணும் மாறாது', async () => {
  await makeAdmin();
  await assertSucceeds(join({ driverNo: '1001' }));
  await assertFails(join({ driverNo: '1002', name: 'வேறொருவர்' }));
  await assertFails(join());
  await assertFails(updateDoc(doc(guestDb(), 'waitlist', P1), { driverNo: '1002' }));
  const d = (await getDoc(doc(adminDb(), 'waitlist', P1))).data();
  if (d.driverNo !== '1001' || d.name !== 'குமார்') throw new Error('changed');
  if ((await getDocs(collection(adminDb(), 'waitlist'))).size !== 1) throw new Error('count');
});

test('காத்திருப்பு: தவறான தொலைபேசி வடிவங்கள் மறுப்பு', async () => {
  for (const p of ['0771234567', '94771234567', '+9477123456', '+947712345678', '+94731234567', '+94112345678', '+919876543210', 'x', '+94771234567 '])
    await assertFails(join({}, p));
});

test('காத்திருப்பு: தவறான பெயர்கள் மறுப்பு', async () => {
  for (const name of ['', 'அ', ' குமார்', 'குமார் ', 'a'.repeat(61), 'Kumar 0771234567', 'http://x', 'a@b', '<b>x</b>', '=SUM', 'a\nb', 5, null, ['ab'], { a: 1 }])
    await assertFails(join({ name }));
});

test('காத்திருப்பு: தவறான ஓட்டுநர் எண், சம்மதம், நேரம், கூடுதல் / குறைந்த புலங்கள் மறுப்பு', async () => {
  for (const driverNo of ['', '0', '1', '999', '1000', '0001', '01001', 'TG1001', 'TG0001', '1001 ', '10 01', '1001.5', '-1001', '+1001', '1e5', '0771234567', '1'.repeat(16), '1'.repeat(500), 1001, null]) await assertFails(join({ driverNo }));
  for (const consentVersion of [0, 1.5, '1', null, true, 1001]) await assertFails(join({ consentVersion }));
  await assertFails(join({ createdAt: days(-1) }));
  await assertFails(join({ phone: P1 }));
  await assertFails(join({ extra: 'x'.repeat(1000) }));
  for (const k of ['name', 'consentVersion', 'createdAt']) { const d = waiting(); delete d[k]; await assertFails(setDoc(doc(guestDb(), 'waitlist', P1), d)); }
  await assertFails(setDoc(doc(guestDb(), 'waitlist', P1, 'sub', 'x'), waiting()));
});

test('காத்திருப்பு: படிக்க, மாற்ற, நீக்க நிர்வாகி மட்டும்', async () => {
  await assertSucceeds(join({ driverNo: '1001' }));
  for (const db of [guestDb(), dbOf(A), adminDb()]) {            // adminDb: இன்னும் admins-இல் இல்லை
    await assertFails(getDoc(doc(db, 'waitlist', P1)));
    await assertFails(getDoc(doc(db, 'waitlist', '+94770000009')));   // இல்லாத எண்ணுக்கும் பதில் இல்லை
    await assertFails(getDocs(collection(db, 'waitlist')));
    await assertFails(updateDoc(doc(db, 'waitlist', P1), { name: 'மாற்றம்' }));
    await assertFails(deleteDoc(doc(db, 'waitlist', P1)));
  }
  await makeAdmin();
  const mine = doc(adminDb(), 'waitlist', P1);
  await assertSucceeds(getDocs(collection(adminDb(), 'waitlist')));
  await assertSucceeds(updateDoc(mine, { name: 'திருத்தம்', driverNo: '1002' }));
  await assertFails(updateDoc(mine, { name: '' }));
  await assertFails(updateDoc(mine, { consentVersion: 4 }));
  await assertFails(updateDoc(mine, { createdAt: serverTimestamp() }));
  await assertFails(updateDoc(mine, { note: 'x' }));
  await assertSucceeds(deleteDoc(mine));
  await assertSucceeds(join());                                  // நீக்கிய பிறகு மீண்டும் சேரலாம்
});

test('பழைய open/waitlist கதவு இல்லை: யாரும் படிக்கவோ எழுதவோ முடியாது', async () => {
  await makeAdmin();
  for (const db of [guestDb(), dbOf(A), adminDb()]) for (const id of ['waitlist', 'waitlist-2', 'other']) {
    await assertFails(getDoc(doc(db, 'open', id))); await assertFails(setDoc(doc(db, 'open', id), { a: 1 }));
  }
  await assertFails(getDocs(collection(guestDb(), 'open')));
});

test('காத்திருப்பு: waitlist.html ஏற்கும் பெயர்களையும் ஓட்டுநர் எண்களையும் விதிகளும் ஏற்கின்றன', async () => {
  const page = readFileSync('waitlist.html', 'utf8'), fn = (n) => page.match(new RegExp('function ' + n + '\\(s\\) \\{[\\s\\S]*?\\n\\}'))[0];
  const { name, no } = new Function('DRIVER_ID_START', fn('normName') + fn('normDriverNo') + 'return { name: normName, no: normDriverNo };')(1001);
  let i = 0; const put = (o, label) => assert(assertSucceeds(join(o, '+9477100' + String(i++).padStart(4, '0'))), label);
  for (const s of ['அஆ', '  குமார்   ராஜ் ', 'கு\nமார்', "M.K. O'Neil S/O Siva-Raj", 'සුනිල් පෙරේරා', 'ක්‍රිෂ්ණ', 'José Ñandú', 'A/B (C) & D, E', 'அ'.repeat(60), '😀😀', '😀'.repeat(30), 'a\u2028b', 'a\u00a0b', '"x"', '%24 x'.replace(/[0-9]/g, '')]) {
    const n = name(s); if (n === null) throw new Error('பக்கம் மறுத்தது: ' + s);
    await put({ name: n }, JSON.stringify(n));
  }
  for (const s of ['1001', '1 002', '9999', '10000', '10-001', '9'.repeat(15)]) { const n = no(s); if (!n) throw new Error('பக்கம் மறுத்தது: ' + s); await put({ driverNo: n }, n); }
  for (const s of ['அ'.repeat(61), '😀'.repeat(31), 'அ', 'A1', 'a@b']) if (name(s) !== null) throw new Error('பக்கம் மறுக்க வேண்டும்: ' + s);
  for (const s of ['1000', '0771234567', 'TG1001', '1'.repeat(16)]) if (no(s) !== null) throw new Error('பக்கம் மறுக்க வேண்டும்: ' + s);
});
