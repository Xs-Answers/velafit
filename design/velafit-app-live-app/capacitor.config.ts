import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.velafit.fitness',
  appName: 'VelaFit',
  webDir: 'dist',
  // Android WebView 容器背景色与安全策略：
  // backgroundColor 与前端页面暖白底色一致，避免冷启动首帧出现黑屏或刺眼纯白闪烁；
  // 生产 APK 请在构建前注入 VITE_API_BASE（Cloud Run HTTPS 地址）与 VITE_MEDIA_CDN。
  android: {
    allowMixedContent: false,
    backgroundColor: '#F6F7F4'
  },
  server: {
    androidScheme: 'https'
  },
  // 启动屏配置（如需原生全屏过渡，可按需安装 @capacitor/splash-screen 插件并沿用以下参数）
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#F6F7F4',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false
    }
  }
}

export default config
