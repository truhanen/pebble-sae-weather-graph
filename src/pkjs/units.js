/* Converts plugin readings to the units the watch app works in, by their `unit` string. */

var LINEAR = {
  speed: { 'm/s': 1, 'km/h': 1 / 3.6, 'kmh': 1 / 3.6, 'kph': 1 / 3.6, 'mph': 0.44704,
           'knots': 0.514444, 'knot': 0.514444, 'kn': 0.514444, 'kt': 0.514444, 'kts': 0.514444 },
  length: { 'mm': 1, 'cm': 10, 'in': 25.4, 'inch': 25.4, 'inches': 25.4 },
  pressure: { 'hpa': 1, 'mbar': 1, 'mb': 1, 'kpa': 10, 'pa': 0.01, 'inhg': 33.8639, 'mmhg': 1.333224,
              'bar': 1000 },
  percent: { '%': 1 },
  angle: { '°': 1, 'deg': 1, 'degrees': 1 },
  minutes: { 'min': 1, 'minutes': 1 },
};

var TEMPERATURE = {
  '°c': function (v) { return v; },
  'c': function (v) { return v; },
  '℃': function (v) { return v; },
  '°f': function (v) { return (v - 32) * 5 / 9; },
  'f': function (v) { return (v - 32) * 5 / 9; },
  '℉': function (v) { return (v - 32) * 5 / 9; },
  'k': function (v) { return v - 273.15; },
};

function identity(v) { return v; }

/**
 * A function converting a reading of [kind] in [unit] to the app's unit (°C, m/s, mm, hPa, %, °),
 * or null if the unit isn't known. A missing unit is taken to be the app's own.
 * Kinds: temperature, speed, length, pressure, percent, angle, minutes, none.
 */
function converter(kind, unit) {
  if (kind === 'none' || unit === undefined || unit === null || unit === '') return identity;
  var key = String(unit).trim().toLowerCase();
  if (kind === 'temperature') {
    var fn = TEMPERATURE[key] || TEMPERATURE[key.replace(/^°\s*/, '°')];
    return fn || null;
  }
  var table = LINEAR[kind];
  if (!table) return null;
  var factor = table[key] !== undefined ? table[key] : table[key.replace(/\s+/g, '')];
  if (factor === undefined) return null;
  return factor === 1 ? identity : function (v) { return v * factor; };
}

module.exports = { converter: converter };
