const test = require('node:test');
const assert = require('node:assert');
const { load, location, fetchReturning } = require('./harness.cjs');
const OM = require('./fixtures/om-helsinki.json');

const HOUR = 3600 * 1000;
const YESTERDAY = OM.daily.time[0] * 1000; // Helsinki's local midnight yesterday
const NOW = YESTERDAY + 36 * HOUR; // noon today
const HELSINKI = location('hel', 'Helsinki', 60.17, 24.94);
const SUN = ['daily_sunrise', 'daily_sunset', 'daily_golden_morning_start', 'daily_golden_morning_end',
  'daily_golden_evening_start', 'daily_golden_evening_end', 'daily_dark_start', 'daily_dark_end',
  'daily_golden_at_start', 'daily_dark_at_start'];

test('serves the requested hourly properties from yesterday, with units', async () => {
  const fetch = fetchReturning(OM);
  const plugin = load({ now: NOW, fetch, locations: [HELSINKI] });
  const { data } = await plugin.request({ category: 'sae', item: 'location',
    properties: ['name', 'utc_offset', 'hourly_temperature', 'hourly_wind_speed', 'hourly_thunder',
      'hourly_condition_code'] });
  assert.strictEqual(data.instances.length, 1);
  const p = data.instances[0].properties;
  assert.strictEqual(data.instances[0].instanceId, 'hel');
  assert.strictEqual(p.utc_offset.numericValue.value, 120);
  const temp = p.hourly_temperature.series;
  assert.strictEqual(temp.start * 1000, YESTERDAY);
  assert.strictEqual(temp.stepSec, 3600);
  assert.strictEqual(temp.numericValue.unit, '°C');
  assert.strictEqual(temp.numericValue.values.length, 264);
  assert.strictEqual(p.hourly_wind_speed.series.numericValue.unit, 'm/s');
  assert.ok(p.hourly_thunder.series.boolean.values.every((v) => v === true || v === false || v === null));
  assert.ok(typeof p.hourly_condition_code.series.longText.values[0] === 'string');
  // Only what was asked for: no sun, no pressure.
  assert.ok(!p.hourly_pressure && !p.daily_sunrise);
  // Only the variables asked for go to Open-Meteo.
  assert.match(fetch.urls[0], /hourly=temperature_2m,weather_code,wind_speed_10m(&|$)/);
  assert.match(fetch.urls[0], /past_days=1/);
});

test('sun times only: no hourly variables requested from Open-Meteo', async () => {
  const fetch = fetchReturning(OM);
  const plugin = load({ now: NOW, fetch, locations: [HELSINKI] });
  const { data } = await plugin.request({ category: 'sae', item: 'location', properties: ['name'].concat(SUN) });
  const p = data.instances[0].properties;
  assert.doesNotMatch(fetch.urls[0], /hourly=/);
  SUN.forEach((name) => assert.ok(p[name], name));
  const rise = p.daily_sunrise.series;
  assert.strictEqual(rise.start * 1000, YESTERDAY);
  assert.strictEqual(rise.stepSec, 86400);
  assert.strictEqual(rise.timestamp.values.length, 11);
  // Late November in Helsinki: sunrise around 08:50 local (06:50 UTC), sunset around 15:20 local.
  const today = new Date(rise.timestamp.values[1] * 1000);
  assert.strictEqual(today.getUTCHours(), 6);
  const set = new Date(p.daily_sunset.series.timestamp.values[1] * 1000);
  assert.strictEqual(set.getUTCHours(), 13);
  // Darkness at midnight in November, no golden hour at midnight.
  assert.strictEqual(p.daily_dark_at_start.series.boolean.values[1], true);
  assert.strictEqual(p.daily_golden_at_start.series.boolean.values[1], false);
});

test('polar night and midnight sun: no sunrise/sunset, states tell which', async () => {
  const tromso = location('tos', 'Tromsø', 69.65, 18.96);
  // Polar night (December), offline: the phone's offset and fixed days are used.
  let plugin = load({ now: Date.UTC(2026, 11, 20, 12), locations: [tromso] });
  let p = (await plugin.request({ category: 'sae', item: 'location', properties: SUN })).data.instances[0].properties;
  assert.ok(!p.daily_sunrise, 'no sunrise in polar night');
  assert.ok(!p.daily_sunset);
  assert.ok(p.daily_golden_at_start.series.boolean.values.every((v) => v === false));
  // Midsummer: the sun never sets, never dark.
  plugin = load({ now: Date.UTC(2027, 5, 21, 12), locations: [tromso] });
  p = (await plugin.request({ category: 'sae', item: 'location', properties: SUN })).data.instances[0].properties;
  assert.ok(!p.daily_sunset);
  assert.ok(!p.daily_dark_start);
  assert.ok(p.daily_dark_at_start.series.boolean.values.every((v) => v === false));
});

test('locations: readSource, else the list the app stored, else the phone position', async () => {
  const storage = new Map([['sae.locations', JSON.stringify([{ id: 'x', name: 'Stored', latitude: 60, longitude: 25 }])]]);
  let plugin = load({ now: NOW, storage });
  let result = await plugin.request({ category: 'sae', item: 'location', properties: ['name'] });
  assert.deepStrictEqual(result.data.instances.map((i) => i.instanceId), ['x']);
  plugin = load({ now: NOW, position: { latitude: 60.2, longitude: 24.9 } });
  result = await plugin.request({ category: 'sae', item: 'location', properties: ['name'] });
  assert.deepStrictEqual(result.data.instances.map((i) => i.instanceId), ['current']);
  plugin = load({ now: NOW });
  result = await plugin.request({ category: 'sae', item: 'location', properties: ['name'] });
  assert.strictEqual(result.error, 'PERMISSION_DENIED');
});

test('Open-Meteo down: sun times are still served, hourly weather is left out', async () => {
  const plugin = load({ now: NOW, locations: [HELSINKI] });
  const { data } = await plugin.request({ category: 'sae', item: 'location',
    properties: ['hourly_temperature', 'utc_offset'].concat(SUN) });
  const p = data.instances[0].properties;
  assert.ok(!p.hourly_temperature);
  assert.ok(p.daily_sunrise);
});

test('numericValues carry min and max as a pair, as the phone app requires', async () => {
  const plugin = load({ now: NOW, fetch: fetchReturning(OM), locations: [HELSINKI] });
  const { data } = await plugin.request({ category: 'sae', item: 'location' });
  const p = data.instances[0].properties;
  assert.ok(p.hourly_uv_index, 'UV is served');
  for (const [name, property] of Object.entries(p)) {
    const numeric = property.numericValue || (property.series && property.series.numericValue);
    if (!numeric) continue;
    assert.strictEqual('min' in numeric, 'max' in numeric, name + ': min and max come as a pair');
  }
});
