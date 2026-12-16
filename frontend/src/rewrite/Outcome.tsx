import { useEffect, useRef, useState } from 'react'
import { CircleCheck, FileDiff, Info, X } from 'lucide-react'
import type { Result } from './client'

const reasons: Record<string, string> = {
  unsupported: '该语言暂不支持改写，已保留原文',
  syntax: '语法解析失败，已保留原文',
  limit: '超出单文件处理限制，已保留原文',
  encoding: '编码无法安全转换，已保留原文',
  validation: '改写校验未通过，已回退到原文',
  directive: '包含续行预处理指令，已保留原文',
}

type Props = { file: File; result: Result }
type Change = { line: number; before: string; after: string }

async function compare({ file, result }: Props) {
  const decoder = new TextDecoder(result.encoding, { fatal: true })
  const read = async (data: Blob) => decoder.decode(await data.arrayBuffer()).split(/\r?\n/)
  const [before, after] = await Promise.all([read(file), read(result.blob)])
  const changes: Change[] = []
  for (let i = 0; i < Math.max(before.length, after.length); i++) {
    if (before[i] !== after[i]) {
      changes.push({ line: i + 1, before: before[i] ?? '', after: after[i] ?? '' })
    }
  }
  return changes
}

function Diff({ file, result, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [changes, setChanges] = useState<Change[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    dialog.current?.showModal()
    compare({ file, result }).then(rows => {
      if (active) setChanges(rows)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [file, result])

  return <dialog className="cs-dialog cs-diff" ref={dialog} aria-labelledby="diff-title" onClose={close}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div>
      <div className="cs-heading"><h2 id="diff-title"><FileDiff />改动对比</h2>
        <button type="button" className="cs-icon" onClick={close} aria-label="关闭"><X /></button>
      </div>
      <p>{file.name} · {result.renamed} 个变量 · {result.comments} 处注释 · {result.spacing} 处排版</p>
      {failed ? <p role="alert">浏览器无法预览此编码，请下载后查看。</p> :
        !changes ? <p>正在读取改动…</p> : <>
          <p>共 {changes.length} 行改动{changes.length > 300 && '，仅展示前 300 行'}。红色为原文，绿色为改写结果。</p>
          <div className="cs-lines" tabIndex={0}>
            {changes.slice(0, 300).map(row => <div key={row.line}>
              <pre><span>{row.line} −</span>{row.before}</pre>
              <pre><span>{row.line} +</span>{row.after}</pre>
            </div>)}
          </div>
        </>}
    </div>
  </dialog>
}

export default function Outcome({ file, result }: Props) {
  const [show, setShow] = useState(false)
  const archive = file.name.toLowerCase().endsWith('.zip')
  const message = archive
    ? '共 ' + result.count + ' 份代码，改写 ' + result.changed + ' 份，跳过 ' + result.skipped + ' 份'
    : result.changed ? '改写完成' : reasons[result.reason] || '未命中改写规则，已保留原文'

  return <>
    <div className={'cs-complete' + (result.changed ? '' : ' cs-unchanged')}>
      {result.changed ? <CircleCheck /> : <Info />}{message}
      {!archive && result.changed > 0 && <button className="cs-text" type="button" onClick={() => setShow(true)}>查看改动</button>}
    </div>
    {show && <Diff file={file} result={result} close={() => setShow(false)} />}
  </>
}
