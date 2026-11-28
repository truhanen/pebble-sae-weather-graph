/*
 * Turns daily sun times (from the app's plugin) into the watch's per-hour encoding:
 *
 * SUN_CONDITION, per hour: the state at the hour's start, 0 = normal, 1 = golden hour (sun between
 *   -4° and +6°), 2 = dark (sun below -18°); or 100 + minute if the sun rises in the hour, 160 +
 *   minute if it sets.
 * SUN_BOUNDARY_MIN, per hour, the first of: golden hour starts (minute), golden hour ends
 *   (64 + minute), darkness starts (128 + minute), darkness ends (192 + minute); 255 for none.
 */

var HOUR_MS = 3600 * 1000;

var EVENTS = [
  ['daily_golden_morning_start', 'goldenOn'],
  ['daily_golden_evening_start', 'goldenOn'],
  ['daily_golden_morning_end', 'goldenOff'],
  ['daily_golden_evening_end', 'goldenOff'],
  ['daily_dark_start', 'darkOn'],
  ['daily_dark_end', 'darkOff'],
];
var BOUNDARY_BASE = { goldenOn: 0, goldenOff: 64, darkOn: 128, darkOff: 192 };
var BOUNDARY_ORDER = ['goldenOn', 'goldenOff', 'darkOn', 'darkOff'];

function minuteIn(t, hourStart) {
  return Math.max(0, Math.min(59, Math.round((t - hourStart) / 60000)));
}

/** { cond: [], bmin: [] } for [hours] hours from [startMs], from merge.js's sun data. */
function encode(sun, startMs, hours) {
  var events = [];
  EVENTS.forEach(function (pair) {
    (sun[pair[0]] || []).forEach(function (t) {
      if (typeof t === 'number') events.push({ t: t, type: pair[1] });
    });
  });
  events.sort(function (a, b) { return a.t - b.t; });
  var ticks = [];
  (sun.daily_sunrise || []).forEach(function (t) { if (typeof t === 'number') ticks.push({ t: t, base: 100 }); });
  (sun.daily_sunset || []).forEach(function (t) { if (typeof t === 'number') ticks.push({ t: t, base: 160 }); });

  var golden = !!(sun.daily_golden_at_start && sun.daily_golden_at_start[0]);
  var dark = !!(sun.daily_dark_at_start && sun.daily_dark_at_start[0]);
  var next = 0;
  function apply(type) {
    if (type === 'goldenOn') golden = true;
    else if (type === 'goldenOff') golden = false;
    else if (type === 'darkOn') dark = true;
    else if (type === 'darkOff') dark = false;
  }
  // Events before the data starts set the state from day 0's; skip them.
  while (next < events.length && events[next].t < sun.startMs) next++;

  var cond = [];
  var bmin = [];
  for (var h = 0; h < hours; h++) {
    var t0 = startMs + h * HOUR_MS;
    var t1 = t0 + HOUR_MS;
    while (next < events.length && events[next].t <= t0) apply(events[next++].type);
    var c = dark ? 2 : (golden ? 1 : 0);
    for (var k = 0; k < ticks.length; k++) {
      if (ticks[k].t >= t0 && ticks[k].t < t1) { c = ticks[k].base + minuteIn(ticks[k].t, t0); break; }
    }
    cond.push(c);
    var inHour = [];
    for (var j = next; j < events.length && events[j].t < t1; j++) inHour.push(events[j]);
    var b = 255;
    for (var o = 0; o < BOUNDARY_ORDER.length && b === 255; o++) {
      for (var e = 0; e < inHour.length; e++) {
        if (inHour[e].type === BOUNDARY_ORDER[o]) {
          b = BOUNDARY_BASE[inHour[e].type] + minuteIn(inHour[e].t, t0);
          break;
        }
      }
    }
    bmin.push(b);
  }
  return { cond: cond, bmin: bmin };
}

module.exports = { encode: encode };
