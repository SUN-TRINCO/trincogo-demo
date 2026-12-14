// waitlist.html-இன் உண்மையான நிரலை, போலியான Firebase-உடனும் நாமே நகர்த்தும் கடிகாரத்துடனும் இயக்கிப் பார்க்கும் சோதனைகள்.
// எந்த இணைப்பும் emulator-உம் தேவையில்லை. போலிப் பக்கம் (DOM) இந்த நிரல் பயன்படுத்தும் அளவுக்கு மட்டும்.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const script = read('waitlist.html').match(/<script type="module">([\s\S]*?)<\/script>/)[1].split("import('./firebase-init.js')").join('loadFirebase()');
const ASHA = { name: 'ஆஷா', phone: '0771234567', driverNo: '1001' }, ID = '+94771234567';
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };

function open({ load, online = true } = {}) {
  const els = {}, writes = [], timers = new Map(), docs = new Map(), warned = [];
  let timerId = 0;
  const el = (id) => {
    const on = {}, classes = new Set(), field = { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } };
    return { id, value: '', textContent: '', hidden: id === 'done', disabled: false, checked: false, style: {}, dataset: {}, on,
      addEventListener: (n, f) => { on[n] = f; }, closest: () => field, focus() { els.focused = id; }, setAttribute() {}, matches: () => false };
  };
  const $ = (id) => els[id] || (els[id] = el(id));
  const inputs = ['name', 'phone', 'driverNo', 'consent', 'more'].map($);
  $('form').reset = () => inputs.forEach((i) => { i.value = ''; i.checked = false; });
  const langs = ['ta', 'si', 'en'].map((l) => { const b = el('lang-' + l); b.dataset.lang = l; return b; });
  const fb = {
    db: {}, serverTimestamp: () => 'now', doc: (_, ...p) => p.join('/'),
    setDoc: (path, data) => new Promise((yes, no) => {
      writes.push({ path, data,
        ok: async () => { docs.set(path, data); yes(); await flush(); },                           // வழங்கி சேமித்தது
        deny: async (code = 'permission-denied') => { no({ code }); await flush(); },
        server: async function () { return docs.has(path) ? this.deny() : this.ok(); } });       // உண்மை விதிபோல: எண் ஏற்கனவே இருந்தால் மறுப்பு
    })
  };
  const ctx = vm.createContext({
    document: { getElementById: $, documentElement: { classList: { toggle() {} } }, addEventListener() {}, activeElement: null,
      querySelectorAll: (q) => q === '#form input' ? inputs : q === '.lang button' ? langs : [] },
    window: { innerHeight: 640, addEventListener() {} }, navigator: { onLine: online }, location: { search: '' }, URLSearchParams,
    localStorage: { getItem: () => null, setItem() {} }, console: { warn: (...x) => warned.push(x.join(' ')) },
    setTimeout: (f, ms) => { timers.set(++timerId, { f, ms }); return timerId; }, clearTimeout: (i) => timers.delete(i),
    loadFirebase: load || (async () => fb)
  });
  vm.runInContext(read('trincogo-config.js'), ctx);
  vm.runInContext(script, ctx);
  const p = {
    $, writes, docs, warned, inputs, ctx, fb,
    fill: (o) => { for (const k in o) $(k).value = o[k]; $('consent').checked = true; },
    send: async () => { $('form').on.submit({ preventDefault() {} }); await flush(); },
    timeout: async () => { for (const [i, t] of [...timers]) if (t.ms === 20000) { timers.delete(i); t.f(); } await flush(); },
    lang: (l) => langs.find((b) => b.dataset.lang === l).on.click(),
    // திரையின் நிலைகள்
    thanks: () => { assert.equal($('done').hidden, false, 'நன்றி வர வேண்டும்'); assert.equal($('form').hidden, true); },
    noThanks: () => { assert.equal($('done').hidden, true, 'நன்றி வரக் கூடாது'); assert.equal($('form').hidden, false); },
    sending: () => { p.noThanks(); assert.ok($('send').disabled); assert.match($('send').textContent, /காத்திருங்கள்/); assert.equal($('err').textContent, ''); assert.ok(inputs.every((i) => i.disabled), 'பெட்டிகள் பூட்டியிருக்க வேண்டும்'); },
    failed: () => { p.noThanks(); assert.ok(!$('send').disabled); assert.equal($('send').textContent, 'பதிவு செய்'); assert.match($('err').textContent, /^பதிவு முடியவில்லை\. ஏற்கெனவே/); assert.ok(inputs.every((i) => !i.disabled), 'பெட்டிகள் திறந்திருக்க வேண்டும்'); },
    idle: () => { p.noThanks(); assert.ok(!$('send').disabled); assert.ok(inputs.every((i) => !i.disabled)); }
  };
  return p;
}
// முதல் முயற்சி timeout ஆன நிலை
async function timedOut() { const p = open(); p.fill(ASHA); await p.send(); p.sending(); await p.timeout(); p.failed(); return p; }

test('சேமித்தால் நன்றி; சேமிக்கும் வரை பெட்டிகளும் பொத்தானும் பூட்டியிருக்கும்', async () => {
  const p = open(); p.idle(); p.fill({ ...ASHA, name: '  ஆஷா ', phone: '077 123 4567', driverNo: '1 001' });
  await p.send(); p.sending();
  assert.equal(p.writes.length, 1); assert.equal(p.writes[0].path, 'waitlist/' + ID);
  assert.deepEqual({ ...p.writes[0].data }, { name: 'ஆஷா', consentVersion: 3, createdAt: 'now', driverNo: '1001' });
  await p.writes[0].ok(); p.thanks();
  assert.equal(p.$('name').value, ''); assert.equal(p.$('err').textContent, '');
});

test('மறுப்பு, permission-denied, வேறு பிழைகள், Firebase ஏறாதது: நன்றி இல்லை, பொதுச் செய்தி, எழுதியவை அப்படியே', async () => {
  for (const code of ['permission-denied', 'unavailable', 'resource-exhausted', 'internal', undefined]) {
    const p = open(); p.fill(ASHA); await p.send(); await p.writes[0].deny(code); p.failed(); assert.equal(p.$('name').value, 'ஆஷா');
  }
  const p = open({ load: async () => { throw new TypeError('blocked'); } }); p.fill(ASHA); await p.send(); p.failed(); assert.equal(p.writes.length, 0);
});

test('timeout: உடனடி நன்றி இல்லை; பெட்டிகள் மீண்டும் திறக்கும்', async () => { const p = await timedOut(); assert.equal(p.writes.length, 1); });

test('Firebase ஏறுவதற்கு முன்பே timeout: பிறகு ஏறினாலும் எதுவும் அனுப்பப்படாது', async () => {
  let ready; const p = open({ load: () => new Promise((r) => { ready = r; }) });
  p.fill(ASHA); await p.send(); p.sending(); await p.timeout(); p.failed();
  ready(p.fb); await flush(); p.failed(); assert.equal(p.writes.length, 0);
});

test('timeout, பிறகு தாமதமான வெற்றி, விபரங்கள் மாறவில்லை: நன்றி', async () => {
  const p = await timedOut(); p.fill({ phone: '+94 77 123 4567' });       // அதே எண், வேறு வடிவம்
  await p.writes[0].ok(); p.thanks();
});

for (const [what, change] of [['பெயர்', { name: 'ரவி' }], ['ஓட்டுநர் எண்', { driverNo: '1002' }], ['ஓட்டுநர் எண்ணை அழித்தல்', { driverNo: '' }], ['தொலைபேசி எண்', { phone: '0771234568' }], ['தவறான எண்', { phone: '077' }]])
  test('timeout, பிறகு ' + what + ' மாற்றம்: பழைய வெற்றிக்கு நன்றி இல்லை', async () => {
    const p = await timedOut(); p.fill(change); await p.writes[0].ok(); p.failed();
    for (const k in change) assert.equal(p.$(k).value, change[k]);
  });

test('timeout, பிறகு தாமதமான தோல்வி: திரை மாறாது', async () => { const p = await timedOut(); await p.writes[0].deny(); p.failed(); });

test('முதல் write தாமதமாக வெற்றி, retry மறுப்பு: எந்த வரிசையிலும் நன்றி; முதல் பதிவு மாறாது', async () => {
  let p = await timedOut(); await p.send(); p.sending();
  await p.writes[0].server(); p.thanks(); await p.writes[1].server(); p.thanks(); assert.equal(p.$('err').textContent, ''); assert.equal(p.docs.size, 1);
  p = await timedOut(); await p.send(); await p.writes[1].deny(); p.failed(); await p.writes[0].ok(); p.thanks();      // மறுப்பு முதலில் வந்தால்
});

test('முதல் write மறுப்பு, retry வெற்றி: நன்றி', async () => {
  let p = open(); p.fill(ASHA); await p.send(); await p.writes[0].deny(); p.failed(); await p.send(); p.sending(); await p.writes[1].ok(); p.thanks();
  p = await timedOut(); await p.send(); await p.writes[0].deny(); p.sending(); await p.writes[1].ok(); p.thanks();      // தாமதமான மறுப்பு
});

test('ஒரே நேரத்தில் இரண்டு Submit: ஒரே ஒரு write', async () => {
  const p = open(); p.fill(ASHA); await Promise.all([p.send(), p.send()]); await p.send();
  assert.equal(p.writes.length, 1); p.sending(); await p.writes[0].ok(); p.thanks();
});

test('பழைய முயற்சியின் தாமதமான முடிவு, ஓடிக்கொண்டிருக்கும் புதிய முயற்சியின் திரையை மாற்றாது', async () => {
  for (const change of [{ name: 'ரவி' }, { driverNo: '1002' }, { phone: '0771234568' }]) for (const late of ['ok', 'deny']) for (const result of ['ok', 'deny', 'timeout']) {
    const p = await timedOut(); p.fill(change); await p.send(); p.sending();
    await p.writes[0][late](); p.sending();                                                     // பழையது முடிந்தது: இன்னும் காத்திருப்பு
    if (result === 'ok') { await p.writes[1].ok(); p.thanks(); } else { await (result === 'deny' ? p.writes[1].deny() : p.timeout()); p.failed(); }
  }
});

test('மூன்று முயற்சிகள்: ஒவ்வொன்றின் வெற்றியும் அதன் விபரங்களுக்கு மட்டும்', async () => {
  const p = await timedOut(); p.fill({ phone: '0771234568' }); await p.send(); await p.timeout(); p.failed(); p.fill({ phone: '0771234569' }); await p.send(); p.sending();
  await p.writes[1].ok(); p.sending(); await p.writes[0].ok(); p.sending(); await p.writes[2].ok(); p.thanks();
});

test('நன்றிக்குப் பிறகு வரும் பழைய முடிவுகள் எதையும் மாற்றாது', async () => {
  const p = await timedOut(); p.fill({ phone: '0771234568' }); await p.send(); await p.writes[1].ok(); p.thanks(); await p.writes[0].ok(); p.thanks(); assert.equal(p.$('err').textContent, '');
});

test('duplicate: நன்றி இல்லை, முதல் பதிவு மாறாது, "ஏற்கனவே உள்ளது" என்று உறுதிப்படுத்தாது', async () => {
  const p = open(); p.docs.set('waitlist/' + ID, { name: 'முதல்' }); p.fill(ASHA); await p.send(); await p.writes[0].server(); p.failed();
  const dup = p.$('err').textContent; assert.deepEqual(p.docs.get('waitlist/' + ID), { name: 'முதல்' });
  const q = open(); q.fill(ASHA); await q.send(); await q.writes[0].deny('internal'); assert.equal(q.$('err').textContent, dup);      // வேறு தோல்வியிலிருந்து வேறுபடுத்த முடியாது
});

test('அனுப்பும்போது மொழி மாற்றினாலும் பூட்டு நீடிக்கும்; செய்தி மூன்று மொழிகளில்', async () => {
  const p = open(); p.fill(ASHA); await p.send(); p.lang('en'); assert.ok(p.$('send').disabled && p.inputs.every((i) => i.disabled)); assert.equal(p.$('send').textContent, 'Please wait...');
  await p.timeout(); assert.match(p.$('err').textContent, /^Registration could not be completed/);
  p.lang('si'); assert.match(p.$('err').textContent, /^ලියාපදිංචිය සම්පූර්ණ/); p.lang('ta'); p.failed();
});

test('இணையம் இல்லை, சம்மதம் இல்லை, தவறான விபரம்: எதுவும் அனுப்பப்படாது', async () => {
  let p = open({ online: false }); p.fill(ASHA); await p.send(); p.idle(); assert.match(p.$('err').textContent, /இணைய/); assert.equal(p.writes.length, 0);
  p = open(); p.fill(ASHA); p.$('consent').checked = false; await p.send(); p.idle(); assert.equal(p.writes.length, 0);
  p = open(); p.fill({ ...ASHA, driverNo: '1000' }); await p.send(); p.idle(); assert.equal(p.writes.length, 0);
});
