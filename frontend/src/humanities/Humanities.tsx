import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, FileText, FileUp, LockKeyhole, PenLine, ScrollText, X } from 'lucide-react'
import SiteChrome from '../rewrite/SiteChrome'
import { defaults, type Options } from '../lab/style'
import { runWriting, validateWriting, type Result } from './client'
import type { Course } from './prose'
import { courses } from './courses'
import { useDraftGuard } from './useDraftGuard'
import Proof from './Proof'
import './humanities.css'

const toggles = { filler: '精简套话', concise: '调整句式', person: '检查人称', evidence: '写作建议' } as const
const keys = Object.keys(courses) as Course[]
const formats = '.txt,.docx,.tex,.latex,.xelatex,.pdf'
type Draft = { file: File; proposals: Result['rows']; result: Result }

export default function Humanities() {
  const input = useRef<HTMLInputElement>(null)
  const controller = useRef<AbortController | null>(null)
  const [course, setCourse] = useState<Course>('reading')
  const [options, setOptions] = useState<Options>({ ...defaults, person: 'check' })
  const [terms, setTerms] = useState('')
  const [paste, setPaste] = useState(false)
  const [text, setText] = useState('')
  const [file, setFile] = useState<File>()
  const [drag, setDrag] = useState(false)
  const [draft, setDraft] = useState<Draft>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const current = courses[course]
  const personalText = Boolean(text.trim()) && !keys.some(key => courses[key].example === text)
  useDraftGuard(!draft && personalText)
  const url = draft?.result.url
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => () => controller.current?.abort(), [])

  function choose(files: FileList | null) {
    setDrag(false)
    if (!files?.length || busy) return
    const next = files[0]
    const warning = files.length > 1 ? '一次请选择一份报告。' : validateWriting(next)
    setError(warning || '')
    setFile(warning ? undefined : next)
    setPaste(false)
  }

  function sample() {
    if (personalText && !window.confirm('将当前输入的正文替换为课程示例？')) return
    setPaste(true)
    setText(current.example)
    setError('')
  }

  async function process(excluded: number[] = [], edits: Record<number, string> = {}, adopted: number[] = []) {
    if (busy) return
    const source = draft?.file ?? (paste ? new File([text], current.label + '.txt', { type: 'text/plain' }) : file)
    if (!source || (paste && !text.trim())) {
      if (paste) setError('请先粘贴正文，或选择一篇示例。')
      else input.current?.click()
      return
    }
    const protectedTerms = [...new Set(terms.split(/[,，、]/u).map(t => t.trim()).filter(Boolean))]
    if (protectedTerms.length > 30) { setError('请将保护词控制在 30 个以内。'); return }
    const task = new AbortController()
    controller.current = task
    setError('')
    setBusy(true)
    try {
      const data = await runWriting({ file: source, options: { ...options, course, protectedTerms, edits, adopted }, excluded }, task.signal)
      if (task.signal.aborted) return
      const result = { ...data, url: URL.createObjectURL(data.blob) }
      setDraft({ file: source, proposals: draft?.proposals ?? result.rows, result })
      if (!draft) document.querySelector('.cs-header')?.scrollIntoView?.({ block: 'start' })
      return result.rows.filter(r => r.withdrawn).map(r => r.id)
    } catch (err) {
      if (!task.signal.aborted) setError(err instanceof Error ? err.message : '无法处理这份文件，请检查后重试。')
    } finally {
      if (controller.current === task) { setBusy(false); controller.current = null }
    }
  }
  const cancel = () => { controller.current?.abort(); controller.current = null; setBusy(false) }

  return <SiteChrome humanities reviewing={!!draft}>{() => draft
    ? <Proof {...draft} personalText={personalText} busy={busy} error={error} onApply={process} onCancel={cancel}
        onBack={() => { setDraft(undefined); setError('') }} />
    : <section className="arts-desk" aria-label="文科报告工作区">
      <fieldset className="arts-source" disabled={busy}>
        <div className="arts-tabs">
          <button aria-pressed={!paste} onClick={() => { setPaste(false); setError('') }}><FileUp />上传文件</button>
          <button aria-pressed={paste} onClick={() => { setPaste(true); setError('') }}><PenLine />粘贴正文</button>
          <button className="arts-example" onClick={sample}><ScrollText />试用示例</button>
        </div>
        <input hidden type="file" accept={formats} ref={input} aria-label="选择报告文件"
          onChange={e => { choose(e.target.files); e.target.value = '' }} />
        {paste ? <textarea className="arts-notes" value={text} aria-label="报告正文" spellCheck={false}
          placeholder={'在这里粘贴或输入' + current.label + '正文…'} onChange={e => { setText(e.target.value); setError('') }} />
          : <button className="arts-drop" data-drag={drag} onClick={() => input.current?.click()}
            onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); choose(e.dataTransfer.files) }}>
            {file ? <>
              <FileText className="arts-file" />
              <strong>{file.name}</strong>
              <span>{(file.size / 1024).toFixed(1)} KB · 点击更换文件</span>
            </> : <>
              <img src="/reading.svg" alt="" />
              <strong><b>点击选择</b> 或拖入一份报告</strong>
              <span>Word 文档、文字版 PDF、TeX 或 TXT</span>
            </>}
          </button>}
        <div className="arts-meta">
          {paste ? <><span>{text.length} 字符 · 可复制全文或导出 TXT</span>
            <button disabled={!text} onClick={() => { setText(''); setError('') }}>清空</button></>
            : file ? <><span>将按原格式导出</span><button onClick={() => { setFile(undefined); setError('') }}><X />移除</button></>
            : <span>DOCX / PDF 最大 20 MB · TeX / TXT 最大 2 MB</span>}
        </div>
      </fieldset>
      <div className="arts-tools">
        <fieldset disabled={busy}>
          <legend>课程类型</legend>
          <div className="arts-courses">{keys.map(key => {
            const { label, icon: Icon } = courses[key]
            return <label key={key}>
              <input type="radio" name="course" aria-label={label} checked={course === key} onChange={() => {
                if (text === current.example) setText(courses[key].example)
                setCourse(key)
              }} />
              <Icon />{label}{course === key && <Check />}
            </label>
          })}</div>
          <p>{current.tip}</p>
          <h2>改写选项</h2>
          <div className="arts-flags">{(Object.keys(toggles) as (keyof typeof toggles)[]).map(key =>
            <label key={key}><input type="checkbox" checked={key === 'person' ? options.person === 'check' : options[key]}
              onChange={e => setOptions({ ...options, [key]: key === 'person' ? (e.target.checked ? 'check' : 'keep') : e.target.checked })} />
              {toggles[key]}</label>)}</div>
          <label className="arts-terms"><LockKeyhole /><input aria-label="保护词" value={terms} maxLength={500}
            onChange={e => setTerms(e.target.value)} placeholder="保护词（选填，用逗号分隔）" /></label>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {busy ? <button className="arts-cta" onClick={cancel}>正在处理，点击取消</button>
          : <button className="arts-cta" onClick={() => process()}>开始改写 <ArrowRight /></button>}
      </div>
    </section>}
  </SiteChrome>
}
