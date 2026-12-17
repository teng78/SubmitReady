import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  CircleAlert, Download, FileArchive, FileCode2, FilePlus2, FolderUp,
  Info, LoaderCircle, RefreshCw, Sparkles, X,
} from 'lucide-react'
import { capabilities, defaults, exampleFile, languageFor, getFormats, selectionError, sizeLabel, submitFile, type Formats, type SourceLanguage, type Options, type Result } from './client'
import { LanguageMarks } from './Artwork'
import Settings from './Settings'
import { selectedRules } from './rules'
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
      const refactors = selectedRules(options, available).map(rule => rule.id).join(',') || 'off'
      const response = await submitFile(file, { ...options, refactors }, controller.signal)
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

  function selectExample(item: SourceLanguage) {
    select([exampleFile(item)], true)
  }

  const single = file && !file.name.toLowerCase().endsWith('.zip')
  const language = single && formats ? languageFor(file.name, formats) : undefined
  const available = single ? language?.refactors ?? [] : formats?.languages.flatMap(item => item.refactors ?? []) ?? []
  const extraSample = language && !formats?.languages.slice(0, 3).includes(language) ? language.name : undefined
  const notice = result
    ? (result.changed ? '请在使用前检查改动并运行项目测试' : '下载内容与原文件一致')
    : language ? language.name + ' · ' + capabilities(language)
    : single ? '该格式仅保留原件'
    : file ? '按包内每份源码的格式分别处理'
    : formats ? '支持 ' + formats.rewritable.length + ' 种源码扩展名' : '单个源文件或 ZIP 压缩包'

  return <SiteChrome formats={formats} onSample={!busy && (!file || sample) ? selectExample : undefined}>{showFormats =>
    <form className="cs-panel" onSubmit={submit}>
      <section className="cs-upload" aria-label="文件上传">
        <div className="cs-heading">
          <h2><FolderUp />上传文件</h2>
          <button type="button" className="cs-text cs-sample" disabled={busy || !formats}
            onClick={() => file ? input.current?.click() : formats && selectExample(formats.languages[0])}>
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
              {formats?.languages.slice(0, 3).map(item => <button key={item.name} type="button"
                aria-pressed={language === item} onClick={() => selectExample(item)}>{item.name}</button>)}
              <button type="button" onClick={showFormats} aria-label="切换更多语言示例"
                aria-pressed={!!extraSample}>
                {extraSample ? extraSample + ' ▾' : '···'}
              </button>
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
        <Settings available={available} language={language?.name} value={options} onChange={updateOptions} disabled={busy || (!!single && !language)}
          naming={language?.naming ?? !single} formatting={language?.formatting ?? !single} />
        {result && file ? <a className="cs-primary" href={result.url} download={file.name}><Download />下载文件</a>
          : <button className="cs-primary" type="submit" disabled={busy || !formats}>
            {busy ? <><LoaderCircle className="cs-loading" />处理中</> : <><Sparkles />开始处理</>}
          </button>}
        <p className="cs-notice"><Info />{notice}</p>
      </section>
    </form>
  }</SiteChrome>
}
