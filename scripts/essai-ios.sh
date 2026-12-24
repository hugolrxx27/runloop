set -ex
mkdir -p shots; ID=io.github.hugolrxx27.runloop; P=ios/App/App/Info.plist
/usr/libexec/PlistBuddy -c 'Add :NSLocationWhenInUseUsageDescription string RUNLOOP trace une boucle depuis ta position.' $P
/usr/libexec/PlistBuddy -c 'Add :NSLocationAlwaysAndWhenInUseUsageDescription string RUNLOOP suit ta course.' $P
/usr/libexec/PlistBuddy -c 'Add :UIBackgroundModes array' -c 'Add :UIBackgroundModes:0 string location' $P
xcodebuild -version
cd ios/App; W="-project App.xcodeproj"; [ -d App.xcworkspace ] && W="-workspace App.xcworkspace"
xcodebuild $W -scheme App -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath build CODE_SIGNING_ALLOWED=NO -quiet; cd ../..
DEV=$(xcrun simctl list devices available | grep -m1 'iPhone' | grep -oE '[0-9A-F-]{36}'); xcrun simctl boot $DEV; xcrun simctl bootstatus $DEV
xcrun simctl install $DEV ios/App/build/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl privacy $DEV grant location $ID; xcrun simctl location $DEV set 52.0907,5.1214
xcrun simctl launch $DEV $ID; sleep 30; xcrun simctl io $DEV screenshot shots/accueil.png
