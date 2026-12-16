#!/bin/sh
# Publish CaterConnect to https://caterconnect.surge.sh
#
# Build, then push the built folder to surge. The surge login is
# arasanalza.610@gmail.com; its password lives in the vault as
# "Surge (CaterConnect host)". Copy it to a file first with
#   tools vault write-file --key password --name "Surge (CaterConnect host)"
# then run this script with SURGE_PW_FILE pointing at that file.
set -e
cd "$(dirname "$0")/.."
: "${SURGE_PW_FILE:?set SURGE_PW_FILE to the file holding the surge password}"
npm run build
rm -rf .surge-dist
cp -r dist .surge-dist
# Surge serves 200.html for any path it does not have, which is the SPA fallback.
cp .surge-dist/index.html .surge-dist/200.html
{ printf '%s\n' "arasanalza.610@gmail.com"; cat "$SURGE_PW_FILE"; } > /tmp/surge-in.txt
chmod 600 /tmp/surge-in.txt
script -qec "./node_modules/.bin/surge ./.surge-dist caterconnect.surge.sh" /dev/null < /tmp/surge-in.txt
rm -f /tmp/surge-in.txt
