# 10 · Capacitor、Android APK 打包与私有 GCS 素材瘦身

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **Capacitor**：把你的 React 网页代码装进一个**原生 Android 外壳（WebView）**，并打通手机震动、相机、Health Connect、桌面图标切换等原生能力，一键编译出真机可安装的 `.apk` 文件。
- **ADB（Android Debug Bridge）**：电脑通过 USB 线直接遥控手机安装 APK（`adb install -r`）、启动 App、看实时崩溃日志（`adb logcat`）的工程工具。
- **APK 瘦身（GCS CDN 懒加载）**：原本把 2,648 个动作演示 GIF（131 MB）全塞进 APK 里，安装包重达 **167.94 MB**；把素材迁到云端 **Google Cloud Storage（GCS）** 按需拉取后，APK 瞬间瘦身到 **36.31 MB（-78.4%）**！

---

## 二、为什么不能直接让 GCS 桶公开访问？我们怎么解决的？

很多企业级 GCP 组织开启了 **`public_access_prevention`（禁止存储桶公开访问）**，防止数据泄露。VelaFit 的解决方式非常优雅：

```mermaid
flowchart LR
    APK["手机 App (36.31 MB)\n请求 /api/v1/media/videos/0025.gif"] --> CR["Cloud Run (FastAPI)\n用 GCP 元数据服务拿内部 Token"]
    CR --> GCS[("私有 GCS 桶\ngs://velafit-fitness-velafit-uploads")]
    GCS --> CR --> APK
    Note["响应头附带 Cache-Control:\npublic, max-age=31536000, immutable\n手机缓存 1 年，第二次秒开！"]
```

---

## 三、在 VelaFit 项目里长什么样？

1. **环境变量注入**：构建 APK 时必须注入绝对地址（APK 里没有 Vite 本地代理）：
   - `VITE_API_BASE=https://velafit-api-835458249533.asia-east1.run.app`
   - `VITE_MEDIA_CDN=https://velafit-api-835458249533.asia-east1.run.app/api/v1/media`
2. **私有桶代理接口**：`design/velafit-app-live-app/backend/app/routers/core_api.py` 的 `serve_gcs_media()`。
3. **打包与真机安装四连命令**：
   ```powershell
   pnpm build                            # 1. React/TS 编译到 dist/
   pnpm exec cap sync android            # 2. 把 dist/ 同步进 Android 工程
   cd android && .\gradlew.bat :app:clean :app:assembleDebug --no-daemon  # 3. Gradle 编译 APK
   adb install -r -t app\build\outputs\apk\debug\app-debug.apk            # 4. USB 安装到真机
   ```

---

## 四、面试常问 & 自测题

1. **为什么 `Cache-Control: public, max-age=31536000, immutable` 很重要？**
   - 答：动作演示 GIF 的文件名带有内容哈希（如 `0001-2gPfomN.jpg`），内容永远不会变。设置 1 年 `immutable` 强缓存后，手机 WebView 加载一次后就永久命中本地磁盘缓存，既省流量又省 Cloud Run 代理开销。

👉 继续学习下一概念：[11 · Docker 容器化、Cloud Run、VPC 与 Secret Manager](11-docker-cloudrun-secretmanager.md)
