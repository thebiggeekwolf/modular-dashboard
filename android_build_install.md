cd ~/modular-dashboard

npm run --workspace=@moddash/mobile build
npm run --workspace=@moddash/mobile cap:sync

cd apps/mobile/android
./gradlew assembleDebug

adb install -r app/build/outputs/apk/debug/app-debug.apk
