# 09 · React 18、TypeScript、Vite 构建与路由分包瘦身

> 返回主教程：[TUTORIAL.md](../../../TUTORIAL.md)

---

## 一、一句话大白话理解

- **React 18**：用「积木组件」搭界面的前端框架。数据变了（比如你喝了 250ml 水），React 自动帮你只重画页面上饮水数字那一小块，不用整页刷新。
- **TypeScript（TS）**：给 JavaScript 加上**类型安检门**。写代码时就把「把字符串当数字算」这种低级 Bug 在编译期（`tsc --noEmit`）提前拦下来。
- **Vite**：把几百个 `.tsx` 和 `.css` 源码文件打包成浏览器/手机能极速运行的静态产物（`dist/`）的**超快构建工具**。
- **路由懒加载（Code Splitting）**：本来打开首页要把 18 个页面的代码一次性全背在身上（626 KB）；分包后，打开首页只加载首页必需的代码（**106.97 KB，瘦身 82.9%**），等你点进「运动页」或「AI 教练页」时再按需加载那一页的小文件。

---

## 二、在 VelaFit 项目里长什么样？

1. **全局状态管理（`useSyncExternalStore`）**：`design/velafit-app-live-app/src/lib/store.ts`
   - React 18 原生 Hook `useSyncExternalStore` 驱动 `useVelaFitStore()`，实现全 App 18 屏数据实时自洽（首页热量 = 饮食页四餐之和 = 洞察页日均）。
   - 系统真实日期同步：`TODAY_DATE = toLocalDateStr(new Date())` 和 `buildCurrentWeekDates()` 自动对齐手机系统时钟。
2. **路由懒加载配置**：`design/velafit-app-live-app/src/App.tsx`
   ```tsx
   const Agent = lazy(() => import('./pages/Agent'))
   // 配合 <Suspense fallback={...}> 按需加载
   ```
3. **公共依赖拆包**：`design/velafit-app-live-app/vite.config.ts`
   - 通过 `manualChunks: { 'vendor-react': ['react', 'react-dom', 'react-router-dom'] }` 把几乎不变的 React 框架单独拆成缓存包，业务改动发版时用户浏览器无需重新下载框架代码。
4. **本地开发代理**：`vite.config.ts` 里的 `proxy: { '/api': 'http://127.0.0.1:8787' }` 让本地前端请求 `/api/*` 自动转发给本机 FastAPI，无跨域烦恼。

---

## 三、面试常问 & 自测题

1. **为什么把 `index.js` 从 626 KB 拆成 106.97 KB 能明显加快 Android App 冷启动？**
   - 答：Android WebView 首次打开页面必须把主包 JS 完整读取、词法解析、编译执行完才会渲染首屏（FCP/TTI）。砍掉 82.9% 的首屏非必要代码，首屏解析时间成倍下降。

👉 继续学习下一概念：[10 · Capacitor、Android APK 打包与私有 GCS 瘦身](10-capacitor-android-apk.md)
