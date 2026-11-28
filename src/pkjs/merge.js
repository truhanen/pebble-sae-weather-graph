/*
 * Merges weather from plugin tiers into one hourly window per location.
 *
 * Tiers come in order: the user's preferred weather/location plugin, the built-in one, and the
 * app's own plugin (sae/location). For each location and channel:
 *  1. The first tier whose series covers now through REQUIRED_AHEAD_H hours ahead is used (if none
 *     does, the one reaching furthest ahead). Its series fills the window, nulls included.
 *  2. Hours of the window before that series starts (yesterday, typically) come from the other
 *     tiers, in order.
 * Sun data comes whole from the first tier with the full set of sun properties.
 */

var units = require('./units');

var HOUR_MS = 3600 * 1000;
var DAY_MS = 24 * HOUR_MS;
var WINDOW_HOURS = 240;
var REQUIRED_AHEAD_H = 120; // the 5-day view

/** Hourly channels: [watch channel, property, kind of value]. */
var CHANNELS = [
  { key: 'temp', prop: 'hourly_temperature', kind: 'temperature' },
  { key: 'precip', prop: 'hourly_precipitation_amount', kind: 'length' },
  { key: 'wind', prop: 'hourly_wind_speed', kind: 'speed' },
  // Direction comes from the tier the speed came from, when it has one.
  { key: 'windDir', prop: 'hourly_wind_direction', kind: 'angle', pairedWith: 'wind' },
  { key: 'gust', prop: 'hourly_wind_gust', kind: 'speed' },
  { key: 'cloud', prop: 'hourly_cloud_cover', kind: 'percent' },
  { key: 'humidity', prop: 'hourly_humidity', kind: 'percent' },
  { key: 'pressure', prop: 'hourly_pressure', kind: 'pressure' },
  { key: 'uv', prop: 'hourly_uv_index', kind: 'none' },
  { key: 'condition', prop: 'hourly_condition_code', kind: 'text' },
  { key: 'thunder', prop: 'hourly_thunder', kind: 'flag' },
];

var SUN_PROPS = [
  'daily_sunrise', 'daily_sunset',
  'daily_golden_morning_start', 'daily_golden_morning_end',
  'daily_golden_evening_start', 'daily_golden_evening_end',
  'daily_dark_start', 'daily_dark_end',
  'daily_golden_at_start', 'daily_dark_at_start',
];
var SUN_STATE_PROPS = ['daily_golden_at_start', 'daily_dark_at_start'];

/** What the app asks weather/location plugins for. */
var WEATHER_PROPS = ['name', 'utc_offset'].concat(CHANNELS.map(function (c) { return c.prop; }));

var warned = {};
function warnOnce(message) {
  if (warned[message]) return;
  warned[message] = true;
  console.log(message);
}

/**
 * A property's hourly series as { startMs, values } in the app's units, or null if it has none
 * this app can read.
 */
function readSeries(property, kind, name) {
  var series = property && property.series;
  if (!series || typeof series.start !== 'number' || series.stepSec !== 3600) return null;
  var values;
  if (kind === 'text') {
    var text = series.longText || series.shortText;
    if (!text || !text.values) return null;
    values = text.values.map(function (v) { return typeof v === 'string' ? v : null; });
  } else if (kind === 'flag') {
    if (series.boolean && series.boolean.values) {
      values = series.boolean.values.map(function (v) { return typeof v === 'boolean' ? v : null; });
    } else if (series.numericValue && series.numericValue.values) {
      values = series.numericValue.values.map(function (v) { return typeof v === 'number' ? v >= 0.5 : null; });
    } else {
      return null;
    }
  } else {
    var numeric = series.numericValue;
    if (!numeric || !numeric.values) return null;
    var convert = units.converter(kind, numeric.unit);
    if (!convert) {
      warnOnce('Unknown unit "' + numeric.unit + '" for ' + name + '; ignoring it');
      return null;
    }
    values = numeric.values.map(function (v) { return typeof v === 'number' && isFinite(v) ? convert(v) : null; });
  }
  if (values.every(function (v) { return v === null; })) return null;
  return { startMs: series.start * 1000, values: values };
}

/** The last hour [ms] of [series] with a value, plus one hour. */
function seriesEnd(series) {
  for (var i = series.values.length - 1; i >= 0; i--) {
    if (series.values[i] !== null) return series.startMs + (i + 1) * HOUR_MS;
  }
  return series.startMs;
}

function instanceIn(envelope, id) {
  if (!envelope || !envelope.instances) return null;
  for (var i = 0; i < envelope.instances.length; i++) {
    if (envelope.instances[i].instanceId === id) return envelope.instances[i];
  }
  return null;
}

/** Each tier's series of [channel] for location [id]: [{ tier, series }] in tier order. */
function candidates(tiers, id, channel) {
  var out = [];
  tiers.forEach(function (tier, t) {
    var instance = instanceIn(tier, id);
    var property = instance && instance.properties && instance.properties[channel.prop];
    var series = property ? readSeries(property, channel.kind, channel.prop) : null;
    if (series) out.push({ tier: t, series: series });
  });
  return out;
}

/** Whether [series] covers now through REQUIRED_AHEAD_H hours ahead. */
function sufficient(series, nowMs) {
  var hour = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  return series.startMs <= hour && seriesEnd(series) >= hour + REQUIRED_AHEAD_H * HOUR_MS;
}

/** The candidate rule 1 picks, or null. */
function choose(list, nowMs) {
  for (var i = 0; i < list.length; i++) {
    if (sufficient(list[i].series, nowMs)) return list[i];
  }
  var best = null;
  list.forEach(function (c) {
    if (seriesEnd(c.series) > nowMs && (!best || seriesEnd(c.series) > seriesEnd(best.series))) best = c;
  });
  return best;
}

function numberProperty(instance, name) {
  var p = instance && instance.properties && instance.properties[name];
  return p && p.numericValue && typeof p.numericValue.value === 'number' ? p.numericValue.value : null;
}

function textProperty(instance, name) {
  var p = instance && instance.properties && instance.properties[name];
  if (!p) return null;
  var shape = p.shortText || p.longText;
  return shape && typeof shape.text === 'string' ? shape.text : null;
}

/** The place's UTC offset [minutes] from the first tier that has it. */
function offsetOf(tiers, id, fallbackMin) {
  for (var t = 0; t < tiers.length; t++) {
    var offset = numberProperty(instanceIn(tiers[t], id), 'utc_offset');
    if (offset !== null) return offset;
  }
  return fallbackMin;
}

/** Local midnight yesterday [ms] at [offsetMin]. */
function windowStart(nowMs, offsetMin) {
  var offsetMs = offsetMin * 60000;
  return Math.floor((nowMs + offsetMs) / DAY_MS) * DAY_MS - offsetMs - DAY_MS;
}

/** Sun data for location [id] from the first tier with all of it, as times in ms. */
function sunOf(tiers, id) {
  for (var t = 0; t < tiers.length; t++) {
    var instance = instanceIn(tiers[t], id);
    var p = instance && instance.properties;
    if (!p) continue;
    var complete = SUN_STATE_PROPS.every(function (name) {
      return p[name] && p[name].series && p[name].series.boolean;
    });
    if (!complete) continue;
    var base = p.daily_golden_at_start.series;
    var sun = { tier: t, startMs: base.start * 1000, stepMs: base.stepSec * 1000 };
    SUN_PROPS.forEach(function (name) {
      var series = p[name] && p[name].series;
      if (SUN_STATE_PROPS.indexOf(name) >= 0) {
        sun[name] = series.boolean.values.slice();
      } else {
        sun[name] = series && series.timestamp && series.timestamp.values
          ? series.timestamp.values.map(function (v) { return typeof v === 'number' ? v * 1000 : null; })
          : [];
      }
    });
    return sun;
  }
  return null;
}

/**
 * Location [id]'s window: { startMs, offsetMin, name, channels: {key: values[WINDOW_HOURS]},
 * sources: {key: tier index}, sun }. [tiers] are envelopes (or null) in tier order.
 */
function mergeLocation(tiers, id, nowMs, options) {
  options = options || {};
  var fallbackOffset = options.fallbackOffsetMin !== undefined
    ? options.fallbackOffsetMin : -new Date(nowMs).getTimezoneOffset();
  var offsetMin = offsetOf(tiers, id, fallbackOffset);
  var start = windowStart(nowMs, offsetMin);
  var result = { startMs: start, offsetMin: offsetMin, name: null, channels: {}, sources: {}, sun: null };

  for (var t = 0; t < tiers.length && !result.name; t++) {
    result.name = textProperty(instanceIn(tiers[t], id), 'name');
  }

  CHANNELS.forEach(function (channel) {
    var list = candidates(tiers, id, channel);
    var chosen = null;
    if (channel.pairedWith && result.sources[channel.pairedWith] !== undefined) {
      var pairTier = result.sources[channel.pairedWith];
      chosen = list.filter(function (c) { return c.tier === pairTier; })[0] || null;
    }
    if (!chosen) chosen = choose(list, nowMs);
    if (!chosen) return;
    var values = [];
    for (var h = 0; h < WINDOW_HOURS; h++) values.push(null);
    // Rule 1: the chosen series, over its own range.
    var chosenFrom = chosen.series.startMs;
    var chosenTo = chosen.series.startMs + chosen.series.values.length * HOUR_MS;
    for (h = 0; h < WINDOW_HOURS; h++) {
      var at = start + h * HOUR_MS;
      if (at >= chosenFrom && at < chosenTo) values[h] = chosen.series.values[(at - chosenFrom) / HOUR_MS];
    }
    // Rule 2: hours before it, from the other tiers in order.
    list.forEach(function (other) {
      if (other === chosen) return;
      for (var i = 0; i < WINDOW_HOURS; i++) {
        var when = start + i * HOUR_MS;
        if (when >= chosenFrom || values[i] !== null) continue;
        var k = (when - other.series.startMs) / HOUR_MS;
        if (k >= 0 && k < other.series.values.length && other.series.values[k] !== null) {
          values[i] = other.series.values[k];
        }
      }
    });
    result.channels[channel.key] = values;
    result.sources[channel.key] = chosen.tier;
  });

  result.sun = sunOf(tiers, id);
  return result;
}

/**
 * The weather properties location [id] still needs from the app's own plugin, given the tiers
 * before it: those no earlier tier covers well enough, or doesn't cover from the window's start.
 */
function missingFor(earlierTiers, id, nowMs, fallbackOffsetMin) {
  var start = windowStart(nowMs, offsetOf(earlierTiers, id, fallbackOffsetMin));
  return CHANNELS.filter(function (channel) {
    var chosen = choose(candidates(earlierTiers, id, channel), nowMs);
    return !chosen || !sufficient(chosen.series, nowMs) || chosen.series.startMs > start;
  }).map(function (channel) { return channel.prop; });
}

module.exports = {
  CHANNELS: CHANNELS,
  SUN_PROPS: SUN_PROPS,
  WEATHER_PROPS: WEATHER_PROPS,
  WINDOW_HOURS: WINDOW_HOURS,
  HOUR_MS: HOUR_MS,
  readSeries: readSeries,
  mergeLocation: mergeLocation,
  missingFor: missingFor,
  windowStart: windowStart,
};
