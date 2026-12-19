import { Review, type Options, type Output } from '../lab/style'

export function rewriteText(bytes: Uint8Array, options: Options, excluded: number[] = []): Output {
  let original: string
  try { original = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) }
  catch { throw new Error('无法读取文字，请另存为 UTF-8 编码的 TXT。') }
  if (!original.trim() || original.includes('\0') || original.trimStart().startsWith('%PDF-'))
    throw new Error('请提供包含正文的 UTF-8 纯文本文件。')
  const review = new Review(options, excluded)
  let line = 0
  const text = original.replace(/([^\r\n]*)(\r\n|\r|\n|$)/gu, (full: string, value: string, end: string) => {
    line++
    if (!value.trim()) return full
    const prefix = value.startsWith('\ufeff') ? '\ufeff' : ''
    const change = review.polish(value.slice(prefix.length), undefined, undefined, '第 ' + line + ' 行')
    return review.record(change, '第 ' + line + ' 行') ? prefix + change.after + end : full
  })
  return review.output(text === original ? bytes : new TextEncoder().encode(text))
}
