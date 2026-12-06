import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SectionHead, Statusbar } from '../components'
import { zhName } from '../lib/exerciseNames'
import { bodyLabel, equipLabel, loadExercises, muscleLabel, type Exercise } from '../lib/exercises'
import './exercise.css'

function steps(zh: string): string[] {
  return zh
    .split(/(?<=[。！？；])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 6)
    .slice(0, 6)
}

export default function Exercise() {
  const [params] = useSearchParams()
  const id = params.get('id')
  const [ex, setEx] = useState<Exercise | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    loadExercises()
      .then((list) => {
        const hit = list.find((x) => x.id === id)
        if (!hit) setErr('没有找到这个动作')
        else setEx(hit)
      })
      .catch((e) => setErr(String(e.message ?? e)))
  }, [id])

  // 数据驱动的动作（来自开源数据集）
  if (id) {
    const title = ex?.name ?? '动作详情'
    const parts = steps(ex?.zh ?? '')
    return (
      <div className="screen p-exercise">
        <Statusbar />

        <div className="topbar">
          <div className="nav">
            <Link className="dot-btn" to="/library" aria-label="返回">
              <svg width="19" height="19" aria-hidden="true">
                <use href="/icons.svg#back"></use>
              </svg>
            </Link>
            <span className="nav-title">动作详情</span>
            <Link className="dot-btn" to="/library" aria-label="动作库">
              <svg width="18" height="18" aria-hidden="true">
                <use href="/icons.svg#more"></use>
              </svg>
            </Link>
          </div>
        </div>

        <main className="content has-footer">
          {err ? <p className="ob-note">{err}</p> : null}

          <div className="demo">
            {ex?.gif ? (
              <>
                <img className="demo-gif" src={ex.gif} alt={`${title} 动作演示`} />
                <span className="demo-tag">
                  动作库 #{ex.id} · {ex.name}
                </span>
              </>
            ) : (
              <img src={ex?.image ?? '/assets/ex-dumbbell.png'} alt={title} />
            )}
            <span className="play" aria-hidden="true">
              <svg>
                <use href="/icons.svg#play"></use>
              </svg>
              {ex?.gif ? '动作演示' : '加载中…'}
            </span>
          </div>

          <div className="head">
            <h2>{zhName(title)}</h2>
            <span className="ex-en-name">{title}</span>
            <div className="head-meta">
              {equipLabel(ex?.equip)}
              <i></i>
              {bodyLabel(ex?.body)}
              <i></i>
              {muscleLabel(ex?.target)}
            </div>
          </div>

          <section className="card muscles">
            <div className="mrow">
              <span className="mrow-k">主要训练肌群</span>
              <div className="mrow-v">
                {[muscleLabel(ex?.target), muscleLabel(ex?.group)].filter(Boolean).map((m) => (
                  <span className="chip on" key={m}>
                    {m}
                  </span>
                ))}
              </div>
            </div>
            {ex?.secondary?.length ? (
              <div className="mrow">
                <span className="mrow-k">辅助训练肌群</span>
                <div className="mrow-v">
                  {ex.secondary.slice(0, 5).map((m) => (
                    <span className="chip" key={m}>
                      {muscleLabel(m)}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          <SectionHead title="训练步骤" />
          <section className="card steps">
            {parts.length === 0 ? (
              <div className="step">
                <span className="step-n num">01</span>
                <p>这个动作还没有中文说明，可以查看英文原文。</p>
              </div>
            ) : (
              parts.map((p, i) => (
                <div className="step" key={i}>
                  <span className="step-n num">{String(i + 1).padStart(2, '0')}</span>
                  <p>{p}</p>
                </div>
              ))
            )}
          </section>

          <section className="warn">
            <svg aria-hidden="true">
              <use href="/icons.svg#info"></use>
            </svg>
            <ul>
              <li>动作示意图与说明来自开源数据集，仅供参考，练不对会伤关节，重量从轻开始。</li>
              <li>出现疼痛立刻停下，换动作或降低重量。</li>
              {ex?.en ? <li>English: {ex.en.slice(0, 120)}…</li> : null}
            </ul>
          </section>

          <section className="card last">
            <b>数据来源</b>
            <span>hasaneyldrm/exercises-dataset · © Gym visual</span>
          </section>
        </main>

        <div className="screen-footer">
          <Link className="btn btn-ghost" to="/library">
            换个动作
          </Link>
          <Link className="btn btn-primary" to="/session">
            开始训练
          </Link>
        </div>
      </div>
    )
  }

  // 无 id：设计稿里的「杠铃划船」静态示例
  return (
    <div className="screen p-exercise">
      <Statusbar />

      <div className="topbar">
        <div className="nav">
          <Link className="dot-btn" to="/workout" aria-label="返回" data-back>
            <svg width="19" height="19" aria-hidden="true">
              <use href="/icons.svg#back"></use>
            </svg>
          </Link>
          <span className="nav-title">动作详情</span>
          <Link className="dot-btn" to="/exercise" aria-label="分享">
            <svg width="18" height="18" aria-hidden="true">
              <use href="/icons.svg#share"></use>
            </svg>
          </Link>
        </div>
      </div>

      <main className="content has-footer">
        <div className="demo">
          <img className="demo-gif" src="/media/videos/0027-eZyBC3j.gif" alt="杠铃划船动作演示（动作库 #0027）" />
          <span className="demo-tag">动作库 #0027 · Barbell bent over row</span>
          <Link className="play" to="/library">
            <svg aria-hidden="true">
              <use href="/icons.svg#play"></use>
            </svg>
            动作演示视频
          </Link>
        </div>

        <div className="head">
          <h2>杠铃划船</h2>
          <span className="ex-en-name">Barbell row</span>
          <div className="head-meta">
            杠铃<i></i>中级<i></i>背部<i></i>约 45 秒 / 组
          </div>
        </div>

        <section className="card muscles">
          <div className="mrow">
            <span className="mrow-k">主要训练肌群</span>
            <div className="mrow-v">
              <span className="chip on">背阔肌</span>
              <span className="chip on">斜方肌中下束</span>
              <span className="chip on">菱形肌</span>
            </div>
          </div>
          <div className="mrow">
            <span className="mrow-k">辅助训练肌群</span>
            <div className="mrow-v">
              <span className="chip">肱二头肌</span>
              <span className="chip">三角肌后束</span>
              <span className="chip">竖脊肌</span>
            </div>
          </div>
        </section>

        <SectionHead title="训练步骤" />
        <section className="card steps">
          <div className="step">
            <span className="step-n num">01</span>
            <p>双脚与髋同宽站立，屈髋前倾约 45°，双手正握杠铃，握距略宽于肩。背部保持中立，不要塌腰。</p>
          </div>
          <div className="step">
            <span className="step-n num">02</span>
            <p>呼气，先收紧肩胛骨再启动，把杠铃沿大腿方向拉向下腹，肘部贴近身体。</p>
          </div>
          <div className="step">
            <span className="step-n num">03</span>
            <p>在顶端停 1 秒，感受背部收缩；吸气，用 2 秒缓慢下放，回到手臂自然下垂的位置。</p>
          </div>
        </section>

        <SectionHead title="注意事项" />
        <section className="warn">
          <svg aria-hidden="true">
            <use href="/icons.svg#info"></use>
          </svg>
          <ul>
            <li>全程保持核心收紧，避免用腰部代偿把重量甩起来。</li>
            <li>手腕与前臂保持一条直线，不要过度屈腕。</li>
            <li>如果下背有不适，先降低重量或改用坐姿划船。</li>
          </ul>
        </section>

        <section className="card last">
          <b>最近记录</b>
          <span>20 kg × 10 次 · 9 月 17 日</span>
        </section>
      </main>

      <div className="screen-footer">
        <Link className="btn btn-ghost" to="/plan-editor">
          添加到计划
        </Link>
        <Link className="btn btn-primary" to="/session">
          开始训练
        </Link>
      </div>
    </div>
  )
}
