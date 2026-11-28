/* Packs a merged location window (merge.js) into the watch app's AppMessage arrays. */

var sun = require('./sun');

var HOUR_MS = 3600 * 1000;
var SNOW_CODES = { light_snow: true, heavy_snow: true, rain_and_snow: true };

function present(v) {
  return v !== null && v !== undefined && !isNaN(v);
}

/** Byte per hour: [encode(value)] or [missing] for no value. */
function bytes(values, encode, missing) {
  return values.map(function (v) { return present(v) ? encode(v) : missing; });
}

function anyValue(values) {
  return values.some(function (v) { return v !== null && v !== undefined; });
}

/** Temperatures with gaps of missing hours filled in linearly (the watch has no "missing"). */
function fillGaps(values) {
  var out = values.slice();
  var last = -1;
  for (var i = 0; i < out.length; i++) {
    if (!present(out[i])) continue;
    if (last >= 0 && i - last > 1) {
      for (var j = last + 1; j < i; j++) out[j] = out[last] + (out[i] - out[last]) * (j - last) / (i - last);
    }
    last = i;
  }
  return out;
}

/** 32-bit-safe, non-zero hash of an instance id, for the watch (31 bits, so it survives int32). */
function locationHash(id) {
  var h = 0x811c9dc5;
  var s = String(id);
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  h = h & 0x7fffffff;
  return h === 0 ? 1 : h;
}

/** Hours [first, last] with a temperature, or null. */
function temperatureRange(temps) {
  var first = -1;
  var last = -1;
  for (var i = 0; i < temps.length; i++) {
    if (present(temps[i])) {
      if (first < 0) first = i;
      last = i;
    }
  }
  return first < 0 ? null : [first, last];
}

/**
 * The AppMessage for [merged] (merge.mergeLocation) at [nowMs], or null if it has no temperatures.
 * [id] is the location's instance id; [fallbackName] its name if no tier gave one.
 */
function pack(merged, id, nowMs, fallbackName) {
  var ch = merged.channels;
  if (!ch.temp) return null;
  var range = temperatureRange(ch.temp);
  if (!range) return null;
  var first = range[0];
  var count = range[1] - first + 1;
  var startMs = merged.startMs + first * HOUR_MS;
  function slice(values) { return values ? values.slice(first, first + count) : null; }

  var temps = fillGaps(slice(ch.temp)).map(function (t) {
    var v = Math.max(-128, Math.min(127, Math.round(t)));
    return v < 0 ? v + 256 : v;
  });
  var local = new Date(startMs + merged.offsetMin * 60000);
  var currentIndex = Math.max(0, Math.min(count - 1, Math.floor((nowMs - startMs) / HOUR_MS)));
  var msg = {
    STATUS: 1,
    TEMPERATURES: temps,
    PRECIPITATION: bytes(slice(ch.precip) || temps.map(function () { return null; }), function (p) {
      return Math.min(255, Math.ceil(Math.max(0, p) * 10));
    }, 0),
    LOCAL_START_HOUR: local.getUTCHours(),
    LOCAL_START_WEEKDAY: local.getUTCDay(),
    LOCAL_START_DAY: local.getUTCDate(),
    LOCAL_START_MONTH: local.getUTCMonth() + 1,
    CURRENT_INDEX: currentIndex,
    CURRENT_MINUTE: Math.max(0, Math.floor(((nowMs - startMs) % HOUR_MS) / 60000)),
    LOCATION_NAME: String(merged.name || fallbackName || 'Weather').substring(0, 32),
    DATA_LOC: locationHash(id),
  };

  var speed = slice(ch.wind);
  if (speed && anyValue(speed)) {
    msg.WIND_SPEED = bytes(speed, function (s) { return Math.min(254, Math.round(Math.max(0, s))); }, 255);
    var dir = slice(ch.windDir) || speed.map(function () { return null; });
    msg.WIND_DIRECTION = bytes(dir, function (d) {
      return Math.min(254, Math.round((((d % 360) + 360) % 360) / 360 * 254));
    }, 255);
  }
  var gust = slice(ch.gust);
  if (gust && anyValue(gust)) {
    msg.WIND_GUST = bytes(gust, function (g) { return Math.min(254, Math.round(Math.max(0, g))); }, 255);
  }
  var cloud = slice(ch.cloud);
  if (cloud && anyValue(cloud)) {
    msg.CLOUD_COVER = bytes(cloud, function (c) { return Math.max(0, Math.min(100, Math.round(c))); }, 255);
  }
  var uv = slice(ch.uv);
  if (uv && anyValue(uv)) {
    msg.UV_INDEX = bytes(uv, function (u) { return Math.max(0, Math.min(16, Math.round(u))); }, 255);
  }
  var humidity = slice(ch.humidity);
  if (humidity && anyValue(humidity)) {
    msg.RELATIVE_HUMIDITY = bytes(humidity, function (v) { return Math.max(0, Math.min(100, Math.round(v))); }, 255);
  }
  var pressure = slice(ch.pressure);
  if (pressure && anyValue(pressure)) {
    var packed = [];
    pressure.forEach(function (p) {
      var p10 = present(p) ? Math.max(0, Math.min(0xFFFE, Math.round(p * 10))) : 0xFFFF;
      packed.push(p10 & 0xFF);
      packed.push((p10 >> 8) & 0xFF);
    });
    msg.PRESSURE = packed;
  }
  var condition = slice(ch.condition);
  var thunder = slice(ch.thunder);
  if ((condition && anyValue(condition)) || (thunder && anyValue(thunder))) {
    var indicator = [];
    for (var i = 0; i < count; i++) {
      if (thunder && thunder[i] === true) indicator.push(2);
      else if (condition && SNOW_CODES[condition[i]]) indicator.push(1);
      else indicator.push(0);
    }
    if (indicator.some(function (v) { return v > 0; })) msg.WEATHER_INDICATOR = indicator;
  }
  if (merged.sun) {
    var encoded = sun.encode(merged.sun, startMs, count);
    msg.SUN_CONDITION = encoded.cond;
    msg.SUN_BOUNDARY_MIN = encoded.bmin;
  }
  return msg;
}

module.exports = { pack: pack, locationHash: locationHash };
