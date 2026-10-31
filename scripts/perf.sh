#!/usr/bin/env bash
# Performance scenario on QRych Dev: cold starts, manual entry and receipt opening, 5 times each.
# Needs Metro in production mode with marks on (see docs/DEVELOPMENT.md → «Производительность»)
# and demo data in QRych Dev. Usage: bash scripts/perf.sh <label>
ADB="$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"
URL="qrych-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"
"$ADB" reverse tcp:8081 tcp:8081 >/dev/null
"$ADB" logcat -c
# cold start: kill and reopen 3 times
for i in 1 2 3; do
  "$ADB" shell am force-stop kz.qrych.app.dev
  "$ADB" shell am start -a android.intent.action.VIEW -d "$URL" kz.qrych.app.dev >/dev/null
  sleep 9
done
"$ADB" shell input tap 180 2200   # Activity tab
sleep 1
for i in 1 2 3 4 5; do
  "$ADB" shell input tap 944 1794  # + (manual entry)
  sleep 2
  "$ADB" shell input keyevent 4
  sleep 1.2
done
for i in 1 2 3 4 5; do
  "$ADB" shell input tap 540 940   # second row of the list (a receipt in demo data)
  sleep 2
  "$ADB" shell input keyevent 4
  sleep 1.2
done
echo "== $1"
"$ADB" logcat -d -s ReactNativeJS:V | grep -o '\[perf\].*'
