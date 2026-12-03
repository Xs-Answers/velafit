import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function Statusbar() {
  return (
    <div className="statusbar" role="presentation">
      <span className="num sb-time">9:41</span>
      <span className="sb-right" aria-hidden="true">
        <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor">
          <rect x="0" y="7" width="3" height="4" rx="1" />
          <rect x="4.5" y="5" width="3" height="6" rx="1" />
          <rect x="9" y="2.5" width="3" height="8.5" rx="1" />
          <rect x="13.5" y="0" width="3" height="11" rx="1" />
        </svg>
        <svg width="16" height="11" viewBox="0 0 16 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M2 4.2a9 9 0 0 1 12 0" />
          <path d="M4.6 6.7a5.6 5.6 0 0 1 6.8 0" />
          <circle cx="8" cy="9.4" r=".9" fill="currentColor" stroke="none" />
        </svg>
        <svg width="25" height="12" viewBox="0 0 25 12" fill="none">
          <rect x=".6" y=".6" width="20.5" height="10.8" rx="3.2" stroke="currentColor" strokeOpacity=".38" />
          <rect x="2.2" y="2.2" width="15.6" height="7.6" rx="2" fill="currentColor" />
          <path d="M22.8 4.2v3.6a2 2 0 0 0 0-3.6Z" fill="currentColor" fillOpacity=".5" />
        </svg>
      </span>
    </div>
  )
}

type TbKey = 'home' | 'nutrition' | 'workout' | 'me'

export function Tabbar({ active }: { active: TbKey }) {
  const items: { key: TbKey; to: string; icon: string; label: string }[] = [
    { key: 'home', to: '/', icon: 'home', label: '首页' },
    { key: 'nutrition', to: '/nutrition', icon: 'meal', label: '饮食' },
    { key: 'workout', to: '/workout', icon: 'figure', label: '运动' },
    { key: 'me', to: '/me', icon: 'gear', label: '设置' }
  ]
  return (
    <nav className={`tabbar is-${active}`} aria-label="主导航">
      {items.map((it) => (
        <Link key={it.key} className={`tb-item tb-${it.key}`} to={it.to}>
          <svg width="23" height="23" aria-hidden="true">
            <use href={`/icons.svg#${it.icon}`}></use>
          </svg>
          <span>{it.label}</span>
        </Link>
      ))}
      <Link className="tb-add" to="/scan" aria-label="记录">
        <svg width="20" height="20" aria-hidden="true">
          <use href="/icons.svg#plus"></use>
        </svg>
      </Link>
    </nav>
  )
}

export function SectionHead({ title, href = '/', more }: { title: string; href?: string; more?: string }) {
  return (
    <div className="sec-head">
      <h2 className="sec-title">{title}</h2>
      {more ? (
        <Link className="sec-more" to={href}>
          {more}
          <svg width="14" height="14" aria-hidden="true">
            <use href="/icons.svg#chev"></use>
          </svg>
        </Link>
      ) : null}
    </div>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>
}
