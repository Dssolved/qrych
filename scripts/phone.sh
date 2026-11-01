# Safe phone driving over adb for QRych Dev: source it from bash, then call the helpers.
#   . scripts/phone.sh
#   openapp; tap 944 1794; shot add      # screenshot → $SHOT_DIR/add.png
# Every tap/swipe/key/text first checks that QRych Dev is in the foreground and stops otherwise:
# this is a personal phone, and a blind "back" or tap once ended up placing a call.
ADB="${ADB:-$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe}"
SHOT_DIR="${SHOT_DIR:-${TMPDIR:-/tmp}}"
PHONE_APP="${PHONE_APP:-kz.qrych.app.dev}"

guard() {
  local f
  f=$(timeout 10 "$ADB" shell dumpsys window | grep -m1 mCurrentFocus)
  case "$f" in
    *"$PHONE_APP/"*) return 0 ;;
    *) echo "ABORT: focus is not $PHONE_APP: $f"; exit 1 ;;
  esac
}
tap() { guard; timeout 10 "$ADB" shell input tap "$1" "$2"; sleep "${3:-0.6}"; }
swipe() { guard; timeout 10 "$ADB" shell input swipe "$1" "$2" "$3" "$4" "${5:-300}"; sleep 1; }
key() { guard; timeout 10 "$ADB" shell input keyevent "$@"; sleep 0.6; }
text() { guard; timeout 10 "$ADB" shell input text "$1"; sleep 0.6; }
shot() { timeout 15 "$ADB" exec-out screencap -p > "$SHOT_DIR/$1.png"; echo "$SHOT_DIR/$1.png"; }
# opens QRych Dev on the Metro server (adb reverse is kept alive by npm run dev)
openapp() {
  timeout 10 "$ADB" shell am start -a android.intent.action.VIEW \
    -d "qrych-dev://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" "$PHONE_APP" >/dev/null
  sleep "${1:-3}"
}
