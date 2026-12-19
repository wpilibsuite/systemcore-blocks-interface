#!/bin/bash

# Copyright (c) FIRST and other WPILib contributors.

# Builds a .blocks_lib file for each example library.
#
# Usage: ./build.sh [--force] [example_dir ...]
# With no arguments, every directory here that has a metadata.json is built. An example whose
# .blocks_lib is newer than everything it is built from is skipped, unless --force is given.
#
# Each example directory has metadata.json, and optional toolboxes/, components/, python_data/,
# locales/, and samples/ directories. The wheels are built from a python package in python/, and/or
# downloaded for the robot from the packages listed in requirements.txt. There can also be a
# python_toolbox.json. The output is example_libraries/build/<name>.blocks_lib.
#
# This doesn't use any files outside of example_libraries/.
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The version of the robotpy installer, which downloads the wheels that are built for the robot.
INSTALLER_REQUIREMENTS="$SCRIPT_DIR/installer_requirements.txt"
INSTALLER_VENV="$SCRIPT_DIR/venv"
# Every example is built into this one directory.
BUILD_DIR="$SCRIPT_DIR/build"

# Creates the venv with the robotpy installer, and updates it when the requirements have changed.
ensure_installer() {
    if ! cmp -s "$INSTALLER_REQUIREMENTS" "$INSTALLER_VENV/installed_requirements.txt"; then
        echo "Installing the robotpy installer..."
        python3 -m venv "$INSTALLER_VENV"
        "$INSTALLER_VENV/bin/python3" -m pip install --quiet -r "$INSTALLER_REQUIREMENTS"
        cp "$INSTALLER_REQUIREMENTS" "$INSTALLER_VENV/installed_requirements.txt"
    fi
}

FORCE=false
if [ "$1" = "--force" ]; then
    FORCE=true
    shift
fi

if [ $# -eq 0 ]; then
    set -- "$SCRIPT_DIR"/*/metadata.json
    set -- "${@%/metadata.json}"
fi

for EXAMPLE in "$@"; do
    EXAMPLE_DIR="$(cd "$EXAMPLE" && pwd)"
    NAME="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["name"])' "$EXAMPLE_DIR/metadata.json")"
    STAGING_DIR="$BUILD_DIR/.staging-$NAME"
    DOWNLOAD_DIR="$BUILD_DIR/.download-$NAME"
    OUTPUT="$BUILD_DIR/$NAME.blocks_lib"

    if ! $FORCE && [ -f "$OUTPUT" ] && [ -z "$(find "$EXAMPLE_DIR" "${BASH_SOURCE[0]}" "$INSTALLER_REQUIREMENTS" \
            \( -name __pycache__ -o -name venv -o -name .DS_Store \) -prune -o -newer "$OUTPUT" -print | head -1)" ]; then
        echo "$NAME is up to date, skipping."
        continue
    fi

    echo "Building $NAME..."
    rm -rf "$STAGING_DIR" "$DOWNLOAD_DIR" "$OUTPUT"
    mkdir -p "$STAGING_DIR/wheels"

    if [ -d "$EXAMPLE_DIR/python" ]; then
        python3 -m pip wheel --quiet --no-deps "$EXAMPLE_DIR/python" -w "$STAGING_DIR/wheels"
        # pip leaves build artifacts next to the source.
        rm -rf "$EXAMPLE_DIR/python/build" "$EXAMPLE_DIR/python/"*.egg-info
    fi
    if [ -f "$EXAMPLE_DIR/requirements.txt" ]; then
        ensure_installer
        "$INSTALLER_VENV/bin/robotpy" installer download --no-deps \
            -r "$EXAMPLE_DIR/requirements.txt" --cache-root "$DOWNLOAD_DIR"
        cp "$DOWNLOAD_DIR/pip_cache/"*.whl "$STAGING_DIR/wheels/"
        rm -rf "$DOWNLOAD_DIR"
    fi

    cp "$EXAMPLE_DIR/metadata.json" "$STAGING_DIR/"
    ENTRIES=(metadata.json wheels)
    for DIR in toolboxes components python_data locales; do
        if [ -d "$EXAMPLE_DIR/$DIR" ]; then
            mkdir -p "$STAGING_DIR/$DIR"
            cp "$EXAMPLE_DIR/$DIR/"*.json "$STAGING_DIR/$DIR/"
            ENTRIES+=("$DIR")
        fi
    done
    if [ -f "$EXAMPLE_DIR/python_toolbox.json" ]; then
        cp "$EXAMPLE_DIR/python_toolbox.json" "$STAGING_DIR/"
        ENTRIES+=(python_toolbox.json)
    fi
    if [ -d "$EXAMPLE_DIR/samples" ]; then
        cp -R "$EXAMPLE_DIR/samples" "$STAGING_DIR/"
        ENTRIES+=(samples)
    fi

    (cd "$STAGING_DIR" && python3 -m zipfile -c "$OUTPUT" "${ENTRIES[@]}")
    rm -rf "$STAGING_DIR"
    echo "  Created $OUTPUT"
done
