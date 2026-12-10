// The clear-sky pipeline end to end, offline: night assessment, the alert email, the .ics file,
// the GitHub Action script (mocked network, never a real send) and the n8n Code node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SITE, parseHourly, assessNights, composeAlert } from '../src/lib/clearsky.js';
import { buildIcs, icsFold } from '../src/lib/ics.js';
import { run } from '../automation/clear-sky-alert.mjs';

const NOW = Date.UTC(2026, 11, 11, 15, 0); // the Action's 15:00 UTC run on Friday 11 December 2026
const pad = (n) => String(n).padStart(2, '0');

/** An Open-Meteo style response (timezone=GMT) for 11-12 Dec 2026; `clear(hourUtc, day)` picks clear hours. */
function forecast(clear) {
  const time = [], cloud = [], rain = [];
  for (let d = 11; d <= 12; d++) {
    for (let h = 0; h < 24; h++) {
      time.push(`2026-12-${d}T${pad(h)}:00`);
      const c = clear(h, d);
      cloud.push(c ? 8 : 92);
      rain.push(c ? 5 : 60);
    }
  }
  return { hourly: { time, cloud_cover: cloud, cloud_cover_low: cloud, cloud_cover_mid: cloud, cloud_cover_high: cloud, precipitation_probability: rain } };
}
const sixClear = forecast((h, d) => d === 11 && h >= 18);
const tonight = (json) => assessNights(parseHourly(json), SITE.lat, SITE.lon, 1, NOW)[0];

test('six clear dark hours make an alert, with the right run', () => {
  const n = tonight(sixClear);
  assert.equal(n.alert, true);
  assert.equal(n.longestClear, 6);
  assert.equal(new Date(n.bestRun.from).toISOString(), '2026-12-11T18:00:00.000Z');
  assert.equal(new Date(n.bestRun.to).toISOString(), '2026-12-12T00:00:00.000Z');
});

test('two clear hours are not enough, and cloud all night says Cloudy', () => {
  const two = tonight(forecast((h, d) => d === 11 && (h === 19 || h === 20)));
  assert.equal(two.alert, false);
  assert.equal(two.verdict, 'Patchy');
  const none = tonight(forecast(() => false));
  assert.equal(none.alert, false);
  assert.equal(none.verdict, 'Cloudy');
});

test('the alert email names the window, the Moon and the fictional site', () => {
  const e = composeAlert(tonight(sixClear));
  assert.match(e.subject, /18:00–00:00/);
  assert.match(e.text, /6 clear dark hours in a row/);
  assert.match(e.text, /Moon/);
  assert.match(e.text, /fictional observatory/);
  assert.doesNotMatch(e.html, /<script/i);
});

test('.ics: CRLF lines folded at 75 octets, escaped text, UTC times', () => {
  const ics = buildIcs({
    uid: 'UMB-TEST@yuki638.github.io', start: Date.UTC(2026, 11, 11, 18, 30), end: Date.UTC(2026, 11, 11, 21, 30),
    summary: 'Deep Sky Night; with commas, and a backslash \\', description: 'Line one\nLine two '.repeat(12) + 'ünïcödé ✦'.repeat(10),
    location: 'Umbrafell Observatory (fictional), 54.65° N 2.35° W', url: 'https://yuki638.github.io/umbrafell/book/', geo: [54.65, -2.35], stamp: 0,
  });
  assert.ok(ics.endsWith('\r\n'));
  assert.equal(ics.split('\n').length, ics.split('\r\n').length, 'every line ends in CRLF');
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, `line too long: ${line}`);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /DTSTART:20261211T183000Z/);
  assert.match(unfolded, /SUMMARY:Deep Sky Night\\; with commas\\, and a backslash \\\\/);
  assert.match(unfolded, /DESCRIPTION:Line one\\nLine two/);
  assert.match(unfolded, /ünïcödé ✦/, 'folding never splits a character');
  assert.equal(icsFold('x'.repeat(75)), 'x'.repeat(75));
  assert.equal(icsFold('x'.repeat(76)), `${'x'.repeat(75)}\r\n x`);
});

function mockFetch(json) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).startsWith('https://api.open-meteo.com/')) return new Response(JSON.stringify(json), { status: 200 });
    if (String(url) === 'https://api.resend.com/emails') return new Response('{"id":"test"}', { status: 200 });
    throw new Error(`unexpected request to ${url}`);
  };
  return { fetchImpl, calls };
}

test('the Action script dry-runs by default and never calls the mail API', async () => {
  const { fetchImpl, calls } = mockFetch(sixClear);
  const r = await run({ env: {}, fetchImpl, now: NOW, log: () => {} });
  assert.equal(r.mode, 'dry-run');
  assert.equal(r.alert, true);
  assert.equal(r.recipients, 4);
  assert.equal(r.sent, 0);
  assert.deepEqual(calls.map((c) => new URL(c.url).host), ['api.open-meteo.com']);
});

test('ALERT_MODE=send without a key still dry-runs; with a key it posts one email per subscriber', async () => {
  const noKey = await run({ env: { ALERT_MODE: 'send' }, fetchImpl: mockFetch(sixClear).fetchImpl, now: NOW, log: () => {} });
  assert.equal(noKey.mode, 'dry-run');
  const { fetchImpl, calls } = mockFetch(sixClear);
  const r = await run({ env: { ALERT_MODE: 'send', RESEND_API_KEY: 'test-key', ALERT_SUBSCRIBERS: 'a@example.com,b@example.com' }, fetchImpl, now: NOW, log: () => {} });
  assert.equal(r.sent, 2);
  const posts = calls.filter((c) => c.url === 'https://api.resend.com/emails');
  assert.equal(posts.length, 2);
  assert.deepEqual(JSON.parse(posts[0].init.body).to, ['a@example.com']);
});

test('a cloudy night sends nothing', async () => {
  const { fetchImpl, calls } = mockFetch(forecast(() => false));
  const r = await run({ env: { ALERT_MODE: 'send', RESEND_API_KEY: 'test-key' }, fetchImpl, now: NOW, log: () => {} });
  assert.equal(r.alert, false);
  assert.equal(calls.length, 1);
});

test('n8n workflow: wired up, dry run by default, Code node gives the same answer as the site', async () => {
  const wf = JSON.parse(await readFile(new URL('../automation/n8n/clear-sky-alert.json', import.meta.url), 'utf8'));
  const names = new Set(wf.nodes.map((n) => n.name));
  for (const [from, { main }] of Object.entries(wf.connections)) {
    assert.ok(names.has(from), `connection from missing node ${from}`);
    for (const branch of main) for (const c of branch) assert.ok(names.has(c.node), `connection to missing node ${c.node}`);
  }
  const settings = wf.nodes.find((n) => n.name === 'Settings');
  assert.equal(settings.parameters.assignments.assignments.find((a) => a.name === 'dryRun').value, true);

  const code = wf.nodes.find((n) => n.name === 'Darkness, Moon and cloud').parameters.jsCode;
  const $input = { first: () => ({ json: sixClear }) };
  const realNow = Date.now;
  Date.now = () => NOW;
  try {
    const [out] = new Function('$input', '$', code)($input, () => ({}));
    assert.equal(out.json.alert, true);
    assert.equal(out.json.longestClearRun, 6);
    assert.equal(out.json.subject, composeAlert(tonight(sixClear)).subject);
  } finally {
    Date.now = realNow;
  }
});
