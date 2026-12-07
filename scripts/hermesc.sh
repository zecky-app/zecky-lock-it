#!/usr/bin/env bash
# Runs React Native's own Hermes compiler with the bundle passed as a bare
# file name. Hermes stores the input name in main.jsbundle, and React Native
# passes a full path into the builder's DerivedData (/Users/<name>/...).
# Compiling from inside the bundle's folder keeps that path out of the app.
# Set as HERMES_CLI_PATH in ios/.xcode.env. Same compiler, same flags.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
real="$here/../node_modules/hermes-compiler/hermesc/osx-bin/hermesc"
input="${*: -1}"
set -- "${@:1:$(($# - 1))}"
cd "$(dirname "$input")"
exec "$real" "$@" "$(basename "$input")"
