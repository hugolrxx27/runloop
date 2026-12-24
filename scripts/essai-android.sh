set -ex
mkdir -p shots; ID=io.github.hugolrxx27.runloop
adb install android/app/build/outputs/apk/debug/app-debug.apk
adb shell pm grant $ID android.permission.ACCESS_FINE_LOCATION; adb shell pm grant $ID android.permission.ACCESS_COARSE_LOCATION
adb emu geo fix 5.1214 52.0907
adb shell am start -W -n $ID/.MainActivity
for i in 1 2 3 4 5 6; do sleep 4; adb emu geo fix 5.1214 52.0907; done
adb exec-out screencap -p > shots/accueil.png
# What the real WebView offers, read through its debugging socket
PID=$(adb shell pidof $ID); adb forward tcp:9222 localabstract:webview_devtools_remote_$PID
node scripts/essai-webview.mjs | tee shots/android.txt
adb exec-out screencap -p > shots/fin.png
