LOG_FILE := tmp/emulator.log

include emulator_configuration_default.mk
include emulator_configuration_all_enabled.mk

# Inject --vnc if PEBBLE_VNC is set
ifdef PEBBLE_VNC
VNC := --vnc
else
VNC :=
endif

# Build the app, both C & PKJS
.PHONY: build
build:
	pebble build || pebble build

.PHONY: shutdown_emulator
shutdown_emulator:
	-pebble kill
	pebble wipe

.PHONY: start_emulator
start_emulator: shutdown_emulator
	mkdir -p tmp
	pebble logs --emulator=emery $(VNC) > $(LOG_FILE) 2>&1 &
	@echo "Emulator starting, logs -> $(LOG_FILE)"
ifndef PEBBLE_VNC
	@sleep 3 && osascript \
		-e 'tell application "System Events" to set frontmost of (first process whose name contains "qemu") to true' &
endif

# Install the app on the emulator
.PHONY: install_emulator
install_emulator:
	pebble install --emulator=emery $(VNC)

# Install the app on your watch
.PHONY: install_cloudpebble
install_cloudpebble:
	pebble install --cloudpebble

# Clean build artifacts
.PHONY: clean
clean:
	pebble clean

# Publish to the Pebble appstore (listing from appstore/; see scripts/publish.sh)
# e.g. make publish ARGS='--is-published' (release notes: appstore/release_notes/v<version>.txt)
.PHONY: publish
publish:
	scripts/publish.sh $(ARGS)

# Take screenshots and generate GIFs for the app store page
.PHONY: create_screenshots
create_screenshots:
	bash scripts/create_screenshots.sh

# Generate app icon (resources/launcher_icon.png)
.PHONY: create_icon
create_icon:
	python3 scripts/generate_icon.py

# Send default app configuration values to the running emulator app.

.PHONY: send_emulator_configuration_default
send_emulator_configuration_default:
	pebble send-app-message --emulator=emery $(VNC) --int $(EMULATOR_CONFIG_INT_PAIRS_DEFAULT)

.PHONY: send_emulator_configuration_all_enabled
send_emulator_configuration_all_enabled:
	pebble send-app-message --emulator=emery $(VNC) --int $(EMULATOR_CONFIG_INT_PAIRS_ALL_ENABLED)
