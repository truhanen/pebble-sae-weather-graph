/* global Pebble */
/*
 * The units set in the Pebble app (preferences/units), as the app's setting values.
 * Every property there is a shortText: temperature °C/°F, wind_speed km/h/mph/m/s/knots,
 * precipitation mm/in, pressure hPa/inHg. (The 12h/24h clock the watch reads itself.)
 */

var MAPS = {
  TEMP_UNIT: { prop: 'temperature', values: { '°c': 0, '°f': 1 } },
  WIND_UNIT: { prop: 'wind_speed', values: { 'm/s': 0, 'km/h': 1, 'mph': 2, 'knots': 3 } },
  PRECIP_UNIT: { prop: 'precipitation', values: { 'mm': 0, 'in': 1 } },
  PRESSURE_UNIT: { prop: 'pressure', values: { 'hpa': 0, 'inhg': 1 } },
};

var UNIT_KEYS = Object.keys(MAPS);

/** The setting values ({ TEMP_UNIT: 1, ... }) for a preferences/units instance's properties. */
function fromProperties(properties) {
  var out = {};
  Object.keys(MAPS).forEach(function (key) {
    var p = properties && properties[MAPS[key].prop];
    var text = p && p.shortText && p.shortText.text;
    if (typeof text !== 'string') return;
    var value = MAPS[key].values[text.trim().toLowerCase()];
    if (value !== undefined) out[key] = value;
  });
  return out;
}

/**
 * [settings] with the unit settings replaced by the system's [system] ones if USE_SYSTEM_UNITS is
 * on (a missing switch counts as on).
 */
function apply(settings, system) {
  var out = {};
  Object.keys(settings).forEach(function (k) { out[k] = settings[k]; });
  var on = settings.USE_SYSTEM_UNITS;
  if (!(on === undefined || on === true || on === 1 || on === '1')) return out;
  UNIT_KEYS.forEach(function (key) {
    if (system && system[key] !== undefined) out[key] = system[key];
  });
  return out;
}

/** Subscribes to preferences/units; calls [onChange](values) whenever they change. */
function subscribe(onChange) {
  var last = null;
  try {
    Pebble.subscribeToSource({
      category: 'preferences', item: 'units', limit: 1,
      onData: function (envelope) {
        var instance = (envelope.instances || [])[0];
        var values = fromProperties(instance && instance.properties);
        var signature = JSON.stringify(values);
        if (signature === last) return;
        last = signature;
        console.log('System units: ' + signature);
        onChange(values);
      },
      onError: function (err) {
        console.log('System units error: ' + ((err && err.code) || 'UNKNOWN'));
      },
    });
  } catch (e) {
    console.log('Subscribing to system units failed: ' + e);
  }
}

module.exports = { fromProperties: fromProperties, apply: apply, subscribe: subscribe };
