import { useEffect, useRef, useState } from 'react'
import {
  CircleAlert, Download, FilePlus2, FileText, Info, LoaderCircle, RefreshCw, ScanLine, X,
} from 'lucide-react'
import SiteChrome from '../rewrite/SiteChrome'
import { sizeLabel } from '../rewrite/client'
import { defaults, polish, type Options } from './style'
import { exampleReport, extensions, isPdf, runReport, validate, type Result } from './client'
import LabSettings from './LabSettings'
import LabOutcome from './LabOutcome'
import './lab.css'

function Example({ options }: { options: Options }) {
  const example = polish('综上所述，我们对输出电压进行了测量，读数为 4.98 V。', options)
  return <div className="lab-example">
    <div><span>原句</span>{example.before}</div>
    <div><span>改写</span>{example.after}</div>
  </div>
}

export default function LabWorkspace() {
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const [file, setFile] = useState<File>()
  const [options, setOptions] = useState(defaults)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [result, setResult] = useState<Result>()
  const [excluded, setExcluded] = useState<number[]>([])
  const pending = result && (excluded.length !== result.excluded.length || excluded.some(n => !result.excluded.includes(n)))
  const [error, setError] = useState('')

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url) }, [result])

  function select(files: File[]) {
    if (busy) return
    const message = files.length === 1 ? validate(files[0]) : '每次可选择一份实验报告。'
    setError(message || '')
    if (message) return
    setFile(files[0])
    setResult(undefined)
  }

  function cancel() {
    request.current?.abort()
    request.current = null
    setBusy(false)
  }

  async function processReport(excluded: number[] = []) {
    if (request.current) return
    if (!file) {
      input.current?.click()
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      const response = await runReport({ file, options, excluded }, controller.signal)
      if (!controller.signal.aborted) {
        setExcluded(response.excluded)
        setResult({ ...response, url: URL.createObjectURL(response.blob) })
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : '处理失败，请重新选择文件。')
    } finally {
      if (request.current === controller) {
        request.current = null
        setBusy(false)
      }
    }
  }

  return <SiteChrome lab>{() =>
    <div className="lab-panel">
      <section className="cs-upload" aria-label="报告文件">
        <div className="cs-heading">
          <h2><FileText />实验报告</h2>
          <button type="button" className="cs-text cs-sample" disabled={busy}
            onClick={() => file ? input.current?.click() : select([exampleReport()])}>
            {file ? <><RefreshCw />更换文件</> : <><FilePlus2 />使用示例</>}
          </button>
        </div>
        <input ref={input} type="file" hidden accept={extensions.join(',')} disabled={busy}
          aria-label="选择 TeX 源码或 PDF 报告" onChange={event => {
            if (event.target.files?.length) select(Array.from(event.target.files))
            event.target.value = ''
          }} />
        <div className="cs-drop" data-dragging={dragging}
          onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true) }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
          onDrop={event => {
            event.preventDefault()
            setDragging(false)
            select(Array.from(event.dataTransfer.files))
          }}>
          {!file ? <button className="cs-pick" type="button" onClick={() => input.current?.click()}>
            <img src="/lab.svg" alt="" draggable={false} width="200" height="143" />
            <strong>{dragging ? '松开即可选择文件' : <>拖入实验报告，或<span>点击选择</span></>}</strong>
            <small>XeLaTeX 源码 (.tex) ≤ 2 MB · 文字版 PDF ≤ 20 MB</small>
          </button> : <div className="cs-state" aria-live="polite">
            {!busy && <button type="button" aria-label="移除文件" className="cs-icon cs-remove"
              onClick={() => { setFile(undefined); setResult(undefined); setError('') }}><X /></button>}
            <div className="cs-fileicon"><FileText /></div>
            <strong>{file.name}</strong>
            <small>{sizeLabel(file.size)}{result?.changed ? ' → ' + sizeLabel(result.blob.size) : ''}</small>
            {busy ? <button type="button" className="cs-text" onClick={cancel}>取消</button>
              : result && <LabOutcome result={result} onApply={processReport} excluded={excluded} setExcluded={setExcluded} />}
          </div>}
        </div>
        {error && <div className="cs-error" role="alert"><CircleAlert />{error}</div>}
        {!file ? <Example options={options} /> :
          <p className="lab-hint"><Info />{isPdf(file.name)
            ? '按原页修改可编辑文字。请复核断行、公式和图表。'
            : '保留 TeX 命令和数学环境。下载后请在原工程中编译。'}</p>}
      </section>
      <section className="cs-options" aria-label="报告设置">
        <LabSettings value={options} disabled={busy} onChange={next => {
          if (Object.keys(next).some(key => next[key as keyof Options] !== options[key as keyof Options])) {
            setResult(undefined)
            setOptions(next)
          }
        }} />
        {pending && !busy ? <button className="cs-primary" onClick={() => processReport(excluded)}>应用选择</button>
          : result && file && !busy ? <a className="cs-primary" href={result.url}
          download={result.changed ? file.name.replace(/(\.[^.]+)$/, '-改写$1') : file.name}>
          <Download />{result.changed ? '下载报告' : '下载原件'}</a>
          : <button className="cs-primary" disabled={busy} onClick={() => processReport()}>
            {busy ? <><LoaderCircle className="cs-loading" />正在处理报告</> : <><ScanLine />开始处理</>}
          </button>}
        <p className="cs-notice"><Info />{pending ? '已保留你的选择，应用后即可下载' : result ? '更改设置后需重新处理' : '按原格式导出，可逐项选择改动'}</p>
      </section>
    </div>
  }</SiteChrome>
}
