// Builds automation/n8n/clear-sky-alert.json: an importable n8n workflow whose Code node carries the same
// night-assessment code as the website and the GitHub Action (bundled from src/lib/clearsky.js).
// Run: npm run n8n
import { build } from 'vite';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { SITE, forecastUrl } from '../src/lib/clearsky.js';

const out = await build({
  configFile: false,
  logLevel: 'warn',
  build: {
    write: false,
    minify: false,
    lib: { entry: fileURLToPath(new URL('../src/lib/clearsky.js', import.meta.url)), formats: ['iife'], name: 'UmbrafellSky' },
  },
});
const bundle = (Array.isArray(out) ? out[0] : out).output[0].code.trim();

const assess = `// Shared Umbrafell logic, bundled from src/lib/clearsky.js by \`npm run n8n\`.
// Edit the source and rebuild rather than editing this node.
${bundle}

const forecast = $input.first().json;
const hourly = UmbrafellSky.parseHourly(forecast);
const [night] = UmbrafellSky.assessNights(hourly, UmbrafellSky.SITE.lat, UmbrafellSky.SITE.lon, 1, Date.now());
const email = night.alert ? UmbrafellSky.composeAlert(night) : null;
return [{
  json: {
    alert: night.alert,
    verdict: night.verdict,
    clearHours: night.clearHours,
    darkHoursCovered: night.covered,
    longestClearRun: night.longestClear,
    moonPercent: Math.round(night.info.moon.illum * 100),
    darkFrom: night.window ? new Date(night.window.from).toISOString() : null,
    darkTo: night.window ? new Date(night.window.to).toISOString() : null,
    subject: email ? email.subject : '',
    text: email ? email.text : '',
    html: email ? email.html : '',
  },
}];`;

const subscribers = `// Sample list so the workflow runs out of the box. Replace this node with your real, opted-in list
// (Google Sheets, Airtable, Postgres...) that outputs one item per subscriber with an "email" field.
const email = $('Darkness, Moon and cloud').first().json;
const list = ['ada@example.com', 'carl@example.com', 'vera@example.com', 'henrietta@example.com'];
return list.map((to) => ({ json: { to, subject: email.subject, text: email.text, html: email.html } }));`;

const id = (n) => `5b1e0d6a-${String(n).padStart(4, '0')}-4c1f-9a3e-0c0ffee0${String(n).padStart(4, '0')}`;
const ifTrue = (n, left) => ({
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
    conditions: [{ id: id(100 + n), leftValue: left, rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and',
  },
  options: {},
});

const nodes = [
  { id: id(1), name: 'Every afternoon', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.2, position: [0, 300],
    parameters: { rule: { interval: [{ field: 'cronExpression', expression: '0 16 * * *' }] } } },
  { id: id(2), name: 'Settings', type: 'n8n-nodes-base.set', typeVersion: 3.4, position: [220, 300],
    parameters: { assignments: { assignments: [
      { id: id(201), name: 'dryRun', value: true, type: 'boolean' },
      { id: id(202), name: 'fromEmail', value: 'Umbrafell <alerts@example.com>', type: 'string' },
    ] }, options: {} } },
  { id: id(3), name: 'Open-Meteo forecast', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [440, 300],
    parameters: { url: forecastUrl(SITE.lat, SITE.lon, 2), options: { timeout: 15000 } } },
  { id: id(4), name: 'Darkness, Moon and cloud', type: 'n8n-nodes-base.code', typeVersion: 2, position: [660, 300],
    parameters: { jsCode: assess } },
  { id: id(5), name: 'Clear for 3 hours?', type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [880, 300],
    parameters: ifTrue(1, '={{ $json.alert }}') },
  { id: id(6), name: 'Subscribers (sample)', type: 'n8n-nodes-base.code', typeVersion: 2, position: [1100, 200],
    parameters: { jsCode: subscribers } },
  { id: id(7), name: 'Dry run?', type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [1320, 200],
    parameters: ifTrue(2, "={{ $('Settings').first().json.dryRun }}") },
  { id: id(8), name: 'Log instead of sending', type: 'n8n-nodes-base.noOp', typeVersion: 1, position: [1540, 100], parameters: {} },
  { id: id(9), name: 'Send email', type: 'n8n-nodes-base.emailSend', typeVersion: 2.1, position: [1540, 300],
    parameters: {
      fromEmail: "={{ $('Settings').first().json.fromEmail }}",
      toEmail: '={{ $json.to }}',
      subject: '={{ $json.subject }}',
      emailFormat: 'both',
      text: '={{ $json.text }}',
      html: '={{ $json.html }}',
      options: { appendAttribution: false },
    },
    credentials: { smtp: { id: '', name: 'SMTP account (add your own)' } } },
  { id: id(10), name: 'Stay quiet tonight', type: 'n8n-nodes-base.noOp', typeVersion: 1, position: [1100, 420], parameters: {} },
];
const link = (to) => [{ node: to, type: 'main', index: 0 }];
const workflow = {
  name: 'Umbrafell clear-sky alert',
  nodes,
  connections: {
    'Every afternoon': { main: [link('Settings')] },
    Settings: { main: [link('Open-Meteo forecast')] },
    'Open-Meteo forecast': { main: [link('Darkness, Moon and cloud')] },
    'Darkness, Moon and cloud': { main: [link('Clear for 3 hours?')] },
    'Clear for 3 hours?': { main: [link('Subscribers (sample)'), link('Stay quiet tonight')] },
    'Subscribers (sample)': { main: [link('Dry run?')] },
    'Dry run?': { main: [link('Log instead of sending'), link('Send email')] },
  },
  settings: { executionOrder: 'v1', timezone: 'Europe/London' },
  pinData: {},
  meta: { templateCredsSetupCompleted: false },
  tags: [],
};
await writeFile(new URL('../automation/n8n/clear-sky-alert.json', import.meta.url), `${JSON.stringify(workflow, null, 2)}\n`);
console.log(`Wrote automation/n8n/clear-sky-alert.json (${nodes.length} nodes, Code node ${Math.round(assess.length / 1024)} KB)`);
