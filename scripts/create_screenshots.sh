#!/usr/bin/env bash
set -euo pipefail

EMULATOR="${PEBBLE_EMULATOR:-emery}"
SS_DIR="screenshots"
mkdir -p "$SS_DIR"

btn() {
    pebble emu-button --emulator "$EMULATOR" click "$1"
}

ss() {
    local name="$1"
    pebble screenshot --emulator "$EMULATOR" --no-open "$SS_DIR/$name"
}

enable_all_data_items() {
    # SHOW_* toggles as int tuples (0/1). Key IDs are from message_keys.json.
    pebble send-app-message --emulator "$EMULATOR" --int \
        10022=1 10023=1 \
        10024=1 10025=1 \
        10027=1 10028=1 \
        10029=1 10030=1 \
        10055=1 10056=1 \
        10031=1 10032=1 \
        10033=1 10034=1 \
        10035=1 10036=1 \
        10037=1 10038=1 \
        10039=1 10040=1
}

echo "Building and installing..."
make install_emulator

echo "Waiting 10 seconds for app to start..."
sleep 10

echo "Sending default configuration to emulator..."
make send_emulator_configuration_default
sleep 1

echo "Taking screenshot 1/3: initial zoom level"
ss "screenshot_01_initial_zoom.png"

echo "Enabling all data items..."
enable_all_data_items

echo "Toggling zoom level..."
btn select
sleep 1
echo "Taking screenshot 2/3: toggled zoom level"
ss "screenshot_02_toggled_zoom.png"

echo
echo "Prepare for screenshot 3/3 (value panel):"
echo "1. Move the mouse over the emulator graph area."
echo "2. Press and HOLD the mouse button when prompted."
echo "3. Keep holding until screenshot is captured."
read -r -p "Press Enter when ready for countdown..."
echo "Press and hold in 3..."
sleep 1
echo "2..."
sleep 1
echo "1..."
sleep 1
echo "NOW: press and hold mouse button on emulator."
sleep 1
ss "screenshot_03_value_panel.png"
echo "Captured screenshot 3/3."

echo "Done. Screenshots saved to $SS_DIR/"
