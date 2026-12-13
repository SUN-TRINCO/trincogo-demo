// Telegram அறிவிப்பு. இயக்க: npm run test:functions
// போலி token, போலி Telegram வழங்கி (127.0.0.1:8099) மட்டும்; உண்மையான Telegram-ஐத் தொடாது.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { writeFileSync, rmSync, readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, setLogLevel } from 'firebase/firestore';
import { sendTelegram, MESSAGE } from '../functions/telegram.js';

setLogLevel('silent');
const SECRETS = 'functions/.secret.local', TOKEN = '123456:FAKE-token-for-tests', API = 'http://127.0.0.1:8099';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let got = [], status = 200, server, env;

before(async () => {
  writeFileSync(SECRETS, `TELEGRAM_BOT_TOKEN=${TOKEN}\nTELEGRAM_CHAT_ID=987654\n`, { flag: 'wx' });      // wx: ஏற்கனவே கோப்பு இருந்தால் மேலெழுதாமல் நிறுத்து
  server = http.createServer((q, r) => {
    let b = ''; q.on('data', (x) => { b += x; }); q.on('end', () => {
      got.push({ url: q.url, method: q.method, body: JSON.parse(b) });
      if (status) r.writeHead(status).end('{}');                // 0: பதில் சொல்லாதே
    });
  });
  await new Promise((r) => server.listen(8099, '127.0.0.1', r));
  env = await initializeTestEnvironment({ projectId: 'demo-trincogo', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
  await env.clearFirestore();
});
beforeEach(() => { got = []; status = 200; });
after(async () => { rmSync(SECRETS, { force: true }); server?.closeAllConnections(); server?.close(); await env?.cleanup(); });

const admin = (f) => env.withSecurityRulesDisabled((c) => f(c.firestore()));
const driver = { fullName: 'ரகசியப் பெயர்', phone: '+94770000001', nic: '199012304567', plate: 'ABC1234', status: 'pending' };
const until = async (n) => { for (let i = 0; i < 300 && got.length < n; i++) await sleep(100); await sleep(1500); return got.length; };      // +1.5 வி: கூடுதல் செய்தி வருகிறதா என்று பார்க்க

test('புதிய விண்ணப்பம்: ஒரே செய்தி, சரியான வாசகம், தனிப்பட்ட விவரம் இல்லை', async () => {
  await admin((db) => setDoc(doc(db, 'drivers/u1'), driver));
  assert.equal(await until(1), 1);
  const [m] = got;
  assert.equal(m.method, 'POST'); assert.equal(m.url, `/bot${TOKEN}/sendMessage`);
  assert.deepEqual(m.body, { chat_id: '987654', text: 'TRINCOGO: புதிய ஓட்டுநர் விண்ணப்பம்\nhttps://sun-trinco.github.io/trincogo-demo/admin.html', link_preview_options: { is_disabled: true } });
  for (const x of [driver.fullName, driver.phone, driver.nic, driver.plate, 'u1"']) assert.ok(!JSON.stringify(m.body).includes(x));
});

test('ஏற்றல், நிராகரித்தல், நீக்கல், காத்திருப்புப் பதிவு, வேறு ஆவணங்கள்: செய்தி வராது', async () => {
  await admin(async (db) => {
    await updateDoc(doc(db, 'drivers/u1'), { status: 'approved', driverNo: 'TG0001' });
    await updateDoc(doc(db, 'drivers/u1'), { status: 'rejected' });
    await deleteDoc(doc(db, 'drivers/u1'));
    await setDoc(doc(db, 'waitlist/+94771234567'), { name: 'அ' });
    await setDoc(doc(db, 'rejections/u1'), { reasons: ['photo'] });
    await setDoc(doc(db, 'drivers/u2'), { ...driver, status: 'approved' });
  });
  await sleep(4000);
  assert.equal(got.length, 0);
});

test('நிராகரிக்கப்பட்டவர் மீண்டும் விண்ணப்பித்தால்: மீண்டும் ஒரு செய்தி', async () => {
  await admin((db) => setDoc(doc(db, 'drivers/u1'), driver));
  assert.equal(await until(1), 1);
});

test('தற்காலிகக் கோளாறு: பிழை எறியும் (Google மீண்டும் அழைக்கும்); token பிழையில் இல்லை', async () => {
  const clean = (e) => { assert.ok(!(String(e.stack) + String(e.cause)).includes('FAKE')); return /^Telegram: (status (429|500|502)|no answer)$/.test(e.message); };
  for (status of [429, 500, 502]) await assert.rejects(sendTelegram(API, TOKEN, '1'), clean);
  status = 0; await assert.rejects(sendTelegram(API, TOKEN, '1', 300), clean);               // பதில் இல்லை
  await assert.rejects(sendTelegram('http://127.0.0.1:1', TOKEN, '1'), clean);                // இணைப்பு இல்லை
  await assert.rejects(sendTelegram('http://bad host', TOKEN, '1'), clean);                   // தவறான முகவரி
});

test('தவறான token / chat ID: மீண்டும் முயலாது, நிலை எண் மட்டும் திரும்பும்', async () => {
  for (status of [400, 401, 403, 404]) assert.equal(await sendTelegram(API, TOKEN, '1'), 'rejected ' + status);
});

test('ஒட்டும்போது சேர்ந்த வெற்றிடம், வரி முறிவு நீக்கப்படும்', async () => {
  assert.equal(await sendTelegram(API, ` ${TOKEN}\r\n`, ' 55\n'), 'sent');
  assert.equal(got[0].url, `/bot${TOKEN}/sendMessage`); assert.equal(got[0].body.chat_id, '55'); assert.equal(got[0].body.text, MESSAGE);
});

test('Telegram கோளாறு இருந்தாலும் விண்ணப்பம் சேமிக்கப்படும்', async () => {
  status = 500;
  await admin((db) => setDoc(doc(db, 'drivers/u3'), driver));
  assert.ok(await until(1) >= 1);
  const { getDoc } = await import('firebase/firestore');
  await admin(async (db) => assert.equal((await getDoc(doc(db, 'drivers/u3'))).data().status, 'pending'));
});
