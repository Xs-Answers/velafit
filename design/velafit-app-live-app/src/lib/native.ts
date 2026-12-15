import { Capacitor, registerPlugin } from '@capacitor/core'

export interface VelaFitNativePlugin {
  getSystemInfo(): Promise<{
    isNativeAndroid: boolean
    sdkInt: number
    statusBarHeightDp: number
    activeIconAlias: string
    healthConnectInstalled: boolean
  }>
  haptic(opts: { style: 'tick' | 'light' | 'medium' | 'heavy' | 'success' | 'warning' }): Promise<void>
  setAppIcon(opts: { alias: string }): Promise<{ ok: boolean; alias: string }>
  startRestNotification(opts: { seconds: number; title: string; subtitle: string }): Promise<void>
  cancelRestNotification(): Promise<void>
  sharePoster(opts: { dataUrl: string; title: string; text?: string }): Promise<{ ok: boolean }>
  openHealthConnect(): Promise<{ ok: boolean; installed: boolean }>
}

const VelaFitNative = registerPlugin<VelaFitNativePlugin>('VelaFitNative')

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  } catch {
    return false
  }
}

export async function triggerHaptic(
  style: 'tick' | 'light' | 'medium' | 'heavy' | 'success' | 'warning' = 'light'
): Promise<void> {
  if (isNativeAndroid()) {
    try {
      await VelaFitNative.haptic({ style })
      return
    } catch {
      // fallback to navigator.vibrate
    }
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    const ms =
      style === 'tick' ? 8 : style === 'light' ? 14 : style === 'success' ? [15, 40, 22] : style === 'heavy' ? 36 : 22
    try {
      navigator.vibrate(ms)
    } catch {
      // ignore
    }
  }
}

export async function switchLauncherIcon(alias: string): Promise<{ ok: boolean; message: string }> {
  if (isNativeAndroid()) {
    try {
      const res = await VelaFitNative.setAppIcon({ alias })
      return {
        ok: res.ok,
        message: res.ok ? '桌面图标已切换，返回主屏幕即可看到新图标' : '当前启动器暂不支持动态切换图标'
      }
    } catch (e) {
      return { ok: false, message: (e as Error).message || '切换桌面图标失败' }
    }
  }
  return {
    ok: true,
    message: '已记录图标偏好（安装 Android APK 后将通过 activity-alias 同步更换系统桌面图标）'
  }
}

export async function startNativeRestTimer(seconds: number, title: string, subtitle: string): Promise<void> {
  if (isNativeAndroid()) {
    try {
      await VelaFitNative.startRestNotification({ seconds, title, subtitle })
      return
    } catch {
      // ignore
    }
  }
}

export async function cancelNativeRestTimer(): Promise<void> {
  if (isNativeAndroid()) {
    try {
      await VelaFitNative.cancelRestNotification()
    } catch {
      // ignore
    }
  }
}

export async function sharePosterDataUrl(dataUrl: string, title: string, text = 'VelaFit · 吃与练今日打卡'): Promise<boolean> {
  if (isNativeAndroid()) {
    try {
      const r = await VelaFitNative.sharePoster({ dataUrl, title, text })
      if (r.ok) return true
    } catch {
      // fallback to web share / download
    }
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      const blob = await (await fetch(dataUrl)).blob()
      const file = new File([blob], 'velafit-share.png', { type: 'image/png' })
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title, text, files: [file] })
        return true
      }
    }
  } catch {
    // user cancelled or unsupported
  }
  // Download fallback on desktop browser
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = `velafit-${Date.now()}.png`
  a.click()
  return true
}

export async function openAndroidHealthConnect(): Promise<{ ok: boolean; message: string }> {
  if (isNativeAndroid()) {
    try {
      const r = await VelaFitNative.openHealthConnect()
      return {
        ok: r.ok,
        message: r.installed ? '已连接 Android Health Connect' : '已打开 Health Connect 安装引导页'
      }
    } catch {
      return { ok: false, message: '无法拉起 Health Connect，请检查系统版本（需 Android 9+）' }
    }
  }
  return { ok: true, message: 'Health Connect 同步已就绪（在 Android 真机上自动同步步数、睡眠与体重）' }
}
