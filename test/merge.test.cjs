const test = require('node:test');
const assert = require('node:assert');
const merge = require('../src/pkjs/merge.js');
const units = require('../src/pkjs/units.js');
const { pack, locationHash } = require('../src/pkjs/pack.js');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const OFFSET = 120;
const TODAY = Date.UTC(2026, 10, 28) - OFFSET * 60000; // local midnight at +02:00
const YESTERDAY = TODAY - DAY;
const NOW = TODAY + 12 * HOUR;

function numeric(startMs, values, unit) {
  return { series: { start: startMs / 1000, stepSec: 3600, numericValue: { values, unit } } };
}
function hours(n, fn) { return Array.from({ length: n }, (_, i) => fn(i)); }
function envelope(uuid, props, id = 'a') {
  return { pluginUuid: uuid, instances: [{ instanceId: id, properties: Object.assign({
    utc_offset: { numericValue: { value: OFFSET, unit: 'min' } } }, props) }] };
}

test('units: conversions and unknown units', () => {
  assert.strictEqual(units.converter('temperature', '°F')(212), 100);
  assert.ok(Math.abs(units.converter('speed', 'km/h')(36) - 10) < 1e-9);
  assert.ok(Math.abs(units.converter('speed', 'knots')(10) - 5.14444) < 1e-9);
  assert.strictEqual(units.converter('length', 'in')(1), 25.4);
  assert.ok(Math.abs(units.converter('pressure', 'inHg')(29.92) - 1013.2) < 0.1);
  assert.ok(Math.abs(units.converter('pressure', 'bar')(1.013) - 1013) < 1e-9);
  assert.strictEqual(units.converter('speed', undefined)(3), 3);
  assert.strictEqual(units.converter('speed', 'furlongs/fortnight'), null);
});

test('rule 1: the first tier covering 5 days ahead wins; a short series falls through', () => {
  const short = envelope('builtin', { hourly_temperature: numeric(TODAY, hours(48, () => 1), '°C') });
  const full = envelope('app', { hourly_temperature: numeric(YESTERDAY, hours(264, () => 2), '°C') });
  const m = merge.mergeLocation([short, null, full], 'a', NOW);
  assert.strictEqual(m.sources.temp, 2);
  assert.strictEqual(m.channels.temp[30], 2);
});

test('rule 2: hours before the chosen series come from later tiers', () => {
  const fmi = envelope('fmi', { hourly_temperature: numeric(TODAY, hours(240, () => 5), '°C') });
  const app = envelope('app', { hourly_temperature: numeric(YESTERDAY, hours(264, () => 9), '°C') });
  const m = merge.mergeLocation([fmi, null, app], 'a', NOW);
  assert.strictEqual(m.sources.temp, 0);
  assert.strictEqual(m.startMs, YESTERDAY);
  assert.strictEqual(m.channels.temp[0], 9);   // yesterday from the app's plugin
  assert.strictEqual(m.channels.temp[24], 5);  // today from FMI
});

test('nulls inside the chosen series stay null; units are converted', () => {
  const values = hours(264, () => 50);
  values[40] = null;
  const fmi = envelope('fmi', { hourly_temperature: numeric(YESTERDAY, values, '°F') });
  const app = envelope('app', { hourly_temperature: numeric(YESTERDAY, hours(264, () => 1), '°C') });
  const m = merge.mergeLocation([fmi, null, app], 'a', NOW);
  assert.strictEqual(m.channels.temp[40], null);
  assert.ok(Math.abs(m.channels.temp[41] - 10) < 1e-9);
});

test('an unknown unit makes the property count as missing', () => {
  const odd = envelope('odd', { hourly_wind_speed: numeric(YESTERDAY, hours(264, () => 3), 'beaufort') });
  const app = envelope('app', { hourly_wind_speed: numeric(YESTERDAY, hours(264, () => 4), 'm/s') });
  const m = merge.mergeLocation([odd, null, app], 'a', NOW);
  assert.strictEqual(m.sources.wind, 2);
});

test('wind direction follows the tier of the wind speed', () => {
  const t1 = envelope('t1', {
    hourly_wind_speed: numeric(YESTERDAY, hours(264, () => 3), 'm/s'),
    hourly_wind_direction: numeric(TODAY, hours(48, () => 90), '°'),
  });
  const app = envelope('app', { hourly_wind_direction: numeric(YESTERDAY, hours(264, () => 270), '°') });
  const m = merge.mergeLocation([t1, null, app], 'a', NOW);
  assert.strictEqual(m.sources.windDir, 0);
  assert.strictEqual(m.channels.windDir[30], 90);
});

test('missingFor: what the app plugin still has to serve', () => {
  const fmi = envelope('fmi', {
    hourly_temperature: numeric(YESTERDAY, hours(240, () => 1), '°C'),
    hourly_wind_speed: numeric(TODAY, hours(240, () => 1), 'm/s'),
  });
  const missing = merge.missingFor([fmi, null], 'a', NOW, OFFSET);
  assert.ok(!missing.includes('hourly_temperature'));
  assert.ok(missing.includes('hourly_wind_speed'), 'no history');
  assert.ok(missing.includes('hourly_uv_index'), 'absent');
});

test('pack: arrays, indicator and window trimmed to the first temperature', () => {
  const temps = hours(264, (i) => (i < 24 ? null : -3.6));
  const codes = hours(264, (i) => (i === 30 ? 'light_snow' : 'cloudy'));
  const thunder = hours(264, (i) => i === 31);
  const t1 = envelope('t1', {
    name: { shortText: { text: 'Helsinki' } },
    hourly_temperature: numeric(YESTERDAY, temps, '°C'),
    hourly_pressure: numeric(YESTERDAY, hours(264, () => 1013.25), 'hPa'),
    hourly_condition_code: { series: { start: YESTERDAY / 1000, stepSec: 3600, longText: { values: codes } } },
    hourly_thunder: { series: { start: YESTERDAY / 1000, stepSec: 3600, boolean: { values: thunder } } },
  });
  const m = merge.mergeLocation([t1], 'a', NOW);
  const msg = pack(m, 'a', NOW);
  assert.strictEqual(msg.TEMPERATURES.length, 216); // 240 hours from yesterday, less its 24 without data
  assert.strictEqual(msg.TEMPERATURES[0], 252); // -4 as a byte
  assert.strictEqual(msg.LOCAL_START_HOUR, 0);
  assert.strictEqual(msg.LOCAL_START_DAY, 28);
  assert.strictEqual(msg.CURRENT_INDEX, 12);
  assert.strictEqual(msg.WEATHER_INDICATOR[6], 1);
  assert.strictEqual(msg.WEATHER_INDICATOR[7], 2);
  assert.deepStrictEqual(msg.PRESSURE.slice(0, 2), [10133 & 0xFF, 10133 >> 8]);
  assert.strictEqual(msg.LOCATION_NAME, 'Helsinki');
  assert.strictEqual(msg.DATA_LOC, locationHash('a'));
  assert.ok(!msg.WIND_SPEED, 'no wind: key left out');
});

test('location hashes are 31-bit, non-zero and stable', () => {
  const h = locationHash('abc');
  assert.strictEqual(h, locationHash('abc'));
  assert.ok(h > 0 && h <= 0x7fffffff);
  assert.notStrictEqual(locationHash('abc'), locationHash('abd'));
});
