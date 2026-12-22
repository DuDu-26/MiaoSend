#!/bin/bash
# 在模拟器里把小组件摆出来截图，并试着打一次勾。用法：shots.sh <输出目录>
set -x
OUT=$1; mkdir -p "$OUT"
H=com.miaosend.check
adb install -r android/widget-check/app/build/outputs/apk/debug/app-debug.apk
adb shell appwidget grantbind --package $H --user 0
adb shell settings put global window_animation_scale 0
adb shell wm size 1080x2220; adb shell wm density 420
show() { adb shell am start -W -n $H/$H.HostActivity --activity-clear-task "${@:2}"; sleep 4; adb exec-out screencap -p > "$OUT/$1.png"; }
show warm --es items main:10:10:390:200
show light --es items main:10:10:390:190,main:10:215:390:330,small:10:560:190:190,small:215:560:185:140
adb shell uiautomator dump /sdcard/u.xml; adb exec-out cat /sdcard/u.xml > "$OUT/ui.xml"
XY=$(python3 - "$OUT/ui.xml" <<'P'
import re,sys
n=re.findall(r'content-desc="完成"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',open(sys.argv[1]).read())
a=list(map(int,n[0])); print((a[0]+a[2])//2,(a[1]+a[3])//2)
P
)
adb logcat -c
adb shell "input tap $XY & for i in 1 2 3 4 5 6; do screencap -p /sdcard/c\$i.png; date +%T.%N; done" > "$OUT/times.txt"
for i in 1 2 3 4 5 6; do adb exec-out cat /sdcard/c$i.png > "$OUT/checked-$i.png"; done; sleep 4; adb exec-out screencap -p > "$OUT/checked2.png"
adb shell run-as $H cat shared_prefs/miaosend_widget.xml > "$OUT/ops.xml"
show empty --es seed empty --es items main:10:10:390:190,main:10:215:390:330,small:10:560:190:190
show few --es seed few --es items main:10:10:390:300,main:10:325:390:440 --es theme purple
adb shell cmd uimode night yes; sleep 2
show dark --es items main:10:10:390:190,main:10:215:390:330,small:10:560:190:190,small:215:560:185:140
show forcedlight --es mode light --es items main:10:10:390:330,small:10:355:190:190
adb shell cmd uimode night no; sleep 2
show forceddark --es mode dark --es theme green --es items main:10:10:390:330,small:10:355:190:190
adb shell settings put system font_scale 1.3; sleep 2
show bigfont --es items main:10:10:390:190,main:10:215:390:330,small:10:560:190:190
adb shell settings put system font_scale 1.0
adb logcat -d | grep -E "WidgetCheck|AndroidRuntime|MiaoSend|RemoteViews" | tail -80 > "$OUT/log.txt"
exit 0
