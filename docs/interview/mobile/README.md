# 移动端：Capacitor 打包 APK（含从零装工具链）

工程位置：`design/velafit-app-live-app/android`（Capacitor 9 + AGP 9.4.1 + Gradle 9.8.2）。

---

## 1. 为什么是 Capacitor

| 方案 | 结论 |
| --- | --- |
| Capacitor | ✅ 直接吃 `dist/` 静态目录，零改造；原生能力（相机/文件）按需加插件；本人能独立完成 |
| Cordova | 老，插件生态向 Capacitor 迁移，模板版本落后 |
| React Native / Flutter | 要把 React DOM 应用重写一遍，违背景「一套代码两处跑」 |

配置只有 8 行：

```ts
// capacitor.config.ts
{ appId: 'app.velafit.fitness', appName: 'VelaFit', webDir: 'dist',
  android: { allowMixedContent: false }, server: { androidScheme: 'https' } }
```

---

## 2. 打包链路（三条命令）

```bash
pnpm build                 # → dist/（含 media、data、fonts）
npx cap sync android       # dist → android/app/src/main/assets/public
cd android && gradlew.bat assembleDebug --no-daemon
```

产物 `android/app/build/outputs/apk/debug/app-debug.apk`，`aapt2 dump badging` 验证：

```
package: name='app.velafit.fitness' versionCode='1' versionName='1.0'
minSdkVersion:'26'  compileSdkVersion='37'  application-label:'VelaFit'
```

---

## 3. 从零装工具链（Windows 实测）

| 部件 | 版本 / 落地位置 | 备注 |
| --- | --- | --- |
| JDK | Corretto **21.0.13.1** → `C:\Java\jdk-21` | 压缩包内多一层目录，解压后要取 `jdk21.0.13_1` 那层 |
| cmdline-tools | 12.0 → `C:\Android\Sdk\cmdline-tools\latest` | **目录名必须是 `latest`** |
| SDK 包 | `platform-tools` 37.0.3、`platforms;android-37.0`、`build-tools;37.0.0` | `android-37` **不存在** |
| Gradle | 9.8.2-**bin**（144.6 MB） | 腾讯镜像 9 秒下完（17 MB/s） |
| Maven | 阿里云 `google` + `public` 镜像前置 | 直连 Google Maven 超时 |

环境变量（用户级，装完必须重开终端）：

```powershell
[Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Java\jdk-21", "User")
[Environment]::SetEnvironmentVariable("ANDROID_HOME", "C:\Android\Sdk", "User")
```

`android/local.properties` 里写 `sdk.dir=C\:\\Android\\Sdk`（双反斜杠；该文件已 gitignore）。

---

## 4. 四个坑：根因 + 修复 + 量化

### 坑 1：`platforms;android-37` 装不上

```
Warning: Failed to find package 'platforms;android-37'
```

**根因**：SDK 仓库里 37 系列的包名带补丁号，是 `platforms;android-37.0` / `37.1` / `37.2`。
**修复**：装 `platforms;android-37.0`，`compileSdkVersion` 仍写 `37`（AGP 认主版本号）。

### 坑 2：`compileSdk` 降到 36 直接构建失败

```
Dependency 'androidx.core:core-ktx:1.19.1' requires ... compile against version 37 or later
Execution failed for task ':app:checkDebugAarMetadata'
```

**根因**：Capacitor 9 的 `variables.gradle` 引的 androidx 版本强制要求 compileSdk ≥ 37。
**修复**：`compileSdk = 37`，`targetSdk` 可留 36。这条值得记：**新 AndroidX 会反向锁定 compileSdk**。

### 坑 3：Gradle wrapper 下载 TLS 超时

```
java.net.SocketTimeoutException: Read timed out
at org.gradle.wrapper.GradleWrapperMain.main
```

**根因**：`distributionUrl` 指向 `services.gradle.org`，重定向到 CDN 后握手超时。
**修复**：本地 `file:///C:/Android/cache/gradle-9.8.2-bin.zip`，或腾讯镜像。
**注意**：改的时候别把 `validateDistributionUrl` 一起改了（我用正则一把改坏过，值为 URL 导致解析失败，改回 `true`）。

### 坑 4：`google()` Maven 超时

**修复**：`android/build.gradle` 两处 `repositories` 前置阿里云镜像：

```gradle
maven { url 'https://maven.aliyun.com/repository/google' }
maven { url 'https://maven.aliyun.com/repository/public' }
google(); mavenCentral()
```

**面试讲法**：这四个坑的共性不是「配置难」，而是**在受限网络里做构建要先把依赖源本地化/镜像化**。
定位方法很朴素：看 Gradle 报的 task 名（`checkDebugAarMetadata` → 依赖元数据；`GradleWrapperMain` → 分发包），
一步就能判断是依赖问题还是下载问题，不用瞎试。

---

## 5. 体积分析与优化

| 内容 | 体积 |
| --- | --- |
| 动作库演示 GIF（1,324 个） | **122.8 MB** |
| 动作库缩略图（1,324 张） | 8.5 MB |
| 字体（3 款） | 约 10 MB |
| JS + CSS + 图标 | < 1 MB |
| **APK 合计** | **167.8 MB** |

瘦身方案（可选）：构建前把 `public/media/videos` 挪走 → APK 约 45 MB，代价是动作详情页无循环演示。
取舍原则：演示 GIF 是「好看」不是「能用」，真要发版应该按需从线上拉，而不是打进包。

---

## 6. WebView 与后端的三个注意点

1. **`/api` 不再有 Vite 代理**：APK 里是 `https://localhost` 上下文，必须换成线上后端绝对地址
2. **混合内容**：`allowMixedContent: false`，后端必须 HTTPS
3. **CORS**：服务端已开 `access-control-allow-origin: *`；上生产应收敛到 WebView 的 origin

---

## 7. CI：把「我这台机器能构建」变成「谁都能构建」

`.github/workflows/android-debug-apk.yml`：

```yaml
- actions/setup-java@v4        (temurin 21)
- android-actions/setup-android@v3
  packages: 'platform-tools platforms;android-37 build-tools;37.0.0'
- pnpm install && pnpm build
- npx cap sync android
- ./gradlew assembleDebug --no-daemon
- actions/upload-artifact@v4   → velafit-debug-apk
```

**面试讲法**：CI 的价值是**把「我机器上能跑」这个隐性依赖显性化**。
我这次就是先在本机踩完四个坑，才写出这个 workflow——顺序不能反，
否则 CI 会以「环境问题」的形式反复失败，你还不知道是自己的代码还是 runner 的问题。
