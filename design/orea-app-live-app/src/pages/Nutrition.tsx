import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Statusbar, Tabbar } from '../components'
import './nutrition.css'

type RecognizeItem = { name: string; portion_g: number; kcal: number; carb: number; protein: number; fat: number; matched: boolean; confidence: number | null }
type RecognizeResult = {
  dish: string
  items: RecognizeItem[]
  totals: { kcal: number; carb: number; protein: number; fat: number }
  unmatched: string[]
  provider: string
  model: string
  cost: { usd: number }
  elapsedMs: number
}

const LIMIT = 1950

type Item = [name: string, img: string, meta: string, kcal: number]
type Meal = [name: string, time: string, items: Item[]]
type Day = { key: string; w: string; d: string; total: number; meals: Meal[] }

const DAYS: Day[] = [
  {
    key: 'd14', w: '一', d: '14', total: 1842, meals: [
      ['早餐', '07:20', [['希腊酸奶燕麦碗', 'food-yogurt', '1 碗 · 250 g', 248], ['水煮蛋', 'food-sushi', '1 个 · 50 g', 54]]],
      ['午餐', '12:30', [['鸡胸肉谷物沙拉', 'food-hero', '1 份 · 320 g', 341], ['照烧鸡便当', 'food-bento', '半份 · 180 g', 251]]],
      ['晚餐', '18:50', [['三文鱼藜麦碗', 'food-salmon', '1 份 · 300 g', 486]]],
      ['加餐', '21:10', [['牛肉汉堡', 'food-burger', '1 个', 321], ['照烧鸡便当', 'food-bento', '小份 · 90 g', 141]]]
    ]
  },
  {
    key: 'd15', w: '二', d: '15', total: 1760, meals: [
      ['早餐', '07:35', [['希腊酸奶燕麦碗', 'food-yogurt', '1 碗 · 250 g', 248], ['水煮蛋', 'food-sushi', '1 个 · 50 g', 54]]],
      ['午餐', '12:10', [['鸡胸肉谷物沙拉', 'food-hero', '1 份 · 320 g', 341], ['照烧鸡便当', 'food-bento', '半份 · 180 g', 230]]],
      ['晚餐', '18:30', [['三文鱼藜麦碗', 'food-salmon', '1 份 · 300 g', 486]]],
      ['加餐', '20:40', [['牛肉汉堡', 'food-burger', '1 个', 321], ['希腊酸奶', 'food-yogurt', '小杯 · 80 g', 80]]]
    ]
  },
  {
    key: 'd16', w: '三', d: '16', total: 1742, meals: [
      ['早餐', '07:50', [['希腊酸奶燕麦碗', 'food-yogurt', '1 碗 · 250 g', 248], ['水煮蛋', 'food-sushi', '1 个 · 50 g', 54]]],
      ['午餐', '12:20', [['鸡胸肉谷物沙拉', 'food-hero', '1 份 · 320 g', 341], ['照烧鸡便当', 'food-bento', '半份 · 180 g', 230]]],
      ['晚餐', '19:05', [['三文鱼藜麦碗', 'food-salmon', '1 份 · 300 g', 486]]],
      ['加餐', '21:00', [['希腊酸奶燕麦碗', 'food-yogurt', '1 碗 · 250 g', 248], ['照烧鸡便当', 'food-bento', '小份 · 90 g', 135]]]
    ]
  },
  {
    key: 'd17', w: '四', d: '17', total: 1896, meals: [
      ['早餐', '07:10', [['希腊酸奶燕麦碗', 'food-yogurt', '1 碗 · 250 g', 248], ['水煮蛋', 'food-sushi', '1 个 · 50 g', 54]]],
      ['午餐', '12:05', [['鸡胸肉谷物沙拉', 'food-hero', '1 份 · 320 g', 341], ['照烧鸡便当', 'food-bento', '半份 · 180 g', 230]]],
      ['晚餐', '18:45', [['三文鱼藜麦碗', 'food-salmon', '1 份 · 300 g', 486]]],
      ['加餐', '22:15', [['牛肉汉堡', 'food-burger', '1 个', 321], ['照烧鸡便当', 'food-bento', '小份 · 90 g', 216]]]
    ]
  },
  {
    key: 'd18', w: '五', d: '18', total: 1680, meals: [
      ['早餐', '07:40', [['希腊酸奶燕麦碗', 'food-yogurt', '1 碗 · 250 g', 248], ['水煮蛋', 'food-sushi', '1 个 · 50 g', 54]]],
      ['午餐', '12:15', [['鸡胸肉谷物沙拉', 'food-hero', '1 份 · 320 g · 碳水 22g 蛋白质 46.5g 脂肪 8.5g', 341], ['照烧鸡便当', 'food-bento', '半份 · 180 g', 230]]],
      ['晚餐', '18:40', [['三文鱼藜麦碗', 'food-salmon', '1 份 · 300 g', 486]]],
      ['加餐', '21:30', [['牛肉汉堡', 'food-burger', '1 个', 321]]]
    ]
  },
  { key: 'd19', w: '六', d: '19', total: 0, meals: [] },
  { key: 'd20', w: '日', d: '20', total: 0, meals: [] }
]

const TODAY = 4
const COLORS = ['--c-meal', '--c-food', '--c-water', '--c-sleep']

export default function Nutrition() {
  const [params] = useSearchParams()
  const qDay = params.get('day')
  const [idx, setIdx] = useState(() => {
    const i = DAYS.findIndex((d) => d.d === qDay)
    return i >= 0 ? i : TODAY
  })
  const day = DAYS[idx]
  const [sheet, setSheet] = useState<null | { mode: 'text' | 'photo' | 'done'; meal: string }>(null)
  const [draft, setDraft] = useState('红烧牛肉面一碗，加了一个卤蛋')
  const [photo, setPhoto] = useState<string | null>(null)
  const [result, setResult] = useState<RecognizeResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [added, setAdded] = useState<{ meal: string; name: string; kcal: number; img: string }[]>([])

  const closeSheet = () => {
    setSheet(null)
    setPhoto(null)
    setResult(null)
    setError('')
  }

  const recognize = async (image: string | null) => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/recognize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ image, note: image ? '' : draft, meal: sheet?.meal })
      })
      const data = await res.json()
      if (!data.ok) throw new Error(data.error ?? '识别失败')
      setResult(data)
      setSheet((v) => ({ mode: 'done', meal: v!.meal }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const pickPhoto = async (file: File) => {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82)
    setPhoto(dataUrl)
    await recognize(dataUrl)
  }

  const save = () => {
    const first = result?.items[0]
    setAdded((v) => [
      ...v,
      {
        meal: sheet!.meal,
        name: first?.name ?? '识别结果',
        kcal: result?.totals.kcal ?? 0,
        img: photo ?? '/assets/food-hero.png'
      }
    ])
    closeSheet()
  }
  const left = Math.max(0, LIMIT - day.total)
  const parts = day.meals.map(([name, , items]) => ({ name, sum: items.reduce((a, i) => a + i[3], 0) }))

  const pick = (i: number) => (e: React.MouseEvent) => {
    e.preventDefault()
    setIdx(i)
  }

  return (
    <>
      <div className="screen p-nutrition">
        <Statusbar />

        <div className="topbar">
          <div className="topbar-row">
            <h1 className="page-title">饮食</h1>
            <div className="top-actions">
              <Link className="dot-btn" to="/meals-calendar" aria-label="饮食日历">
                <svg width="19" height="19" aria-hidden="true">
                  <use href="/icons.svg#calendar"></use>
                </svg>
              </Link>
              <Link className="dot-btn" to="/nutrition" aria-label="更多">
                <svg width="19" height="19" aria-hidden="true">
                  <use href="/icons.svg#more"></use>
                </svg>
              </Link>
            </div>
          </div>
          <div className="week" aria-label="本周">
            {DAYS.map((d, i) => (
              <a
                key={d.key}
                className={`${d.total > 0 ? 'day has' : 'day'}${i === idx ? ' on' : ''}`}
                data-day={d.d}
                href="#"
                aria-current={i === idx ? 'date' : undefined}
                onClick={pick(i)}
              >
                <span className="day-w">{d.w}</span>
                <span className="day-n">{d.d}</span>
                <i className="day-d"></i>
              </a>
            ))}
          </div>
        </div>

        <main className="content">
          <section className="card budget">
            <div className="budget-top">
              <div className="budget-main">
                <b>{left.toLocaleString('en-US')}</b>
                <i>kcal 还可以吃</i>
              </div>
              <div className="budget-cap">
                已摄入 {day.total.toLocaleString('en-US')}
                <br />
                上限 {LIMIT.toLocaleString('en-US')} kcal
              </div>
            </div>
            <div className="stack" aria-hidden="true">
              {parts.length ? (
                parts.map((p, i) => (
                  <i
                    key={p.name}
                    className={`s${i + 1}`}
                    style={{ width: `${Math.round((p.sum * 100) / LIMIT)}%` }}
                  ></i>
                ))
              ) : (
                <i className="s1" style={{ width: 0 }}></i>
              )}
            </div>
            <div className="legend">
              {parts.length ? (
                parts.map((p, i) => (
                  <span key={p.name}>
                    <em style={{ background: `var(${COLORS[i % 4]})` }}></em>
                    {p.name} {p.sum}
                  </span>
                ))
              ) : (
                <span style={{ color: 'var(--muted-2)' }}>这一天还没有饮食记录</span>
              )}
            </div>
            <div className="stickers" aria-label="今日食物贴纸">
              {day.meals.map(([name, , items]) => (
                <a className="sticker" key={name} href="#" onClick={(e) => { e.preventDefault(); setSheet({ mode: 'done', meal: name }) }}>
                  <span className="sticker-img">
                    <img src={`/assets/${items[0][1]}.png`} alt={items[0][0]} />
                  </span>
                  <span className="sticker-k">{name}</span>
                </a>
              ))}
              {added.map((a, i) => (
                <span className="sticker" key={`add-${i}`}>
                  <span className="sticker-img">
                    <img src={a.img.startsWith('data:') ? a.img : `/assets/${a.img}.png`} alt={a.name} />
                  </span>
                  <span className="sticker-k">{a.meal}</span>
                </span>
              ))}
              <a className="sticker sticker-add" href="#" aria-label="添加一餐" onClick={(e) => { e.preventDefault(); setSheet({ mode: 'text', meal: '晚餐' }) }}>
                <span className="sticker-img">
                  <svg aria-hidden="true"><use href="/icons.svg#plus"></use></svg>
                </span>
                <span className="sticker-k">添加</span>
              </a>
            </div>
          </section>

          <div className="quick">
            <Link to="/meals-calendar">
              <b>饮食模板</b>
              <span>3 个常用</span>
            </Link>
            <Link to="/meals-calendar">
              <b>饮食计划</b>
              <span>本周已安排</span>
            </Link>
            <Link to="/scan">
              <b>拍照识别</b>
              <span>AI 记一餐</span>
            </Link>
          </div>

          {day.meals.length ? (
            day.meals.map(([name, time, items]) => (
              <section className="card meal" key={name}>
                <div className="meal-head">
                  <span className="meal-name">
                    {name} <span className="meal-time">{time}</span>
                  </span>
                  <span className="meal-kcal">{items.reduce((a, i) => a + i[3], 0)} kcal</span>
                </div>
                {items.map(([nm, img, meta, kcal]) => (
                  <div className="food" key={nm + meta}>
                    <img className="food-img" src={`/assets/${img}.png`} alt={nm} />
                    <div className="food-body">
                      <span className="food-name">{nm}</span>
                      <span className="food-meta">{meta}</span>
                    </div>
                    <span className="food-kcal num">
                      {kcal}
                      <span> kcal</span>
                    </span>
                  </div>
                ))}
                <a
                  className="add-line"
                  href="#"
                  onClick={(e) => {
                    e.preventDefault()
                    setSheet({ mode: 'text', meal: name })
                  }}
                >
                  <svg aria-hidden="true">
                    <use href="/icons.svg#plus"></use>
                  </svg>
                  添加{name}
                </a>
              </section>
            ))
          ) : (
            <section className="card meal">
              <div className="meal-head">
                <span className="meal-name">这一天还没有记录</span>
                <span className="meal-kcal">0 kcal</span>
              </div>
              <div className="add-line">
                <svg aria-hidden="true">
                  <use href="/icons.svg#plus"></use>
                </svg>
                点右下角 ＋ 记录这一天的第一餐
              </div>
            </section>
          )}

          <section className="ai">
            <span className="ai-ic">
              <svg aria-hidden="true">
                <use href="/icons.svg#spark"></use>
              </svg>
            </span>
            <div className="ai-body">
              <h4>AI 饮食洞察</h4>
              <p>
                今天蛋白质已达成 90%、脂肪接近上限。晚餐建议以清蒸鱼 + 绿叶菜为主，主食减到半碗，还能给训练留出 270 kcal 的空间。
              </p>
            </div>
          </section>

          <div className="actions">
            <Link className="btn btn-primary" to="/scan">
              <svg width="18" height="18" aria-hidden="true">
                <use href="/icons.svg#camera"></use>
              </svg>
              拍照识别
            </Link>
            <Link className="btn btn-ghost" to="/scan">
              <svg width="18" height="18" aria-hidden="true">
                <use href="/icons.svg#textlog"></use>
              </svg>
              文字识别
            </Link>
          </div>
        </main>

        {sheet ? (
          <div className="sheet-wrap">
            <div className="sheet-dim" aria-hidden="true" onClick={closeSheet}></div>
            <section className="sheet" role="dialog" aria-label="添加饮食">
              <div className="sheet-grip" aria-hidden="true"></div>
              <div className="sheet-head">
                <a className="sheet-cancel" href="#" onClick={(e) => { e.preventDefault(); closeSheet() }}>
                  取消
                </a>
                <b>添加{sheet.meal}</b>
                {sheet.mode === 'done' ? (
                  <a className="sheet-save" href="#" onClick={(e) => { e.preventDefault(); save() }}>
                    保存
                  </a>
                ) : (
                  <span className="sheet-save" style={{ opacity: 0 }}>保存</span>
                )}
              </div>
              <div className="segmented sheet-tabs" role="tablist" aria-label="记录方式">
                <a
                  href="#"
                  aria-current={sheet.mode !== 'photo' ? 'true' : undefined}
                  onClick={(e) => { e.preventDefault(); setSheet({ ...sheet, mode: 'text' }) }}
                >
                  文字记一餐
                </a>
                <a
                  href="#"
                  aria-current={sheet.mode === 'photo' ? 'true' : undefined}
                  onClick={(e) => { e.preventDefault(); setSheet({ ...sheet, mode: 'photo' }) }}
                >
                  拍照识别
                </a>
              </div>

              {sheet.mode === 'text' ? (
                <div className="pane">
                  <p className="pane-hint">写一句就行，模型会识别食物并估算份量，热量按食物库算。例如「一碗牛肉面 + 一杯美式」。</p>
                  <textarea
                    className="textarea-input"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    aria-label="食物描述"
                  ></textarea>
                  <div className="chips">
                    {['一碗牛肉面', '一杯拿铁', '两个鸡蛋', '半份炒饭'].map((c) => (
                      <span className="chip" key={c} onClick={() => setDraft(c)}>
                        {c}
                      </span>
                    ))}
                  </div>
                  <a
                    className="btn btn-soft btn-block"
                    href="#"
                    onClick={(e) => { e.preventDefault(); recognize(null) }}
                  >
                    {busy ? '识别中…' : '识别这段文字'}
                  </a>
                </div>
              ) : null}

              {sheet.mode === 'photo' ? (
                <div className="pane">
                  <label className="shot-box">
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      style={{ display: 'none' }}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) pickPhoto(f) }}
                    />
                    {photo ? (
                      <img className="shot-preview" src={photo} alt="刚拍的食物" />
                    ) : (
                      <>
                        <svg aria-hidden="true"><use href="/icons.svg#camera"></use></svg>
                        <b>{busy ? '识别中…' : '拍一张'}</b>
                        <span>俯拍 45°，把整盘食物放进画面</span>
                      </>
                    )}
                  </label>
                  <p className="pane-hint">放个参照物（手掌、硬币、筷子）估份量会准一些；识别完可以改份量和食材。</p>
                  <div className="chips">
                    <span className="chip">相册里选</span>
                    <span className="chip">再拍一张</span>
                  </div>
                </div>
              ) : null}

              {sheet.mode === 'done' && result ? (
                <div className="pane">
                  {result.items.map((it, i) => (
                    <div className="result" key={i}>
                      <span className="result-img">
                        <img src={photo ?? '/assets/food-hero.png'} alt="" />
                      </span>
                      <div className="result-body">
                        <b>{it.name}</b>
                        <span>
                          {it.portion_g} g{it.matched ? '' : ' · 库里没找到，需手动选'}
                        </span>
                        <span className="result-macros">
                          碳水 {it.carb} g · 蛋白质 {it.protein} g · 脂肪 {it.fat} g
                        </span>
                      </div>
                      <span className="result-kcal num">
                        {it.kcal}
                        <span> kcal</span>
                      </span>
                    </div>
                  ))}
                  <div className="totals-row">
                    <span>合计 {result.totals.kcal} kcal</span>
                    <span>
                      碳水 {result.totals.carb} · 蛋白 {result.totals.protein} · 脂肪 {result.totals.fat} g
                    </span>
                  </div>
                  <div className="sticker-preview">
                    <span className="sticker-img">
                      <img src={photo ?? '/assets/food-hero.png'} alt="" />
                    </span>
                    <div>
                      <b>这张会成为食物贴纸</b>
                      <span>保存后出现在今天的图表下方</span>
                    </div>
                  </div>
                  <div className="chips">
                    <span className="chip">改份量</span>
                    <span className="chip">换食材</span>
                    <span className="chip" onClick={() => recognize(photo)}>重新识别</span>
                  </div>
                  <p className="pane-hint">
                    {result.provider} · {result.model} · {result.elapsedMs} ms · $
                    {result.cost.usd.toFixed(6)}
                  </p>
                </div>
              ) : null}

              {error ? <p className="pane-error">{error}</p> : null}
            </section>
          </div>
        ) : null}


        <Tabbar active="nutrition" />
      </div>
    </>
  )
}
