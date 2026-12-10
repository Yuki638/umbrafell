#!/usr/bin/env node
// Clear-sky alert for Umbrafell: read tonight's cloud forecast, work out the darkness and the Moon,
// and email subscribers only when there are at least three clear dark hours in a row.
//
// Dry run by default: it prints the email instead of sending it.
// It sends only when ALERT_MODE=send AND RESEND_API_KEY is set (see automation/README.md).
import { readFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { SITE, RULE, forecastUrl, parseHourly, assessNights, composeAlert, fmtTime } from '../src/lib/clearsky.js';

const mask = (email) => email.replace(/^(.).*(@.*)$/, '$1…$2');

export async function loadSubscribers(env = process.env) {
  if (env.ALERT_SUBSCRIBERS) return env.ALERT_SUBSCRIBERS.split(',').map((s) => s.trim()).filter(Boolean);
  const csv = await readFile(new URL('./subscribers.sample.csv', import.meta.url), 'utf8');
  return csv.split(/\r?\n/).slice(1).map((l) => l.split(',')[0].trim()).filter((e) => e.includes('@'));
}

async function sendResend({ to, subject, text, html }, env, fetchImpl) {
  const r = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.ALERT_FROM || 'Umbrafell <alerts@example.com>', to: [to], subject, text, html }),
  });
  if (!r.ok) throw new Error(`Resend answered ${r.status}: ${await r.text()}`);
}

/** One check. Returns what happened, so tests can assert on it without the network or a mailbox. */
export async function run({ env = process.env, fetchImpl = fetch, now = Date.now(), log = console.log } = {}) {
  const mode = env.ALERT_MODE === 'send' && env.RESEND_API_KEY ? 'send' : 'dry-run';
  const res = await fetchImpl(forecastUrl(SITE.lat, SITE.lon, 2));
  if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}`);
  const hourly = parseHourly(await res.json());
  const [night] = assessNights(hourly, SITE.lat, SITE.lon, 1, now);
  const tz = SITE.tz;
  const win = night.window;
  const summary = [
    `## Umbrafell clear-sky check (${mode})`,
    '',
    `- Darkness: ${win ? `${fmtTime(win.from, tz)}–${fmtTime(win.to, tz)} UK time (${win.kind})` : 'none tonight'}`,
    `- Moon: ${Math.round(night.info.moon.illum * 100)}% lit, up for ${Math.round(night.moonUpFrac * 100)}% of the dark hours`,
    `- Forecast: ${night.clearHours} of ${night.covered} dark hours clear, longest run ${night.longestClear} h (needs ${RULE.minClearRun})`,
    `- Rule: cloud ≤ ${RULE.maxCloud}% and rain chance ≤ ${RULE.maxRainChance}% for ${RULE.minClearRun}+ hours in a row`,
  ];
  let result = { mode, alert: night.alert, verdict: night.verdict, longestClear: night.longestClear, sent: 0, recipients: 0, email: null };

  if (!night.alert) {
    summary.push('', '**No alert tonight.** Subscribers hear nothing.');
  } else {
    const email = composeAlert(night);
    const list = await loadSubscribers(env);
    result = { ...result, email, recipients: list.length };
    summary.push('', `**Alert:** ${email.subject}`, '', '```', email.text, '```', '');
    if (mode === 'send') {
      for (const to of list) {
        await sendResend({ to, ...email }, env, fetchImpl);
        result.sent++;
      }
      summary.push(`Sent to ${result.sent} subscribers.`);
    } else {
      summary.push(`Dry run: would send to ${list.length} subscribers (${list.map(mask).join(', ')}). Nothing was sent.`);
    }
  }
  log(summary.join('\n'));
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${summary.join('\n')}\n`);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((err) => {
    console.error(`Clear-sky check failed: ${err.message}`);
    process.exit(1);
  });
}
