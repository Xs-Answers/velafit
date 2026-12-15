import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft, Pencil } from 'lucide-react'
import { Statusbar } from '../components'
import { AmbientBackdrop } from '../components/LiquidVisuals'
import { getApiBase, setApiBase, testApiConnection } from '../lib/api'
import { openAndroidHealthConnect, switchLauncherIcon, triggerHaptic } from '../lib/native'
import {
  fetchActiveDevices,
  loginAccount,
  loginAsGuest,
  loginWithEmailOtp,
  loginWithSms,
  loginWithWeChat,
  logoutAccount,
  registerAccount,
  revokeDeviceSession,
  sendEmailOtp,
  sendSmsCode,
  useAuth,
  type DeviceSession
} from '../lib/auth'
import { hydrateFromDatabase, velafitActions, TODAY_DATE, useVelaFitStore, type UserProfile } from '../lib/store'
import './me.css'

type SheetKind =
  | null
  | 'auth'
  | 'cloud'
  | 'profile'
  | 'weight'
  | 'goals'
  | 'health'
  | 'reminders'
  | 'feedback'
  | 'rate'
  | 'about'
  | 'terms'
  | 'privacy'
  | 'reset'

const APP_ICONS: { id: string; label: string; bg: string }[] = [
  { id: 'default', label: '默认', bg: '#0b1a33' },
  { id: 'marshmallow', label: '棉花糖', bg: 'linear-gradient(135deg, #efeaf6, #f7e6f3)' },
  { id: 'orange', label: '活力橘', bg: 'linear-gradient(135deg, #f8a848, #f87050)' },
  { id: 'glass', label: '液态玻璃', bg: 'linear-gradient(135deg, #dfe9f7, #ffffff)' },
  { id: 'aurora', label: '极光蓝紫', bg: 'linear-gradient(135deg, #6b85f8, #a18cf8)' },
  { id: 'mint', label: '薄荷青', bg: 'linear-gradient(135deg, #14cfc4, #6ee7df)' },
  { id: 'festive', label: '新春红', bg: 'linear-gradient(135deg, #c8342c, #e8584a)' },
  { id: 'gold', label: '流金', bg: 'linear-gradient(135deg, #c9a227, #f0d068)' },
  { id: 'obsidian', label: '曜石黑', bg: 'linear-gradient(135deg, #1b2234, #090d16)' },
  { id: 'flat', label: '极简白', bg: '#e9edf5' }
]

const REMINDER_ITEMS: { time: string; title: string; desc: string }[] = [
  { time: '08:00', title: '早餐提醒', desc: '拍照或一键套用模板记录早餐' },
  { time: '12:30', title: '午餐提醒', desc: '查看今日剩余热量与蛋白质预算' },
  { time: '18:30', title: '晚餐提醒', desc: '合理分配晚餐碳水与脂肪摄入' },
  { time: '20:00', title: '训练提醒', desc: '按计划完成今日力量或有氧训练' }
]

const THEME_LABELS: Record<UserProfile['theme'], string> = {
  system: '跟随系统',
  light: '浅色模式',
  dark: '深色液态玻璃'
}

function formatWeight(kg: number, unit: UserProfile['unit']): string {
  if (unit === 'imperial') {
    return `${(kg * 2.20462).toFixed(1)} lb`
  }
  return `${kg.toFixed(1)} kg`
}

function formatHeight(cm: number, unit: UserProfile['unit']): string {
  if (unit === 'imperial') {
    const totalIn = cm / 2.54
    const ft = Math.floor(totalIn / 12)
    const inch = Math.round(totalIn % 12)
    return `${ft}'${inch}"`
  }
  return `${cm} cm`
}

function estimateTargetDateStr(remainKg: number): string {
  const base = new Date(`${TODAY_DATE}T12:00:00`)
  const daysNeeded = Math.max(7, Math.ceil((remainKg / 0.5) * 7))
  base.setDate(base.getDate() + daysNeeded)
  return `${base.getMonth() + 1} 月 ${base.getDate()} 日`
}

export default function Me() {
  const navigate = useNavigate()
  const store = useVelaFitStore()
  const { profile } = store
  const auth = useAuth()

  const [sheet, setSheet] = useState<SheetKind>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  // Cloud GCloud AI server URL state
  const [cloudUrlDraft, setCloudUrlDraft] = useState(() => getApiBase())
  const [cloudTestMsg, setCloudTestMsg] = useState('')
  const [cloudTesting, setCloudTesting] = useState(false)

  // Lightweight JWT + Email OTP + Phone SMS auth form state & Device Management
  const [authMode, setAuthMode] = useState<'email' | 'sms' | 'login' | 'register'>('email')
  const [emailInput, setEmailInput] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [emailCooldown, setEmailCooldown] = useState(0)
  const [emailHint, setEmailHint] = useState('')
  const [devices, setDevices] = useState<DeviceSession[]>([])
  const [devicesLoading, setDevicesLoading] = useState(false)
  const [smsPhone, setSmsPhone] = useState('')
  const [smsCode, setSmsCode] = useState('')
  const [smsCooldown, setSmsCooldown] = useState(0)
  const [smsHint, setSmsHint] = useState('')
  const [authUser, setAuthUser] = useState('')
  const [authPass, setAuthPass] = useState('')
  const [authNick, setAuthNick] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authErr, setAuthErr] = useState('')

  useEffect(() => {
    if (smsCooldown <= 0) return
    const t = window.setInterval(() => setSmsCooldown((c) => (c <= 1 ? 0 : c - 1)), 1000)
    return () => window.clearInterval(t)
  }, [smsCooldown])

  useEffect(() => {
    if (emailCooldown <= 0) return
    const t = window.setInterval(() => setEmailCooldown((c) => (c <= 1 ? 0 : c - 1)), 1000)
    return () => window.clearInterval(t)
  }, [emailCooldown])

  useEffect(() => {
    if (sheet !== 'auth' || !auth.token) return
    let alive = true
    setDevicesLoading(true)
    void fetchActiveDevices().then((r) => {
      if (alive) {
        if (r.ok) setDevices(r.devices)
        setDevicesLoading(false)
      }
    })
    return () => {
      alive = false
    }
  }, [sheet, auth.token])

  // Profile editor draft
  const [pName, setPName] = useState(profile.name)
  const [pAvatar, setPAvatar] = useState(profile.avatarText)
  const [pGender, setPGender] = useState<UserProfile['gender']>(profile.gender)
  const [pAge, setPAge] = useState(String(profile.age))
  const [pHeight, setPHeight] = useState(String(profile.heightCm))

  // Weight editor draft (always stored/edited in kg or converted cleanly)
  const [wInitial, setWInitial] = useState(String(profile.initialWeightKg))
  const [wCurrent, setWCurrent] = useState(String(profile.currentWeightKg))
  const [wGoal, setWGoal] = useState(String(profile.goalWeightKg))
  const [wGoalType, setWGoalType] = useState<NonNullable<UserProfile['goalType']>>(profile.goalType ?? 'lose')

  // Custom daily goals draft
  const [gKcal, setGKcal] = useState(String(profile.customKcalLimit ?? 1950))
  const [gSteps, setGSteps] = useState(String(profile.customStepGoal ?? 8000))
  const [gWater, setGWater] = useState(String(profile.customWaterGoalMl ?? 2000))
  const [gCarb, setGCarb] = useState(String(profile.customMacros?.carb ?? 220))
  const [gPro, setGPro] = useState(String(profile.customMacros?.protein ?? 120))
  const [gFat, setGFat] = useState(String(profile.customMacros?.fat ?? 60))
  const avatarFileRef = useRef<HTMLInputElement | null>(null)

  // Feedback & Rating draft
  const [feedbackText, setFeedbackText] = useState('')
  const [rating, setRating] = useState(5)

  const showToast = (msg: string) => {
    setToast(msg)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800)
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const openProfileSheet = () => {
    void triggerHaptic('light')
    setPName(profile.name)
    setPAvatar(profile.avatarText)
    setPGender(profile.gender)
    setPAge(String(profile.age))
    setPHeight(String(profile.heightCm))
    setSheet('profile')
  }

  const openWeightSheet = () => {
    void triggerHaptic('light')
    setWInitial(String(profile.initialWeightKg))
    setWCurrent(String(profile.currentWeightKg))
    setWGoal(String(profile.goalWeightKg))
    setWGoalType(profile.goalType ?? 'lose')
    setSheet('weight')
  }

  const openGoalsSheet = () => {
    void triggerHaptic('light')
    setGKcal(String(profile.customKcalLimit ?? 1950))
    setGSteps(String(profile.customStepGoal ?? 8000))
    setGWater(String(profile.customWaterGoalMl ?? 2000))
    setGCarb(String(profile.customMacros?.carb ?? 220))
    setGPro(String(profile.customMacros?.protein ?? 120))
    setGFat(String(profile.customMacros?.fat ?? 60))
    setSheet('goals')
  }

  const goalStats = useMemo(() => {
    const total = profile.initialWeightKg - profile.goalWeightKg
    const done = profile.initialWeightKg - profile.currentWeightKg
    const pct = total === 0 ? 100 : Math.max(0, Math.min(100, Math.round((done / total) * 100)))
    const remainKg = Math.max(0, Math.round(Math.abs(profile.currentWeightKg - profile.goalWeightKg) * 10) / 10)
    const isGain = profile.goalWeightKg > profile.initialWeightKg
    const title = isGain ? '增重目标' : '减重目标'
    const eta = remainKg <= 0.05 ? '已达成目标体重！' : `预计将于 ${estimateTargetDateStr(remainKg)} 达成`
    return { pct, remainKg, title, eta }
  }, [profile.initialWeightKg, profile.currentWeightKg, profile.goalWeightKg])

  const activeIconMeta = APP_ICONS.find((i) => i.id === profile.appIcon) ?? APP_ICONS[0]

  const handleHealthConnectClick = async () => {
    void triggerHaptic('light')
    const res = await openAndroidHealthConnect()
    showToast(res.message)
    setSheet('health')
  }

  const handleToggleHealthSync = async () => {
    const next = !profile.healthConnectSynced
    velafitActions.updateProfile({ healthConnectSynced: next })
    void triggerHaptic('medium')
    if (next) {
      const res = await openAndroidHealthConnect()
      showToast(res.message)
    } else {
      showToast('已暂停 Health Connect 自动同步')
    }
  }

  const handleToggleCloudSync = () => {
    const next = !profile.cloudSyncEnabled
    velafitActions.updateProfile({ cloudSyncEnabled: next })
    void triggerHaptic('light')
    showToast(next ? '已开启 Google Cloud 云同步' : '已关闭 Google Cloud 云同步')
  }

  const handleToggleUnit = () => {
    const next: UserProfile['unit'] = profile.unit === 'metric' ? 'imperial' : 'metric'
    velafitActions.updateProfile({ unit: next })
    void triggerHaptic('light')
    showToast(next === 'metric' ? '已切换为公制（公斤 · 厘米）' : '已切换为英制（磅 · 英寸）')
  }

  const handleCycleTheme = () => {
    const order: UserProfile['theme'][] = ['system', 'light', 'dark']
    const idx = order.indexOf(profile.theme)
    const next = order[(idx + 1) % order.length]
    velafitActions.updateProfile({ theme: next })
    void triggerHaptic('light')
    showToast(`主题已切换为「${THEME_LABELS[next]}」`)
  }

  const handleSelectAppIcon = async (id: string) => {
    velafitActions.updateProfile({ appIcon: id })
    void triggerHaptic('medium')
    const res = await switchLauncherIcon(id)
    showToast(res.message)
  }

  const handleToggleReminder = (time: string) => {
    void triggerHaptic('tick')
    const exists = profile.reminderTimes.includes(time)
    const nextTimes = exists
      ? profile.reminderTimes.filter((t) => t !== time)
      : [...profile.reminderTimes, time].sort()
    velafitActions.updateProfile({
      reminderTimes: nextTimes,
      notificationsEnabled: nextTimes.length > 0
    })
  }

  const handleSaveProfile = () => {
    const cleanName = pName.trim() || 'YS'
    const cleanAvatar = (pAvatar.trim() || cleanName.slice(0, 2)).slice(0, 3).toUpperCase()
    const ageNum = Math.max(12, Math.min(99, Math.round(Number(pAge) || profile.age)))
    const heightNum = Math.max(120, Math.min(230, Math.round(Number(pHeight) || profile.heightCm)))
    velafitActions.updateProfile({
      name: cleanName,
      avatarText: cleanAvatar,
      gender: pGender,
      age: ageNum,
      heightCm: heightNum
    })
    void triggerHaptic('success')
    setSheet(null)
    showToast('个人资料已保存')
  }

  const handleSaveWeight = () => {
    const nextInit = Math.max(30, Math.min(250, Number(wInitial) || profile.initialWeightKg))
    const nextCur = Math.max(30, Math.min(250, Number(wCurrent) || profile.currentWeightKg))
    const nextGoal = Math.max(30, Math.min(250, Number(wGoal) || profile.goalWeightKg))
    velafitActions.logWeight(store.selectedDate, nextCur)
    velafitActions.updateProfile({
      initialWeightKg: Math.round(nextInit * 10) / 10,
      goalWeightKg: Math.round(nextGoal * 10) / 10,
      goalType: wGoalType
    })
    void triggerHaptic('success')
    setSheet(null)
    showToast('初始/当前/目标体重已更新')
  }

  const handleSaveGoals = () => {
    const kcal = Math.max(1000, Math.min(5000, Math.round(Number(gKcal) || 1950)))
    const steps = Math.max(2000, Math.min(40000, Math.round(Number(gSteps) || 8000)))
    const water = Math.max(800, Math.min(6000, Math.round(Number(gWater) || 2000)))
    const carb = Math.max(30, Math.min(600, Math.round(Number(gCarb) || 220)))
    const protein = Math.max(30, Math.min(400, Math.round(Number(gPro) || 120)))
    const fat = Math.max(20, Math.min(250, Math.round(Number(gFat) || 60)))
    velafitActions.updateProfile({
      customKcalLimit: kcal,
      customStepGoal: steps,
      customWaterGoalMl: water,
      customMacros: { carb, protein, fat }
    })
    void triggerHaptic('success')
    setSheet(null)
    showToast('自定义每日目标已保存')
  }

  const handleUploadAvatar = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        velafitActions.updateProfile({ avatarPhotoUrl: reader.result })
        void triggerHaptic('success')
        showToast('头像照片已更新')
      }
    }
    reader.readAsDataURL(file)
  }

  const handleExportBackup = () => {
    try {
      const json = velafitActions.exportFullBackupJson()
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      const stamp = new Date().toISOString().slice(0, 10)
      a.href = url
      a.download = `velafit-backup-${stamp}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      void triggerHaptic('success')
      showToast(`已导出完整备份 velafit-backup-${stamp}.json`)
    } catch {
      showToast('导出失败，请稍后重试')
    }
  }

  const handleConfirmReset = () => {
    velafitActions.resetAllData()
    void triggerHaptic('warning')
    setSheet(null)
    showToast('已清空全部本地数据并恢复默认状态')
  }

  const handleAuthSubmit = async () => {
    if (!authUser.trim() || !authPass.trim()) {
      setAuthErr('请输入账号和密码')
      return
    }
    setAuthBusy(true)
    setAuthErr('')
    const res =
      authMode === 'register'
        ? await registerAccount({ username: authUser.trim(), password: authPass, nickname: authNick.trim() || undefined })
        : await loginAccount({ username: authUser.trim(), password: authPass })
    setAuthBusy(false)
    if (!res.ok) {
      setAuthErr(res.error || '登录失败')
      return
    }
    if (res.user?.nickname) {
      velafitActions.updateProfile({ name: res.user.nickname })
    }
    void hydrateFromDatabase()
    void triggerHaptic('success')
    setAuthPass('')
    setSheet(null)
    showToast(authMode === 'register' ? `注册并登录成功 · ${res.user?.nickname}` : `欢迎回来 · ${res.user?.nickname}`)
  }

  const handleGuestLogin = async () => {
    setAuthBusy(true)
    setAuthErr('')
    const res = await loginAsGuest(profile.name)
    setAuthBusy(false)
    if (!res.ok) {
      setAuthErr(res.error || '游客登录失败')
      return
    }
    void hydrateFromDatabase()
    void triggerHaptic('success')
    setSheet(null)
    showToast('已开启游客 JWT 云同步')
  }

  const handleLogout = () => {
    logoutAccount()
    void triggerHaptic('light')
    setSheet(null)
    showToast('已退出登录')
  }

  return (
    <div className="screen p-me">
      <AmbientBackdrop mood="violet" />
      <Statusbar />

      <div className="topbar">
        <div className="topbar-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="dot-btn"
              aria-label="返回"
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
            >
              <ChevronLeft size={20} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <h1 className="page-title">设置</h1>
          </div>
          <div className="top-actions">
            <button
              type="button"
              className="dot-btn"
              aria-label="编辑资料"
              onClick={openProfileSheet}
            >
              <Pencil size={17} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <main className="content">
        <section
          className="card profile"
          style={{ cursor: 'pointer' }}
          onClick={openProfileSheet}
        >
          <span className="avatar-lg">{profile.avatarText}</span>
          <div className="profile-body">
            <span className="profile-name">{auth.user?.nickname || profile.name}</span>
            <span className="badge pro">
              {auth.user
                ? `${auth.user.isGuest ? '访客 JWT' : auth.user.username} · 已加入 ${auth.user.joinedDays} 天`
                : `${profile.gender === 'female' ? '女' : '男'} · ${profile.age} 岁 · ${formatHeight(profile.heightCm, profile.unit)}`}
            </span>
          </div>
          <button
            type="button"
            className="dot-btn"
            aria-label="账号登录与云同步"
            onClick={(e) => {
              e.stopPropagation()
              void triggerHaptic('light')
              setAuthErr('')
              setSheet('auth')
            }}
            style={{ width: 'auto', padding: '0 12px', fontSize: 'var(--fs-12)', fontWeight: 700 }}
          >
            {auth.token ? '账号已登' : 'JWT 登录'}
          </button>
        </section>

        <section
          className="card goal"
          style={{ cursor: 'pointer' }}
          onClick={openWeightSheet}
          role="button"
          tabIndex={0}
          aria-label="编辑体重目标"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              openWeightSheet()
            }
          }}
        >
          <div className="goal-top">
            <b>{goalStats.title}</b>
            <span className="num">
              已加入 {profile.joinedDays} 天 · 进度 {goalStats.pct}%
            </span>
          </div>
          <div className="goal-line">
            <div className="gl">
              <span className="gl-k">初始体重</span>
              <span className="gl-v">{formatWeight(profile.initialWeightKg, profile.unit)}</span>
            </div>
            <div className="gl mid">
              <span className="gl-k">当前体重</span>
              <span className="gl-v">{formatWeight(profile.currentWeightKg, profile.unit)}</span>
            </div>
            <div className="gl" style={{ alignItems: 'flex-end' }}>
              <span className="gl-k">目标体重</span>
              <span className="gl-v">{formatWeight(profile.goalWeightKg, profile.unit)}</span>
            </div>
          </div>
          <div className="goal-track" aria-hidden="true">
            <i style={{ width: `${goalStats.pct}%` }}></i>
            <em style={{ left: `${goalStats.pct}%` }}></em>
          </div>
          <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
            {goalStats.remainKg <= 0.05
              ? goalStats.eta
              : `距离目标还有 ${formatWeight(goalStats.remainKg, profile.unit)} · 点击更新体重，${goalStats.eta}`}
          </span>
        </section>

        <Link to="/library" className="vip">
          <span className="vip-ic">
            <svg aria-hidden="true">
              <use href="/icons.svg#dumbbell"></use>
            </svg>
          </span>
          <span className="vip-body">
            <b>动作库</b>
            <span>1324 个动作 · 图示、肌群与分步说明</span>
          </span>
          <svg width="15" height="15" style={{ color: 'var(--muted-2)' }} aria-hidden="true">
            <use href="/icons.svg#chev"></use>
          </svg>
        </Link>

        <section className="card links">
          <button type="button" className="link-row" onClick={openGoalsSheet}>
            <span>自定义每日目标（热量/宏量/步数/饮水）</span>
            <span className="lr-v">
              {profile.customKcalLimit ?? 1950} kcal
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <Link className="link-row" to="/nutrition?sheet=templates">
            <span>饮食模板库</span>
            <span className="lr-v">
              {store.mealTemplates.length} 套
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </Link>
          <button type="button" className="link-row" onClick={() => void handleHealthConnectClick()}>
            <span>Health Connect</span>
            <span className="lr-v">
              {profile.healthConnectSynced ? '已同步' : '未开启'}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button type="button" className="link-row" onClick={handleToggleCloudSync}>
            <span>Google Cloud 云同步</span>
            <span className="lr-v">
              {profile.cloudSyncEnabled ? '已开启' : '已关闭'}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('light')
              setCloudUrlDraft(getApiBase())
              setCloudTestMsg('')
              setSheet('cloud')
            }}
          >
            <span>GCloud AI 服务器地址</span>
            <span className="lr-v">
              {getApiBase() ? '已配置' : '默认本地'}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('light')
              setSheet('reminders')
            }}
          >
            <span>通知与提醒</span>
            <span className="lr-v num">
              {profile.reminderTimes.length > 0 ? `${profile.reminderTimes.length} 项` : '已关闭'}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('tick')
              const next = profile.weightUnit === 'jin' ? 'kg' : 'jin'
              velafitActions.updateProfile({ weightUnit: next })
              showToast(`体重单位已切换为 ${next === 'jin' ? '斤' : 'kg'}`)
            }}
          >
            <span>体重单位</span>
            <span className="lr-v">
              {profile.weightUnit === 'jin' ? '斤（市斤）' : '公斤（kg）'}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button type="button" className="link-row" onClick={handleToggleUnit}>
            <span>身高 / 距离单位</span>
            <span className="lr-v">
              {profile.unit === 'metric' ? '厘米 · 公里' : '英寸 · 英里'}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('tick')
              const next = profile.weekStartsOn === 'sun' ? 'mon' : 'sun'
              velafitActions.updateProfile({ weekStartsOn: next })
              showToast(`每周起始日已设为${next === 'sun' ? '周日' : '周一'}`)
            }}
          >
            <span>每周开始于</span>
            <span className="lr-v">
              {profile.weekStartsOn === 'sun' ? '周日' : '周一'}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('tick')
              const next = !(profile.use24Hour ?? true)
              velafitActions.updateProfile({ use24Hour: next })
              showToast(next ? '已切换为 24 小时制' : '已切换为 12 小时制')
            }}
          >
            <span>24 小时制</span>
            <span className="lr-v">
              {(profile.use24Hour ?? true) ? '已开启' : '12 小时制'}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              const next = !(profile.hapticsEnabled ?? true)
              velafitActions.updateProfile({ hapticsEnabled: next })
              if (next) void triggerHaptic('medium')
              showToast(next ? '已开启振动触感反馈' : '已关闭振动反馈')
            }}
          >
            <span>振动反馈</span>
            <span className="lr-v">
              {(profile.hapticsEnabled ?? true) ? '已开启' : '已关闭'}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button type="button" className="link-row" onClick={handleCycleTheme}>
            <span>主题模式</span>
            <span className="lr-v">
              {THEME_LABELS[profile.theme]}
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <Link className="link-row" to="/onboarding-gender">
            <span>重新体验新手引导</span>
            <span className="lr-v">
              规划向导
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </Link>
        </section>

        <section className="card" style={{ padding: 'var(--s4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '10px' }}>
            <span style={{ fontSize: 'var(--fs-15)', fontWeight: 500 }}>桌面应用图标</span>
            <span className="lr-v" style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>
              {activeIconMeta.label}
            </span>
          </div>
          <div className="icons-row" style={{ flexWrap: 'wrap', gap: 10 }}>
            {APP_ICONS.map((icon) => {
              const active = profile.appIcon === icon.id
              return (
                <button
                  type="button"
                  key={icon.id}
                  className={active ? 'ico on' : 'ico'}
                  style={{ background: icon.bg }}
                  aria-label={icon.label}
                  aria-pressed={active}
                  title={icon.label}
                  onClick={() => void handleSelectAppIcon(icon.id)}
                />
              )
            })}
          </div>
          <p style={{ margin: '0', fontSize: 'var(--fs-12)', color: 'var(--muted)', lineHeight: 1.6 }}>
            共 10 种 Android 桌面图标可选，点击后通过系统启动器动态切换应用图标。
          </p>
        </section>

        <section className="card links">
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('light')
              setFeedbackText('')
              setSheet('feedback')
            }}
          >
            <span>意见反馈</span>
            <svg aria-hidden="true">
              <use href="/icons.svg#chev"></use>
            </svg>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('light')
              setRating(5)
              setSheet('rate')
            }}
          >
            <span>给我们好评</span>
            <svg aria-hidden="true">
              <use href="/icons.svg#chev"></use>
            </svg>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('light')
              setSheet('about')
            }}
          >
            <span>关于 VelaFit</span>
            <span className="lr-v num">
              2.1.0
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('light')
              setSheet('terms')
            }}
          >
            <span>用户协议</span>
            <svg aria-hidden="true">
              <use href="/icons.svg#chev"></use>
            </svg>
          </button>
          <button
            type="button"
            className="link-row"
            onClick={() => {
              void triggerHaptic('light')
              setSheet('privacy')
            }}
          >
            <span>隐私政策</span>
            <svg aria-hidden="true">
              <use href="/icons.svg#chev"></use>
            </svg>
          </button>
        </section>

        <section className="card links">
          <button type="button" className="link-row" onClick={handleExportBackup}>
            <span>导出数据库</span>
            <span className="lr-v">
              JSON
              <svg aria-hidden="true">
                <use href="/icons.svg#chev"></use>
              </svg>
            </span>
          </button>
          <button
            type="button"
            className="link-row danger"
            onClick={() => {
              void triggerHaptic('warning')
              setSheet('reset')
            }}
          >
            <span>清空全部数据</span>
            <svg aria-hidden="true">
              <use href="/icons.svg#chev"></use>
            </svg>
          </button>
          <Link to="/onboarding-gender" className="link-row">
            <span>重新走一遍引导</span>
            <svg aria-hidden="true">
              <use href="/icons.svg#chev"></use>
            </svg>
          </Link>
        </section>

        <div className="ver">VelaFit 2.1.0 · Liquid Glass Android Edition · 全部功能永久免费</div>
      </main>

      {/* Toast 提示条 */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 'calc(92px + env(safe-area-inset-bottom, 0px))',
            transform: 'translateX(-50%)',
            zIndex: 80,
            maxWidth: 'calc(100vw - 36px)',
            padding: '10px 16px',
            borderRadius: 'var(--r-pill)',
            background: 'rgba(11, 26, 51, .88)',
            color: '#fff',
            fontSize: 'var(--fs-12)',
            fontWeight: 600,
            boxShadow: '0 10px 28px rgba(11, 26, 51, .28)',
            backdropFilter: 'blur(16px)',
            textAlign: 'center'
          }}
        >
          {toast}
        </div>
      ) : null}

      {/* 抽屉弹窗系统 */}
      {sheet ? (
        <div className="sheet-wrap" role="dialog" aria-modal="true">
          <div className="sheet-dim" onClick={() => setSheet(null)} />
          <div className="sheet">
            <div className="sheet-grip" aria-hidden="true" />

            {sheet === 'profile' ? (
              <>
                <div className="lg-modal-head">
                  <b>编辑个人资料</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>昵称</span>
                  <input type="text" value={pName} onChange={(e) => setPName(e.target.value)} maxLength={20} />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>头像缩写（1–3 字符）</span>
                  <input type="text" value={pAvatar} onChange={(e) => setPAvatar(e.target.value)} maxLength={3} />
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>性别</span>
                  <div className="segmented" style={{ width: '100%' }}>
                    <button
                      type="button"
                      style={{ flex: 1 }}
                      aria-selected={pGender === 'female'}
                      onClick={() => setPGender('female')}
                    >
                      女生
                    </button>
                    <button
                      type="button"
                      style={{ flex: 1 }}
                      aria-selected={pGender === 'male'}
                      onClick={() => setPGender('male')}
                    >
                      男生
                    </button>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>年龄（岁）</span>
                    <input
                      type="number"
                      min={12}
                      max={99}
                      value={pAge}
                      onChange={(e) => setPAge(e.target.value)}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>身高（cm）</span>
                    <input
                      type="number"
                      min={120}
                      max={230}
                      value={pHeight}
                      onChange={(e) => setPHeight(e.target.value)}
                    />
                  </label>
                </div>
                <div className="lg-modal-foot">
                  <input
                    ref={avatarFileRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) handleUploadAvatar(f)
                      e.target.value = ''
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-soft"
                    onClick={() => avatarFileRef.current?.click()}
                  >
                    📷 上传头像照片
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleSaveProfile}>
                    保存资料
                  </button>
                </div>
              </>
            ) : null}

            {sheet === 'weight' ? (
              <>
                <div className="lg-modal-head">
                  <b>调整体重与核心目标</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                  {(
                    [
                      ['lose', '🔥 减重'],
                      ['maintain', '⚖️ 维持'],
                      ['gain', '🍚 增重'],
                      ['muscle', '💪 增肌']
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        void triggerHaptic('tick')
                        setWGoalType(k)
                      }}
                      style={{
                        height: 34,
                        borderRadius: 10,
                        border: wGoalType === k ? '1.5px solid var(--primary)' : '1px solid var(--line)',
                        background: wGoalType === k ? 'var(--primary-soft)' : 'var(--surface-2)',
                        color: wGoalType === k ? 'var(--primary)' : 'var(--ink-soft)',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>初始体重（kg，可自由修正）</span>
                  <input
                    type="number"
                    step="0.1"
                    min={30}
                    max={250}
                    value={wInitial}
                    onChange={(e) => setWInitial(e.target.value)}
                  />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>当前体重（kg）</span>
                    <input
                      type="number"
                      step="0.1"
                      min={30}
                      max={250}
                      value={wCurrent}
                      onChange={(e) => setWCurrent(e.target.value)}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)' }}>目标体重（kg）</span>
                    <input
                      type="number"
                      step="0.1"
                      min={30}
                      max={250}
                      value={wGoal}
                      onChange={(e) => setWGoal(e.target.value)}
                    />
                  </label>
                </div>
                <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--muted)', lineHeight: 1.6 }}>
                  更新当前体重后会自动写入今日体重记录，并按健康节奏重算预计达成日期。
                </p>
                <div className="lg-modal-foot">
                  <button type="button" className="btn btn-ghost" onClick={() => setSheet(null)}>
                    取消
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleSaveWeight}>
                    保存体重目标
                  </button>
                </div>
              </>
            ) : null}

            {sheet === 'goals' ? (
              <>
                <div className="lg-modal-head">
                  <b>自定义每日营养与活动目标</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>每日热量上限 (kcal)</span>
                    <input type="number" value={gKcal} onChange={(e) => setGKcal(e.target.value)} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>每日步数目标 (步)</span>
                    <input type="number" value={gSteps} onChange={(e) => setGSteps(e.target.value)} />
                  </label>
                </div>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>每日饮水目标 (ml)</span>
                  <input type="number" step={100} value={gWater} onChange={(e) => setGWater(e.target.value)} />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 11, color: '#24a865', fontWeight: 700 }}>碳水 (g)</span>
                    <input type="number" value={gCarb} onChange={(e) => setGCarb(e.target.value)} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 11, color: '#e28616', fontWeight: 700 }}>蛋白质 (g)</span>
                    <input type="number" value={gPro} onChange={(e) => setGPro(e.target.value)} />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 11, color: '#3b6ef5', fontWeight: 700 }}>脂肪 (g)</span>
                    <input type="number" value={gFat} onChange={(e) => setGFat(e.target.value)} />
                  </label>
                </div>
                <div className="lg-modal-foot">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      velafitActions.updateProfile({
                        customKcalLimit: undefined,
                        customStepGoal: undefined,
                        customWaterGoalMl: undefined,
                        customMacros: undefined
                      })
                      setSheet(null)
                      showToast('已恢复智能自动计算目标')
                    }}
                  >
                    恢复自动计算
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleSaveGoals}>
                    保存目标
                  </button>
                </div>
              </>
            ) : null}

            {sheet === 'health' ? (
              <>
                <div className="lg-modal-head">
                  <b>Health Connect 同步与权限清单</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: 'var(--fs-13)', color: 'var(--ink-soft)', lineHeight: 1.65 }}>
                  连接 Android Health Connect，自动同步以下 6 项核心健康数据：
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {[
                    ['👟 每日步数', '读取'],
                    ['🔥 活动热量', '读取/写入'],
                    ['🌙 睡眠时长', '读取'],
                    ['⚖️ 体重记录', '读取/写入'],
                    ['💗 平均心率', '读取'],
                    ['🏋️ 运动训练', '写入']
                  ].map(([name, perm]) => (
                    <div
                      key={name}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: 'var(--surface-2)',
                        fontSize: 12
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{name}</span>
                      <span style={{ fontSize: 10, color: profile.healthConnectSynced ? '#16a34a' : 'var(--muted)' }}>
                        {profile.healthConnectSynced ? `✓ ${perm}` : perm}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="card links">
                  <button type="button" className="link-row" onClick={() => void handleToggleHealthSync()}>
                    <span>自动双向同步</span>
                    <span className="lr-v" style={{ color: profile.healthConnectSynced ? 'var(--primary-deep)' : 'var(--muted)' }}>
                      {profile.healthConnectSynced ? '已开启' : '已关闭'}
                    </span>
                  </button>
                </div>
                <div className="lg-modal-foot">
                  <button
                    type="button"
                    className="btn btn-soft"
                    onClick={async () => {
                      const res = await openAndroidHealthConnect()
                      showToast(res.message)
                    }}
                  >
                    拉起 Health Connect
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => setSheet(null)}>
                    完成
                  </button>
                </div>
              </>
            ) : null}

            {sheet === 'reminders' ? (
              <>
                <div className="lg-modal-head">
                  <b>通知与提醒（{profile.reminderTimes.length}/4）</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <div className="card links">
                  {REMINDER_ITEMS.map((item) => {
                    const on = profile.reminderTimes.includes(item.time)
                    return (
                      <button
                        type="button"
                        key={item.time}
                        className="link-row"
                        onClick={() => handleToggleReminder(item.time)}
                      >
                        <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <b>
                            {item.title} <span className="num" style={{ color: 'var(--muted)', fontWeight: 500 }}>{item.time}</span>
                          </b>
                          <small style={{ fontSize: 'var(--fs-12)', color: 'var(--muted)', fontWeight: 400 }}>{item.desc}</small>
                        </span>
                        <span
                          className="lr-v"
                          style={{
                            color: on ? 'var(--primary-deep)' : 'var(--muted-2)',
                            fontWeight: 600
                          }}
                        >
                          {on ? '已开启' : '关闭'}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <button type="button" className="btn btn-primary btn-block" onClick={() => setSheet(null)}>
                  完成
                </button>
              </>
            ) : null}

            {sheet === 'feedback' ? (
              <>
                <div className="lg-modal-head">
                  <b>意见反馈</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <textarea
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="告诉我们你在识餐、动作库或训练计划中的想法与建议…"
                  style={{
                    width: '100%',
                    minHeight: 110,
                    padding: '12px 14px',
                    borderRadius: 'var(--r-md)',
                    border: 0,
                    background: 'var(--surface-3)',
                    color: 'var(--ink)',
                    font: 'inherit',
                    fontSize: 'var(--fs-13)',
                    lineHeight: 1.6,
                    resize: 'none'
                  }}
                />
                <div className="lg-modal-foot">
                  <button type="button" className="btn btn-ghost" onClick={() => setSheet(null)}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!feedbackText.trim()}
                    onClick={() => {
                      void triggerHaptic('success')
                      setSheet(null)
                      showToast('感谢你的反馈，我们会认真阅读每一条建议')
                    }}
                  >
                    提交反馈
                  </button>
                </div>
              </>
            ) : null}

            {sheet === 'rate' ? (
              <>
                <div className="lg-modal-head">
                  <b>喜欢 VelaFit 吗？</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: 'var(--fs-13)', color: 'var(--muted)', lineHeight: 1.6 }}>
                  你的每一份五星鼓励，都是我们持续打磨免费、无广告健康体验的最大动力。
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, padding: '8px 0' }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`${star} 星`}
                      onClick={() => {
                        void triggerHaptic('tick')
                        setRating(star)
                      }}
                      style={{
                        fontSize: 30,
                        color: star <= rating ? '#f8a848' : 'var(--line-strong)',
                        transition: 'transform .15s ease'
                      }}
                    >
                      ★
                    </button>
                  ))}
                </div>
                <div className="lg-modal-foot">
                  <button type="button" className="btn btn-ghost" onClick={() => setSheet(null)}>
                    以后再说
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void triggerHaptic('success')
                      setSheet(null)
                      showToast(`感谢你的 ${rating} 星好评！`)
                    }}
                  >
                    提交评分
                  </button>
                </div>
              </>
            ) : null}

            {sheet === 'about' ? (
              <>
                <div className="lg-modal-head">
                  <b>关于 VelaFit</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: 'var(--fs-13)', color: 'var(--ink-soft)', lineHeight: 1.7 }}>
                  <b>VelaFit 2.1.0 · Liquid Glass Android Edition</b>
                  <br />
                  集 AI 视觉识餐、1,780 条中餐营养库、1,324 个动作图库与智能训练计划于一体，全部核心功能永久免费使用，零会员墙。
                </p>
                <button type="button" className="btn btn-primary btn-block" onClick={() => setSheet(null)}>
                  知道了
                </button>
              </>
            ) : null}

            {sheet === 'terms' ? (
              <>
                <div className="lg-modal-head">
                  <b>用户协议</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: 'var(--fs-13)', color: 'var(--ink-soft)', lineHeight: 1.7 }}>
                  VelaFit 提供的营养估算、热量预算与训练计划仅用于日常健身与饮食记录参考，不构成医疗诊断或治疗建议。你可以随时导出或清空个人记录。
                </p>
                <button type="button" className="btn btn-primary btn-block" onClick={() => setSheet(null)}>
                  我知道了
                </button>
              </>
            ) : null}

            {sheet === 'privacy' ? (
              <>
                <div className="lg-modal-head">
                  <b>隐私政策</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: 'var(--fs-13)', color: 'var(--ink-soft)', lineHeight: 1.7 }}>
                  你的饮食记录、训练日志与体重趋势默认保存在本机设备中。仅在你主动发起 AI 识餐、AI 教练对话或开启 Google Cloud 云同步与 Health Connect 授权时传输必要数据。
                </p>
                <button type="button" className="btn btn-primary btn-block" onClick={() => setSheet(null)}>
                  我知道了
                </button>
              </>
            ) : null}

            {sheet === 'cloud' ? (
              <>
                <div className="lg-modal-head">
                  <b>GCloud 云端 AI 服务器</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--muted)', lineHeight: 1.6 }}>
                  填写你部署在 Google Cloud Run / GCloud 虚拟机的 HTTPS 地址（如 https://velafit-api-xxxx.run.app）。拍照识别热量、AI 锐评与数据库同步将全部在云端服务器执行。
                </p>
                <input
                  value={cloudUrlDraft}
                  onChange={(e) => setCloudUrlDraft(e.target.value)}
                  placeholder="https://velafit-api-xxxxxxxxxx-as.a.run.app"
                  style={{
                    height: '42px',
                    padding: '0 12px',
                    borderRadius: 'var(--r-sm)',
                    border: '1px solid var(--line-strong)',
                    background: 'var(--surface-2)',
                    color: 'var(--ink)',
                    fontSize: 'var(--fs-13)'
                  }}
                />
                {cloudTestMsg ? (
                  <p
                    style={{
                      margin: 0,
                      fontSize: 'var(--fs-12)',
                      fontWeight: 600,
                      color: cloudTestMsg.startsWith('✅') ? 'var(--c-ok-deep)' : 'var(--c-alert-deep)'
                    }}
                  >
                    {cloudTestMsg}
                  </p>
                ) : null}
                <div className="lg-modal-foot">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={cloudTesting}
                    onClick={async () => {
                      setCloudTesting(true)
                      setCloudTestMsg('正在检测云端连通性…')
                      const r = await testApiConnection(cloudUrlDraft)
                      setCloudTesting(false)
                      if (r.ok) {
                        setCloudTestMsg(
                          `✅ 连接成功（${r.service || 'velafit-api'} · AI ${r.aiConfigured ? '已就绪' : '未配置Key'}）`
                        )
                      } else {
                        setCloudTestMsg(`❌ 连接失败：${r.error || '请检查地址与端口'}`)
                      }
                    }}
                  >
                    {cloudTesting ? '检测中…' : '测试连接'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      const saved = setApiBase(cloudUrlDraft)
                      void hydrateFromDatabase()
                      void triggerHaptic('success')
                      setSheet(null)
                      showToast(saved ? `已切换至云端服务器：${saved}` : '已恢复默认本地代理')
                    }}
                  >
                    保存并启用
                  </button>
                </div>
              </>
            ) : null}

            {sheet === 'auth' ? (
              <>
                <div className="lg-modal-head">
                  <b>{auth.token ? '账号与 JWT 云同步' : authMode === 'login' ? '轻量 JWT 登录' : '注册 VelaFit 账号'}</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>

                {auth.token && auth.user ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: 'var(--r-md)',
                        background: 'var(--surface-2)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        fontSize: 'var(--fs-13)'
                      }}
                    >
                      <b>{auth.user.nickname}</b>
                      <span style={{ color: 'var(--muted)' }}>
                        账号：{auth.user.username}（{auth.user.isGuest ? '匿名游客' : '正式账号'}）
                      </span>
                      <span style={{ color: 'var(--muted)' }}>
                        已加入 {auth.user.joinedDays} 天 · 请求自动携带 Bearer JWT
                      </span>
                    </div>
                    {!auth.user.emailBound ? (
                      <div
                        style={{
                          padding: '12px',
                          borderRadius: 'var(--r-md)',
                          background: 'var(--primary-soft)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px'
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>
                          {auth.user.isGuest ? '访客无损升级：绑定邮箱保留全部历史记录' : '绑定邮箱（支持免密验证码登录）'}
                        </div>
                        <input
                          type="email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          placeholder="输入你的邮箱地址"
                          style={{
                            height: '38px',
                            padding: '0 10px',
                            borderRadius: 'var(--r-sm)',
                            border: '1px solid var(--line-strong)',
                            background: 'var(--surface-solid)',
                            color: 'var(--ink)',
                            fontSize: '13px'
                          }}
                        />
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={emailCode}
                            onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="6 位邮箱验证码"
                            style={{
                              flex: 1,
                              height: '38px',
                              padding: '0 10px',
                              borderRadius: 'var(--r-sm)',
                              border: '1px solid var(--line-strong)',
                              background: 'var(--surface-solid)',
                              color: 'var(--ink)',
                              fontSize: '13px'
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-soft"
                            disabled={authBusy || emailCooldown > 0}
                            style={{ height: '38px', padding: '0 12px', fontSize: '12px', whiteSpace: 'nowrap' }}
                            onClick={async () => {
                              if (!emailInput.includes('@')) {
                                setAuthErr('请输入有效邮箱地址')
                                return
                              }
                              setAuthBusy(true)
                              setAuthErr('')
                              const r = await sendEmailOtp(emailInput)
                              setAuthBusy(false)
                              if (!r.ok) {
                                setAuthErr(r.error || '发送失败')
                              } else {
                                setEmailCooldown(r.cooldown ?? 60)
                                setEmailHint(r.debugCode ? `沙盒验证码：${r.debugCode}` : '验证码已发送至邮箱，请查收')
                              }
                            }}
                          >
                            {emailCooldown > 0 ? `${emailCooldown}s` : '发验证码'}
                          </button>
                        </div>
                        {emailHint ? <span style={{ fontSize: 11, color: 'var(--primary)' }}>{emailHint}</span> : null}
                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          disabled={authBusy}
                          style={{ height: '40px', fontSize: '13px' }}
                          onClick={async () => {
                            if (!emailInput.includes('@') || emailCode.length < 4) {
                              setAuthErr('请填写邮箱与验证码')
                              return
                            }
                            setAuthBusy(true)
                            setAuthErr('')
                            const r = await loginWithEmailOtp({ email: emailInput, code: emailCode, bindCurrent: true })
                            setAuthBusy(false)
                            if (r.ok) {
                              setEmailCode('')
                              setEmailHint('')
                              showToast(r.upgradedFromGuest ? '访客已无损升级为正式邮箱账号' : '邮箱绑定成功')
                            } else {
                              setAuthErr(r.error || '绑定失败')
                            }
                          }}
                        >
                          确认绑定并无损保留数据
                        </button>
                      </div>
                    ) : null}

                    {/* 已登录设备管理 */}
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--r-md)',
                        background: 'var(--surface-2)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                        <b>已登录设备（{devices.length}）</b>
                        <span style={{ color: 'var(--muted)' }}>{devicesLoading ? '加载中…' : '可远程下线'}</span>
                      </div>
                      {devices.length === 0 && !devicesLoading ? (
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>暂无其他活跃设备</span>
                      ) : (
                        devices.slice(0, 5).map((d) => (
                          <div
                            key={d.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              fontSize: 12,
                              paddingTop: 6,
                              borderTop: '1px solid var(--line)'
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {d.deviceInfo}
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                                登录于 {d.createdAt.slice(0, 16).replace('T', ' ')}
                              </div>
                            </div>
                            <button
                              type="button"
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                color: 'var(--c-alert-deep)',
                                padding: '4px 8px',
                                borderRadius: 8,
                                background: 'var(--c-burn-soft)',
                                flexShrink: 0
                              }}
                              onClick={async () => {
                                const r = await revokeDeviceSession(d.id)
                                if (r.ok) {
                                  setDevices((prev) => prev.filter((x) => x.id !== d.id))
                                  showToast('已远程下线该设备')
                                }
                              }}
                            >
                              下线
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    {!auth.user.wechatBound ? (
                      <button
                        type="button"
                        className="btn btn-block"
                        disabled={authBusy}
                        style={{ background: '#07C160', color: '#fff', fontWeight: 700 }}
                        onClick={async () => {
                          setAuthBusy(true)
                          const r = await loginWithWeChat({ bindCurrent: true, mockNickname: auth.user?.nickname })
                          setAuthBusy(false)
                          if (r.ok) {
                            showToast('已成功绑定微信账号，历史记录已保留')
                            setSheet(null)
                          } else {
                            setAuthErr(r.error || '绑定微信失败')
                          }
                        }}
                      >
                        绑定微信账号（保留当前数据）
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      onClick={() => {
                        void hydrateFromDatabase()
                        showToast('已从 FastAPI 数据库刷新同步')
                        setSheet(null)
                      }}
                    >
                      立即从数据库同步
                    </button>
                    <button type="button" className="btn btn-ghost btn-block" onClick={handleLogout}>
                      退出登录
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div className="segmented" role="tablist">
                      <a
                        href="#"
                        aria-current={authMode === 'email' ? 'true' : undefined}
                        onClick={(e) => {
                          e.preventDefault()
                          setAuthMode('email')
                          setAuthErr('')
                        }}
                      >
                        邮箱登录
                      </a>
                      <a
                        href="#"
                        aria-current={authMode === 'login' ? 'true' : undefined}
                        onClick={(e) => {
                          e.preventDefault()
                          setAuthMode('login')
                          setAuthErr('')
                        }}
                      >
                        密码登录
                      </a>
                      <a
                        href="#"
                        aria-current={authMode === 'register' ? 'true' : undefined}
                        onClick={(e) => {
                          e.preventDefault()
                          setAuthMode('register')
                          setAuthErr('')
                        }}
                      >
                        注册
                      </a>
                    </div>

                    {authMode === 'email' ? (
                      <>
                        <input
                          type="email"
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          placeholder="请输入邮箱地址（推荐，免密登录）"
                          style={{
                            height: '42px',
                            padding: '0 12px',
                            borderRadius: 'var(--r-sm)',
                            border: '1px solid var(--line-strong)',
                            background: 'var(--surface-2)',
                            color: 'var(--ink)',
                            fontSize: 'var(--fs-14, 14px)'
                          }}
                        />
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={emailCode}
                            onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="6 位邮箱验证码"
                            style={{
                              flex: 1,
                              height: '42px',
                              padding: '0 12px',
                              borderRadius: 'var(--r-sm)',
                              border: '1px solid var(--line-strong)',
                              background: 'var(--surface-2)',
                              color: 'var(--ink)',
                              fontSize: 'var(--fs-14, 14px)'
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-soft"
                            disabled={authBusy || emailCooldown > 0}
                            style={{ whiteSpace: 'nowrap', padding: '0 14px', height: '42px', fontSize: '13px' }}
                            onClick={async () => {
                              if (!emailInput.includes('@')) {
                                setAuthErr('请输入正确的邮箱地址')
                                return
                              }
                              setAuthBusy(true)
                              setAuthErr('')
                              const r = await sendEmailOtp(emailInput)
                              setAuthBusy(false)
                              if (!r.ok) {
                                setAuthErr(r.error || '发送失败')
                              } else {
                                setEmailCooldown(r.cooldown ?? 60)
                                setEmailHint(r.debugCode ? `沙盒验证码：${r.debugCode}` : '验证码已发送至邮箱')
                              }
                            }}
                          >
                            {emailCooldown > 0 ? `${emailCooldown}s` : '获取验证码'}
                          </button>
                        </div>
                        {emailHint ? <span style={{ fontSize: 12, color: 'var(--primary)' }}>{emailHint}</span> : null}
                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          disabled={authBusy}
                          onClick={async () => {
                            if (!emailInput.includes('@') || emailCode.length < 4) {
                              setAuthErr('请输入邮箱与验证码')
                              return
                            }
                            setAuthBusy(true)
                            setAuthErr('')
                            const r = await loginWithEmailOtp({ email: emailInput, code: emailCode })
                            setAuthBusy(false)
                            if (r.ok) {
                              void hydrateFromDatabase()
                              setEmailCode('')
                              setSheet(null)
                              showToast(r.isNewUser ? '邮箱注册并登录成功' : '欢迎回来')
                            } else {
                              setAuthErr(r.error || '登录失败')
                            }
                          }}
                        >
                          {authBusy ? '验证中…' : '邮箱验证码一键登录 / 注册'}
                        </button>
                      </>
                    ) : authMode === 'sms' ? (
                      <>
                        <input
                          type="tel"
                          maxLength={11}
                          value={smsPhone}
                          onChange={(e) => setSmsPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                          placeholder="请输入 11 位手机号"
                          style={{
                            height: '42px',
                            padding: '0 12px',
                            borderRadius: 'var(--r-sm)',
                            border: '1px solid var(--line-strong)',
                            background: 'var(--surface-2)',
                            color: 'var(--ink)',
                            fontSize: 'var(--fs-14, 14px)'
                          }}
                        />
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={smsCode}
                            onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="6 位短信验证码"
                            style={{
                              flex: 1,
                              height: '42px',
                              padding: '0 12px',
                              borderRadius: 'var(--r-sm)',
                              border: '1px solid var(--line-strong)',
                              background: 'var(--surface-2)',
                              color: 'var(--ink)',
                              fontSize: 'var(--fs-14, 14px)'
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-soft"
                            disabled={authBusy || smsCooldown > 0}
                            style={{ whiteSpace: 'nowrap', padding: '0 14px', height: '42px', fontSize: '13px' }}
                            onClick={async () => {
                              setAuthErr('')
                              setSmsHint('')
                              const r = await sendSmsCode(smsPhone)
                              if (r.ok) {
                                setSmsCooldown(r.cooldown ?? 60)
                                if (r.debugCode) {
                                  setSmsCode(r.debugCode)
                                  setSmsHint(`沙箱验证码：${r.debugCode}（已自动填入，5分钟有效）`)
                                } else {
                                  setSmsHint('短信验证码已发送，请注意查收')
                                }
                              } else {
                                setAuthErr(r.error || '发送失败')
                              }
                            }}
                          >
                            {smsCooldown > 0 ? `${smsCooldown}s 后重发` : '获取验证码'}
                          </button>
                        </div>
                        {smsHint ? (
                          <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--c-ok-deep, #059669)' }}>{smsHint}</p>
                        ) : null}
                        {authErr ? (
                          <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--c-alert-deep)' }}>{authErr}</p>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          disabled={authBusy || smsPhone.length !== 11 || smsCode.length < 4}
                          onClick={async () => {
                            setAuthBusy(true)
                            setAuthErr('')
                            const r = await loginWithSms({ phone: smsPhone, code: smsCode })
                            setAuthBusy(false)
                            if (r.ok && r.user) {
                              void hydrateFromDatabase()
                              void triggerHaptic('success')
                              showToast(`短信登录成功 · 欢迎 ${r.user.nickname}`)
                              setSheet(null)
                            } else {
                              setAuthErr(r.error || '短信登录失败')
                            }
                          }}
                        >
                          {authBusy ? '验证中…' : '手机验证码一键登录'}
                        </button>
                      </>
                    ) : (
                      <>
                        <input
                          value={authUser}
                          onChange={(e) => setAuthUser(e.target.value)}
                          placeholder="账号 / 手机号 / 邮箱"
                          style={{
                            height: '42px',
                            padding: '0 12px',
                            borderRadius: 'var(--r-sm)',
                            border: '1px solid var(--line-strong)',
                            background: 'var(--surface-2)',
                            color: 'var(--ink)',
                            fontSize: 'var(--fs-14, 14px)'
                          }}
                        />
                        <input
                          type="password"
                          value={authPass}
                          onChange={(e) => setAuthPass(e.target.value)}
                          placeholder="密码（至少 4 位）"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleAuthSubmit()
                          }}
                          style={{
                            height: '42px',
                            padding: '0 12px',
                            borderRadius: 'var(--r-sm)',
                            border: '1px solid var(--line-strong)',
                            background: 'var(--surface-2)',
                            color: 'var(--ink)',
                            fontSize: 'var(--fs-14, 14px)'
                          }}
                        />
                        {authMode === 'register' ? (
                          <input
                            value={authNick}
                            onChange={(e) => setAuthNick(e.target.value)}
                            placeholder="昵称（选填）"
                            style={{
                              height: '42px',
                              padding: '0 12px',
                              borderRadius: 'var(--r-sm)',
                              border: '1px solid var(--line-strong)',
                              background: 'var(--surface-2)',
                              color: 'var(--ink)',
                              fontSize: 'var(--fs-14, 14px)'
                            }}
                          />
                        ) : null}

                        {authErr ? (
                          <p style={{ margin: 0, fontSize: 'var(--fs-12)', color: 'var(--c-alert-deep)' }}>{authErr}</p>
                        ) : null}

                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          disabled={authBusy}
                          onClick={() => void handleAuthSubmit()}
                        >
                          {authBusy ? '提交中…' : authMode === 'register' ? '注册并登录' : '登录并同步数据库'}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-block"
                      disabled={authBusy}
                      style={{ background: '#07C160', color: '#fff', fontWeight: 700 }}
                      onClick={async () => {
                        setAuthBusy(true)
                        setAuthErr('')
                        const r = await loginWithWeChat()
                        setAuthBusy(false)
                        if (r.ok && r.user) {
                          void hydrateFromDatabase()
                          void triggerHaptic('success')
                          showToast(`微信登录成功 · 欢迎 ${r.user.nickname}`)
                          setSheet(null)
                        } else if (!r.ok) {
                          setAuthErr(r.error || '微信登录失败')
                        }
                      }}
                    >
                      微信一键登录
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-block"
                      disabled={authBusy}
                      onClick={() => void handleGuestLogin()}
                    >
                      一键游客登录（自动分配设备 JWT）
                    </button>
                  </div>
                )}
              </>
            ) : null}

            {sheet === 'reset' ? (
              <>
                <div className="lg-modal-head">
                  <b style={{ color: 'var(--c-alert-deep)' }}>确认清空全部数据？</b>
                  <button type="button" className="dot-btn" onClick={() => setSheet(null)} aria-label="关闭">
                    ✕
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: 'var(--fs-13)', color: 'var(--ink-soft)', lineHeight: 1.65 }}>
                  此操作将删除你在本地保存的所有饮食记录、训练日志、个人计划、收藏动作与体重历史，并恢复为初始示例数据。建议先点击「导出数据库」备份。
                </p>
                <div className="lg-modal-foot">
                  <button type="button" className="btn btn-ghost" onClick={() => setSheet(null)}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{
                      background: 'var(--c-alert-deep)',
                      color: '#fff',
                      boxShadow: '0 8px 20px -6px rgba(214, 69, 69, .45)'
                    }}
                    onClick={handleConfirmReset}
                  >
                    确认清空
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
