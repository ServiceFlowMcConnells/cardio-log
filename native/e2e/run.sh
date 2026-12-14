#!/usr/bin/env bash
# Emulator check of the rest timer notification: look, buttons, sync back to the app, lock screen.
set -x
OUT=native/e2e/out; mkdir -p $OUT
APK=native/android/app/build/outputs/apk/debug/app-debug.apk
adb install -r -g $APK
adb shell pm grant ie.traininglog.app android.permission.POST_NOTIFICATIONS || true
adb shell settings put system screen_off_timeout 600000
adb shell am start -n ie.traininglog.app/.MainActivity
sleep 25
SOCK=$(adb shell cat /proc/net/unix | grep -o "webview_devtools_remote_[0-9]*" | head -1)
adb forward tcp:9222 localabstract:$SOCK
adb shell screencap -p /sdcard/s0.png && adb pull /sdcard/s0.png $OUT/0-app.png
node native/e2e/cdp.mjs 9222 health 2>&1 | tee $OUT/cdp.txt
# Keyboard: tap the sign-in email field, then screenshot (no blank band above the keyboard)
adb shell input tap 540 1000
sleep 3
adb shell screencap -p /sdcard/sk.png && adb pull /sdcard/sk.png $OUT/0-keyboard.png
adb shell input keyevent KEYCODE_BACK
sleep 1
node native/e2e/cdp.mjs 9222 start 2>&1 | tee -a $OUT/cdp.txt
adb shell input keyevent KEYCODE_HOME
sleep 2
adb shell cmd statusbar expand-notifications
sleep 3
adb shell screencap -p /sdcard/s1.png && adb pull /sdcard/s1.png $OUT/1-shade.png
# Tap "+15 s" on the notification (measured from the pixel_6 screenshot: 54% across, 40% down)
adb shell input tap 585 957
sleep 3
adb shell screencap -p /sdcard/s2.png && adb pull /sdcard/s2.png $OUT/2-shade-after-plus15.png
SOCK=$(adb shell cat /proc/net/unix | grep -o "webview_devtools_remote_[0-9]*" | head -1)
adb forward --remove-all; adb forward tcp:9222 localabstract:$SOCK
node native/e2e/cdp.mjs 9222 state 2>&1 | tee -a $OUT/cdp.txt
# Same notification with the phone in dark mode, then again a few seconds later (the progress line should have moved)
adb shell cmd uimode night yes
sleep 3
adb shell cmd statusbar expand-notifications
sleep 2
adb shell screencap -p /sdcard/s2d.png && adb pull /sdcard/s2d.png $OUT/2b-shade-dark.png
sleep 6
adb shell screencap -p /sdcard/s2e.png && adb pull /sdcard/s2e.png $OUT/2c-shade-dark-later.png
adb shell cmd uimode night no
adb shell dumpsys activity services ie.traininglog.app | grep -iE "RestTimerService|isForeground|foregroundServiceType" | head -10 > $OUT/service.txt
adb shell cmd statusbar collapse
# Lock screen
adb shell locksettings set-pin 1111 || true
adb shell input keyevent KEYCODE_SLEEP
sleep 3
adb shell input keyevent KEYCODE_WAKEUP
sleep 3
adb shell screencap -p /sdcard/s3.png && adb pull /sdcard/s3.png $OUT/3-lockscreen.png
adb shell dumpsys notification --noredact | grep -A3 "pkg=ie.traininglog.app" | head -20 > $OUT/notifications.txt
cat $OUT/notifications.txt
adb logcat -d | grep -iE "RestTimer|traininglog|AndroidRuntime|RemoteViews|Bad notification" | tail -80 > $OUT/logcat.txt
exit 0
