const test = require('node:test');
const assert = require('node:assert');

global.Pebble = {};
global.localStorage = { getItem: () => null, setItem() {} };
const { Weather } = require('../src/pkjs/weather.js');

function named(id, name) {
  return { instanceId: id, properties: { name: { shortText: { text: name } } } };
}

test('in the menu the current location reads "Current (<place>)", others their own name', () => {
  const w = new Weather(() => {});
  w.prefLocations = [
    { id: 'cur', name: 'Jyväskylä', current: true },
    { id: 'hel', name: 'Helsinki', current: false },
  ];
  assert.deepStrictEqual(w.locations().map((l) => l.name), ['Current (Jyväskylä)', 'Helsinki']);
  // A plugin's name for the phone's position wins over the weather location's.
  w.tiers[0].envelope = { instances: [named('cur', 'Jyväskylä, Kortepohja')] };
  assert.strictEqual(w.locations()[0].name, 'Current (Jyväskylä, Kortepohja)');
  // A generic name isn't wrapped.
  w.tiers[0].envelope = { instances: [named('cur', 'Current location')] };
  assert.strictEqual(w.locations()[0].name, 'Current location');
});

test('the header shows the current location by its place name only', () => {
  const w = new Weather(() => {});
  w.prefLocations = [{ id: 'cur', name: 'Jyväskylä', current: true }];
  const yesterday = Math.floor(Date.now() / 86400000) * 86400000 - 86400000;
  const temps = Array.from({ length: 264 }, () => 1);
  w.tiers[2].envelope = { instances: [{ instanceId: 'cur', properties: {
    utc_offset: { numericValue: { value: 0, unit: 'min' } },
    hourly_temperature: { series: { start: yesterday / 1000, stepSec: 3600, numericValue: { values: temps, unit: '°C' } } },
  } }] };
  assert.strictEqual(w.message('cur').LOCATION_NAME, 'Jyväskylä');
  assert.strictEqual(w.locations()[0].name, 'Current (Jyväskylä)');
});

test('with no locations known, the app plugin keeps serving everything', () => {
  const w = new Weather(() => {});
  w.appProps = ['name', 'hourly_temperature'];
  w.tiers[0].settled = true;
  w.tiers[1].settled = true;
  w.tiers[0].error = 'PERMISSION_DENIED';
  let resubscribed = false;
  w.subscribeApp = () => { resubscribed = true; };
  w.updateAppProperties();
  assert.strictEqual(resubscribed, false);
});
