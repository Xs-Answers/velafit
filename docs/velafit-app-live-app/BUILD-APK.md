# 打包成 APK（Android）

网页应用已经在 `design/velafit-app-live-app`，用 **Capacitor 9** 套一层原生壳，`/api` 仍走后端。
当前工程已包含：`capacitor.config.ts`、`android/`（原生工程）、CI 工作流。

## 零、实测通过的组合（2026-09，Windows）

本机从零装一遍，最终出包 167.8 MB，这条组合已验证：

| 部件 | 版本 / 位置 |
| --- | --- |
| JDK | Corretto 21.0.13.1 → `C:\Java\jdk-21`（`JAVA_HOME` 指这里） |
| SDK | cmdline-tools 12.0 → `C:\Android\Sdk\cmdline-tools\latest` |
| SDK 包 | `platform-tools` 37.0.3、`platforms;android-37.0`、`build-tools;37.0.0`、另装 `platforms;android-36` 备用 |
| Gradle | 9.8.2 **bin** 包（144 MB），走腾讯镜像或本地 `file://` |
| Maven | 阿里云 `google` + `public` 镜像排在 `google()` 前面 |
| 构建 | `gradlew.bat assembleDebug --no-daemon`，约 50 秒（首次含下载约 3 分钟） |

四个坑（都在这份工程的配置里修好了）：

1. **`platforms;android-37` 不存在** —— 仓库里叫 `platforms;android-37.0`。而 `compileSdkVersion` 必须写 `37`，
   降到 36 会被 `androidx.core:core-ktx:1.19.1` 挡下来（报 `checkDebugAarMetadata`：要求 compileSdk ≥ 37）。
2. **gradle-wrapper 默认从 services.gradle.org 拉** —— 实测 TLS 握手超时。已改成
   `distributionUrl=file\:///C:/Android/cache/gradle-9.8.2-bin.zip`；换机器时改成腾讯镜像
   `https://mirrors.cloud.tencent.com/gradle/gradle-9.8.2-bin.zip`（实测 17 MB/s）。注意 `validateDistributionUrl` 要留 `true`。
3. **`google()` 直连超时** —— `android/build.gradle` 两处 `repositories` 已经前置了
   `maven.aliyun.com/repository/google` 与 `/public`。
4. **cmdline-tools 解压后目录名必须是 `latest`** —— 否则 `sdkmanager` 找不到。

APK 体积 167.8 MB，其中 122.8 MB 是动作库的 GIF。要瘦身就临时把 `public/media/videos` 挪走再构建
（`pnpm build` → `cap sync` → `assembleDebug`），能压到约 45 MB，代价是动作详情页没有循环演示。

## 一、App 信息

| 项 | 值 |
| --- | --- |
| 包名 applicationId | `app.velafit.fitness` |
| 显示名 | VelaFit |
| minSdk | 26（Android 8.0） |
| compileSdk / targetSdk | 37 |
| Gradle | 9.8.2 · AGP 9.4.1 |
| webDir | `dist` |

## 二、本机构建（需要 JDK 21 + Android SDK）

```bash
cd design/velafit-app-live-app
pnpm build                 # 出 dist/
npx cap sync android       # 把 dist 同步进 android/app/src/main/assets/public
cd android
./gradlew assembleDebug    # Windows 用 gradlew.bat
```

产物：`android/app/build/outputs/apk/debug/app-debug.apk`，直接 `adb install -r` 或传到手机点开装。

环境变量（Windows 示例）：

```powershell
$env:JAVA_HOME = "C:\path\to\jdk-21"
$env:ANDROID_HOME = "C:\path\to\android-sdk"
# 或在 android/local.properties 里写 sdk.dir=C\:\\path\\to\\android-sdk
```

SDK 需要的包：

```bash
sdkmanager "platform-tools" "platforms;android-37" "build-tools;37.0.0"
```

## 三、CI 构建（本机没装 Android SDK 时用这条）

`.github/workflows/android-debug-apk.yml` 已经在仓库里：手动触发或打 `v*` 标签时，
在 GitHub 的 Ubuntu runner 上装 JDK 21 + SDK 37，跑完把 `velafit-debug-apk` 作为 artifact 挂出来，下载即得 APK。

## 四、装到手机之前要知道的两件事

**1. 后端地址。** APK 里网页是本地 file/https 上下文，`/api/recognize` 不会再被 Vite 代理，
需要在 `src/pages/Nutrition.tsx` 里把请求地址换成部署好的后端（例如 `https://api.your-host.com/api/recognize`），
或在 `capacitor.config.ts` 里配 `server.url` 指向线上站点。否则拍照识别会在「识别中」停住。

**2. 包里没带的东西。** 以下目录在 `.gitignore` 里，构建前要先在本机生成，否则页面能开但内容空：

| 缺什么 | 现象 | 怎么补 |
| --- | --- | --- |
| `public/data/exercises.json` | 动作库 0 条 | `node scripts/build-exercises.mjs` |
| `public/media/`（131 MB） | 动作缩略图与演示 GIF 不显示 | `pnpm fetch:media` |
| `public/data/foods.json` | 拍照识别匹配不到食物 | `pnpm build:foods` |

三样都补齐后 APK 大约 150 MB（媒体占大头）。要压小就只带 `public/media/images`（8.5 MB），
详情页的 GIF 改成按需从线上拉。

## 五、签名（上架才需要）

debug 包用自动生成的 debug keystore，只能自己装。上架要用自己的 keystore：

```bash
keytool -genkey -v -keystore velafit-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias velafit
cd android && ./gradlew assembleRelease   # 配好 signingConfigs 后
```
