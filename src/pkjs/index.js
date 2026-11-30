/* global Pebble */

var Clay = require('pebble-clay');
var clayConfig = require('./config');
var systemUnits = require('./system-units');

/* The Pebble app's units (preferences/units) as setting values, once read. */
var systemSettings = null;
/* Passed to the config page as clayConfig.meta.userData (Clay copies it when the page opens). */
var clayUserData = { system: null };

var clay = new Clay(clayConfig, function() {
  var clayConfig = this;

  clayConfig.on(clayConfig.EVENTS.AFTER_BUILD, function() {
    /* Sections in the style of the Aika watchface's config page: each section is a Clay
       section card whose heading bar folds it (one open at a time, all folded at first),
       with a ▸/▾ mark before the title. Description texts are small and inset like Clay's
       own components. */
    var style = document.createElement('style');
    style.textContent =
      '.component-heading { cursor: pointer; background: #2b2b2b; margin: 0; padding: 8px;' +
      ' border-top: 1px solid #000; -webkit-user-select: none; user-select: none; }' +
      '.component-heading h1, .component-heading h2, .component-heading h3,' +
      ' .component-heading h4, .component-heading h5, .component-heading h6 { margin: 0; }' +
      '.component-heading:active { background: #3a3a3a; }' +
      '.component.sae-collapsed { display: none !important; }' +
      '.component-text { padding-left: 0.75rem !important; padding-right: 0.75rem !important;' +
      ' box-sizing: border-box; }' +
      '.component-text p { font-size: 0.8rem; line-height: 1.4; color: #bbb; margin: 0; }' +
      '.component-text b { color: #fff; }';
    document.head.appendChild(style);

    var groups = [];
    Array.prototype.forEach.call(document.querySelectorAll('.component-heading'), function(heading) {
      var target = heading.querySelector('[data-manipulator-target]') || heading.firstElementChild || heading;
      var members = [];
      for (var el = heading.nextElementSibling; el && !el.classList.contains('component-heading');
           el = el.nextElementSibling) {
        if (el.classList.contains('component') && !el.classList.contains('component-submit')) members.push(el);
      }
      groups.push({ heading: heading, target: target, label: target.textContent.trim(), members: members });
    });
    var openIndex = -1;
    function applySections() {
      groups.forEach(function(grp, i) {
        var open = i === openIndex;
        grp.target.innerHTML = (open ? '\u25BE ' : '\u25B8 ') + grp.label;
        grp.members.forEach(function(m) { m.classList.toggle('sae-collapsed', !open); });
      });
    }
    groups.forEach(function(grp, i) {
      grp.heading.addEventListener('click', function() {
        openIndex = openIndex === i ? -1 : i;
        applySections();
      });
    });
    applySections();

    /* With "Use the Pebble app's units" on, hide the app's own choices and
       say what the Pebble app has set. */
    var system = (clayConfig.meta && clayConfig.meta.userData && clayConfig.meta.userData.system) || {};
    var LABELS = {
      TEMP_UNIT: ['°C', '°F'],
      WIND_UNIT: ['m/s', 'km/h', 'mph', 'knots'],
      PRECIP_UNIT: ['mm', 'inch'],
      PRESSURE_UNIT: ['hPa', 'inHg', 'mmHg', 'bar']
    };
    function current(keys) {
      var parts = [];
      keys.forEach(function(key) {
        if (system[key] !== undefined && LABELS[key][system[key]]) parts.push(LABELS[key][system[key]]);
      });
      return parts.length ? ' Now set there: <b>' + parts.join(', ') + '</b>.' : '';
    }
    function bindSystemSwitch(switchKey, helpId, keys) {
      var sw = clayConfig.getItemByMessageKey(switchKey);
      var help = clayConfig.getItemById(helpId);
      if (!sw) return;
      if (help) help.set(help.get() + current(keys));
      function refresh() {
        var on = !!sw.get();
        keys.forEach(function(key) {
          var item = clayConfig.getItemByMessageKey(key);
          if (item) { if (on) item.hide(); else item.show(); }
        });
        if (help) { if (on) help.show(); else help.hide(); }
      }
      sw.on('change', refresh);
      refresh();
    }
    bindSystemSwitch('USE_SYSTEM_UNITS', 'SYSTEM_UNITS_HELP',
      ['TEMP_UNIT', 'WIND_UNIT', 'PRECIP_UNIT', 'PRESSURE_UNIT']);

    /* Inline layout for cache max age input */
    var cacheItem = clayConfig.getItemByMessageKey('CACHE_MAX_AGE_HOURS');
    if (cacheItem) {
      var cacheLbl = cacheItem.$element[0].querySelector('label.tap-highlight');
      if (cacheLbl) {
        cacheLbl.style.cssText = 'display:flex;align-items:center;padding:8px 12px;';
        var cacheLabelSpan = cacheLbl.querySelector('.label');
        if (cacheLabelSpan) {
          cacheLabelSpan.style.cssText = 'flex-shrink:0;padding:0;margin-right:10px;white-space:nowrap;';
        }
        var cacheInputSpan = cacheLbl.querySelector('.input');
        if (cacheInputSpan) {
          cacheInputSpan.style.cssText = 'flex:1;min-width:0;margin:0;';
          var cacheInput = cacheInputSpan.querySelector('input');
          if (cacheInput) cacheInput.style.textAlign = 'right';
        }
      }
    }

    /* Side-by-side 1d/5d toggles for each data selection item */
    var pairs = [
      ['SHOW_CLOUD_Z1',        'SHOW_CLOUD_Z5',        'Cloud cover'],
      ['SHOW_PRECIP_Z1',       'SHOW_PRECIP_Z5',       'Precipitation'],
      ['SHOW_WEATHER_IND_Z1',  'SHOW_WEATHER_IND_Z5',  'Snow & lightning'],
      ['SHOW_HUMIDITY_Z1',     'SHOW_HUMIDITY_Z5',     'Relative humidity'],
      ['SHOW_WIND_Z1',         'SHOW_WIND_Z5',         'Wind'],
      ['SHOW_UV_Z1',           'SHOW_UV_Z5',           'UV index'],
      ['SHOW_PRESSURE_Z1',     'SHOW_PRESSURE_Z5',     'Air pressure'],
      ['SHOW_GOLDEN_HOUR_Z1',  'SHOW_GOLDEN_HOUR_Z5',  'Golden hour'],
      ['SHOW_DARKNESS_Z1',     'SHOW_DARKNESS_Z5',     'Darkness'],
      ['SHOW_SUNRISE_SUNSET_Z1',    'SHOW_SUNRISE_SUNSET_Z5',    'Sunrise & sunset ticks']
    ];

    pairs.forEach(function(p) {
      var item1 = clayConfig.getItemByMessageKey(p[0]);
      var item5 = clayConfig.getItemByMessageKey(p[1]);
      if (!item1 || !item5) return;

      var el1 = item1.$element[0];
      var el5 = item5.$element[0];

      /* Move the input+graphic spans before the Z5 row is hidden */
      var inputSpan1 = el1.querySelector('.input');
      var inputSpan5 = el5.querySelector('.input');

      /* Replace the outer <label> with a <div> to prevent auto-toggle-on-click */
      var tapHL = el1.querySelector('.tap-highlight');
      var rowDiv = document.createElement('div');
      rowDiv.style.cssText = 'display:flex;align-items:center;padding:10px 12px;box-sizing:border-box;';
      /* Discard existing children — we'll build fresh */
      tapHL.parentNode.replaceChild(rowDiv, tapHL);

      /* Name label */
      var nameSpan = document.createElement('span');
      nameSpan.textContent = p[2];
      nameSpan.style.cssText = 'flex:1;font-size:16px;color:#fff;';
      rowDiv.appendChild(nameSpan);

      /* Remove the input spans from their current parents before moving */
      if (inputSpan1 && inputSpan1.parentNode) inputSpan1.parentNode.removeChild(inputSpan1);
      if (inputSpan5 && inputSpan5.parentNode) inputSpan5.parentNode.removeChild(inputSpan5);

      /* Build a toggle group: label caption above the toggle switch */
      function makeToggleGroup(caption, inputSpan) {
        var lbl = document.createElement('label');
        lbl.style.cssText = 'display:flex;flex-direction:column;align-items:center;' +
          'cursor:pointer;margin-left:14px;padding:0;';
        var cap = document.createElement('span');
        cap.textContent = caption;
        cap.style.cssText = 'font-size:10px;color:#888;margin-bottom:3px;line-height:1;';
        lbl.appendChild(cap);
        lbl.appendChild(inputSpan);
        return lbl;
      }

      rowDiv.appendChild(makeToggleGroup('1d', inputSpan1));
      rowDiv.appendChild(makeToggleGroup('5d', inputSpan5));

      /* Hide Z5 row (its checkbox was moved; the row is now empty) */
      el5.style.display = 'none';
    });

    /* Fix the Save button to the bottom of the viewport */
    var submitEl = document.querySelector('.submit-button, [type="submit"], .component-submit');
    if (!submitEl) {
      var allBtns = document.querySelectorAll('button, input[type="submit"]');
      for (var bi = 0; bi < allBtns.length; bi++) {
        var txt = allBtns[bi].textContent || allBtns[bi].value || '';
        if (txt.trim().toLowerCase() === 'save') { submitEl = allBtns[bi]; break; }
      }
    }
    if (submitEl) {
      var submitWrapper = submitEl;
      while (submitWrapper && submitWrapper.tagName !== 'LI' && submitWrapper.tagName !== 'BODY') {
        submitWrapper = submitWrapper.parentNode;
      }
      var fixedEl = (submitWrapper && submitWrapper.tagName === 'LI') ? submitWrapper : submitEl;
      var scrollContainer = fixedEl.parentNode;
      /* Fix the button to the bottom IN PLACE (keep inside the form so submission still works) */
      setTimeout(function() {
        var bg = (scrollContainer && window.getComputedStyle(scrollContainer).backgroundColor) ||
                 window.getComputedStyle(document.body).backgroundColor ||
                 '#1c1c1c';
        fixedEl.style.cssText = 'position:fixed;bottom:0;left:0;right:0;z-index:1000;' +
          'margin:0;border-top:1px solid #333;background:' + bg + ';';
        var btnH = fixedEl.offsetHeight || 56;
        document.body.style.cssText += 'margin:0;padding:0;overflow:hidden;height:100vh;';
        document.documentElement.style.cssText += 'overflow:hidden;height:100vh;';
        if (scrollContainer) {
          scrollContainer.style.cssText += 'overflow-y:auto;' +
            'height:calc(100vh - ' + btnH + 'px);' +
            'box-sizing:border-box;display:block;' +
            /* Clay's body side padding (zeroed above), so the section cards keep their margin */
            'padding-left:0.75rem;padding-right:0.75rem;padding-bottom:0.7rem;';
        }
      }, 0);
    }
  });
}, { userData: clayUserData });

function getDefaultClaySettings() {
  var defaults = {};
  (function collect(items) {
    items.forEach(function(item) {
      if (item && item.type === 'section') { collect(item.items || []); return; }
      if (item && item.messageKey !== undefined && item.defaultValue !== undefined) {
        defaults[item.messageKey] = item.defaultValue;
      }
    });
  })(clayConfig);
  return defaults;
}

function getClaySettingsWithDefaults() {
  var stored = {};
  try {
    stored = JSON.parse(localStorage.getItem('clay-settings')) || {};
  } catch (e) {
    stored = {};
  }
  var defaults = getDefaultClaySettings();
  var merged = {};
  Object.keys(defaults).forEach(function(key) { merged[key] = defaults[key]; });
  Object.keys(stored).forEach(function(key) { merged[key] = stored[key]; });
  return systemUnits.apply(merged, systemSettings);
}

function normalizeSettingValue(key, value) {
  if (key.indexOf('SHOW_') === 0) return value ? 1 : 0;
  if (key === 'TEMP_UNIT' || key === 'WIND_UNIT' || key === 'PRECIP_UNIT' ||
      key === 'PRESSURE_UNIT' || key === 'DATE_FORMAT' ||
      key === 'STARTUP_VIEW' || key === 'IDLE_EXIT_SEC') return parseInt(value, 10) || 0;
  if (key === 'CACHE_MAX_AGE_HOURS') return String(value);
  return value;
}

function estimateTupleBytes(key, value) {
  var valueBytes = (typeof value === 'string') ? (value.length + 1) : 4;
  return key.length + valueBytes + 8;
}

function buildSettingsSyncBatches(settings) {
  var keys = [
    'TEMP_UNIT', 'WIND_UNIT', 'PRECIP_UNIT', 'PRESSURE_UNIT',
    'DATE_FORMAT', 'STARTUP_VIEW', 'IDLE_EXIT_SEC', 'CACHE_MAX_AGE_HOURS',
    'SHOW_CLOUD_Z1', 'SHOW_CLOUD_Z5', 'SHOW_PRECIP_Z1', 'SHOW_PRECIP_Z5',
    'SHOW_WEATHER_IND_Z1', 'SHOW_WEATHER_IND_Z5', 'SHOW_HUMIDITY_Z1', 'SHOW_HUMIDITY_Z5',
    'SHOW_WIND_Z1', 'SHOW_WIND_Z5', 'SHOW_UV_Z1', 'SHOW_UV_Z5',
    'SHOW_SUNRISE_SUNSET_Z1', 'SHOW_SUNRISE_SUNSET_Z5',
    'SHOW_GOLDEN_HOUR_Z1', 'SHOW_GOLDEN_HOUR_Z5',
    'SHOW_DARKNESS_Z1', 'SHOW_DARKNESS_Z5',
    'SHOW_PRESSURE_Z1', 'SHOW_PRESSURE_Z5'
  ];

  var maxBatchBytes = 140;
  var batches = [];
  var current = {};
  var currentBytes = 0;

  keys.forEach(function(key) {
    var value = normalizeSettingValue(key, settings[key]);
    var tupleBytes = estimateTupleBytes(key, value);
    if (currentBytes > 0 && currentBytes + tupleBytes > maxBatchBytes) {
      batches.push(current);
      current = {};
      currentBytes = 0;
    }
    current[key] = value;
    currentBytes += tupleBytes;
  });

  if (currentBytes > 0) batches.push(current);
  return batches;
}

function sendMessageWithRetry(msg, attempt, onDone) {
  Pebble.sendAppMessage(
    msg,
    function() { onDone(true); },
    function(err) {
      if (attempt >= 3) {
        console.log('Settings sync message failed after retries: ' + JSON.stringify(err));
        onDone(false);
        return;
      }
      var delayMs = 200 * attempt;
      setTimeout(function() {
        sendMessageWithRetry(msg, attempt + 1, onDone);
      }, delayMs);
    }
  );
}

var settingsSyncInFlight = false;
var settingsSyncPending = false;

function runSettingsSync(reason) {
  settingsSyncInFlight = true;
  var batches = buildSettingsSyncBatches(getClaySettingsWithDefaults());
  var index = 0;

  function sendNext() {
    if (index >= batches.length) {
      console.log('Settings sync complete (' + reason + '), batches=' + batches.length);
      settingsSyncInFlight = false;
      if (settingsSyncPending) {
        settingsSyncPending = false;
        runSettingsSync('queued');
      }
      return;
    }
    var msg = batches[index++];
    sendMessageWithRetry(msg, 1, function(ok) {
      if (!ok) {
        settingsSyncInFlight = false;
        if (settingsSyncPending) {
          settingsSyncPending = false;
          runSettingsSync('queued-after-failure');
        }
        return;
      }
      sendNext();
    });
  }

  sendNext();
}

function requestSettingsSync(reason) {
  if (settingsSyncInFlight) {
    settingsSyncPending = true;
    return;
  }
  runSettingsSync(reason);
}

/* ---------- weather from plugins ---------- */

var Weather = require('./weather').Weather;
var locationHash = require('./weather').locationHash;

var SELECTED_KEY = 'sae.selected';
var STATUS_ERROR = 2;
var STATUS_NO_PERMISSION = 3;
var STATUS_NO_DATA = 4;

var weather = null;
var sentLocations = null;  /* signature of the location list the watch has */
var sentData = null;       /* signature of the last forecast sent */
var sentStatus = null;

/* AppMessages go out one at a time, in order. */
var outbox = [];
var sending = false;

function send(msg) {
  outbox.push(msg);
  if (!sending) sendNextMessage();
}

function sendNextMessage() {
  var msg = outbox.shift();
  if (!msg) { sending = false; return; }
  sending = true;
  sendMessageWithRetry(msg, 1, function () { sendNextMessage(); });
}

function storedSelection() {
  try { return localStorage.getItem(SELECTED_KEY); } catch (e) { return null; }
}

function storeSelection(id) {
  try { localStorage.setItem(SELECTED_KEY, id); } catch (e) { /* not essential */ }
}

/* The selected location's id: the stored one while it's offered, else the current location's or the first. */
function selectedLocation(locations) {
  var stored = storedSelection();
  if (locations.some(function (l) { return l.id === stored; })) return stored;
  var current = (weather.prefLocations || []).filter(function (l) { return l.current; })[0];
  var id = current ? current.id : (locations[0] && locations[0].id);
  if (id) storeSelection(id);
  return id || null;
}

function sendLocations(locations, selected) {
  var signature = JSON.stringify(locations) + '|' + selected;
  if (signature === sentLocations) return;
  sentLocations = signature;
  var msg = { LOC_COUNT: locations.length, SELECTED_LOC: selected ? locationHash(selected) : 0 };
  for (var i = 0; i < 6; i++) {
    var location = locations[i];
    msg['LOC_NAME_' + i] = location ? String(location.name).substring(0, 32) : '';
    msg['LOC_ID_' + i] = location ? locationHash(location.id) : 0;
  }
  send(msg);
}

/* Sends the selected location's forecast if it changed (or [force]), or why there's none. */
function update(force) {
  if (!weather) return;
  var locations = weather.locations();
  var selected = selectedLocation(locations);
  sendLocations(locations, selected);
  if (!weather.ready()) return;
  var msg = selected ? weather.message(selected) : null;
  if (msg) {
    var copy = {};
    Object.keys(msg).forEach(function (k) {
      if (k !== 'CURRENT_MINUTE' && k !== 'CURRENT_INDEX') copy[k] = msg[k];
    });
    var signature = JSON.stringify(copy);
    sentStatus = null;
    if (!force && signature === sentData) return;
    sentData = signature;
    send(msg);
    return;
  }
  var status = weather.failure() === 'permission' ? STATUS_NO_PERMISSION
    : (locations.length ? STATUS_NO_DATA : STATUS_ERROR);
  if (!force && status === sentStatus) return;
  sentStatus = status;
  sentData = null;
  send({ STATUS: status });
}

Pebble.addEventListener('ready', function () {
  console.log('PebbleKit JS ready');
  requestSettingsSync('ready');
  systemUnits.subscribe(function (values) {
    systemSettings = values;
    clayUserData.system = values;
    requestSettingsSync('system units');
  });
  weather = new Weather(function () { update(false); });
  weather.start();
});

/* Pause the watch's idle auto-exit while the phone config page is open. No watch
   buttons are pressed during config, so the idle timer would otherwise fire and
   kill the app (and PKJS with it), closing the config page and losing unsaved
   changes. Clay's own showConfiguration/webviewclosed listeners still run;
   Pebble allows multiple listeners per event. */
Pebble.addEventListener('showConfiguration', function () {
  Pebble.sendAppMessage({ CFG_OPEN: 1 });
});
Pebble.addEventListener('webviewclosed', function (e) {
  Pebble.sendAppMessage({ CFG_OPEN: 0 }); /* resume idle (also on cancel) */
  /* Clay sent the page's own unit choices; send the ones in effect (the Pebble app's, if chosen). */
  if (e && e.response) requestSettingsSync('config');
});

Pebble.addEventListener('appmessage', function (e) {
  if (e.payload.REQUEST_DATA === undefined) return;
  requestSettingsSync('request_data');
  if (!weather) return;
  var wanted = e.payload.SELECTED_LOC;
  if (typeof wanted === 'number' && wanted !== 0) {
    var match = weather.locations().filter(function (l) { return locationHash(l.id) === (wanted >>> 0); })[0];
    if (match) storeSelection(match.id);
  }
  sentLocations = null;  /* the watch may have restarted: send the list again */
  update(true);
});
