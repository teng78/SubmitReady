import { isReport, runReport, validate, type Job, type Result } from '../lab/client'
import { rewriteText } from './text'

export type { Job, Result }

const isWord = (name: string) => /\.docx$/i.test(name)
const wordType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export function validateWriting(file: File): string | undefined {
  if (isReport(file.name)) return validate(file)
  if (!isWord(file.name) && !/\.txt$/i.test(file.name)) {
    return '请选择 .docx、文字版 .pdf 或 UTF-8 编码的 .tex、.latex、.xelatex、.txt 文件。'
  }
  if (!file.size) return '文件为空，请重新选择。'
  const max = isWord(file.name) ? 20 : 2
  if (file.size > max * 1024 * 1024) return '文件过大，请选择不超过 ' + max + ' MB 的文件。'
}

function readFile(file: File, signal: AbortSignal): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    const cancel = () => reader.abort()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(new Error('读取失败，请确认文件完整后重试。'))
    reader.onabort = () => reject(signal.reason)
    reader.onloadend = () => signal.removeEventListener('abort', cancel)
    reader.readAsArrayBuffer(file)
    signal.addEventListener('abort', cancel, { once: true })
  })
}

export async function runWriting(job: Job, signal: AbortSignal): Promise<Omit<Result, 'url'>> {
  signal.throwIfAborted()
  const { file, options, excluded } = job
  const error = validateWriting(file)
  if (error) throw new Error(error)
  if (isReport(file.name)) return runReport(job, signal)

  const input = await readFile(file, signal)
  signal.throwIfAborted()
  const word = isWord(file.name)
  const rewrite = word ? (await import('./docx')).rewriteDocx : rewriteText
  signal.throwIfAborted()
  const { bytes, rows, warnings } = rewrite(input, options, excluded)
  const blob = new Blob([new Uint8Array(bytes)], { type: word ? wordType : 'text/plain;charset=utf-8' })
  const skipped = new Set(excluded)
  const changed = rows.filter(row => row.before !== row.after && !skipped.has(row.id)).length
  return { blob, rows, warnings, excluded, changed }
}
