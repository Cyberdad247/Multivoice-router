#!/usr/bin/env bash
# N080: Build script for HTMX Documentation Site (BP-B single-source tree)
set -euo pipefail

echo "[+] Compiling static Go binary from ./cmd/server..."
GOOS=linux GOARCH=amd64 go build -o htmx-docs-server ./cmd/server

echo "[+] Creating release bundle from single-source pkg/htmxdocs/..."
rm -rf release
mkdir -p release/pkg/htmxdocs/static release/pkg/htmxdocs/templates release/pkg/htmxdocs/docs
cp htmx-docs-server release/
cp -r pkg/htmxdocs/static/* release/pkg/htmxdocs/static/
cp -r pkg/htmxdocs/templates/* release/pkg/htmxdocs/templates/
cp -r pkg/htmxdocs/docs/* release/pkg/htmxdocs/docs/

echo "[+] Packaging tarball..."
tar -czvf htmx-docs-release.tar.gz -C release .
rm -rf release
echo "[+] Build complete: htmx-docs-release.tar.gz ready for deployment."
