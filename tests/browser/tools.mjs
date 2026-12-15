// உலாவிச் சோதனைகளுக்கான கருவிகள்: உள்ளூர் வழங்கி, Chrome (DevTools protocol), emulator தரவு. கூடுதல் நிறுவல் எதுவும் தேவையில்லை.
// எல்லாம் 127.0.0.1-இல் மட்டும். உண்மையான Firebase-ஐத் தொடாது.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(process.env.SITE_ROOT || fileURLToPath(new URL('../..', import.meta.url)));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- வழங்கி. mode: live | demo | old (DRIVER_MODE இல்லாத config) | half (பாதியில் வெட்டுப்பட்ட config) | empty ----------
export const site = { mode: 'live' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mp3': 'audio/mpeg' };
export const server = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (f.endsWith(path.sep)) f += 'index.html';
  const type = TYPES[path.extname(f)];
  if (!f.startsWith(ROOT + path.sep) || /node_modules|\.git/.test(f) || !type || !fs.existsSync(f)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });      // no-store வைத்தால் BFCache வேலை செய்யாது
  let body = fs.readFileSync(f);
  if (f.endsWith('trincogo-config.js')) {
    const s = body.toString();
    body = { live: s.replace("DRIVER_MODE = 'demo'", "DRIVER_MODE = 'live'"), demo: s, old: s.replace(/^var DRIVER_MODE.*$/m, ''), half: s.slice(0, s.length / 2), empty: '' }[site.mode];
  }
  r.end(body);
});

// ---------- Chrome ----------
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => fs.existsSync(p));
const PORT = 9581;
const started = [];
// prefs: Chrome அமைப்புகள் (உதாரணம்: site data-வைத் தடுப்பது); தனிப் port-இல் தனி Chrome
export async function startChrome(port = PORT, prefs = null, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eg-'))) {      // dir: அதே உலாவியை மூடித் திறக்க
  if (prefs) { fs.mkdirSync(path.join(dir, 'Default')); fs.writeFileSync(path.join(dir, 'Default', 'Preferences'), JSON.stringify(prefs)); }
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + dir, '--no-first-run',
    // உண்மையான Firebase, தளம், வேறெதையும் DNS மட்டத்திலேயே அடைய முடியாது; Firebase SDK கோப்புகள் (gstatic) மட்டும்
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1 , EXCLUDE www.gstatic.com', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  started.push(chrome);
  for (let i = 0; i < 60; i++) { await sleep(250); try { await fetch(`http://127.0.0.1:${port}/json`); return dir; } catch (e) {} }
  throw new Error('Chrome not started: set CHROME=<path>');
}
export const stopChrome = () => started.forEach((c) => c.kill());

export async function tab(first, port = PORT) {
  const t = first ? (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page') : await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  const wait = {}; let n = 0;
  const p = { hosts: new Set(), urls: [], errors: [], onFetch: null };
  const cdp = p.cdp = (method, params = {}) => new Promise((r) => { wait[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { wait[d.id](d); return; }
    if (d.method === 'Runtime.exceptionThrown') p.errors.push((d.params.exceptionDetails.url || '') + ' ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Network.requestWillBeSent') { p.urls.push(d.params.request.url); try { p.hosts.add(new URL(d.params.request.url).host); } catch (e) {} }
    if (d.method === 'Fetch.requestPaused') { if (p.onFetch) p.onFetch(d.params); else cdp('Fetch.continueRequest', { requestId: d.params.requestId }); }
  };
  for (const x of ['Page', 'Runtime', 'Network']) await cdp(x + '.enable');
  p.ev = async (e) => {
    const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
    if (r.error) throw new Error(r.error.message);
    if (r.result.exceptionDetails) throw new Error(e.slice(0, 90) + ' => ' + r.result.exceptionDetails.exception?.description);
    return r.result.result.value;
  };
  p.until = async (e, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await p.ev(`!!(${e})`)) return true; } catch (x) {} await sleep(60); } return false; };
  p.go = async (u) => { await cdp('Page.navigate', { url: 'http://localhost:8000/' + u }); await sleep(400); await p.until('document.readyState === "complete"'); };
  p.size = (width, height) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  p.click = (s) => p.ev(`document.querySelector(${JSON.stringify(s)}).click()`);
  p.set = (id, v) => p.ev(`(() => { const e = document.getElementById('${id}'); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  p.block = (urls) => cdp('Network.setBlockedURLs', { urls });
  p.offline = (offline) => cdp('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  p.inject = async (source) => { const id = (await cdp('Page.addScriptToEvaluateOnNewDocument', { source })).result.identifier; return () => cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: id }); };
  p.lang = (l) => p.click(`[data-lang=${l}]`);
  p.shot = async (name) => {
    if (!process.env.SHOTS) return;
    fs.mkdirSync(process.env.SHOTS, { recursive: true });
    const r = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.SHOTS, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  p.close = () => { ws.close(); return fetch(`http://127.0.0.1:${port}/json/close/${t.id}`); };
  return p;
}

// ---------- emulator ----------
const DB = 'http://127.0.0.1:8080/v1/projects/demo-trincogo/databases/(default)/documents/';
const AUTH = 'http://127.0.0.1:9099/emulator/v1/projects/demo-trincogo/';
const OWNER = { authorization: 'Bearer owner' };
const val = (v) => typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) } : v instanceof Date ? { timestampValue: v.toISOString() } : { arrayValue: { values: v.map(val) } };
export async function put(p, o) {
  const fields = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, val(v)]));
  const r = await fetch(DB + p, { method: 'PATCH', headers: { ...OWNER, 'content-type': 'application/json' }, body: JSON.stringify({ fields }) });
  if (!r.ok) throw new Error(await r.text());
}
export const del = (p) => fetch(DB + p, { method: 'DELETE', headers: OWNER });
export const account = async (uid) => ((await (await fetch(AUTH.replace('/emulator/v1/', '/identitytoolkit.googleapis.com/v1/') + 'accounts:lookup', { method: 'POST', headers: { ...OWNER, 'content-type': 'application/json' }, body: JSON.stringify({ localId: [uid] }) })).json()).users || [])[0];      // emulator மட்டும் (127.0.0.1)
export const codes = async () => (await (await fetch(AUTH + 'verificationCodes')).json()).verificationCodes || [];
export async function reset() {
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-trincogo/databases/(default)/documents', { method: 'DELETE' });
  await fetch(AUTH + 'accounts', { method: 'DELETE', headers: OWNER });
}
const day = (n) => new Date(Date.now() + n * 864e5);
const ITEMS = ['selfie', 'nic_front', 'nic_back', 'licence_front', 'licence_back', 'cr', 'revenue_licence', 'insurance', 'vehicle_front'];
export const driver = (uid, status, over = {}) => put('drivers/' + uid, { phone: '+94770000001', fullName: 'Kandiah Sivasubramaniam', nic: '199012304567', nicKey: '199012304567', plate: 'ABC1234', plateDisplay: 'ABC-1234', licenceExpiry: day(400), revenueExpiry: day(200), insuranceExpiry: day(100), consentVersion: 4, docs: ITEMS, status, createdAt: day(-1), ...over });

// ---------- முடிவுகள் ----------
export const score = { pass: 0, fail: 0 };
export function ok(c, label, extra = '') {
  if (c) score.pass++; else score.fail++;
  console.log((c ? 'ok   ' : 'FAIL ') + label + (c || extra === '' ? '' : '  [' + extra + ']'));
  return c;
}
