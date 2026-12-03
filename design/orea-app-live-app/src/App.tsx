import type { ReactNode } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import Nutrition from './pages/Nutrition'
import Scan from './pages/Scan'
import Workout from './pages/Workout'
import Session from './pages/Session'
import Exercise from './pages/Exercise'
import Library from './pages/Library'
import Insights from './pages/Insights'
import Me from './pages/Me'
import MealsCalendar from './pages/MealsCalendar'
import PlanEditor from './pages/PlanEditor'
import OnboardingGender from './pages/OnboardingGender'
import OnboardingHeight from './pages/OnboardingHeight'
import OnboardingGoalweight from './pages/OnboardingGoalweight'
import OnboardingActivity from './pages/OnboardingActivity'

function NotFound(): ReactNode {
  return (
    <div className="screen p-home" style={{ display: 'grid', placeItems: 'center', minHeight: '844px' }}>
      <div style={{ display: 'grid', gap: '12px', justifyItems: 'center' }}>
        <strong>页面不存在</strong>
        <Link className="btn btn-primary" to="/">
          回到首页
        </Link>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <Routes>
      {/* 设计包 17 屏，一一对应 17 条路由 */}
      <Route path="/" element={<Home />} />
      <Route path="/nutrition" element={<Nutrition />} />
      <Route path="/scan" element={<Scan />} />
      <Route path="/workout" element={<Workout />} />
      <Route path="/session" element={<Session />} />
      <Route path="/session-rest" element={<Session forceState="rest" />} />
      <Route path="/session-done" element={<Session forceState="done" />} />
      <Route path="/exercise" element={<Exercise />} />
      <Route path="/library" element={<Library />} />
      <Route path="/insights" element={<Insights />} />
      <Route path="/me" element={<Me />} />
      <Route path="/meals-calendar" element={<MealsCalendar />} />
      <Route path="/plan-editor" element={<PlanEditor />} />
      <Route path="/onboarding-gender" element={<OnboardingGender />} />
      <Route path="/onboarding-height" element={<OnboardingHeight />} />
      <Route path="/onboarding-goalweight" element={<OnboardingGoalweight />} />
      <Route path="/onboarding-activity" element={<OnboardingActivity />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
