import { Link } from 'react-router-dom'
import { Statusbar } from '../components'
import './scan.css'

export default function Scan() {
  return (
    <>
<div className="screen p-scan">
  <Statusbar />

  <div className="topbar">
    <div className="nav">
      <Link to="/nutrition" className="dot-btn"  aria-label="返回" data-back="">
        <svg width="19" height="19" aria-hidden="true"><use href="/icons.svg#back"></use></svg>
      </Link>
      <span className="nav-title">识别结果</span>
      <Link to="/nutrition" className="dot-btn"  aria-label="关闭">
        <svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#close"></use></svg>
      </Link>
    </div>
  </div>

  <main className="content has-footer">
    <div className="shot">
      <img src="/assets/food-hero.png" alt="鸡胸肉谷物沙拉" />
      <span className="shot-badge"><svg aria-hidden="true"><use href="/icons.svg#spark"></use></svg>AI 识别 · 4 种食材</span>
      <span className="shot-tag">午餐 · 12:15</span>
    </div>

    <div className="chips" aria-label="识别到的食材">
      <img src="/assets/chip-chicken.png" alt="鸡胸肉" />
      <img src="/assets/chip-broccoli.png" alt="西兰花" />
      <img src="/assets/chip-tomato.png" alt="西红柿" />
    </div>

    <section className="card" style={{ padding: 'var(--s3) var(--s2)' }}>
      <div className="macros">
        <img src="/assets/kcal-circle.png" alt="341 卡路里" />
        <img src="/assets/macro-carb.png" alt="22 克碳水" />
        <img src="/assets/macro-protein.png" alt="46.5 克蛋白质" />
        <img src="/assets/macro-fat.png" alt="8.5 克脂肪" />
      </div>
    </section>

    <section className="card detail">
      <div className="dr">
        <span className="dr-k">食物名称</span>
        <span className="dr-v">鸡胸肉谷物沙拉<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span>
      </div>
      <div className="dr">
        <span className="dr-k">食用份量</span>
        <span className="dr-v">1 份 · 320 g<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span>
      </div>
      <div className="dr">
        <span className="dr-k">餐别</span>
        <span className="dr-v">午餐<svg aria-hidden="true"><use href="/icons.svg#chev"></use></svg></span>
      </div>
      <textarea className="note" placeholder="可以在这里写下关于这顿饭你想说的…"></textarea>
    </section>

    <p className="hint">
      <svg aria-hidden="true"><use href="/icons.svg#info"></use></svg>
      如果对识别结果不满意，可以在此处手动调整 AI 识别的内容，也可在其他区域编辑食用份量等信息，获取更精准的识别结果。
    </p>
  </main>

  <div className="screen-footer">
    <Link to="/scan" className="btn btn-ghost"  data-back="">
      <svg width="17" height="17" aria-hidden="true"><use href="/icons.svg#camera"></use></svg>重新拍摄
    </Link>
    <Link to="/nutrition" className="btn btn-primary" >保存到午餐</Link>
  </div>
</div>
    </>
  )
}
