// Sample session types for the fictional observatory. Prices are sample data, not real offers.
export const SESSIONS = [
  {
    id: 'first-light', name: 'First Light', minutes: 90, guests: 12, price: 18,
    blurb: 'A guided walk around tonight’s sky with your own eyes, binoculars and our 0.6-metre reflector.',
    best: 'Any clear night', startOffset: 30,
  },
  {
    id: 'deep-sky', name: 'Deep Sky Night', minutes: 180, guests: 8, price: 45,
    blurb: 'Galaxies, nebulae and globular clusters at the eyepiece. Needs real darkness and no Moon.',
    best: 'Clear and moonless', startOffset: 20,
  },
  {
    id: 'moon-planets', name: 'Moon & Planets', minutes: 75, guests: 12, price: 14,
    blurb: 'Craters along the shadow line, Jupiter’s moons and Saturn’s rings. Good for families.',
    best: 'Clear, Moon up', startOffset: -30,
  },
  {
    id: 'astrophoto', name: 'Astrophotography', minutes: 240, guests: 2, price: 160,
    blurb: 'Your camera on our tracking mount, with a guide beside you until you have the shot.',
    best: 'Clear and moonless', startOffset: 30,
  },
];
export const sessionById = (id) => SESSIONS.find((s) => s.id === id);

/** Deterministic sample availability (seats left) so the demo looks the same for everyone on a date. */
export function sampleSeats(session, dateKey) {
  let h = 2166136261;
  for (const ch of `${session.id}:${dateKey}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = ((h >>> 0) % 1000) / 1000;
  return Math.max(0, Math.round(session.guests * (r < 0.12 ? 0 : 0.15 + r * 0.85)));
}
