# Sae Weather Graph

Pebble watch app for viewing weather forecasts as a scrollable graph.

| 5-day view                                                  | 1-day view                                                  | Value panel                                               |
|-------------------------------------------------------------|-------------------------------------------------------------|-----------------------------------------------------------|
| ![Initial zoom](screenshots/screenshot_01_initial_zoom.png) | ![Toggled zoom](screenshots/screenshot_02_toggled_zoom.png) | ![Value panel](screenshots/screenshot_03_value_panel.png) |

### Makefile

The project uses _Makefile_ to define common build routines.

`scripts/publish.sh` (or `make publish ARGS=...`) publishes to the Pebble appstore, with the
release notes from `appstore/release_notes/v<version>.txt`; the listing material is in
`appstore/` (see its README).

### Weather data

The app reads its forecast from Pebble [plugins](https://developer.repebble.com/guides/plugins/preview/),
for the weather locations set in the Pebble app (version 2.0 or later). Each reading (temperature,
precipitation, wind, cloud cover, UV index, humidity, air pressure, snow and thunder) comes from the
first of these that has it for the coming five days:

1. the weather plugin chosen in the Pebble app (for example an FMI plugin),
2. the Pebble app's built-in weather plugin,
3. the app's own plugin, which gets it from [Open-Meteo](https://open-meteo.com).

Hours since yesterday's midnight that the chosen plugin doesn't have are filled in from the next
ones. The app's own plugin also works out the sun times on the phone: sunrise and sunset, golden
hour (the sun between -4° and +6°) and darkness (the sun below -18°). It serves them, like the
weather, as `sae/location`, in the format of the weather plugins' `daily_sunrise`/`daily_sunset`.

`npm test` runs the tests of the plugin and the merging (Node.js).

### Configuration

The app is configurable via the Pebble phone app. Settings include displayed
data layers per zoom level, units, date/time format and the starting view.
Locations are the Pebble app's weather locations (up to six); hold SELECT on the
watch to switch between them.

By default the units (temperature, wind, precipitation, air pressure) follow the Pebble
app's settings (`preferences/units`); a switch on the configuration page turns this off to
choose them for this app only. Times always follow the watch's 12h/24h setting.
