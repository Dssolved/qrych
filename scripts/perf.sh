#!/usr/bin/env bash
# Performance scenario on QRych Dev: cold starts, manual entry and receipt opening, 5 times each.
# Needs Metro in production mode with marks on (see docs/DEVELOPMENT.md → «Производительность»)
# and demo data in QRych Dev. Usage: bash scripts/perf.sh <label>
# The phone is personal: every tap and key goes through phone.sh, which first checks that QRych Dev is in
# front and stops the script otherwise (B10). «Back» is pressed only on a screen opened over the list.
. "$(dirname "$0")/phone.sh"
"$ADB" reverse tcp:8081 tcp:8081 >/dev/null
"$ADB" logcat -c
# cold start: kill and reopen 3 times
for i in 1 2 3; do
  "$ADB" shell am force-stop "$PHONE_APP"
  openapp 9
done
tap 180 2200 1    # Activity tab
for i in 1 2 3 4 5; do
  tap 944 1794 2  # + (manual entry)
  key 4           # back to the list from the entry screen
  sleep 0.6
done
for i in 1 2 3 4 5; do
  tap 540 940 2   # second row of the list (a receipt in demo data)
  key 4           # back to the list from the receipt
  sleep 0.6
done
echo "== $1"
"$ADB" logcat -d -s ReactNativeJS:V | grep -o '\[perf\].*'
