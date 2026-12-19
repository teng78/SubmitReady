import { useEffect, useRef, useState } from 'react'
import { CircleCheck, FileCheck2, Info, X } from 'lucide-react'
import type { Result } from './client'

type Props = { result: Result; excluded: number[]; setExcluded: (ids: number[]) => void; onApply: (excluded: number[]) => void }

function Details({ result, onApply, close, excluded, setExcluded }: Props & { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [filter, setFilter] = useState('all')
  useEffect(() => { ref.current?.showModal() }, [])
  const edits = result.rows.filter(r => r.after !== r.before)
  const notes = result.rows.filter(r => r.notes.length)
  const shown = filter === 'notes' ? notes : filter === 'edits' ? edits : result.rows
  return <dialog ref={ref} className="cs-dialog lab-dialog" aria-labelledby="lab-title" onClose={close}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div>
      <div className="cs-heading">
        <h2 id="lab-title"><FileCheck2 />报告改动对照</h2>
        <button type="button" className="cs-icon" onClick={close} aria-label="关闭"><X /></button>
      </div>
      <div className="lab-filters">
        {[['all', '全部', result.rows.length], ['edits', '可改写', edits.length], ['notes', '待复核', notes.length]].map(([key, label, count]) =>
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(String(key))}>{label} {count}</button>)}
      </div>
      <div className="lab-list">
        {!shown.length && <p>此分类下没有内容。</p>}
        {shown.map(row => {
          const edit = row.before !== row.after
          const skip = excluded.includes(row.id)
          return <article key={row.id} className={skip ? 'lab-skipped' : ''}>
            <div><b>{row.where}</b>
              <span>{row.reasons.join(' · ') || (row.people ? '第一人称' : '待复核')}</span>
              {edit && <label><input type="checkbox" checked={!skip} onChange={() =>
                setExcluded(skip ? excluded.filter(n => n !== row.id) : [...excluded, row.id])} />
                {skip ? '保留原文' : '采用改写'}</label>}
            </div>
            <p><span>原文</span><span>{row.before}</span></p>
            {edit && <p className="lab-after"><span>改写</span><span>{row.after}</span></p>}
            {row.notes.map(note => <small key={note} className={note.includes('方向') ? 'lab-check' : undefined}><Info />{note}</small>)}
          </article>
        })}
      </div>
      {edits.length > 0 && <div className="cs-rule-actions">
        <button type="button" className="cs-text" onClick={() => setExcluded([])}>全部采用</button>
        <button type="button" className="cs-text" onClick={() => setExcluded(edits.map(row => row.id))}>全部保留</button>
        <button type="button" className="cs-primary" onClick={() => {
          close()
          if (result.excluded.length !== excluded.length || excluded.some(id => !result.excluded.includes(id))) onApply(excluded)
        }}>应用选择</button>
      </div>}
    </div>
  </dialog>
}

export default function LabOutcome(props: Props) {
  const { result } = props
  const [show, setShow] = useState(false)
  const count = result.rows.filter(row => row.notes.length).length
  const people = result.rows.reduce((n, row) => n + row.people, 0)
  return <>
    <div className="cs-complete">
      {result.changed ? <><CircleCheck />已改写 {result.changed} 处</> : <><Info />已保留原文</>}
      {!!count && ' · ' + count + ' 处待复核'}
      {!!result.rows.length && <button type="button" className="cs-text" onClick={() => setShow(true)}>
        {result.rows.some(r => r.before !== r.after) ? '查看改动' : '查看提示'}
      </button>}
    </div>
    {!!people && <small>原文中发现 {people} 处第一人称</small>}
    {!result.rows.length && <small>可读正文中没有命中当前规则</small>}
    {result.warnings.map(warning => <small key={warning}>{warning}</small>)}
    {show && <Details {...props} close={() => setShow(false)} />}
  </>
}
