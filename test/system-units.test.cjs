const test = require('node:test');
const assert = require('node:assert');
const systemUnits = require('../src/pkjs/system-units.js');

function text(t) { return { shortText: { text: t } }; }

test('system units: preferences/units properties map to setting values', () => {
  const values = systemUnits.fromProperties({
    locale: text('en-US'), temperature: text('°F'), wind_speed: text('knots'),
    precipitation: text('in'), pressure: text('inHg'), distance: text('mi'), clock: text('12h'),
  });
  assert.deepStrictEqual(values, { TEMP_UNIT: 1, WIND_UNIT: 3, PRECIP_UNIT: 1, PRESSURE_UNIT: 1 });
  assert.deepStrictEqual(systemUnits.fromProperties({ temperature: text('°C'), wind_speed: text('km/h') }),
    { TEMP_UNIT: 0, WIND_UNIT: 1 });
  assert.deepStrictEqual(systemUnits.fromProperties({ temperature: text('kelvin') }), {});
  assert.deepStrictEqual(systemUnits.fromProperties(undefined), {});
});

test('system units: override app settings only when switched on', () => {
  const system = { TEMP_UNIT: 1, WIND_UNIT: 2 };
  const app = { TEMP_UNIT: 0, WIND_UNIT: 0, PRECIP_UNIT: 0 };
  assert.deepStrictEqual(systemUnits.apply(Object.assign({ USE_SYSTEM_UNITS: true }, app), system),
    { USE_SYSTEM_UNITS: true, TEMP_UNIT: 1, WIND_UNIT: 2, PRECIP_UNIT: 0 });
  assert.deepStrictEqual(systemUnits.apply(Object.assign({ USE_SYSTEM_UNITS: false }, app), system),
    { USE_SYSTEM_UNITS: false, TEMP_UNIT: 0, WIND_UNIT: 0, PRECIP_UNIT: 0 });
  // Unknown system values keep the app's own.
  assert.strictEqual(systemUnits.apply(Object.assign({ USE_SYSTEM_UNITS: true }, app), null).TEMP_UNIT, 0);
});
