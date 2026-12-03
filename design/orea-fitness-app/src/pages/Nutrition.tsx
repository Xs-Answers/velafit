import { Link } from 'react-router-dom'
import { Statusbar, Tabbar } from '../components'
import './nutrition.css'

export default function Nutrition() {
  return (
    <>
<div className="screen p-nutrition">
  <Statusbar />

  <div className="topbar">
    <div className="topbar-row">
      <h1 className="page-title">饮食</h1>
      <div className="top-actions">
        <Link to="/meals-calendar" className="dot-btn"  aria-label="饮食日历">
          <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#calendar"></use></svg>
        </Link>
        <Link to="/nutrition" className="dot-btn"  aria-label="更多">
          <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#more"></use></svg>
        </Link>
      </div>
    </div>
    <div className="week" aria-label="本周">
      <Link to="/nutrition" className="day has" ><span className="day-w">一</span><span className="day-n">14</span><i className="day-d"></i></Link>
      <Link to="/nutrition" className="day has" ><span className="day-w">二</span><span className="day-n">15</span><i className="day-d"></i></Link>
      <Link to="/nutrition" className="day has" ><span className="day-w">三</span><span className="day-n">16</span><i className="day-d"></i></Link>
      <Link to="/nutrition" className="day has" ><span className="day-w">四</span><span className="day-n">17</span><i className="day-d"></i></Link>
      <Link to="/nutrition" className="day on"  aria-current="date"><span className="day-w">五</span><span className="day-n">18</span><i className="day-d"></i></Link>
      <Link to="/nutrition" className="day" ><span className="day-w">六</span><span className="day-n">19</span><i className="day-d"></i></Link>
      <Link to="/nutrition" className="day" ><span className="day-w">日</span><span className="day-n">20</span><i className="day-d"></i></Link>
    </div>
  </div>

  <main className="content">
    <section className="card budget">
      <div className="budget-top">
        <div className="budget-main"><b>270</b><i>kcal 还可以吃</i></div>
        <div className="budget-cap">已摄入 1,680<br />上限 1,950 kcal</div>
      </div>
      <div className="stack" aria-hidden="true">
        <i className="s1" style={{ width: '18%' }}></i>
        <i className="s2" style={{ width: '34%' }}></i>
        <i className="s3" style={{ width: '29%' }}></i>
        <i className="s4" style={{ width: '19%' }}></i>
      </div>
      <div className="legend">
        <span><em style={{ background: 'var(--c-meal)' }}></em>早餐 302</span>
        <span><em style={{ background: 'var(--c-food)' }}></em>午餐 571</span>
        <span><em style={{ background: 'var(--c-water)' }}></em>晚餐 486</span>
        <span><em style={{ background: 'var(--c-sleep)' }}></em>加餐 321</span>
      </div>
    </section>

    <div className="quick">
      <Link to="/meals-calendar" ><b>饮食模板</b><span>3 个常用</span></Link>
      <Link to="/meals-calendar" ><b>饮食计划</b><span>本周已安排</span></Link>
      <Link to="/scan" ><b>拍照识别</b><span>AI 记一餐</span></Link>
    </div>

    <section className="card meal">
      <div className="meal-head">
        <span className="meal-name">早餐 <span className="meal-time">07:40</span></span>
        <span className="meal-kcal">302 kcal</span>
      </div>
      <div className="food">
        <img className="food-img" src="/assets/food-yogurt.png" alt="希腊酸奶燕麦碗" />
        <div className="food-body">
          <span className="food-name">希腊酸奶燕麦碗</span>
          <span className="food-meta">1 碗 · 250 g</span>
        </div>
        <span className="food-kcal num">248<span> kcal</span></span>
      </div>
      <div className="food">
        <img className="food-img" src="/assets/food-sushi.png" alt="水煮蛋" />
        <div className="food-body">
          <span className="food-name">水煮蛋</span>
          <span className="food-meta">1 个 · 50 g</span>
        </div>
        <span className="food-kcal num">54<span> kcal</span></span>
      </div>
      <div className="add-line">
        <svg aria-hidden="true"><use href="/icons.svg#plus"></use></svg>添加早餐
      </div>
    </section>

    <section className="card meal">
      <div className="meal-head">
        <span className="meal-name">午餐 <span className="meal-time">12:15</span></span>
        <span className="meal-kcal">571 kcal</span>
      </div>
      <div className="food">
        <img className="food-img" src="/assets/food-hero.png" alt="鸡胸肉谷物沙拉" />
        <div className="food-body">
          <span className="food-name">鸡胸肉谷物沙拉</span>
          <span className="food-meta">1 份 · 320 g · 碳水 22g 蛋白质 46.5g 脂肪 8.5g</span>
        </div>
        <span className="food-kcal num">341<span> kcal</span></span>
      </div>
      <div className="food">
        <img className="food-img" src="/assets/food-bento.png" alt="照烧鸡便当" />
        <div className="food-body">
          <span className="food-name">照烧鸡便当</span>
          <span className="food-meta">半份 · 180 g</span>
        </div>
        <span className="food-kcal num">230<span> kcal</span></span>
      </div>
      <div className="add-line">
        <svg aria-hidden="true"><use href="/icons.svg#plus"></use></svg>添加午餐
      </div>
    </section>

    <section className="ai">
      <span className="ai-ic"><svg aria-hidden="true"><use href="/icons.svg#spark"></use></svg></span>
      <div className="ai-body">
        <h4>AI 饮食洞察</h4>
        <p>今天蛋白质已达成 90%、脂肪接近上限。晚餐建议以清蒸鱼 + 绿叶菜为主，主食减到半碗，还能给训练留出 270 kcal 的空间。</p>
      </div>
    </section>

    <section className="card meal">
      <div className="meal-head">
        <span className="meal-name">晚餐</span>
        <span className="meal-kcal">未记录</span>
      </div>
      <div className="add-line">
        <svg aria-hidden="true"><use href="/icons.svg#plus"></use></svg>还未添加饮食记录，点击记录你的晚餐
      </div>
    </section>

    <div className="actions">
      <Link to="/scan" className="btn btn-primary" >
        <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#camera"></use></svg>拍照识别
      </Link>
      <Link to="/scan" className="btn btn-ghost" >
        <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#textlog"></use></svg>文字识别
      </Link>
    </div>
  </main>

  <Tabbar active="nutrition" />
</div>
    </>
  )
}
