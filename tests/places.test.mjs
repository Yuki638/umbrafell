import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearPlace } from '../src/lib/places.js';

test('a time zone opens on its main city', () => {
  const p = nearPlace('Asia/Kolkata');
  assert.equal(p.name, 'Kolkata');
  assert.ok(Math.abs(p.lat - 22.53) < 0.05 && Math.abs(p.lon - 88.37) < 0.05, `${p.lat}, ${p.lon}`);
  assert.equal(nearPlace('America/Argentina/Buenos_Aires').name, 'Buenos Aires');
  assert.ok(nearPlace('Australia/Sydney').lat < -33);
});

test('older zone names still work and keep the visitor\'s own zone for times', () => {
  const p = nearPlace('Asia/Calcutta');
  assert.equal(p.name, 'Kolkata');
  assert.equal(p.tz, 'Asia/Calcutta');
  assert.equal(nearPlace('Europe/Kiev').name, 'Kyiv');
});

test('zones without a city fall back to Umbrafell', () => {
  assert.equal(nearPlace('UTC'), null);
  assert.equal(nearPlace('Etc/GMT+5'), null);
  assert.equal(nearPlace('Not/AZone'), null);
});
