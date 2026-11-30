/* global Pebble, localStorage */
/*
 * Reads weather from plugins, in tiers:
 *  1. weather/location from the plugin the user prefers (no plugin given),
 *  2. weather/location from the phone app's built-in plugin (skipped when that's tier 1),
 *  3. sae/location from this app's own plugin: what tiers 1-2 leave out, plus sun times.
 * Locations come from preferences/weather_location. merge.js combines the tiers per location.
 */

var merge = require('./merge');
var pack = require('./pack');

var OWN_UUID = 'f315c701-6b02-4cd9-9317-f01924d73106';
var BUILTIN_PREFIX = '00000000-0000-0000-0001-';
var BUILTIN_WEATHER_UUID = '00000000-0000-0000-0001-000000000002';
var APP_LOCATIONS_KEY = 'sae.locations'; // read by the app's plugin, too
var MAX_LOCATIONS = 6;
var FIRST_WAIT_MS = 5000;
var DEBOUNCE_MS = 300;

var TIER_NAMES = ['preferred', 'built-in', 'app'];

/**
 * console.log with non-ASCII characters escaped: `pebble logs` cuts long lines at a byte limit and
 * crashes when the cut splits a UTF-8 character (place names like "Jyväskylä").
 */
function log(message) {
  console.log(String(message).replace(/[^\x00-\x7f]/g, function (c) {
    return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
  }));
}

function Weather(onChange) {
  this.onChange = onChange;
  this.tiers = [newTier(), newTier(), newTier()];
  this.prefLocations = null; // from preferences/weather_location; null until read
  this.prefError = null;
  this.builtinUuid = BUILTIN_WEATHER_UUID;
  this.ownUuid = OWN_UUID;
  this.appProps = null;
  this.timedOut = false;
  this.timer = null;
}

function newTier() {
  return { sub: null, envelope: null, error: null, settled: false, skipped: false };
}

Weather.prototype.start = function () {
  var self = this;
  this.findPlugins();
  this.subscribeLocations();
  this.tiers[0].sub = this.subscribe(0, { category: 'weather', item: 'location', properties: merge.WEATHER_PROPS });
  this.tiers[1].sub = this.subscribe(1, {
    category: 'weather', item: 'location', properties: merge.WEATHER_PROPS, plugin: this.builtinUuid,
  });
  this.subscribeApp(this.appPropertiesFor(merge.WEATHER_PROPS));
  setTimeout(function () {
    self.timedOut = true;
    self.changed();
  }, FIRST_WAIT_MS);
};

/** The built-in weather plugin's and this app's plugin uuids, from enumeratePlugins(). */
Weather.prototype.findPlugins = function () {
  var plugins = [];
  try {
    plugins = Pebble.enumeratePlugins() || [];
  } catch (e) {
    log('enumeratePlugins failed: ' + e);
  }
  var self = this;
  function serves(plugin, category, item) {
    return (plugin.sources || []).some(function (s) {
      return s.category === category && (s.items || []).indexOf(item) >= 0;
    });
  }
  plugins.forEach(function (plugin) {
    var uuid = String(plugin.uuid || '').toLowerCase();
    if (uuid.indexOf(BUILTIN_PREFIX) === 0 && serves(plugin, 'weather', 'location')) self.builtinUuid = uuid;
    if (serves(plugin, 'sae', 'location')) self.ownUuid = uuid;
  });
  log('Plugins: ' + plugins.map(function (p) { return p.name + ' ' + p.uuid; }).join(', '));
};

Weather.prototype.subscribe = function (index, config) {
  var self = this;
  var tier = this.tiers[index];
  config.limit = 50;
  config.onData = function (envelope) {
    tier.envelope = envelope;
    tier.error = null;
    tier.settled = true;
    log('Tier ' + TIER_NAMES[index] + ': ' + (envelope.instances || []).length + ' location(s) from ' +
      envelope.pluginUuid);
    self.afterTierData(index);
  };
  config.onError = function (err) {
    tier.error = (err && err.code) || 'UNKNOWN';
    tier.settled = true;
    log('Tier ' + TIER_NAMES[index] + ' error: ' + tier.error + ' ' + ((err && err.message) || ''));
    self.afterTierData(index);
  };
  try {
    return Pebble.subscribeToSource(config);
  } catch (e) {
    tier.error = 'UNKNOWN';
    tier.settled = true;
    log('Subscribing to tier ' + TIER_NAMES[index] + ' failed: ' + e);
    return null;
  }
};

Weather.prototype.unsubscribe = function (index) {
  var tier = this.tiers[index];
  if (tier.sub) {
    try { tier.sub.unsubscribe(); } catch (e) { /* already gone */ }
  }
  tier.sub = null;
};

Weather.prototype.afterTierData = function (index) {
  var t1 = this.tiers[0];
  var t2 = this.tiers[1];
  // The built-in plugin as tier 2 only adds something when it isn't tier 1.
  if (!t2.skipped && t1.envelope && String(t1.envelope.pluginUuid).toLowerCase() === this.builtinUuid) {
    t2.skipped = true;
    t2.envelope = null;
    this.unsubscribe(1);
    log('Tier preferred is the built-in plugin; dropping tier built-in');
  }
  if (index !== 2) this.updateAppProperties();
  this.changed();
};

/** The tier envelopes in order, skipped ones as null. */
Weather.prototype.envelopes = function () {
  return this.tiers.map(function (tier) { return tier.skipped ? null : tier.envelope; });
};

Weather.prototype.appPropertiesFor = function (weatherProps) {
  var props = ['name', 'utc_offset'].concat(merge.SUN_PROPS);
  weatherProps.forEach(function (name) { if (props.indexOf(name) < 0) props.push(name); });
  return props;
};

Weather.prototype.subscribeApp = function (props) {
  this.appProps = props;
  this.unsubscribe(2);
  this.tiers[2].sub = this.subscribe(2, { category: 'sae', item: 'location', properties: props, plugin: this.ownUuid });
};

/** Re-subscribes the app's plugin with what tiers 1-2 now leave out. */
Weather.prototype.updateAppProperties = function () {
  var t1 = this.tiers[0];
  var t2 = this.tiers[1];
  if (!t1.settled || !(t2.settled || t2.skipped)) return;
  var locations = this.locations();
  // With no locations known yet (say, location permission still pending), keep asking for all.
  if (!locations.length) return;
  var earlier = this.envelopes().slice(0, 2);
  var now = Date.now();
  var missing = [];
  locations.forEach(function (location) {
    merge.missingFor(earlier, location.id, now).forEach(function (name) {
      if (missing.indexOf(name) < 0) missing.push(name);
    });
  });
  var props = this.appPropertiesFor(missing);
  if (props.slice().sort().join(',') !== this.appProps.slice().sort().join(',')) {
    log('App plugin now serves: ' + (missing.join(', ') || 'sun times only'));
    this.subscribeApp(props);
  }
};

Weather.prototype.subscribeLocations = function () {
  var self = this;
  try {
    Pebble.subscribeToSource({
      category: 'preferences', item: 'weather_location', limit: 50,
      onData: function (envelope) {
        var list = (envelope.instances || []).map(function (instance) {
          var p = instance.properties || {};
          function num(name) {
            return p[name] && p[name].numericValue && typeof p[name].numericValue.value === 'number'
              ? p[name].numericValue.value : null;
          }
          return {
            id: instance.instanceId,
            name: p.name && p.name.shortText ? p.name.shortText.text : 'Weather',
            current: !!(p.current && p.current.boolean && p.current.boolean.value),
            latitude: num('latitude'),
            longitude: num('longitude'),
          };
        });
        var changed = JSON.stringify(list) !== JSON.stringify(self.prefLocations);
        self.prefLocations = list;
        self.prefError = null;
        if (!changed) return;
        try { localStorage.setItem(APP_LOCATIONS_KEY, JSON.stringify(list)); } catch (e) { /* not essential */ }
        log('Weather locations: ' + list.map(function (l) { return l.name; }).join(', '));
        // Ask the app's plugin again, so it serves the new list.
        if (self.tiers[2].settled) self.subscribeApp(self.appProps);
        self.changed();
      },
      onError: function (err) {
        self.prefError = (err && err.code) || 'UNKNOWN';
        log('Weather locations error: ' + self.prefError);
        self.changed();
      },
    });
  } catch (e) {
    this.prefError = 'UNKNOWN';
  }
};

/**
 * The locations to offer, in order, at most MAX_LOCATIONS: the user's weather locations, or if
 * those can't be read, the ones the tiers serve.
 */
Weather.prototype.locations = function () {
  var self = this;
  if (this.prefLocations && this.prefLocations.length) {
    return this.prefLocations.slice(0, MAX_LOCATIONS).map(function (l) {
      return { id: l.id, name: l.current ? self.currentLabel(l) : l.name };
    });
  }
  var seen = {};
  var list = [];
  this.envelopes().forEach(function (envelope) {
    ((envelope && envelope.instances) || []).forEach(function (instance) {
      if (seen[instance.instanceId]) return;
      seen[instance.instanceId] = true;
      var p = instance.properties || {};
      list.push({ id: instance.instanceId, name: p.name && p.name.shortText ? p.name.shortText.text : 'Weather' });
    });
  });
  return list.slice(0, MAX_LOCATIONS);
};

/** The first name a tier gives location [id], or null. */
Weather.prototype.tierName = function (id) {
  var envelopes = this.envelopes();
  for (var t = 0; t < envelopes.length; t++) {
    var instances = (envelopes[t] && envelopes[t].instances) || [];
    for (var i = 0; i < instances.length; i++) {
      var p = instances[i].instanceId === id && instances[i].properties;
      if (p && p.name && p.name.shortText && p.name.shortText.text) return p.name.shortText.text;
    }
  }
  return null;
};

/**
 * The location menu's "Current (<place>)" for the current-location entry: the place as a weather
 * plugin names it (the phone's position resolved to a place), else as the weather locations do.
 */
Weather.prototype.currentLabel = function (location) {
  var place = this.tierName(location.id) || location.name;
  if (!place || /^current/i.test(place)) return place || 'Current location';
  return 'Current (' + place + ')';
};

/** Whether the first answers are in (or we've waited long enough). */
Weather.prototype.ready = function () {
  return this.timedOut || (this.tiers[0].settled && this.tiers[2].settled);
};

/** Why there's no data: 'permission' if every source was refused, else 'none'. */
Weather.prototype.failure = function () {
  var denied = this.tiers.every(function (tier) { return tier.skipped || tier.error === 'PERMISSION_DENIED'; });
  return denied ? 'permission' : 'none';
};

/** The AppMessage for location [id], or null if no tier has temperatures for it. */
Weather.prototype.message = function (id) {
  var envelopes = this.envelopes();
  var now = Date.now();
  var merged = merge.mergeLocation(envelopes, id, now);
  // The header shows the place's own name; only the menu marks the current location.
  var location = (this.prefLocations || []).filter(function (l) { return l.id === id; })[0] ||
    this.locations().filter(function (l) { return l.id === id; })[0];
  var msg = pack.pack(merged, id, now, location && location.name);
  if (msg) {
    var used = {};
    Object.keys(merged.sources).forEach(function (key) { used[key] = TIER_NAMES[merged.sources[key]]; });
    if (merged.sun) used.sun = TIER_NAMES[merged.sun.tier];
    log('Sources for ' + (merged.name || id) + ': ' + JSON.stringify(used));
  }
  return msg;
};

Weather.prototype.changed = function () {
  var self = this;
  if (this.timer) clearTimeout(this.timer);
  this.timer = setTimeout(function () {
    self.timer = null;
    self.onChange();
  }, DEBOUNCE_MS);
};

module.exports = { Weather: Weather, locationHash: pack.locationHash };
