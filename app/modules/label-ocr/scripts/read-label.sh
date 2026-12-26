#!/bin/bash
# Reads photos on a Mac with the phone's own reading code; one JSON object per photo.
# Usage: modules/label-ocr/scripts/read-label.sh photo.jpg [more.jpg ...]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
swiftc -O "$here/../ios/LabelReader.swift" "$here/main.swift" -o "$out/read-label"
"$out/read-label" "$@"
