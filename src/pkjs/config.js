module.exports = [
  {
    "type": "section",
    "items": [
    {
        "type": "heading",
        "defaultValue": "Weather data"
      },
    {
        "type": "text",
        "defaultValue": "<b>Data source.</b> The forecast comes from the weather provider chosen in the Pebble app: <i>Settings → Weather → Weather provider</i>. To pick a plugin for weather readings only, use <i>Settings → Plugins → Preferred sources</i>. Readings the provider doesn't have come from the Pebble app's built-in weather, and the rest from Open-Meteo."
      },
    {
        "type": "text",
        "defaultValue": "<b>Locations.</b> The app shows the weather locations set up in the Pebble app, in the same order: <i>Settings → Weather</i>. Add, remove or reorder them there. Up to six are shown. Hold SELECT on the watch to switch between them."
      }
    ]
  },
  {
    "type": "section",
    "items": [
    {
        "type": "heading",
        "defaultValue": "Units & formats"
      },
    {
        "type": "toggle",
        "messageKey": "USE_SYSTEM_UNITS",
        "label": "Use the Pebble app's units",
        "defaultValue": true
      },
    {
        "type": "text",
        "id": "SYSTEM_UNITS_HELP",
        "defaultValue": "Temperature, wind, precipitation and air pressure follow the units set in the Pebble app's settings. Change them there, or switch this off to choose units for this app only."
      },
    {
        "type": "select",
        "messageKey": "TEMP_UNIT",
        "defaultValue": 0,
        "label": "Temperature",
        "options": [
          { "label": "°C", "value": 0 },
          { "label": "°F", "value": 1 }
        ]
      },
    {
        "type": "select",
        "messageKey": "WIND_UNIT",
        "defaultValue": 0,
        "label": "Wind",
        "options": [
          { "label": "m/s", "value": 0 },
          { "label": "km/h", "value": 1 },
          { "label": "mph", "value": 2 },
          { "label": "knots", "value": 3 }
        ]
      },
    {
        "type": "select",
        "messageKey": "PRECIP_UNIT",
        "defaultValue": 0,
        "label": "Precipitation",
        "options": [
          { "label": "mm", "value": 0 },
          { "label": "inch", "value": 1 }
        ]
      },
    {
        "type": "select",
        "messageKey": "PRESSURE_UNIT",
        "defaultValue": 0,
        "label": "Air pressure",
        "options": [
          { "label": "hPa", "value": 0 },
          { "label": "inHg", "value": 1 },
          { "label": "mmHg", "value": 2 },
          { "label": "bar", "value": 3 }
        ]
      },
    {
        "type": "select",
        "messageKey": "DATE_FORMAT",
        "defaultValue": 0,
        "label": "Date",
        "options": [
          { "label": "dd.mm.", "value": 0 },
          { "label": "mm/dd", "value": 1 }
        ]
      }
    ]
  },
  {
    "type": "section",
    "items": [
    {
        "type": "heading",
        "defaultValue": "Data selection"
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_CLOUD_Z1",
        "label": "Cloud cover (1 day)",
        "defaultValue": true
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_CLOUD_Z5",
        "label": "Cloud cover (5 days)",
        "defaultValue": true
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_PRECIP_Z1",
        "label": "Precipitation (1 day)",
        "defaultValue": true
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_PRECIP_Z5",
        "label": "Precipitation (5 days)",
        "defaultValue": true
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_WEATHER_IND_Z1",
        "label": "Snow & lightning indicators (1 day)",
        "defaultValue": true
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_WEATHER_IND_Z5",
        "label": "Snow & lightning indicators (5 days)",
        "defaultValue": true
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_HUMIDITY_Z1",
        "label": "Relative humidity (1 day)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_HUMIDITY_Z5",
        "label": "Relative humidity (5 days)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_WIND_Z1",
        "label": "Wind speed & direction (1 day)",
        "defaultValue": true
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_WIND_Z5",
        "label": "Wind speed & direction (5 days)",
        "defaultValue": true
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_UV_Z1",
        "label": "UV index (1 day)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_UV_Z5",
        "label": "UV index (5 days)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_PRESSURE_Z1",
        "label": "Air pressure (1 day)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_PRESSURE_Z5",
        "label": "Air pressure (5 days)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_GOLDEN_HOUR_Z1",
        "label": "Golden hour (1 day)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_GOLDEN_HOUR_Z5",
        "label": "Golden hour (5 days)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_DARKNESS_Z1",
        "label": "Darkness (1 day)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_DARKNESS_Z5",
        "label": "Darkness (5 days)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_SUNRISE_SUNSET_Z1",
        "label": "Sunrise & sunset ticks (1 day)",
        "defaultValue": false
      },
    {
        "type": "toggle",
        "messageKey": "SHOW_SUNRISE_SUNSET_Z5",
        "label": "Sunrise & sunset ticks (5 days)",
        "defaultValue": false
      }
    ]
  },
  {
    "type": "section",
    "items": [
    {
        "type": "heading",
        "defaultValue": "Other"
      },
    {
        "type": "select",
        "messageKey": "STARTUP_VIEW",
        "defaultValue": 1,
        "label": "Starting view",
        "options": [
          { "label": "1-day view", "value": 0 },
          { "label": "5-day view", "value": 1 },
          { "label": "Last viewed", "value": 2 }
        ]
      },
    {
        "type": "select",
        "messageKey": "IDLE_EXIT_SEC",
        "defaultValue": 15,
        "label": "Idle seconds to auto-exit",
        "options": [
          { "label": "Off", "value": 0 },
          { "label": "10 s", "value": 10 },
          { "label": "15 s", "value": 15 },
          { "label": "30 s", "value": 30 },
          { "label": "60 s", "value": 60 }
        ]
      },
    {
        "type": "input",
        "messageKey": "CACHE_MAX_AGE_HOURS",
        "defaultValue": "24",
        "label": "Cache max age (hours)",
        "attributes": { "placeholder": "24" }
      }
    ]
  },
{
    "type": "submit",
    "defaultValue": "Save"
  }
];
