#!/bin/bash
# 真正的安装包：打开一次，放进几条待办，把小组件摆出来，打勾后回到妙传看待办有没有跟着完成。用法：smoke.sh <输出目录>
set -x
OUT=$1; mkdir -p "$OUT"
A=com.miaosend.app; H=com.miaosend.check
adb root; sleep 3; adb wait-for-device
adb install -r apk/*.apk > "$OUT/install.txt" 2>&1; cat "$OUT/install.txt"
adb install -r android/widget-check/app/build/outputs/apk/debug/app-debug.apk
adb shell appwidget grantbind --package $H --user 0
adb shell wm size 1080x2220; adb shell wm density 420
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
adb shell am start -W -n $A/.MainActivity; sleep 25; shot app
adb shell cat /data/data/$A/shared_prefs/miaosend_notify.xml | tee "$OUT/prefs.xml"
DIR=$(grep -o 'name="data">[^<]*' "$OUT/prefs.xml" | cut -d'>' -f2); echo "dir=$DIR"
adb shell am force-stop $A
adb shell pm grant $A android.permission.POST_NOTIFICATIONS
D=$(date +%F); T=$(date -d '+2 days' +%F)
echo "[{\"id\":\"a\",\"title\":\"报送年度总结材料\",\"note\":\"\",\"ddl\":\"$D\",\"remindTimes\":0,\"remindDays\":0,\"nodes\":[],\"done\":false,\"doneAt\":null,\"createdAt\":1,\"mail\":null,\"fired\":[]},{\"id\":\"b\",\"title\":\"合同评审意见反馈\",\"note\":\"\",\"ddl\":\"$T\",\"remindTimes\":0,\"remindDays\":0,\"nodes\":[],\"done\":false,\"doneAt\":null,\"createdAt\":1,\"mail\":null,\"fired\":[]}]" > todos.json
echo '{"smtpHost":"mail.example.com","smtpPort":25,"fromAddress":"me@example.com","recipients":[{"name":"内网","address":"in@example.com","checked":true}],"inboxEnabled":false,"notifyTodo":false}' > config.json
for f in todos config; do adb push $f.json "$DIR/$f.json"; adb shell "chown \$(stat -c %u:%g $DIR) $DIR/$f.json; chmod 600 $DIR/$f.json; restorecon $DIR/$f.json"; done
adb shell am start -W -n $H/$H.HostActivity --es pkg $A --es items main:10:10:390:200,small:10:230:190:190; sleep 12; shot widget
tap() { adb shell uiautomator dump /sdcard/u.xml; adb exec-out cat /sdcard/u.xml > "$OUT/ui.xml"
  adb shell input tap $(python3 -c "
import re,sys
b=re.findall(r'content-desc=\"$1\"[^>]*bounds=\"\[(\d+),(\d+)\]\[(\d+),(\d+)\]\"',open('$OUT/ui.xml').read())[0]
a=list(map(int,b)); print((a[0]+a[2])//2,(a[1]+a[3])//2)"); }
tap 完成; sleep 1.5; shot widget-checked; sleep 6
tap 新建待办; sleep 25; shot app-new
adb shell cat "$DIR/todos.json" > "$OUT/todos-after.json"
adb logcat -d | grep -E "WidgetCheck|AndroidRuntime|FATAL|miaosend" | tail -80 > "$OUT/log.txt"
exit 0
