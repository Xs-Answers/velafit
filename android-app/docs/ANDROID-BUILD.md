# Android 构建记录：从零装工具链到出 APK

本机原始状态（构建前实测）：**没有 JDK、没有 Android SDK、没有 Android Studio、没有 HBuilderX**，只有 Node。
下面是这次真实跑通的每一步（含踩到的坑与绕过方式），可复现。

---

## 0. 最终产物

```
android-app/dist-apk/orea-debug-2026-12-03.apk   4.21 MB
package com.orea.healthmerge  versionName 1.0  versionCode 1
minSdk 22 · targetSdk 34 · compileSdk 34
签名：debug keystore（v1 + v2 均验证通过，仅测试用）
```

在 **Android 14 模拟器（Pixel 5，x86_64，WHPX 硬件加速）** 上安装并跑通主链路，见
[`VERIFICATION.md`](VERIFICATION.md) 第 8 节与 `docs/screenshots/android-*.png`。

---

## 1. JDK 17

Capacitor 6 / AGP 8.2.1 需要 JDK 17。

**坑①：** 先用 Adoptium 官方 API（`api.adoptium.net`）下载，速度只有 0.03 MB/s，卡在 10MB。
**绕过：** 清华镜像 `mirrors.tuna.tsinghua.edu.cn/Adoptium/17/jdk/x64/windows/`，191 MB 秒下。

```powershell
mkdir C:\Users\Answers\android-toolchain\dl
curl.exe -L -o C:\Users\Answers\android-toolchain\dl\jdk17.zip `
  "https://mirrors.tuna.tsinghua.edu.cn/Adoptium/17/jdk/x64/windows/OpenJDK17U-jdk_x64_windows_hotspot_17.0.21.1_2.zip"
tar.exe -xf C:\Users\Answers\android-toolchain\dl\jdk17.zip -C C:\Users\Answers\android-toolchain\jdk
# 得到 jdk-17.0.21.1+2，JAVA_HOME 指向它
```

用 zip 而不是 installer：不需要管理员权限，不弹 UAC。

## 2. Android SDK（命令行，不装 Android Studio）

```powershell
# 2.1 cmdline-tools
curl.exe -L -o dl\cmdline-tools.zip "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip"
# 解压到 <sdk>\cmdline-tools\latest（注意要多套一层 latest 目录，否则 sdkmanager 找不到自己）
Expand-Archive dl\cmdline-tools.zip -DestinationPath <sdk>\cmdline-tools-tmp
Move-Item <sdk>\cmdline-tools-tmp\cmdline-tools <sdk>\cmdline-tools\latest

# 2.2 接受许可 + 装需要的包（按 variables.gradle 的 compileSdk 34 来）
$env:JAVA_HOME = "C:\Users\Answers\android-toolchain\jdk\jdk-17.0.21.1+2"
$sdkm = "C:\Users\Answers\android-toolchain\android-sdk\cmdline-tools\latest\bin\sdkmanager.bat"
(1..30 | % { "y" }) -join "`n" | & $sdkm --sdk_root=<sdk> --licenses
& $sdkm --sdk_root=<sdk> "platform-tools" "platforms;android-34" "build-tools;34.0.0"
```

装完核对：`adb version` → 1.0.41 / 37.0.3；`aapt2 version` → 2.19。

## 3. 指向 SDK

`apps/web/android/local.properties`（**这个文件不要提交**，Capacitor 的 android/.gitignore 已忽略）：

```properties
sdk.dir=C:/Users/Answers/android-toolchain/android-sdk
```

JDK 用环境变量 `JAVA_HOME` 或 `-Dorg.gradle.java.home=...` 传，不写进仓库。

## 4. Gradle 发行版

**坑②：** wrapper 去 `services.gradle.org` 拉 `gradle-8.2.1-all.zip`（184 MB），速度 0.03 MB/s，基本等于卡死。
**绕过：** 腾讯镜像 ~15 MB/s，下好后直接放进 wrapper 的缓存目录（**不改仓库里的 distributionUrl**）：

```powershell
$d = "$env:USERPROFILE\.gradle\wrapper\dists\gradle-8.2.1-all\d8pvvlun5bx6sdtwqhf8y9z4b"
curl.exe -L -o "$d\gradle-8.2.1-all.zip" "https://mirrors.cloud.tencent.com/gradle/gradle-8.2.1-all.zip"
```

wrapper 发现 `.zip` 已存在就直接解压，不再下载。

## 5. 打包

```powershell
cd android-app
pnpm --filter @orea/web build                 # vue-tsc + vite build
cd apps/web
node node_modules\@capacitor\cli\bin\capacitor sync android
cd android
$env:JAVA_HOME="C:\Users\Answers\android-toolchain\jdk\jdk-17.0.21.1+2"
$env:ANDROID_HOME="C:\Users\Answers\android-toolchain\android-sdk"
.\gradlew.bat --no-daemon assembleDebug
```

首次 4 分 09 秒（含下载 AGP 依赖），增量 17 秒。
产物：`apps/web/android/app/build/outputs/apk/debug/app-debug.apk`。

`aapt2 dump badging` 核对：

```
package: name='com.orea.healthmerge' versionCode='1' versionName='1.0' compileSdkVersion='34'
sdkVersion:'22'  targetSdkVersion:'34'
uses-permission: name='android.permission.INTERNET'
application-label:'Orea'
launchable-activity: name='com.orea.healthmerge.MainActivity'
```

`apksigner verify`：v1 = true，v2 = true。

## 6. 让 App 能连上本机 API（三个坑）

**坑③ 地址：** APK 里的 `/api` 请求会打到 `https://localhost/api`（WebView 自己的源），不是你的电脑。
- 构建时用 `.env.local` 里的 `VITE_API_BASE=http://<PC-IP>:8787`；
- App 内还留了「我的 → 开发连接」，可以在真机上直接改地址并测试连通性；
- 客户端会自动尝试 `BUILD_BASE` → `http://localhost:8787` → `http://10.0.2.2:8787`（模拟器访问宿主的别名）。

**坑④ 明文流量：** targetSdk 34 默认禁止 http。第一次装上去首页报
`连不上接口（试过 …）: Failed to fetch`，即使 `adb reverse` 已建立。
修法：`AndroidManifest.xml` 的 `<application>` 加 `android:usesCleartextTraffic="true"`（已在文件里注明「正式发布请换 HTTPS 并删掉」）。
同时 `capacitor.config.ts` 里 `android.allowMixedContent: true`（WebView 是 https 源，要允许混合内容）。

**坑⑤ 输入：** `adb shell input text` 只能打 ASCII，中文打不进去；`input tap` 坐标容易点偏。
**绕过：** 走 Chrome DevTools Protocol 直接操作 DOM（debug 包默认开 WebView 调试）：

```powershell
adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
node scripts/e2e-android.mjs    # 全链路断言
node scripts/shot-android.mjs   # 逐屏截图
```

## 7. 模拟器（可选）

```powershell
& $sdkm --sdk_root=<sdk> "emulator" "system-images;android-34;google_apis;x86_64"
"y" | & avdmanager create avd -n orea34 -k "system-images;android-34;google_apis;x86_64" -d pixel_5
& <sdk>\emulator\emulator.exe -avd orea34 -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect
adb wait-for-device && adb shell getprop sys.boot_completed   # 约 60s 起来
adb install -r dist-apk/orea-debug-2026-12-03.apk
adb reverse tcp:8787 tcp:8787                                  # 模拟器 localhost:8787 → 宿主
adb shell am start -n com.orea.healthmerge/.MainActivity
```

`emulator -accel-check` 输出 `WHPX(10.0.26300) is installed and usable` —— 有硬件加速才能这么顺。

## 8. 真机怎么装

1. 手机开「开发者选项 → USB 调试」，插线，`adb devices` 看到设备。
2. `adb install -r dist-apk/orea-debug-2026-12-03.apk`（或直接把 APK 传手机点安装）。
3. 电脑上 `pnpm dev:api` 起来，确认手机能访问 `http://<PC-IP>:8787/api/health`（Windows 防火墙要放行 8787，或临时关掉）。
4. 打开 App；如果连不上，进「我的 → 开发连接」，填 `http://<PC-IP>:8787` → 测试连接 → 保存并刷新。

## 9. 出 release 包（还没做）

```powershell
keytool -genkeypair -v -keystore orea-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias orea
# android/app/build.gradle 里加 signingConfigs，然后：
.\gradlew.bat assembleRelease
```

release 必须：把 `usesCleartextTraffic` 去掉、后端换 HTTPS、`allowMixedContent` 关掉。
