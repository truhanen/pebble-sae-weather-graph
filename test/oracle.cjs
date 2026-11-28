// The sun encoding of versions before 2.0 (src/pkjs/index.js), kept as a reference for the new one.

function solarElevationDeg(latDeg, lonDeg, date) {
  var JD = date.getTime() / 86400000.0 + 2440587.5;
  var T = (JD - 2451545.0) / 36525.0;
  var L0 = ((280.46646 + 36000.76983 * T) % 360 + 360) % 360;
  var M = ((357.52911 + 35999.05029 * T) % 360 + 360) % 360;
  var Mrad = M * Math.PI / 180;
  var C = (1.914602 - 0.004817 * T) * Math.sin(Mrad) + 0.019993 * Math.sin(2 * Mrad) + 0.000289 * Math.sin(3 * Mrad);
  var sunLon = L0 + C;
  var omega = 125.04 - 1934.136 * T;
  var appLon = (sunLon - 0.00569 - 0.00478 * Math.sin(omega * Math.PI / 180)) * Math.PI / 180;
  var eps = (23.439291111 - 0.013004167 * T + 0.00256 * Math.cos(omega * Math.PI / 180)) * Math.PI / 180;
  var dec = Math.asin(Math.sin(eps) * Math.sin(appLon));
  var RA = Math.atan2(Math.cos(eps) * Math.sin(appLon), Math.cos(appLon));
  var JD0 = Math.floor(JD - 0.5) + 0.5;
  var T0 = (JD0 - 2451545.0) / 36525.0;
  var UT = date.getUTCHours() + date.getUTCMinutes() / 60.0 + date.getUTCSeconds() / 3600.0;
  var GMST = ((6.697374558 + 2400.0513369 * T0 + 1.00273790935 * UT) % 24 + 24) % 24;
  var HA = ((GMST * 15 + lonDeg - RA * 180 / Math.PI) % 360 + 360) % 360;
  if (HA > 180) HA -= 360;
  var latRad = latDeg * Math.PI / 180;
  var sinAlt = Math.sin(latRad) * Math.sin(dec) + Math.cos(latRad) * Math.cos(dec) * Math.cos(HA * Math.PI / 180);
  return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * 180 / Math.PI;
}

function elToSunCond(el) {
  if (el < -18) return 2;
  if (el >= -4 && el <= 6) return 1;
  return 0;
}

function sunConditionWithTick(lat, lon, startMs, i) {
  var el0 = solarElevationDeg(lat, lon, new Date(startMs + i * 3600000));
  var el1 = solarElevationDeg(lat, lon, new Date(startMs + (i + 1) * 3600000));
  var cond = elToSunCond(el0);
  var HORIZON = -0.833;
  function crossMin(thr) { return Math.max(0, Math.min(59, Math.round((thr - el0) / (el1 - el0) * 60))); }
  if (cond === 1) {
    if (el0 < HORIZON && el1 >= HORIZON) return 100 + crossMin(HORIZON);
    if (el0 >= HORIZON && el1 < HORIZON) return 160 + crossMin(HORIZON);
  } else {
    if (el0 < -4 && el1 >= -4 && el1 > HORIZON) return 100 + crossMin(HORIZON);
    if (el0 > 6 && el1 <= 6 && el1 < HORIZON) return 160 + crossMin(HORIZON);
  }
  return cond;
}

function sunBoundaryMin(lat, lon, startMs, i) {
  var el0 = solarElevationDeg(lat, lon, new Date(startMs + i * 3600000));
  var el1 = solarElevationDeg(lat, lon, new Date(startMs + (i + 1) * 3600000));
  function crossMin(thr) { return Math.max(0, Math.min(59, Math.round((thr - el0) / (el1 - el0) * 60))); }
  if (el1 - el0 === 0) return 255;
  if (el0 < -4 && el1 >= -4) return crossMin(-4);
  if (el0 > 6 && el1 <= 6 && el1 >= -4) return crossMin(6);
  if (el0 <= 6 && el0 >= -4 && el1 > 6) return 64 + crossMin(6);
  if (el0 >= -4 && el0 <= 6 && el1 < -4) return 64 + crossMin(-4);
  if (el0 > -18 && el1 <= -18) return 128 + crossMin(-18);
  if (el0 <= -18 && el1 > -18) return 192 + crossMin(-18);
  return 255;
}

module.exports = { sunConditionWithTick, sunBoundaryMin };
