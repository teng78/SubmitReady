import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, CircleHelp, Github, Menu, Moon, ShieldCheck, Sun, X } from 'lucide-react'
import FormatCatalog from './FormatCatalog'
import type { SourceLanguage, Formats } from './client'
import { Waves } from './Artwork'

const titles = { guide: '使用指南', privacy: '隐私说明', formats: '支持的格式', faq: '常见问题' }
type Topic = keyof typeof titles

type CatalogProps = { formats?: Formats; onSample?: (language: SourceLanguage) => void }

function Details({ topic, formats, onSample, close }: CatalogProps & { topic: Topic; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} aria-labelledby="cs-info-title" className={topic === 'formats' ? 'cs-dialog cs-catalog' : 'cs-dialog'} onClose={close}
    onClick={(event) => { if (event.target === event.currentTarget) close() }}>
    <div>
      <div className="cs-heading">
        <h2 id="cs-info-title">{titles[topic]}</h2>
        <button className="cs-icon" aria-label="关闭" onClick={close}><X /></button>
      </div>
      {topic === 'guide' && <>
        <h3>选择一个文件</h3>
        <p>点上传区选择源代码或 ZIP，也可以直接拖入文件。点击「更多格式」可按语言或扩展名搜索并试用示例。Makefile 等特殊文件名也可以直接拖入。</p>
        <h3>设置改写偏好</h3>
        <p>轻度保留变量名和代码结构。标准可以缩短局部变量名、消除多余临时变量、简化循环等。深度还可合并部分分支、嵌套判断，或生成 Python 列表推导式。</p>
        <h3>选择结构规则</h3>
        <p>在「优化代码结构」旁点规则数量，查看当前语言的示例并逐项选择。关闭开关可保留代码结构。每次改写后会重新解析代码，校验失败则返回原文件。</p>
        <h3>精简注释</h3>
        <p>当注释只是在复述附近的简单运算、返回或输出时，会自动删除。例如 a + b 上方的「计算两数之和」。解释进位、边界条件等原因的内容会保留。</p>
        <h3>下载原格式文件</h3>
        <p>点击「开始处理」上传。单文件可查看逐行改动与使用的规则，ZIP 显示改写和跳过的文件数及各规则的使用次数。请下载后自行编译或测试。</p>
      </>}
      {topic === 'formats' && (formats
        ? <FormatCatalog formats={formats} onSample={onSample && (item => { onSample(item); close() })} />
        : <p>格式列表暂时不可用，请返回上传区重试。</p>)}
      {topic === 'privacy' && <>
        <h3>点击「开始处理」才会上传</h3>
        <p>文件仅用于本次改写。服务端不执行源码，也不调用第三方模型。请求结束后会清理临时上传文件。</p>
        <p>更换文件或关闭页面后，浏览器将释放当前下载链接。请勿上传含密钥或个人隐私的文件。</p>
      </>}
      {topic === 'faq' && <>
        <h3>为什么下载的代码没有变化？</h3>
        <p>点击「更多格式」查看各语言可用的规则。未命中规则、超出限制或解析失败的文件会保留原文。代码风格改写不保证 AI 检测分数。</p>
        <h3>改写后还需要跑测试吗？</h3>
        <p>需要。语法校验无法证明行为完全相同。请先查看改动，再用原项目的工具编译并运行测试。</p>
        <h3>怎么批量处理多个文件？</h3>
        <p>将整个项目打包为一个 ZIP 后上传。不要加密，也不要包含符号链接或重复路径。</p>
        <h3>文件名或编码会改变吗？</h3>
        <p>本站保留文件名和原始编码。遇到无法安全转换的编码会保留原文。若下载目录存在同名文件，浏览器可能自动在文件名后追加序号。</p>
      </>}
    </div>
  </dialog>
}

type Props = CatalogProps & { children: (showFormats: () => void) => ReactNode }

export default function SiteChrome({ formats, onSample, children }: Props) {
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
    {topic && <Details topic={topic} formats={formats} onSample={onSample} close={() => setTopic(undefined)} />}
  </div>
}
