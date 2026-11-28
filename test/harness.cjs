// Runs src/plugin/index.js in a sandbox with a fake plugin runtime.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '../src/plugin/index.js'), 'utf8');

/**
 * options.now: the clock [ms]; options.fetch: stands in for fetch; options.locations: the
 * preferences/weather_location instances (omit for a runtime without readSource);
 * options.position: the phone's { latitude, longitude } (omit: geolocation fails);
 * options.storage: a Map to use as localStorage.
 */
function load(options) {
  const storage = options.storage || new Map();
  let handler = null;
  const RealDate = Date;
  const now = options.now;
  class FakeDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const Pebble = { registerSourceHandler: (fn) => { handler = fn; } };
  if (options.locations) Pebble.readSource = async () => ({ instances: options.locations });
  const context = {
    Pebble,
    console: { log() {}, error() {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    fetch: options.fetch || (async () => { throw new Error('offline'); }),
    navigator: {
      geolocation: {
        getCurrentPosition(ok, fail) {
          if (options.position) ok({ coords: options.position });
          else fail(new Error('no position'));
        },
      },
    },
    Date: FakeDate,
    Math, JSON, Promise, Object, Array, String, Number, Error, isNaN, isFinite,
  };
  vm.createContext(context);
  vm.runInContext(SOURCE, context);
  return {
    storage,
    /** One source request; resolves to { data } or { error }. */
    request(request) {
      return new Promise((resolve) => {
        handler(request, {
          data: (envelope) => resolve({ data: envelope }),
          error: (code, message) => resolve({ error: code, message }),
        });
      });
    },
  };
}

function location(id, name, latitude, longitude) {
  return {
    instanceId: id,
    properties: {
      name: { shortText: { text: name } },
      latitude: { numericValue: { value: latitude } },
      longitude: { numericValue: { value: longitude } },
      current: { boolean: { value: false } },
    },
  };
}

/** A fetch answering every request with [body] (an object), recording the URLs. */
function fetchReturning(body) {
  const urls = [];
  const fn = async (url) => {
    urls.push(url);
    return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(body)) };
  };
  fn.urls = urls;
  return fn;
}

module.exports = { load, location, fetchReturning };
