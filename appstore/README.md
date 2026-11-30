# Pebble appstore listing — Sae Weather Graph

Listing material for the Pebble appstore, kept under version control so it is
ready to upload. **Watchapp** listing (Emery only).

The text and icons were taken from the listing
(https://apps.rePebble.com/40ec229ff6dc4188841a514f) as published for 1.8.0;
`description.txt` is updated for 2.0 (paste it into the dashboard, as
`pebble publish` doesn't change an existing listing).

## Text fields (this directory)

| File | Field |
|---|---|
| `title.txt` | Listing title |
| `description.txt` | Listing description (EN) |
| `source_url.txt` | Source code URL |

## Release notes

`release_notes/vX.Y.Z.txt`: the notes of each published release, fetched from the
listing's changelog (1.0.0–1.8.0). `scripts/publish.sh` publishes the notes from the file for
`package.json`'s version and stops if it is missing or empty, so write it before
publishing.

## Assets

- **Icons (committed here):** `icon-144.png` (large) + `icon-80.png` (small), as
  served by the current listing. They're the launcher icon from
  `scripts/generate_icon.py` (`resources/launcher_icon_144.png`,
  `resources/launcher_icon_80.png`), re-encoded by the appstore.
- **Banner** — none yet.
- **Screenshots** — on the current listing; regenerate on the emulator with
  `scripts/create_screenshots.sh` (`make create_screenshots`) into `screenshots/`.

## Publishing

`scripts/publish.sh` (or `make publish ARGS='...'`) runs the tests and
`pebble publish --non-interactive`, which builds and uploads the `.pbw`.
`pebble login` first. The listing already exists, so it only uploads a new
release (version from `package.json`); the listing is edited on the appstore
dashboard. The release notes come from `release_notes/v<version>.txt`
(required). Pass `--is-published` (else the release is hidden); `--dry-run` prints the command. `--category` (default `daily`, as the
current listing's) only matters for a first publish.
