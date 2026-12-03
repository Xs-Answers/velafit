import { Link } from 'react-router-dom'
import { Statusbar, SectionHead } from '../components'
import './meals-calendar.css'

export default function MealsCalendar() {
  return (
    <>
<div className="screen p-meals-calendar">
  <Statusbar />

  <div className="topbar">
    <div className="nav">
      <Link to="/nutrition" className="dot-btn"  aria-label="返回" data-back="">
        <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#back"></use></svg>
      </Link>
      <span className="nav-title">饮食日历</span>
      <Link to="/meals-calendar" className="dot-btn"  aria-label="更多">
        <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#more"></use></svg>
      </Link>
    </div>
  </div>

  <main className="content has-footer">
    <div className="month">
      <b>2026 年 9 月</b>
      <div className="month-nav">
        <Link to="/meals-calendar" className="dot-btn"  aria-label="上个月">
          <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#back"></use></svg>
        </Link>
        <Link to="/meals-calendar" className="dot-btn"  aria-label="下个月">
          <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#chev"></use></svg>
        </Link>
      </div>
    </div>

    <section className="card" style={{ padding: 'var(--s3) var(--s2) var(--s4)' }}>
      <div className="wday" aria-hidden="true">
        <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
      </div>
      <div className="cal">
        <Link to="/meals-calendar" className="day out" ><b>31</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>1</b><span className="dots"><i className="d1"></i><i className="d2"></i><i className="d3"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>2</b><span className="dots"><i className="d1"></i><i className="d2"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>3</b><span className="dots"><i className="d1"></i><i className="d2"></i><i className="d3"></i><i className="d4"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>4</b><span className="dots"><i className="d2"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>5</b><span className="dots"><i className="d1"></i><i className="d2"></i><i className="d3"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>6</b><span className="dots"><i className="d2"></i><i className="d3"></i></span></Link>

        <Link to="/meals-calendar" className="day" ><b>7</b><span className="dots"><i className="d1"></i><i className="d2"></i><i className="d3"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>8</b><span className="dots"><i className="d1"></i><i className="d2"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>9</b><span className="dots"><i className="d2"></i><i className="d3"></i><i className="d4"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>10</b><span className="dots"><i className="d1"></i><i className="d2"></i><i className="d3"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>11</b><span className="dots"><i className="d2"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>12</b><span className="dots"><i className="d1"></i><i className="d2"></i><i className="d3"></i><i className="d4"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>13</b><span className="dots"><i className="d1"></i><i className="d3"></i></span></Link>

        <Link to="/meals-calendar" className="day" ><b>14</b><span className="dots"><i className="d1"></i><i className="d2"></i><i className="d3"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>15</b><span className="dots"><i className="d1"></i><i className="d2"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>16</b><span className="dots"><i className="d1"></i><i className="d2"></i><i className="d3"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>17</b><span className="dots"><i className="d1"></i><i className="d2"></i><i className="d3"></i><i className="d4"></i></span></Link>
        <Link to="/meals-calendar" className="day today sel"  aria-current="date"><b>18</b><span className="dots"><i className="d1"></i><i className="d2"></i></span></Link>
        <Link to="/meals-calendar" className="day" ><b>19</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>20</b><span className="dots"></span></Link>

        <Link to="/meals-calendar" className="day" ><b>21</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>22</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>23</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>24</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>25</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>26</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>27</b><span className="dots"></span></Link>

        <Link to="/meals-calendar" className="day" ><b>28</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>29</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day" ><b>30</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day out" ><b>1</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day out" ><b>2</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day out" ><b>3</b><span className="dots"></span></Link>
        <Link to="/meals-calendar" className="day out" ><b>4</b><span className="dots"></span></Link>
      </div>
      <div className="legend">
        <span><em style={{ background: 'var(--c-meal)' }}></em>早餐</span>
        <span><em style={{ background: 'var(--c-food)' }}></em>午餐</span>
        <span><em style={{ background: 'var(--c-water)' }}></em>晚餐</span>
        <span><em style={{ background: 'var(--c-sleep)' }}></em>加餐</span>
      </div>
    </section>

    <section className="card sum">
      <div className="sum-top">
        <div className="sum-day">
          <b>9 月 18 日 周五</b>
          <span>今天 · 已记录 2 餐</span>
        </div>
        <div className="sum-kcal">
          <b>1,680</b>
          <span>上限 1,950 kcal</span>
        </div>
      </div>
      <div className="bar"><i style={{ width: '86%' }}></i></div>
      <div className="mrow">
        <img src="/assets/food-yogurt.png" alt="" />
        <div className="mrow-body"><b>希腊酸奶燕麦碗</b><span>早餐 · 07:40</span></div>
        <span className="mrow-k num">248</span>
      </div>
      <div className="mrow">
        <img src="/assets/food-hero.png" alt="" />
        <div className="mrow-body"><b>鸡胸肉谷物沙拉</b><span>午餐 · 12:15</span></div>
        <span className="mrow-k num">341</span>
      </div>
    </section>

    <SectionHead title="本月概览" href="insights.html" more="趋势" />
    <section className="card stats">
      <div className="stat"><b>18<span style={{ fontSize: 'var(--fs-12)' }}> 天</span></b><span>已记录</span></div>
      <div className="stat"><b>1,702</b><span>日均摄入</span></div>
      <div className="stat"><b>2,140</b><span>最高一天</span></div>
    </section>

    <p className="ob-note">
      <svg aria-hidden="true"><use href="/icons.svg#info"></use></svg>
      以日历形式回顾自己的历史饮食，支持创建饮食计划，合理规划体重控制期的饮食安排。
    </p>
  </main>

  <div className="screen-footer">
    <Link to="/nutrition" className="btn btn-ghost" >返回饮食</Link>
    <Link to="/meals-calendar" className="btn btn-primary" >创建饮食计划</Link>
  </div>
</div>
    </>
  )
}
