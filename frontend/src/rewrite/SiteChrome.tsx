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
        <p>点上传区选择源代码或 ZIP，也可以直接拖入文件。没有文件时，点击「使用示例」切换 C++、Python 或 Verilog 示例。</p>
        <h3>设置改写偏好</h3>
        <p>轻度只整理基础间距并按需处理注释。标准可缩短常见局部变量名，深度还尝试简写多词变量和对齐 C++、Verilog 代码块。Python 保留原有缩进。</p>
        <h3>精简注释</h3>
        <p>当注释只是在复述附近的简单运算、返回或输出时，会自动删除。例如 a + b 上方的「计算两数之和」。解释进位、边界条件等原因的内容会保留。</p>
        <h3>下载原格式文件</h3>
        <p>点击「开始处理」上传。单文件可查看逐行改动，ZIP 显示改写和跳过的文件数。请下载后自行编译或测试。</p>
      </>}
      {topic === 'formats' && (formats ? <>
        <p>改写以下类型的源码，每份上限 {sizeLabel(formats.max_source_bytes)}。其他文件按原样返回。</p>
        <div className="cs-exts">{formats.rewritable.map(ext => <code key={ext}>{ext}</code>)}</div>
        <p>仅保留原件的代码类型</p>
        <div className="cs-exts">{formats.extensions.filter(ext => ext !== '.zip' && !formats.rewritable.includes(ext)).map(ext => <code key={ext}>{ext}</code>)}</div>
        <p>单次上传上限 {sizeLabel(formats.max_bytes)}。批量请用标准 ZIP，每包最多尝试改写 200 份源码，共 4 MB。超出部分、目录和附件会保留，不递归解压。</p>
      </> : <p>格式列表暂时不可用，请返回上传区重试。</p>)}
      {topic === 'privacy' && <>
        <h3>点击「开始处理」才会上传</h3>
        <p>代码改写页将文件发送到本站处理，服务端不执行源码、不调用第三方模型，也不会将文件写入检查历史。临时上传文件随请求结束清理。</p>
        <p>更换文件或关闭页面后，浏览器将释放当前下载链接。请勿上传含密钥或个人隐私的文件。</p>
        <h3>提交检查台独立运行</h3>
        <p>旧版检查台会保存检查报告及项目文件。你可以在检查台的历史记录中删除它们。</p>
      </>}
      {topic === 'faq' && <>
        <h3>为什么下载的代码没有变化？</h3>
        <p>仅对匹配规则的 C++、Python 和 Verilog 源码进行改写。未命中规则、超出限制或解析失败的文件会保留原文。代码风格改写不保证 AI 检测分数。</p>
        <h3>怎么批量处理多个文件？</h3>
        <p>将整个项目打包为一个 ZIP 后上传。不要加密，也不要包含符号链接或重复路径。</p>
        <h3>文件名或编码会改变吗？</h3>
        <p>本站保留文件名和原始编码。遇到无法安全转换的编码会保留原文。若下载目录存在同名文件，浏览器可能自动在文件名后追加序号。</p>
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
