// Clear-sky alert page: a live dry run of the same check the GitHub Action and the n8n workflow run.
import { SITE, forecastUrl, parseHourly, assessNights, composeAlert, fmtTime, fmtDay } from '../lib/clearsky.js';
import { getJSON, esc, dateKey } from '../lib/ui.js';

const base = import.meta.env.BASE_URL;
const $ = (s) => document.querySelector(s);
const tz = SITE.tz;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));
const pipe = $('#pipe');
const nodes = [...pipe.querySelectorAll('.pn')];

function mark(id, text, state = 'on') {
  const li = pipe.querySelector(`[data-node="${id}"]`);
  li.classList.remove('is-on', 'is-no', 'is-skip');
  li.classList.add(`is-${state}`);
  $(`#v-${id}`).textContent = text;
}

function showMail(e, why, night) {
  $('#mail-why').textContent = why;
  if (!e) {
    $('#mail-subj').textContent = 'No email this week';
    $('#mail-body').innerHTML = '<p>Every night in the forecast stays cloudy for most of the dark hours. Subscribers hear nothing until that changes.</p>';
    return;
  }
  $('#mail-subj').textContent = e.subject;
  $('#mail-body').innerHTML = `${e.lines.map((l) => `<p>${esc(l)}</p>`).join('')}
    <p><a class="btn btn--solid" href="${base}book/?night=${night}">Book a night</a></p>
    <p class="sample-note">You get this because you asked for clear-sky alerts. Umbrafell is a fictional observatory, a Yuki Works concept.</p>`;
}

let running = false;
async function runCheck() {
  if (running) return;
  running = true;
  const btn = $('#run');
  btn.disabled = true;
  pipe.classList.add('is-running');
  pipe.classList.remove('is-quiet');
  nodes.forEach((li) => { li.classList.remove('is-on', 'is-no', 'is-skip'); li.querySelector('output').textContent = ''; });
  $('#run-note').textContent = 'Running the check…';
  try {
    mark('schedule', `Started by you, ${fmtTime(Date.now(), tz)} UK time`);
    await wait(500);
    const hourly = parseHourly(await getJSON(forecastUrl(SITE.lat, SITE.lon, 8)));
    mark('forecast', `${hourly.length} hourly rows for 54.65° N, 2.35° W`);
    await wait(500);
    const nights = assessNights(hourly, SITE.lat, SITE.lon, 7);
    const n = nights[0];
    const m = n.info.moon;
    mark('dark', n.window
      ? `Dark ${fmtTime(n.window.from, tz)}–${fmtTime(n.window.to, tz)} · Moon ${Math.round(m.illum * 100)}%, ${n.moonUpFrac > 0 ? `up for ${Math.round(n.moonUpFrac * 100)}% of it` : 'down'}`
      : 'No full darkness tonight');
    await wait(500);
    mark('decide', `${n.clearHours} of ${n.covered} dark hours clear, best run ${n.longestClear} h: ${n.alert ? 'yes' : 'no'}`, n.alert ? 'on' : 'no');
    await wait(500);
    if (n.alert) {
      const e = composeAlert(n);
      mark('subs', '4 sample addresses at example.com');
      await wait(500);
      mark('compose', e.subject);
      await wait(500);
      mark('send', 'Dry run: shown here, not sent');
      showMail(e, 'Tonight clears. This is the email subscribers would get, word for word.', dateKey(n.night + 6 * 3600000, tz));
    } else {
      for (const id of ['subs', 'compose', 'send']) mark(id, 'Skipped', 'skip');
      pipe.classList.add('is-quiet');
      const next = nights.find((x) => x.alert);
      if (next) showMail(composeAlert(next), `Tonight stays quiet. The next clear night in the forecast is ${fmtDay(next.night + 6 * 3600000, tz)}, and this is the email it would get that afternoon.`, dateKey(next.night + 6 * 3600000, tz));
      else showMail(null, 'No night in the next week has three clear dark hours in a row, so nobody would hear from us. That is the point.');
    }
    $('#run-note').textContent = `Done: tonight ${n.alert ? 'would send an alert' : 'stays quiet'}. Nothing was sent.`;
  } catch (err) {
    $('#run-note').textContent = `The forecast service did not answer (${err.message}). Try again in a minute.`;
  } finally {
    pipe.classList.remove('is-running');
    btn.disabled = false;
    running = false;
  }
}
$('#run').addEventListener('click', runCheck);
// run once by itself the first time the diagram comes into view
new IntersectionObserver((entries, io) => {
  if (entries[0].isIntersecting) { io.disconnect(); setTimeout(runCheck, reduced ? 0 : 700); }
}, { threshold: 0.4 }).observe(pipe);

$('#sub').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#sub-email');
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.value.trim());
  input.setAttribute('aria-invalid', String(!ok));
  $('#sub-msg').textContent = ok
    ? 'Demo only: your address was not stored or sent. In a live setup this form adds you to the list the workflow reads.'
    : 'That email doesn’t look complete.';
});
