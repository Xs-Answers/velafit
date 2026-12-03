import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.orea.healthmerge',
  appName: 'Orea',
  webDir: 'dist',
  android: {
    // 真机联调时 API 在局域网 http://<PC-IP>:8787，WebView 是 https 源，
    // 所以要允许混合内容；上线换成 https 后端后关掉。
    allowMixedContent: true
  },
  server: {
    androidScheme: 'https'
  }
};

export default config;
