#!/usr/bin/env bash
# Publish the app to the Pebble appstore with `pebble publish` (pebble-tool 5.3+).
#
# Usage: scripts/publish.sh [--dry-run] [pebble publish options...]
#   e.g. scripts/publish.sh --is-published
#
# The release notes come from appstore/release_notes/v<version>.txt, the version being
# package.json's "version"; the script stops if that file is missing or empty.
#
# Runs the offline tests, builds the .pbw, then uploads it with `pebble publish --non-interactive
# --pbw`. With --pbw, pebble publish doesn't run the emulator, so it records no GIF or
# screenshots: the listing keeps its screenshots. The listing fields come from appstore/:
#   title.txt -> --name, description.txt -> --description, source_url.txt -> --source,
#   icon-80.png / icon-144.png -> --icon-small / --icon-large.
# They're used only when the appstore has no app with this UUID yet (the first publish);
# after that, pebble publish uploads a new release, and the listing is edited on the
# appstore dashboard. The version is package.json's "version".
#
# Useful pass-through options: --is-published (make the release
# visible straight away; default: hidden), --category SLUG (first publish only; default:
# daily, as the current listing's). Log in first with `pebble login`.
# --dry-run prints the command instead of running it.
set -euo pipefail

cd "$(dirname "$0")/.."

dry_run=
category=(--category daily)
args=()
for arg in "$@"; do
  case $arg in
    --dry-run) dry_run=1 ;;
    --category|--category=*) category=(); args+=("$arg") ;;
    --release-notes|--release-notes=*)
      echo "Release notes come from appstore/release_notes/v<version>.txt; edit that instead of passing --release-notes" >&2
      exit 1 ;;
    *) args+=("$arg") ;;
  esac
done

read_field() {
  local value
  value=$(<"appstore/$1")
  [[ -n ${value//[[:space:]]/} ]] || { echo "appstore/$1 is empty" >&2; exit 1; }
  printf '%s' "$value"
}

version=$(node -p 'require("./package.json").version')
pbw="build/$(node -p 'require("./package.json").name').pbw"
notes_file="release_notes/v$version.txt"
[[ -f appstore/$notes_file ]] || {
  echo "appstore/$notes_file is missing: write the release notes for $version there first" >&2
  exit 1
}
notes=$(read_field "$notes_file")

cmd=(pebble publish --non-interactive
  --pbw "$pbw"
  --release-notes "$notes"
  --name "$(read_field title.txt)"
  --description "$(read_field description.txt)"
  --source "$(read_field source_url.txt)"
  --icon-small appstore/icon-80.png
  --icon-large appstore/icon-144.png
  ${category[@]+"${category[@]}"}
  ${args[@]+"${args[@]}"})

if [[ -n $dry_run ]]; then
  printf '%q ' "${cmd[@]}"; echo
  exit 0
fi

npm test
pebble build
"${cmd[@]}"
