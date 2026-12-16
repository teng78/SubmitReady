import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  CircleAlert, Download, FileArchive, FileCode2, FilePlus2, FolderUp,
  Info, LoaderCircle, RefreshCw, Sparkles, X,
} from 'lucide-react'
import { defaults, exampleFile, samples, getFormats, selectionError, sizeLabel, submitFile, type Formats, type Options, type Result } from './client'
import { LanguageMarks } from './Artwork'
import Settings from './Settings'
import SiteChrome from './SiteChrome'
import Outcome from './Outcome'
import './workspace.css'

export default function Workspace() {
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  const [formats, setFormats] = useState<Formats>()
  const [offline, setOffline] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [sample, setSample] = useState(false)
  const [file, setFile] = useState<File>()
  const [options, setOptions] = useState(defaults)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    getFormats(controller.signal).then(setFormats).catch(() => {
      if (!controller.signal.aborted) setOffline(true)
    })
    return () => controller.abort()
  }, [attempt])

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url) }, [result])

  function select(files: File[], isSample = false) {
    if (!formats || busy) return
    setSample(isSample)
    const message = selectionError(files, formats)
    setError(message || '')
    setResult(undefined)
    setFile(message ? undefined : files[0])
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    select(Array.from(event.dataTransfer.files))
  }

  function updateOptions(next: Options) {
    if (Object.keys(next).some(key => next[key as keyof Options] !== options[key as keyof Options])) {
      setResult(undefined)
      setOptions(next)
    }
  }

  function cancel() {
    request.current?.abort()
    request.current = null
    setBusy(false)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (request.current || result) return
    if (!file) {
      input.current?.click()
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      const response = await submitFile(file, options, controller.signal)
      if (!controller.signal.aborted) setResult({ ...response, url: URL.createObjectURL(response.blob) })
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error && !(failure instanceof TypeError) ? failure.message : '连接失败，请检查网络后重试。')
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        setBusy(false)
      }
    }
  }

  return <SiteChrome formats={formats}>{showFormats =>
    <form className="cs-panel" onSubmit={submit}>
      <section className="cs-upload" aria-label="文件上传">
        <div className="cs-heading">
          <h2><FolderUp />上传文件</h2>
          <button type="button" className="cs-text cs-sample" disabled={busy || !formats}
            onClick={() => file ? input.current?.click() : select([exampleFile(samples['C++'])], true)}>
            {file ? <><RefreshCw />更换文件</> : <><FilePlus2 />使用示例</>}
          </button>
        </div>
        {formats && <input ref={input} type="file" hidden accept={formats.extensions.join(',')} disabled={busy}
          aria-label="选择代码文件或 ZIP 压缩包" onChange={event => {
            if (event.target.files?.length) select(Array.from(event.target.files))
            event.target.value = ''
          }} />}
        <div className="cs-drop" data-dragging={dragging}
          onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true) }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
          onDrop={drop}>
          {offline ? <div className="cs-state" role="alert"><CircleAlert />暂时无法连接服务
            <button className="cs-text" type="button" onClick={() => { setOffline(false); setAttempt(attempt + 1) }}>重试</button>
          </div> : !file ? <button className="cs-pick" type="button" disabled={!formats} onClick={() => input.current?.click()}>
            <img src="/upload.svg" alt="" draggable={false} width="200" height="143" />
            <strong>{dragging ? '松开即可选择文件' : <>拖拽文件到这里，或<span>点击上传</span></>}</strong>
            <small>{formats ? '支持单个代码文件或 ZIP，最大 ' + sizeLabel(formats.max_bytes) : '正在获取支持的格式…'}</small>
          </button> : <div className="cs-state" aria-live="polite">
            {!busy && <button type="button" aria-label="移除文件" className="cs-icon cs-remove"
              onClick={() => { setFile(undefined); setResult(undefined); setError('') }}><X /></button>}
            <div className="cs-fileicon">{file.name.toLowerCase().endsWith('.zip') ? <FileArchive /> : <FileCode2 />}</div>
            <strong>{file.name}</strong>
            <small>{sizeLabel(file.size)}{result?.changed ? ' → ' + sizeLabel(result.blob.size) : ''}</small>
            {sample && !busy && !result && <div className="cs-samples" aria-label="示例语言">
              {Object.entries(samples).map(([label, item]) => <button key={label} type="button"
                aria-pressed={file.name === item.name} onClick={() => select([exampleFile(item)], true)}>{label}</button>)}
            </div>}
            {busy && <button type="button" className="cs-text" onClick={cancel}>取消</button>}
            {result && <Outcome file={file} result={result} />}
          </div>}
        </div>
        {error && <div className="cs-error" role="alert"><CircleAlert />{error}</div>}
        <div className="cs-formats">
          <LanguageMarks />
          <button type="button" className="cs-text" onClick={showFormats}>更多格式</button>
        </div>
      </section>

      <section className="cs-options" aria-label="处理设置">
        <Settings value={options} onChange={updateOptions} disabled={busy} />
        {result && file ? <a className="cs-primary" href={result.url} download={file.name}><Download />下载文件</a>
          : <button className="cs-primary" type="submit" disabled={busy || !formats}>
            {busy ? <><LoaderCircle className="cs-loading" />处理中</> : <><Sparkles />开始处理</>}
          </button>}
        <p className="cs-notice"><Info />{result ? (result.changed ? '请在使用前检查改动并运行项目测试' : '下载内容与原文件一致') : '支持 C++、Python 和 Verilog 改写'}</p>
      </section>
    </form>
  }</SiteChrome>
}
