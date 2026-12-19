// Align corresponding sentences. For changed sentences, emphasize the span
// between their common prefix and suffix. Never split a Unicode code point.
export function highlights(before: string, after: string) {
  const sentences = (s: string) => s.split(/(?<=[。！？；])/u)
  const a = sentences(before), b = sentences(after)
  if (a.length !== b.length || a.length > 300) return [span(before, after)]
  return a.map((s, i) => span(s, b[i]))
}

function span(source: string, target: string) {
  if (source === target) return { start: source, before: '', after: '', end: '' }
  let i = 0, n = source.length, m = target.length
  while (i < n && i < m && source[i] === target[i]) i++
  if (i && source.charCodeAt(i - 1) >= 0xd800 && source.charCodeAt(i - 1) <= 0xdbff) i--
  while (n > i && m > i && source[n - 1] === target[m - 1]) { n--; m-- }
  if (source.charCodeAt(n) >= 0xdc00 && source.charCodeAt(n) <= 0xdfff) { n++; m++ }
  return { start: source.slice(0, i), before: source.slice(i, n), after: target.slice(i, m), end: source.slice(n) }
}
