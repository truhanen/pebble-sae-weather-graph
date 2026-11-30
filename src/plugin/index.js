/* global Pebble, localStorage, navigator, fetch */
// Sae Weather Graph's own plugin. It fills in what the user's weather plugins leave out:
//
// - sae/location, one instance per weather location (the ids of preferences/weather_location):
//   - hourly weather from Open-Meteo, only the properties a request asks for, from the place's local
//     midnight yesterday, ~10 days ahead (property names and shapes as in weather/location);
//   - sun times worked out on the phone: sunrise/sunset, golden hour (sun between -4° and +6°) and
//     darkness (sun below -18°), as daily timestamp series like weather/location's daily_sunrise.
//
// The SDK bundles this file as it is (no require), so it has no dependencies.

var OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
var LOCATIONS = { category: 'preferences', item: 'weather_location' };
// The app's PebbleKit JS writes the weather locations here too, for runtimes without readSource.
var APP_LOCATIONS_KEY = 'sae.locations';
var FORECAST_PREFIX = 'plugin.forecast:';
var PLACE_PREFIX = 'plugin.place:';
var POSITION_KEY = 'plugin.position';

var HOUR_MS = 3600 * 1000;
var DAY_MS = 24 * HOUR_MS;
var FORECAST_TTL_MS = 30 * 60 * 1000;
var STALE_FORECAST_MS = 6 * HOUR_MS;
var PAST_DAYS = 1;
var FORECAST_DAYS = 10;
var SAMPLE_MS = 10 * 60 * 1000;

// Sun elevation thresholds [degrees].
var HORIZON = -0.833; // the upper limb on the horizon, with refraction
var GOLDEN_LOW = -4;
var GOLDEN_HIGH = 6;
var DARK = -18;

/** weather/location-style hourly properties: Open-Meteo variable, unit and how to shape a value. */
var HOURLY = {
  hourly_temperature: { om: 'temperature_2m', unit: '°C' },
  hourly_precipitation_amount: { om: 'precipitation', unit: 'mm' },
  hourly_wind_speed: { om: 'wind_speed_10m', unit: 'm/s' },
  hourly_wind_gust: { om: 'wind_gusts_10m', unit: 'm/s' },
  hourly_wind_direction: { om: 'wind_direction_10m', unit: '°', min: 0, max: 360 },
  hourly_cloud_cover: { om: 'cloud_cover', unit: '%', min: 0, max: 100 },
  hourly_humidity: { om: 'relative_humidity_2m', unit: '%', min: 0, max: 100 },
  hourly_pressure: { om: 'pressure_msl', unit: 'hPa' },
  // No min without max: the phone app drops a numericValue that has only one of them.
  hourly_uv_index: { om: 'uv_index' },
  hourly_condition_code: { om: 'weather_code', text: conditionCode },
  hourly_thunder: { om: 'weather_code', flag: isThunder },
};

/** Daily sun times: [threshold, true = the sun rising through it]. */
var SUN_TIMES = {
  daily_sunrise: [HORIZON, true],
  daily_sunset: [HORIZON, false],
  daily_golden_morning_start: [GOLDEN_LOW, true],
  daily_golden_morning_end: [GOLDEN_HIGH, true],
  daily_golden_evening_start: [GOLDEN_HIGH, false],
  daily_golden_evening_end: [GOLDEN_LOW, false],
  daily_dark_start: [DARK, false],
  daily_dark_end: [DARK, true],
};
/** Daily sun states at the day's local midnight. */
var SUN_STATES = {
  daily_golden_at_start: function (el) { return el >= GOLDEN_LOW && el <= GOLDEN_HIGH; },
  daily_dark_at_start: function (el) { return el < DARK; },
};

// ---------------------------------------------------------------- conditions

/** WMO weather code -> the standard weather/location condition_code. */
function conditionCode(code) {
  if (code === 0 || code === 1) return 'sun';
  if (code === 2) return 'partly_cloudy';
  if (code === 3 || code === 45 || code === 48) return 'cloudy';
  if (code === 56 || code === 57 || code === 66 || code === 67) return 'rain_and_snow';
  if (code === 51 || code === 53 || code === 55 || code === 61 || code === 80) return 'light_rain';
  if (code === 63 || code === 65 || code === 81 || code === 82) return 'heavy_rain';
  if (code === 71 || code === 77 || code === 85) return 'light_snow';
  if (code === 73 || code === 75 || code === 86) return 'heavy_snow';
  if (code >= 95 && code <= 99) return 'heavy_rain';
  return 'unknown';
}

function isThunder(code) {
  return code >= 95 && code <= 99;
}

// ---------------------------------------------------------------- sun

/** The sun's elevation [degrees] at [lat], [lon] and time [ms] (NOAA's simplified algorithm). */
function solarElevationDeg(latDeg, lonDeg, ms) {
  var JD = ms / 86400000.0 + 2440587.5;
  var T = (JD - 2451545.0) / 36525.0;
  var L0 = ((280.46646 + 36000.76983 * T) % 360 + 360) % 360;
  var M = ((357.52911 + 35999.05029 * T) % 360 + 360) % 360;
  var Mrad = M * Math.PI / 180;
  var C = (1.914602 - 0.004817 * T) * Math.sin(Mrad) +
    0.019993 * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);
  var sunLon = L0 + C;
  var omega = 125.04 - 1934.136 * T;
  var appLon = (sunLon - 0.00569 - 0.00478 * Math.sin(omega * Math.PI / 180)) * Math.PI / 180;
  var eps = (23.439291111 - 0.013004167 * T + 0.00256 * Math.cos(omega * Math.PI / 180)) * Math.PI / 180;
  var dec = Math.asin(Math.sin(eps) * Math.sin(appLon));
  var RA = Math.atan2(Math.cos(eps) * Math.sin(appLon), Math.cos(appLon));
  var JD0 = Math.floor(JD - 0.5) + 0.5;
  var T0 = (JD0 - 2451545.0) / 36525.0;
  var date = new Date(ms);
  var UT = date.getUTCHours() + date.getUTCMinutes() / 60.0 + date.getUTCSeconds() / 3600.0 +
    date.getUTCMilliseconds() / 3600000.0;
  var GMST = ((6.697374558 + 2400.0513369 * T0 + 1.00273790935 * UT) % 24 + 24) % 24;
  var HA = ((GMST * 15 + lonDeg - RA * 180 / Math.PI) % 360 + 360) % 360;
  if (HA > 180) HA -= 360;
  var latRad = latDeg * Math.PI / 180;
  var sinAlt = Math.sin(latRad) * Math.sin(dec) + Math.cos(latRad) * Math.cos(dec) * Math.cos(HA * Math.PI / 180);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * 180 / Math.PI;
}

/** When the elevation crosses [threshold] between [a] and [b] (ms), to the second. */
function bisect(lat, lon, threshold, a, b) {
  var below = solarElevationDeg(lat, lon, a) < threshold;
  while (b - a > 1000) {
    var mid = Math.floor((a + b) / 2);
    if ((solarElevationDeg(lat, lon, mid) < threshold) === below) a = mid;
    else b = mid;
  }
  return b;
}

/**
 * Sun properties over the local days starting at [starts] (ms), as daily series: each day's time
 * [epoch seconds] of each event, null if it doesn't happen, and the states at the day's start.
 *
 * An event comes about every 24 hours, give or take minutes, so when its time of day drifts across
 * midnight a day can see it twice. Events are given to days in time order, at most one each, a
 * second one going to the next day: the times stay exact, and none is lost inside the range.
 */
function sunProperties(lat, lon, starts, wanted) {
  var end = starts[starts.length - 1] + DAY_MS;
  var samples = [];
  for (var t = starts[0]; t < end; t += SAMPLE_MS) samples.push({ t: t, el: solarElevationDeg(lat, lon, t) });
  samples.push({ t: end, el: solarElevationDeg(lat, lon, end) });
  function dayOf(ms) {
    var d = 0;
    while (d + 1 < starts.length && starts[d + 1] <= ms) d++;
    return d;
  }
  var base = { start: Math.round(starts[0] / 1000), stepSec: 86400 };
  var properties = {};
  Object.keys(SUN_TIMES).forEach(function (name) {
    if (!wanted(name)) return;
    var threshold = SUN_TIMES[name][0];
    var rising = SUN_TIMES[name][1];
    var values = starts.map(function () { return null; });
    var next = 0;
    for (var i = 1; i < samples.length; i++) {
      var a = samples[i - 1];
      var b = samples[i];
      var crosses = rising ? (a.el < threshold && b.el >= threshold) : (a.el >= threshold && b.el < threshold);
      if (!crosses) continue;
      var at = bisect(lat, lon, threshold, a.t, b.t);
      if (at >= end) continue;
      var day = Math.max(dayOf(at), next);
      if (day >= values.length) break;
      values[day] = Math.round(at / 1000);
      next = day + 1;
    }
    if (values.every(function (v) { return v === null; })) return;
    properties[name] = { series: { start: base.start, stepSec: base.stepSec, timestamp: { values: values } } };
  });
  Object.keys(SUN_STATES).forEach(function (name) {
    if (!wanted(name)) return;
    var values = starts.map(function (start) { return SUN_STATES[name](solarElevationDeg(lat, lon, start)); });
    properties[name] = { series: { start: base.start, stepSec: base.stepSec, boolean: { values: values } } };
  });
  return properties;
}

// ---------------------------------------------------------------- storage

function load(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
}

function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.log('Could not store ' + key + ': ' + e);
  }
}

// ---------------------------------------------------------------- places

function currentPosition() {
  return new Promise(function (resolve, reject) {
    var saved = load(POSITION_KEY);
    function fallback(error) {
      if (saved && saved.latitude !== undefined) resolve(saved);
      else reject(error || new Error('no position'));
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      fallback(new Error('no geolocation'));
      return;
    }
    navigator.geolocation.getCurrentPosition(function (position) {
      var coords = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      store(POSITION_KEY, coords);
      resolve(coords);
    }, function (e) {
      fallback(new Error('geolocation failed: ' + ((e && e.message) || e)));
    }, { timeout: 10000, maximumAge: 10 * 60 * 1000 });
  });
}

function numberOf(property) {
  return property && property.numericValue && typeof property.numericValue.value === 'number'
    ? property.numericValue.value : null;
}

/** A preferences/weather_location instance as a place. */
function placeOf(instance) {
  var p = instance.properties || {};
  return {
    id: instance.instanceId,
    name: p.name && p.name.shortText ? p.name.shortText.text : 'Weather',
    current: !!(p.current && p.current.boolean && p.current.boolean.value),
    latitude: numberOf(p.latitude),
    longitude: numberOf(p.longitude),
  };
}

/** The user's weather locations, in their order, each with coordinates. */
async function places() {
  var list = null;
  if (typeof Pebble.readSource === 'function') {
    try {
      list = ((await Pebble.readSource(LOCATIONS)).instances || []).map(placeOf);
    } catch (e) {
      console.log('No weather locations from the phone (' + ((e && e.code) || e) + ')');
    }
  }
  if (!list || !list.length) list = load(APP_LOCATIONS_KEY);
  if (!list || !list.length) list = [{ id: 'current', name: 'Current location', current: true }];
  var resolved = await Promise.all(list.map(async function (place) {
    if (!place.current && typeof place.latitude === 'number' && typeof place.longitude === 'number') return place;
    try {
      var coords = await currentPosition();
      return { id: place.id, name: place.name, current: true, latitude: coords.latitude, longitude: coords.longitude };
    } catch (e) {
      console.log('No position for ' + place.name + ': ' + e.message);
      return null;
    }
  }));
  return resolved.filter(function (place) { return place; });
}

// ---------------------------------------------------------------- forecast

function placeKey(place) {
  return place.latitude.toFixed(2) + ',' + place.longitude.toFixed(2);
}

/** Open-Meteo's forecast for [place] with hourly [variables] (maybe none); cached. */
async function forecast(place, variables) {
  var key = FORECAST_PREFIX + placeKey(place) + '|' + variables.join(',');
  var saved = load(key);
  var now = Date.now();
  if (saved && now - saved.fetched < FORECAST_TTL_MS) return saved;
  var url = OPEN_METEO_URL + '?latitude=' + place.latitude.toFixed(4) + '&longitude=' + place.longitude.toFixed(4) +
    '&timezone=auto&timeformat=unixtime&wind_speed_unit=ms' +
    '&past_days=' + PAST_DAYS + '&forecast_days=' + FORECAST_DAYS + '&daily=daylight_duration' +
    (variables.length ? '&hourly=' + variables.join(',') : '');
  try {
    var response = await fetch(url);
    if (!response.ok) throw new Error('Open-Meteo returned ' + response.status);
    var body = await response.json();
    var fresh = {
      fetched: now,
      offsetMin: Math.round(body.utc_offset_seconds / 60),
      days: body.daily.time.map(function (t) { return t * 1000; }),
      hourly: body.hourly || null,
    };
    store(key, fresh);
    store(PLACE_PREFIX + placeKey(place), { offsetMin: fresh.offsetMin });
    return fresh;
  } catch (e) {
    if (saved && now - saved.fetched < STALE_FORECAST_MS) {
      console.log('Using the cached forecast for ' + place.name + ': ' + e);
      return saved;
    }
    throw e;
  }
}

/** The place's UTC offset [minutes] when Open-Meteo can't be reached. */
function fallbackOffset(place) {
  var saved = load(PLACE_PREFIX + placeKey(place));
  return saved && typeof saved.offsetMin === 'number' ? saved.offsetMin : -new Date().getTimezoneOffset();
}

/** Local midnights [ms] from yesterday's, for PAST_DAYS + FORECAST_DAYS days, at a fixed offset. */
function localDays(offsetMin) {
  var offsetMs = offsetMin * 60000;
  var today = Math.floor((Date.now() + offsetMs) / DAY_MS) * DAY_MS - offsetMs;
  var days = [];
  for (var i = -PAST_DAYS; i < FORECAST_DAYS; i++) days.push(today + i * DAY_MS);
  return days;
}

function hourlyProperty(spec, hourly) {
  var raw = hourly[spec.om];
  if (!raw) return null;
  var values = raw.map(function (v) {
    if (typeof v !== 'number') return null;
    if (spec.text) return spec.text(v);
    if (spec.flag) return spec.flag(v);
    return Math.round(v * 10) / 10;
  });
  if (values.every(function (v) { return v === null; })) return null;
  var series = { start: hourly.time[0], stepSec: 3600 };
  if (spec.text) {
    series.longText = { values: values };
  } else if (spec.flag) {
    series.boolean = { values: values };
  } else {
    var shape = { values: values };
    if (spec.unit) shape.unit = spec.unit;
    if (spec.min !== undefined) shape.min = spec.min;
    if (spec.max !== undefined) shape.max = spec.max;
    series.numericValue = shape;
  }
  return { series: series };
}

async function instanceFor(place, request) {
  var wanted = function (name) { return !request.properties || request.properties.indexOf(name) >= 0; };
  var hourlyNames = Object.keys(HOURLY).filter(wanted);
  var variables = [];
  hourlyNames.forEach(function (name) {
    if (variables.indexOf(HOURLY[name].om) < 0) variables.push(HOURLY[name].om);
  });
  variables.sort();

  var data = null;
  try {
    data = await forecast(place, variables);
  } catch (e) {
    console.log('Open-Meteo failed for ' + place.name + ': ' + e);
  }
  var offsetMin = data ? data.offsetMin : fallbackOffset(place);
  var properties = {
    name: { shortText: { text: place.name } },
    utc_offset: { numericValue: { value: offsetMin, unit: 'min' } },
  };
  if (data && data.hourly) {
    hourlyNames.forEach(function (name) {
      var property = hourlyProperty(HOURLY[name], data.hourly);
      if (property) properties[name] = property;
    });
  }
  var days = data ? data.days : localDays(offsetMin);
  var sun = sunProperties(place.latitude, place.longitude, days, wanted);
  Object.keys(sun).forEach(function (name) { properties[name] = sun[name]; });
  return { instanceId: place.id, properties: properties };
}

// ---------------------------------------------------------------- handler

Pebble.registerSourceHandler(async function (request, respond) {
  // So this runs again when the user changes their weather locations.
  if (typeof Pebble.subscribeSource === 'function') {
    try { Pebble.subscribeSource(LOCATIONS); } catch (e) { /* not essential */ }
  }
  var where;
  try {
    where = await places();
  } catch (e) {
    respond.error('PERMISSION_DENIED', (e && e.message) || 'no location');
    return;
  }
  if (!where.length) {
    respond.error('PERMISSION_DENIED', 'no position for any weather location');
    return;
  }
  var instances = (await Promise.all(where.map(function (place) {
    return instanceFor(place, request).catch(function (e) {
      console.error('Serving ' + place.name + ' failed: ' + e);
      return null;
    });
  }))).filter(function (instance) { return instance; });
  if (!instances.length) {
    respond.error('PLUGIN_UNAVAILABLE', 'no weather');
    return;
  }
  respond.data({ validUntilMs: Date.now() + FORECAST_TTL_MS, instances: instances });
});
