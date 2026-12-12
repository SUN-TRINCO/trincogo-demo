import { test, before, beforeEach, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getBytes, getMetadata, updateMetadata, listAll, deleteObject } from 'firebase/storage';
import { doc, setDoc, setLogLevel } from 'firebase/firestore';

setLogLevel('silent');

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-trincogo',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },        // Storage விதிகள் drivers, admins இரண்டையும் பார்க்கின்றன
    storage: { rules: readFileSync('storage.rules', 'utf8') }
  });
});
beforeEach(async () => { await env.clearFirestore(); await wipe(); });
after(() => env?.cleanup());
// clearStorage() மேல்மட்டக் கோப்புகளை மட்டுமே அழிக்கிறது; நமக்கு உட்கோப்புறைகளும் காலியாக வேண்டும்
const wipe = () => env.withSecurityRulesDisabled(async (c) => {
  const clear = async (r) => { const l = await listAll(r); await Promise.all([...l.items.map(deleteObject), ...l.prefixes.map(clear)]); };
  await clear(ref(c.storage()));
});

const ITEMS = ['selfie', 'nic_front', 'nic_back', 'licence_front', 'licence_back', 'cr', 'revenue_licence', 'insurance', 'vehicle_front'];
const MB = 1024 * 1024;
const me = () => env.authenticatedContext('driverA', { phone_number: '+94770000001' }).storage();
const other = () => env.authenticatedContext('driverB', { phone_number: '+94770000002' }).storage();
const boss = () => env.authenticatedContext('boss', { email: 'admin@example.com' }).storage();
const nobody = () => env.unauthenticatedContext().storage();
const put = (st, path, { size = 1000, type = 'image/jpeg' } = {}) => uploadBytes(ref(st, path), new Uint8Array(size), { contentType: type });
const SELFIE = 'driver_docs/driverA/selfie.jpg';
// விதிகளைத் தாண்டி Firestore-இல் ஓர் ஆவணம் வை (நிர்வாகியை உருவாக்க, "அனுப்பியாயிற்று" என்று காட்ட)
const putDoc = (path) => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), path), { ok: true }));
async function each(name, p) { try { await p; } catch (e) { throw new Error(name + ': ' + e.message); } }

test('ஓட்டுநர்: 9 படங்களும் அனுமதி; அனுப்பும் முன் மாற்றலாம், நீக்கலாம்', async () => {
  for (const k of ITEMS) await each(k, assertSucceeds(put(me(), `driver_docs/driverA/${k}.jpg`)));
  await assertSucceeds(put(me(), SELFIE, { size: 2000 }));
  await assertSucceeds(deleteObject(ref(me(), SELFIE)));
});

test('வகை: JPEG, PNG மட்டும்', async () => {
  await assertSucceeds(put(me(), SELFIE, { type: 'image/png' }));
  for (const type of ['image/gif', 'image/svg+xml', 'application/pdf', 'text/html', 'video/mp4', 'image/jpeg2']) await each(type, assertFails(put(me(), SELFIE, { type })));
  await assertFails(updateMetadata(ref(me(), SELFIE), { contentType: 'text/html' }));      // பிறகு வகையை மாற்றவும் முடியாது
});

test('அளவு: 2 MB-க்குக் குறைவு மட்டும், காலிக் கோப்பு இல்லை', async () => {
  await assertSucceeds(put(me(), SELFIE, { size: 2 * MB - 1 }));
  await assertFails(put(me(), SELFIE, { size: 2 * MB }));
  await assertFails(put(me(), SELFIE, { size: 3 * MB }));
  await assertFails(put(me(), SELFIE, { size: 0 }));
});

test('பெயர்: 9 பெயர்கள் தவிர வேறெதுவும் மறுப்பு', async () => {
  for (const n of ['virus.jpg', 'selfie', 'selfie.png', 'SELFIE.jpg', 'selfie.jpg.exe', 'vehicle_front', 'vehicle_back.jpg', 'sub/selfie.jpg']) await each(n, assertFails(put(me(), 'driver_docs/driverA/' + n)));
});

test('மற்றவர் இடம்: எழுத, மாற்ற, நீக்க முடியாது', async () => {
  await assertFails(put(other(), SELFIE));
  await assertSucceeds(put(me(), SELFIE));
  await assertFails(put(other(), SELFIE));
  await assertFails(deleteObject(ref(other(), SELFIE)));
});

test('விண்ணப்பம் அனுப்பிய பின்: புதிதாக அனுப்ப, மாற்ற, நீக்க முடியாது', async () => {
  await assertSucceeds(put(me(), SELFIE));
  await putDoc('drivers/driverA');
  await assertFails(put(me(), SELFIE));
  await assertFails(put(me(), 'driver_docs/driverA/cr.jpg'));
  await assertFails(updateMetadata(ref(me(), SELFIE), { customMetadata: { a: 'b' } }));
  await assertFails(deleteObject(ref(me(), SELFIE)));
  await assertSucceeds(put(other(), 'driver_docs/driverB/selfie.jpg'));                    // மற்ற ஓட்டுநரைப் பாதிக்காது
});

test('பார்த்தல்: நிர்வாகி மட்டும்; உரிமையாளர், மற்ற ஓட்டுநர், உள்நுழையாதவர் மறுப்பு', async () => {
  await assertSucceeds(put(me(), SELFIE));
  for (const [n, st] of [['உரிமையாளர்', me()], ['மற்றவர்', other()], ['உள்நுழையாதவர்', nobody()], ['admins-இல் இல்லாதவர்', boss()]]) {
    await each(n, assertFails(getBytes(ref(st, SELFIE))));
    await each(n, assertFails(getMetadata(ref(st, SELFIE))));
    await each(n, assertFails(listAll(ref(st, 'driver_docs/driverA'))));
  }
  await putDoc('admins/boss');
  const b = await assertSucceeds(getBytes(ref(boss(), SELFIE)));
  if (b.byteLength !== 1000) throw new Error('படம் முழுமையாக வர வேண்டும்');
  const l = await assertSucceeds(listAll(ref(boss(), 'driver_docs/driverA')));
  if (l.items.length !== 1) throw new Error('1 படம் வர வேண்டும்; வந்தவை: ' + l.items.map((x) => x.fullPath).join());
});

test('நிர்வாகி: படங்களை நீக்கலாம், ஆனால் சேர்க்கவோ மாற்றவோ முடியாது; admins-இல் இல்லாதவருக்கு எதுவும் இல்லை', async () => {
  await assertSucceeds(put(me(), SELFIE)); await putDoc('drivers/driverA');
  await assertFails(deleteObject(ref(boss(), SELFIE)));
  await putDoc('admins/boss');
  await assertFails(put(boss(), SELFIE)); await assertFails(put(boss(), 'driver_docs/driverA/cr.jpg')); await assertFails(put(boss(), 'driver_docs/boss/selfie.jpg'));
  await assertSucceeds(deleteObject(ref(boss(), SELFIE)));
});

test('கோப்புறைகளின் பட்டியல்: நிர்வாகி மட்டும்', async () => {
  await assertSucceeds(put(me(), SELFIE)); await assertSucceeds(put(other(), 'driver_docs/driverB/cr.jpg'));
  for (const [n, st] of [['ஓட்டுநர்', me()], ['உள்நுழையாதவர்', nobody()], ['admins-இல் இல்லாதவர்', boss()]]) await each(n, assertFails(listAll(ref(st, 'driver_docs'))));
  await putDoc('admins/boss');
  const l = await assertSucceeds(listAll(ref(boss(), 'driver_docs')));
  if (l.prefixes.map((p) => p.name).sort().join() !== 'driverA,driverB') throw new Error('2 கோப்புறைகள் வர வேண்டும்');
  await assertFails(listAll(ref(boss(), '')));
});

test('மின்னஞ்சல் கணக்கு (OTP இல்லை): தன் இடத்திலும் படம் அனுப்ப முடியாது', async () => {
  await assertFails(put(boss(), 'driver_docs/boss/selfie.jpg'));
});

test('உள்நுழையாதவர்: எழுத, நீக்க முடியாது', async () => {
  await assertFails(put(nobody(), SELFIE));
  await assertSucceeds(put(me(), SELFIE));
  await assertFails(deleteObject(ref(nobody(), SELFIE)));
});

test('தெரியாத இடம்: எல்லோருக்கும், நிர்வாகிக்கும் மறுப்பு', async () => {
  await putDoc('admins/boss');
  for (const st of [nobody(), me(), boss()]) for (const p of ['other/x.jpg', 'selfie.jpg', 'driver_docs/selfie.jpg']) {
    await assertFails(put(st, p));
    await assertFails(getBytes(ref(st, p)));
  }
});
