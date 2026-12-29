#!/bin/bash
# Removes the demo and its data from the server: bash infra/demo/sil.sh <ssh name>
# First take the site's file out of the proxy's folder and reload the proxy (README.md).
set -euo pipefail
ssh "$1" 'cd ~/nutriscan-demo && docker compose down --volumes && docker images -q nutriscan-demo | sort -u | xargs -r docker rmi -f && find . -mindepth 1 -delete && echo silindi'
