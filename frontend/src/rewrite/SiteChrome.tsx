import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronRight, CircleHelp, Github, Menu, Moon, ShieldCheck, Sun, X } from 'lucide-react'
import { sizeLabel, type Formats } from './client'
import { Waves } from './Artwork'

const titles = { guide: '使用指南', privacy: '隐私说明', formats: '支持的格式', faq: '常见问题' }
type Topic = keyof typeof titles

function Details({ topic, formats, close }: { topic: Topic; formats?: Formats; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} aria-labelledby="cs-info-title" className="cs-dialog" onClose={close}
    onClick={(event) => { if (event.target === event.currentTarget) close() }}>
    <div>
      <div className="cs-heading">
        <h2 id="cs-info-title">{titles[topic]}</h2>
        <button className="cs-icon" aria-label="关闭" onClick={close}><X /></button>
      </div>
      {topic === 'guide' && <>
        <h3>选择一个文件</h3>
        <p>点上传区选择源代码或 ZIP，也可以直接拖入文件。没有文件时，点击「使用示例」载入一份 C++ 代码。</p>
        <h3>设置改写偏好</h3>
        <p>选择改写强度，以及是否调整变量名、注释和结构。预览版会校验这些参数，暂不改写代码。</p>
        <h3>下载原格式文件</h3>
        <p>点击「开始处理」上传校验。完成后可查看识别到的代码文件数，点击「下载文件」保存。更换文件前请先下载。</p>
      </>}
      {topic === 'formats' && (formats ? <>
        <p>支持以下扩展名，单个文件最大 {sizeLabel(formats.max_bytes)}。多个文件请先打包为 ZIP。</p>
        <div className="cs-exts">{formats.extensions.map(ext => <code key={ext}>{ext}</code>)}</div>
        <p>ZIP 请使用标准压缩方式，至少包含一个代码文件。目录和附件会一同保留，内含的压缩包不会递归展开。</p>
      </> : <p>格式列表暂时不可用，请返回上传区重试。</p>)}
      {topic === 'privacy' && <>
        <h3>点击「开始处理」才会上传</h3>
        <p>代码改写页将文件发送到本站校验，服务端不执行源码、不调用第三方模型，也不会将文件写入检查历史。临时上传文件随请求结束清理。</p>
        <p>更换文件或关闭页面后，浏览器将释放当前下载链接。请勿上传含密钥或个人隐私的文件。</p>
        <h3>提交检查台独立运行</h3>
        <p>旧版检查台会保存检查报告及项目文件。你可以在检查台的历史记录中删除它们。</p>
      </>}
      {topic === 'faq' && <>
        <h3>为什么下载的代码没有变化？</h3>
        <p>当前版本开放上传、参数校验和下载流程。改写算法尚未接入，文件内容保持原样，不计算或承诺任何 AI 检测分数。</p>
        <h3>怎么批量处理多个文件？</h3>
        <p>将整个项目打包为一个 ZIP 后上传。不要加密，也不要包含符号链接或重复路径。</p>
        <h3>文件名或编码会改变吗？</h3>
        <p>本站按原文件名和原始字节返回。若下载目录存在同名文件，浏览器可能自动在文件名后追加序号。</p>
      </>}
    </div>
  </dialog>
}

type Props = { formats?: Formats; children: (showFormats: () => void) => ReactNode }

export default function SiteChrome({ formats, children }: Props) {
  const [topic, setTopic] = useState<Topic>()
  const [menu, setMenu] = useState(false)
  const [dark, setDark] = useState(() => {
    try { return window.localStorage.getItem('codeshift-theme') === 'dark' }
    catch { return false }
  })
  return <div className="cs" data-theme={dark ? 'dark' : 'light'} onKeyDown={(event) => { if (event.key === 'Escape') setMenu(false) }}>
    <a className="skip-link" href="#workspace">跳到上传区</a>
    <Waves />
    <header className="cs-header">
      <div className="cs-bar">
        <Link to="/" className="cs-brand" onClick={() => setMenu(false)}><img src="/mark.svg" alt="" />CodeShift</Link>
        <nav className="cs-nav" aria-label="主导航" id="cs-nav" data-open={menu}>
          <Link to="/" aria-current="page" onClick={() => setMenu(false)}>代码改写</Link>
          <button onClick={() => { setTopic('guide'); setMenu(false) }}>使用指南</button>
          <Link to="/check">提交检查<ArrowUpRight /></Link>
        </nav>
        <div className="cs-actions">
          <a className="cs-icon" href="https://github.com/teng78/SubmitReady" aria-label="GitHub 仓库" title="GitHub 仓库" target="_blank" rel="noreferrer">
            <Github />
          </a>
          <button className="cs-icon" aria-label={dark ? '切换浅色模式' : '切换深色模式'}
            onClick={() => {
              try { window.localStorage.setItem('codeshift-theme', dark ? 'light' : 'dark') }
              catch { /* Storage can be disabled in private browsing. */ }
              setDark(!dark)
            }}>
            {dark ? <Sun /> : <Moon />}
          </button>
          <button className="cs-icon cs-menu" aria-expanded={menu} aria-label="导航菜单" aria-controls="cs-nav"
            onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
        </div>
      </div>
    </header>

    <main id="workspace" onClick={() => setMenu(false)}>
      <div className="cs-title">
        <h1>代码降 <em>AI<svg viewBox="0 0 92 13" aria-hidden="true">
          <path fill="currentColor" d="M2 10Q36-3 87 3Q93 4 89 6Q42 4 4 13Q-1 14 2 10Z" />
        </svg></em> 率</h1>
        <p>上传代码文件或 ZIP 压缩包，保留原始文件格式与目录结构</p>
      </div>
      {children(() => setTopic('formats'))}
      <div className="cs-safety">
        <button onClick={() => setTopic('privacy')}><ShieldCheck />文件仅用于本次处理，服务端不留存<ChevronRight /></button>
      </div>
    </main>
    <footer className="cs-footer">
      <span>© 2026 CodeShift</span>
      <div><button onClick={() => setTopic('privacy')}>隐私说明</button>
      <button onClick={() => setTopic('faq')}><CircleHelp />常见问题</button></div>
    </footer>
    {topic && <Details topic={topic} formats={formats} close={() => setTopic(undefined)} />}
  </div>
}
