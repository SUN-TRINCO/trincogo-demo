// trincogo-config.js-இல் உள்ள பெயர், முதல் எண், நகரம் மற்ற கோப்புகளுடன் பொருந்துகிறதா?
// (HTML தலைப்பு, firestore.rules, functions/ ஆகியவை config-ஐப் படிக்க முடியாது; அங்கே கையால் மாற்ற வேண்டும்.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { MESSAGE } from '../functions/telegram.js';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const PAGES = ['index.html', 'payani.html', 'ottunar.html', 'register.html', 'waitlist.html', 'admin.html'];
const config = () => { const c = vm.createContext({}); vm.runInContext(read('trincogo-config.js'), c); return c; };
const { BRAND_NAME, DRIVER_ID_START, START_CITY } = config();
// பக்கத்தின் STRINGS: பக்கத்தில் உள்ளதுபோலவே config-இன் fillNames-ஆல் நிரப்பியது
function strings(page, c = config()) {
  const s = read(page), a = s.indexOf('STRINGS = {'), m = /\n *\};/.exec(s.slice(a));
  vm.runInContext('var ' + s.slice(a, a + m.index + m[0].length) + '\nfillNames(STRINGS);', c);
  return c.STRINGS;
}

test('config: மதிப்புகள் சரியான வடிவத்தில்', () => {
  assert.match(BRAND_NAME, /^\S.*\S$/);
  assert.ok(Number.isInteger(DRIVER_ID_START) && DRIVER_ID_START >= 1001);
  for (const l of ['ta', 'si', 'en']) assert.ok(START_CITY.name[l], l);
  const b = START_CITY.box;
  for (const [lat, lon] of [START_CITY.center, START_CITY.demoDriver]) assert.ok(lat > b.south && lat < b.north && lon > b.west && lon < b.east);
  assert.ok(START_CITY.match.length && START_CITY.match.every((w) => w && w === w.toLowerCase()));
  for (const n of Object.values(START_CITY.name)) assert.ok(START_CITY.match.some((w) => n.toLowerCase().includes(w)), n);
});

test('6 பக்கங்களின் <title>, <h1>: BRAND_NAME; config இணைப்பு எல்லாவற்றிலும் ஒரே பதிப்பு', () => {
  const links = new Set();
  for (const p of PAGES) {
    const s = read(p);
    assert.equal(s.match(/<title>(.*?)<\/title>/)[1], BRAND_NAME, p);
    assert.equal(s.match(/<h1>(.*?)<\/h1>/)[1], BRAND_NAME, p);
    links.add(s.match(/<script src="(trincogo-config\.js[^"]*)"/)[1]);
  }
  assert.equal(links.size, 1, [...links].join());
});

test('firestore.rules, Telegram செய்தி: அதே முதல் எண், அதே பெயர்', () => {
  assert.equal(Number(read('firestore.rules').match(/function firstNumber\(\) \{\s*return (\d+);/)[1]), DRIVER_ID_START);
  assert.ok(MESSAGE.startsWith(BRAND_NAME + ':'));
});

test('வாசகங்கள்: {brand}, {city}, {firstNo} எதுவும் மீதமில்லை; மூன்று மொழிகளிலும் அதே சொற்கள்; பழைய பெயர் இல்லை', () => {
  for (const p of PAGES) {
    const S = strings(p), keys = Object.keys(S.ta).sort().join();
    for (const l of ['ta', 'si', 'en']) {
      assert.equal(Object.keys(S[l]).sort().join(), keys, p + ' ' + l);
      const all = JSON.stringify(S[l]);
      assert.doesNotMatch(all, /\{(brand|city|firstNo)\}|undefined|TRINCOGO|\bTG\b|TG\d/i, p + ' ' + l);
    }
  }
});

test('config-இல் பெயரையும் நகரத்தையும் மாற்றினால் வாசகங்கள் மாறும்', () => {
  const c = config();
  c.BRAND_NAME = 'NEWNAME'; c.DRIVER_ID_START = 5001; c.START_CITY.name = { ta: 'மட்டக்களப்பு', si: 'මඩකලපුව', en: 'Batticaloa' };
  for (const p of PAGES) {
    const all = JSON.stringify(strings(p, c));
    for (const w of [BRAND_NAME, String(DRIVER_ID_START), ...Object.values(START_CITY.name)]) assert.ok(!all.includes(w), p + ': ' + w);
    if (p === 'waitlist.html') for (const w of ['NEWNAME', '5001']) assert.ok(all.includes(w), w);
    if (p === 'index.html') for (const w of ['மட்டக்களப்பு', 'මඩකලපුව', 'Batticaloa']) assert.ok(all.includes(w), w);
  }
});

test('ஓட்டுநர் எண்ணின் 15 இலக்க வரம்பு: config விளக்கம், waitlist.html, firestore.rules மூன்றிலும் ஒன்று', () => {
  const digits = (s, re) => Number(s.match(re)[1]);
  assert.equal(digits(read('trincogo-config.js'), /வரம்பு (\d+) இலக்கம்/), 15);
  assert.equal(digits(read('waitlist.html'), /\^\[1-9\]\\d\{0,(\d+)\}\$/) + 1, 15);
  assert.equal(digits(read('firestore.rules'), /\^\[1-9\]\[0-9\]\{0,(\d+)\}\$/) + 1, 15);
});

test('waitlist.html: எதையும் படித்து ஊகிக்காது (செயல்பாட்டை waitlist.test.js சோதிக்கும்); பழைய open கதவு எங்கும் இல்லை', () => {
  const s = read('waitlist.html');
  assert.doesNotMatch(s, /getDoc|permission-denied|'open'/);
  assert.equal(s.split("$('done').hidden = false").length - 1, 1);
  assert.doesNotMatch(read('firestore.rules'), /match \/open/);
});
