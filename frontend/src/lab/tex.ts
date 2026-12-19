import { Review, type Change, type Options } from './style'
import { inspectLine } from './evidence'

const proseEnvironments = new Set([
  'document', 'abstract', 'enumerate', 'itemize', 'description', 'center', 'flushleft', 'flushright',
  'multicols', 'minipage', 'spacing', 'CJK', 'CJK*', 'theorem', 'proof', 'solution', 'answer',
])

function commentEnd(source: string, at: number) {
  const end = source.indexOf('\n', at)
  return end < 0 ? source.length : end - Number(source[end - 1] === '\r')
}

// Commands, nested arguments and math are copied from the original string.
// On an unclosed group we protect the rest of the source.
function groupEnd(source: string, at: number, math?: string) {
  const stack = [math ?? (source[at] === '[' ? ']' : '}')]
  for (let i = at + (math?.length ?? 1); i < source.length; i++) {
    const c = source[i]
    if (c === '%') i = commentEnd(source, i)
    else if (source.startsWith(stack[stack.length - 1], i)) {
      const end = stack.pop()!
      if (!stack.length) return i + end.length
    } else if (c === '\\') i++
    else if (c === '{') stack.push('}')
    else if (c === '[' && stack[stack.length - 1] === ']') stack.push(']')
  }
  return source.length
}

function argumentsEnd(source: string, start: number) {
  let end = start
  while (end < source.length) {
    let i = end
    while (/\s/.test(source[i])) i++
    if (source[i] === '%') end = commentEnd(source, i)
    else if (source[i] === '{' || source[i] === '[') end = groupEnd(source, i)
    else break
  }
  return end
}

function protectedEnd(source: string, at: number) {
  if (source[at] === '%') return commentEnd(source, at)
  if (source[at] === '{') return groupEnd(source, at)
  if (source[at] === '$') return groupEnd(source, at, source[at + 1] === '$' ? '$$' : '$')
  if (source[at + 1] === '(' || source[at + 1] === '[')
    return groupEnd(source, at, source[at + 1] === '(' ? '\\)' : '\\]')
  const command = /\\(?:[a-zA-Z@]+\*?|[^\r\n])/y
  command.lastIndex = at
  const name = command.exec(source)?.[0]
  if (!name) return at + 1
  let end = command.lastIndex
  if (name === '\\begin') {
    const env = /\s*\{([\w*@-]+)\}/y
    env.lastIndex = end
    const kind = env.exec(source)?.[1]
    if (kind && !proseEnvironments.has(kind)) {
      const finish = new RegExp('\\\\end\\s*\\{' + kind.replaceAll('*', '\\*') + '\\}', 'g')
      finish.lastIndex = env.lastIndex
      return finish.exec(source) ? finish.lastIndex : source.length
    }
  }
  if (/^\\(?:verb|Verb|lstinline|mintinline|url)\*?$/.test(name)) {
    if (source[end] === '[') end = groupEnd(source, end)
    if (name.startsWith('\\mintinline') && source[end] === '{') end = groupEnd(source, end)
    if (end < source.length && !/[\s{]/.test(source[end])) {
      const close = source.indexOf(source[end], end + 1)
      return close < 0 ? source.length : close + 1
    }
  }
  if (name === '\\end' && /^\s*\{document\}/.test(source.slice(end, end + 40))) return source.length
  if (name.length === 2 && !/[a-zA-Z]/.test(name[1])) return end
  return argumentsEnd(source, end)
}

export function rewriteTex(bytes: Uint8Array, options: Options, excluded: number[] = []) {
  let source: string
  try {
    source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    throw new Error('无法识别源码编码，请将文件另存为 UTF-8 后重试。')
  }
  if (!source.trim() || source.includes('\0') || /^\s*%PDF-/.test(source) || source.startsWith('PK\u0003\u0004'))
    throw new Error('请选择有正文的 UTF-8 TeX 源文件。')

  const review = new Review({ ...options, edits: undefined }, excluded)
  const edits = new Map<number, { start: number; change: Change }[]>()
  const token = /[\\%{$\r\n]/g
  let body = !/^[ \t\ufeff]*\\(?:documentclass|begin\s*\{document\})/m.test(source)
  let line = 1
  let at = 0
  let plainParts: { start: number; text: string }[] = []
  let contextText = ''
  let previous = ''
  function flushLine(nextStart = source.length) {
    if (plainParts.length) {
      const context = options.course ? undefined : inspectLine(contextText, options.evidence)
      if (context && !context.keepSpeaker) {
        // Adjacent clauses may constrain attribution, but never supply editable text.
        const next = /[，,；;]\s*$/u.test(contextText)
          ? source.slice(nextStart, nextStart + 180).split(/[\r\n%]/u, 1)[0] : ''
        if (previous || next) context.keepSpeaker = inspectLine(previous + contextText + next, false).keepSpeaker
      }
      for (const { start, text } of plainParts) {
        const change = review.polish(text, undefined, context, '第 ' + line + ' 行')
        if (context) context.notes = []
        if (change.after === text && !change.people && !change.notes.length && !change.insight) continue
        if (!edits.has(line)) edits.set(line, [])
        edits.get(line)!.push({ start, change })
      }
    }
    previous = /[，,；;]\s*$/u.test(contextText) ? contextText.slice(-180) : ''
    plainParts = []
    contextText = ''
  }
  while (at < source.length) {
    token.lastIndex = at
    const stop = token.exec(source)?.index ?? source.length
    const plain = source.slice(at, stop)
    if (body && plain && (options.course || /[\u3400-\u9fff“”‘’「」『』《》"]/.test(plain))) {
      plainParts.push({ start: at, text: plain })
      contextText += plain
    }
    if (stop === source.length) break
    const end = /[\r\n]/.test(source[stop])
      ? stop + (source.startsWith('\r\n', stop) ? 2 : 1)
      : protectedEnd(source, stop)
    const raw = source.slice(stop, end)
    if (options.course && /^\\(?:section|chapter)\*?\s*\{\s*(?:参考文献|参考资料|引用文献|References)\s*\}/i.test(raw)) break
    if (/^\\begin\s*\{document\}/.test(raw)) body = true
    const breaks = raw.match(/\r\n?|\n/g)?.length ?? 0
    if (breaks) flushLine(end)
    else if (body && !options.course) {
      // Only read a literal measurement across math delimiters. Never write into math.
      const measurement = raw.match(/^\$\s*([+−-]?[\d.]+)(?:\s|\\,)*\\?(?:mathrm\{)?([a-zA-ZΩ℃]+)\}?\s*\$$/u)
      contextText += measurement ? measurement[1] + ' ' + measurement[2] : '…'
    }
    line += breaks
    at = end
  }
  flushLine()
  if (!body) throw new Error('没有找到正文起始标记，请检查文档环境是否完整。')
  // Show one proposal per source line, including adjacent protected formulas.
  let number = 0
  const output = source.replace(/[^\r\n]*(?:\r\n?|\n|$)/g, (before: string, offset: number) => {
    const parts = edits.get(++number)
    if (!parts) return before
    let after = ''
    let cursor = 0
    const reasons = new Set<string>()
    const notes = new Set<string>()
    let people = 0
    for (const { start, change } of parts) {
      after += before.slice(cursor, start - offset) + change.after
      cursor = start - offset + change.before.length
      change.reasons.forEach(reason => reasons.add(reason))
      change.notes.forEach(note => notes.add(note))
      people += change.people
    }
    after += before.slice(cursor)
    const insight = parts.find(p => p.change.insight)?.change.insight
    const row = { before: before.trimEnd(), after: after.trimEnd(), reasons: [...reasons], notes: [...notes], people, insight }
    return review.record(row, '第 ' + number + ' 行') ? after : before
  })
  return review.output(new TextEncoder().encode(output))
}
