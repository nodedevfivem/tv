#!/bin/sh
# Collects the website files that Cloudflare serves.
set -e
rm -rf dist; mkdir -p dist/data
cp -r index.html app.js account.js admin.js extra.css img lib dist/
cp data/channels.json dist/data/
cat > dist/_headers <<'H'
/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; media-src https: blob:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
H
