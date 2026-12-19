import { Fragment, useState } from 'react'
import { ArrowLeft, Check, Copy, Download, Lightbulb, PenLine, RotateCcw } from 'lucide-react'
import type { Result } from './client'
import { highlights } from './changes'
import { useDraftGuard } from './useDraftGuard'

type Props = {
  file: File
  result: Result
  proposals: Result['rows']
  busy: boolean
  personalText: boolean
  error: string
  onBack: () => void
  onCancel: () => void
  onApply: (excluded: number[], edits: Record<number, string>) => Promise<void>
}

export default function Proof({ file, result, proposals, busy, personalText, error, onBack, onCancel, onApply }: Props) {
  const [excluded, setExcluded] = useState(new Set<number>())
  const [edits, setEdits] = useState<Record<number, string>>({})
  const [editing, setEditing] = useState<number>()
  const [notesOnly, setNotesOnly] = useState(false)
  const [limit, setLimit] = useState(25)
  const [copy, setCopy] = useState('')
  const canEdit = /\.(txt|docx)$/i.test(file.name)
  const download = result.changed ? file.name.replace(/(\.[^.]+)$/, '-改写$1') : file.name
  const notes = proposals.filter(r => r.notes.length)
  const visible = notesOnly ? notes : proposals
  const changes = proposals.filter(r => (edits[r.id] ?? r.after) !== r.before)
  const pending = changes.filter(r => !excluded.has(r.id))
  const appliedExclusions = new Set(result.excluded)
  const dirty = proposals.some(r => (excluded.has(r.id) ? r.before : edits[r.id] ?? r.after) !==
    (appliedExclusions.has(r.id) ? r.before : result.rows[r.id].after))
  const invalid = pending.some(r => !(edits[r.id] ?? r.after).trim())
  useDraftGuard(personalText || dirty || Object.keys(edits).length > 0)

  function toggle(id: number, skip: boolean) {
    const next = new Set(excluded)
    if (skip) next.add(id)
    else next.delete(id)
    setExcluded(next)
    setCopy('')
  }
  async function copyText() {
    try {
      await navigator.clipboard.writeText(await result.blob.text())
      setCopy('已复制')
    } catch { setCopy('复制失败，请下载文件') }
  }
  function back() {
    if ((dirty || Object.keys(edits).length) && !window.confirm('返回后将保留原稿，清除这次校对的选择和手动修改。继续吗？')) return
    onBack()
  }
  return <section className="arts-proof" aria-label="逐段校对">
    <div className="arts-status">
      <button className="cs-text" disabled={busy} onClick={back}><ArrowLeft />返回原稿</button>
      <div>
        <h2>{file.name}</h2>
        <p role="status">{dirty ? '待应用 ' + pending.length + ' 处' : result.changed ? '已改写 ' + result.changed + ' 处' : '已保留原稿'} · {notes.length} 处建议核对</p>
      </div>
      {busy ? <button className="arts-cta" onClick={onCancel}>取消处理</button>
        : dirty ? <button className="arts-cta" disabled={invalid} onClick={async () => {
          setCopy('')
          await onApply([...excluded], edits)
          setEditing(undefined)
        }}><Check />应用选择</button>
        : <>
          {/\.txt$/i.test(file.name) && <button className="cs-text" onClick={copyText}><Copy />{copy || '复制全文'}</button>}
          <a className="arts-cta" href={result.url} download={download}><Download />{result.changed ? '下载报告' : '下载原稿'}</a>
        </>}
    </div>
    {error && <p role="alert">{error}</p>}
    {invalid && <p role="alert">修改后请保留至少一个有效字符，或取消采纳对应段落。</p>}
    {result.warnings.map(w => <p key={w} className="arts-warning">{w}</p>)}
    {!proposals.length ? <p className="arts-empty">未找到可改写或需要核对的内容。可返回原稿调整选项，也可直接下载原文件。</p>
      : <fieldset disabled={busy}>
        <div className="arts-bulk">
          <button aria-pressed={!notesOnly} onClick={() => setNotesOnly(false)}>全部 {proposals.length}</button>
          {!!notes.length && <button aria-pressed={notesOnly} onClick={() => setNotesOnly(true)}>写作建议 {notes.length}</button>}
          {!!changes.length && <button className="cs-text" onClick={() => {
            setExcluded(pending.length === changes.length ? new Set(changes.map(row => row.id)) : new Set())
            setCopy('')
          }}>{pending.length === changes.length ? '全部保留原文' : '全部采纳'}</button>}
        </div>
        {visible.slice(0, limit).map(row => {
          const { id, where, before, after, reasons } = row
          const proposal = edits[id] ?? after
          const changed = before !== proposal
          const selected = !excluded.has(id)
          const chunks = changed && editing !== id ? highlights(before, proposal) : []
          const compare = (side: 'before' | 'after') => chunks.map((c, i) =>
            <Fragment key={i}>{c.start}{c[side] && <mark>{c[side]}</mark>}{c.end}</Fragment>)
          return <article key={id} className="arts-row">
            <div className="arts-loc">
              <b>{where}</b>
              {reasons.map(reason => <span key={reason}>{reason}</span>)}
              {edits[id] !== undefined && <span>手动修改</span>}
              {changed && <label><input aria-label={'采纳' + where} type="checkbox" checked={selected}
                onChange={() => toggle(id, selected)} />{selected ? '采纳' : '保留原文'}</label>}
            </div>
            <div className="arts-compare" data-single={!changed && editing !== id}>
              <div>
                <small>原文</small>
                <p>{chunks.length ? compare('before') : before}</p>
              </div>
              {(changed || editing === id) && <div data-muted={!selected}>
                <small>修改稿</small>
                {editing === id ? <textarea autoFocus aria-label={'修改' + where} value={proposal} rows={Math.min(10, 2 + Math.ceil(proposal.length / 24))}
                  onChange={e => {
                    toggle(id, false)
                    setEdits({ ...edits, [id]: e.target.value.replace(/[\r\n]+/gu, ' ') })
                  }} /> : <p>{compare('after')}</p>}
              </div>}
            </div>
            {row.notes.map(note => <p key={note} className="arts-advice"><Lightbulb /><span>{note}</span></p>)}
            {canEdit && <div className="arts-edit">
              {edits[id] !== undefined && <button className="cs-text" onClick={() => {
                const next = { ...edits }
                delete next[id]
                setEdits(next)
                setEditing(undefined)
                setCopy('')
              }}><RotateCcw />还原建议</button>}
              <button className="cs-text" aria-label={(editing === id ? '完成' : '编辑') + where}
                onClick={() => setEditing(editing === id ? undefined : id)}>
                {editing === id ? <><Check />完成编辑</> : <><PenLine />{changed ? '编辑修改稿' : '补写细节'}</>}
              </button>
            </div>}
          </article>
        })}
        {visible.length > limit && <button className="cs-text" onClick={() => setLimit(limit + 25)}>显示更多（剩余 {visible.length - limit} 处）</button>}
      </fieldset>}
  </section>
}
