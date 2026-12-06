import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.orea.fitness',
  appName: 'Orea',
  webDir: 'dist',
  android: {
    // 网页里的 /api 由同目录的 server 提供；APK 里改成你部署好的后端地址
    allowMixedContent: false
  },
  server: {
    androidScheme: 'https'
  }
}

export default config
