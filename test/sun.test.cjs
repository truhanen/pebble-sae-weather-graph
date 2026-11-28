// The new sun path (plugin times -> merge -> sun.encode) against the encoding versions before 2.0
// computed per hour on the phone.
const test = require('node:test');
const assert = require('node:assert');
const { load, location } = require('./harness.cjs');
const merge = require('../src/pkjs/merge.js');
const sun = require('../src/pkjs/sun.js');
const oracle = require('./oracle.cjs');

const HOUR = 3600 * 1000;

async function compare(name, lat, lon, nowMs, offsetMin) {
  const plugin = load({ now: nowMs, locations: [location('p', name, lat, lon)] });
  const { data } = await plugin.request({ category: 'sae', item: 'location', properties: merge.SUN_PROPS });
  // The plugin is offline here, so it uses the test machine's offset; use the same for the window.
  const merged = merge.mergeLocation([null, null, data], 'p', nowMs, { fallbackOffsetMin: offsetMin });
  assert.ok(merged.sun, name + ': sun data');
  const hours = 216; // the plugin's 11 days from yesterday, less a day's margin
  const encoded = sun.encode(merged.sun, merged.startMs, hours);
  let condSame = 0;
  let boundaries = 0;
  let boundariesClose = 0;
  for (let i = 0; i < hours; i++) {
    const oldCond = oracle.sunConditionWithTick(lat, lon, merged.startMs, i);
    const oldB = oracle.sunBoundaryMin(lat, lon, merged.startMs, i);
    const newCond = encoded.cond[i];
    if (oldCond === newCond || (oldCond >= 100 && newCond >= 100 && Math.abs(oldCond - newCond) <= 3)) condSame++;
    if (oldB !== 255) {
      boundaries++;
      const newB = encoded.bmin[i];
      if (newB !== 255 && Math.floor(newB / 64) === Math.floor(oldB / 64) && Math.abs(newB - oldB) <= 6) boundariesClose++;
    }
  }
  return { condSame, hours, boundaries, boundariesClose };
}

const CASES = [
  ['Helsinki, November', 60.17, 24.94, Date.UTC(2026, 10, 28, 10)],
  ['Helsinki, June', 60.17, 24.94, Date.UTC(2027, 5, 10, 10)],
  ['Tromsø, December', 69.65, 18.96, Date.UTC(2026, 11, 20, 10)],
  ['Tromsø, May', 69.65, 18.96, Date.UTC(2027, 4, 20, 10)],
  ['Cape Town, January', -33.92, 18.42, Date.UTC(2027, 0, 15, 10)],
  ['Singapore, March', 1.35, 103.82, Date.UTC(2027, 2, 15, 10)],
];

for (const [name, lat, lon, now] of CASES) {
  test('sun encoding matches the old one: ' + name, async () => {
    const offset = -new Date(now).getTimezoneOffset();
    const r = await compare(name, lat, lon, now, offset);
    // Hourly conditions: the same, or ticks within 3 minutes.
    assert.ok(r.condSame / r.hours >= 0.99, `${name}: ${r.condSame}/${r.hours} hours match`);
    // Boundaries: the same kind, within 6 minutes. The old code interpolated the elevation linearly
    // over the hour, which is off by up to ~5 minutes where the sun crosses +6° at a shallow angle;
    // the plugin bisects the elevation itself.
    if (r.boundaries) {
      assert.ok(r.boundariesClose / r.boundaries >= 0.95, `${name}: ${r.boundariesClose}/${r.boundaries} boundaries close`);
    }
  });
}

test('polar night: the state carries over days without golden-hour events', async () => {
  const now = Date.UTC(2026, 11, 20, 10);
  const plugin = load({ now, locations: [location('p', 'North', 78.22, 15.65)] }); // Longyearbyen
  const { data } = await plugin.request({ category: 'sae', item: 'location', properties: merge.SUN_PROPS });
  const merged = merge.mergeLocation([null, null, data], 'p', now, { fallbackOffsetMin: 0 });
  const encoded = sun.encode(merged.sun, merged.startMs, 48);
  // In Longyearbyen's polar night the sun stays below -4° all day; at 78° N in late December it
  // is below -18° around midnight and above it near noon.
  assert.ok(encoded.cond.every((c) => c === 0 || c === 2));
  assert.ok(encoded.cond.includes(2) && encoded.cond.includes(0));
});
