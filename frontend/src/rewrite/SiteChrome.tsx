import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, CircleHelp, Github, Menu, Moon, ShieldCheck, Sun, X } from 'lucide-react'
import FormatCatalog from './FormatCatalog'
import type { SourceLanguage, Formats } from './client'
import { Waves } from './Artwork'
import './workspace.css'

const titles = { guide: '使用指南', privacy: '隐私说明', formats: '支持的格式', faq: '常见问题' }
type Topic = keyof typeof titles

type CatalogProps = { formats?: Formats; onSample?: (language: SourceLanguage) => void; lab?: boolean; humanities?: boolean }

function Details({ topic, formats, onSample, close, lab, humanities }: CatalogProps & { topic: Topic; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} aria-labelledby="cs-info-title" className={topic === 'formats' ? 'cs-dialog cs-catalog' : 'cs-dialog'} onClose={close}
    onClick={(event) => { if (event.target === event.currentTarget) close() }}>
    <div>
      <div className="cs-heading">
        <h2 id="cs-info-title">{titles[topic]}</h2>
        <button className="cs-icon" aria-label="关闭" onClick={close}><X /></button>
      </div>
      {topic === 'guide' && lab && <>
        <h3>选择中文实验报告</h3>
        <p>支持 UTF-8 编码的 .tex、.latex、.xelatex 源文件和不超过 150 页的文字版 PDF。点击「使用示例」可试用 RC 电路实验报告。</p>
        <h3>按课程要求设置第一人称</h3>
        <p>自动改写会将“我们测得”改为“测得”。主观感想和分工会提示复核。仅标记会保留人称并提示位置，保留则跳过人称检查。</p>
        <h3>核对改动</h3>
        <p>点击「查看改动」，可按行号或页码检查原文，取消不合适的修改，再点「应用选择」。待复核项只提供建议，不会补写实验数据。</p>
        <h3>按原格式下载</h3>
        <p>TeX 在原工程中编译。PDF 尽量保留原排版，复杂文字块和缺少字形的片段可能跳过。下载后请检查断行、图表、公式及数据。</p>
      </>}
      {topic === 'guide' && humanities && <>
        <h3>先选课程，再读一遍原稿</h3>
        <p>悦读课关注作品细节和你的理解，党课心得区分课堂观点与个人计划，社会实践关注访谈和观察依据。其他课程可用通用心得。点击「试用示例」可载入当前课程的模拟习作。</p>
        <h3>保留原话和个人表达</h3>
        <p>自动改写跳过引号、书名号中的内容，保留第一人称。把课程术语或人名填入保护词，用逗号分开。人称检查会提示同段交替使用“我”和“我们”的位置。</p>
        <h3>逐段核对并补充</h3>
        <p>逐项勾选要采纳的修改。写作建议只提问，不替你编写经历。Word 和 TXT 可直接编辑建议段落。改完后点「应用选择」，再下载同格式文件。</p>
        <h3>检查版面</h3>
        <p>Word 仅处理 .docx 正文，跳过表格、页眉页脚、链接和脚注等。段落改长时可能重新分页。TeX 和 TXT 使用 UTF-8 编码。PDF 需要可选中文字，最多 150 页，字形不足或复杂排版会跳过。请核对导出的引文、换行和样式。</p>
      </>}
      {topic === 'guide' && !lab && !humanities && <>
        <h3>两类报告</h3>
        <p>选择「工科报告」处理实验记录，或用「文科报告」修改读书报告与课程心得。代码工作区只对 LaTeX 源文件处理代码注释。</p>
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
        <h3>工科与文科报告在浏览器中处理</h3>
        <p>处理 PDF 时会加载本站提供的解析模块。报告内容不会上传，不会执行 TeX 命令，也不调用第三方模型。</p>
        <h3>代码点击「开始处理」才会上传</h3>
        <p>文件仅用于本次改写。服务端不执行源码，也不调用第三方模型。请求结束后会清理临时上传文件。</p>
        <p>移除文件、切换工作区或关闭页面后，浏览器将释放对应的下载链接。</p>
      </>}
      {topic === 'faq' && <>
        <h3>能保证检测分数下降吗？</h3>
        <p>不能。CodeShift 使用可核对的改写规则，只统计实际改动，不估算 AI 率。请确认改写符合课程要求。</p>
        <h3>为什么报告有些地方没改？</h3>
        <p>仅在命中规则时改写，尽量保留引文、公式和代码。扫描件请先做 OCR。加密、带数字签名或无法安全回写的 PDF 请使用原稿。</p>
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

type Props = CatalogProps & { reviewing?: boolean; children: (showFormats: () => void) => ReactNode }

export default function SiteChrome({ formats, onSample, children, lab, humanities, reviewing }: Props) {
  const [topic, setTopic] = useState<Topic>()
  const [menu, setMenu] = useState(false)
  const [dark, setDark] = useState(() => {
    try { return window.localStorage.getItem('codeshift-theme') === 'dark' }
    catch { return false }
  })
  return <div className={humanities ? 'cs arts' : lab ? 'cs lab' : 'cs'} data-theme={dark ? 'dark' : 'light'} onKeyDown={(event) => { if (event.key === 'Escape') setMenu(false) }}>
    <a className="skip-link" href="#workspace">跳到上传区</a>
    <Waves />
    <header className="cs-header">
      <div className="cs-bar">
        <Link to="/" className="cs-brand" onClick={() => setMenu(false)}><img src="/mark.svg" alt="" />CodeShift</Link>
        <nav className="cs-nav" aria-label="主导航" id="cs-nav" data-open={menu}>
          <Link to="/" aria-current={!lab && !humanities ? 'page' : undefined} onClick={() => setMenu(false)}>代码改写</Link>
          <Link to="/lab" aria-current={lab ? 'page' : undefined} onClick={() => setMenu(false)}>工科报告</Link>
          <Link to="/humanities" aria-current={humanities ? 'page' : undefined} onClick={() => setMenu(false)}>文科报告</Link>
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
      <div className="cs-mobile-areas">
        <Link to="/" aria-label="切换到代码改写" aria-current={!lab && !humanities ? 'page' : undefined}>代码改写</Link>
        <Link to="/lab" aria-label="切换到工科报告" aria-current={lab ? 'page' : undefined}>工科报告</Link>
        <Link to="/humanities" aria-label="切换到文科报告" aria-current={humanities ? 'page' : undefined}>文科报告</Link>
      </div>
    </header>

    <main id="workspace" onClick={() => setMenu(false)}>
      <div className={reviewing ? 'cs-title cs-review-title' : 'cs-title'}>
        <h1>{reviewing ? '逐段' : humanities ? '文科报告' : lab ? '实验报告' : '代码'}<em>{reviewing ? '校对' : humanities ? '润色' : lab ? '核对' : '改写'}<svg viewBox="0 0 92 13" aria-hidden="true">
          <path fill="currentColor" d="M2 10Q36-3 87 3Q93 4 89 6Q42 4 4 13Q-1 14 2 10Z" />
        </svg></em></h1>
        {!reviewing && <p>{humanities ? '对照前文核对结论，精简套话，保留你的表达' : lab ? '检查读数与变化方向，保留实验分工、公式和图表' : '整理代码结构与命名，保留原始文件格式与目录结构'}</p>}
      </div>
      {children(() => setTopic('formats'))}
      <div className="cs-safety">
        <button onClick={() => setTopic('privacy')}><ShieldCheck />{lab || humanities ? '报告仅在此浏览器中处理，文件不上传' : '文件仅用于本次处理，服务端不留存'}<ChevronRight /></button>
      </div>
    </main>
    <footer className="cs-footer">
      <span>© 2026 CodeShift</span>
      <div><button onClick={() => setTopic('privacy')}>隐私说明</button>
      <button onClick={() => setTopic('faq')}><CircleHelp />常见问题</button></div>
    </footer>
    {topic && <Details lab={lab} humanities={humanities} topic={topic} formats={formats} onSample={onSample} close={() => setTopic(undefined)} />}
  </div>
}
