import { unzipSync, zipSync } from 'fflate'
import { Review, type Options, type Output } from '../lab/style'

const main = 'word/document.xml'
const megabyte = 1024 * 1024
const invalid = '无法读取 Word 文档，请确认文件完整，或用 Word 另存为 .docx。'
const unsupported = '请使用未加密、未签名且不含宏的 .docx 文档。'
const tooLarge = 'Word 文档过大或结构过于复杂，请压缩图片或按章节拆分。'

function check(ok: unknown, message = invalid): asserts ok {
  if (!ok) throw new Error(message)
}

// unzipSync does not check CRC. Check all parts, including images, before
// creating a new package so a damaged attachment is never silently repacked.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})

function unpack(bytes: Uint8Array) {
  check(bytes.length <= 20 * megabyte, tooLarge)
  check(bytes.length >= 22)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const u16 = (offset: number) => view.getUint16(offset, true)
  const u32 = (offset: number) => view.getUint32(offset, true)
  check(u32(0) === 0x04034b50, unsupported)
  let end = bytes.length - 22
  while (end > 0 && bytes.length - end <= 65557 && u32(end) !== 0x06054b50) end--
  check(u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length)
  check(u32(end + 4) === 0 && u16(end + 8) === u16(end + 10))
  check(u16(end + 8) <= 2048, tooLarge)
  let directory = u32(end + 16)
  const start = directory
  check(start + u32(end + 12) === end)
  const entries = new Map<string, { length: number; checksum: number }>()
  let expanded = 0
  const files = unzipSync(bytes, {
    filter({ name, originalSize, size, compression }) {
      check(u32(directory) === 0x02014b50)
      const local = u32(directory + 42)
      check(u32(local) === 0x04034b50 && u16(local + 8) === compression)
      check(!((u16(directory + 8) | u16(local + 6)) & 1), unsupported)
      if (!(u16(local + 6) & 8)) {
        check(u32(local + 14) === u32(directory + 16) && u32(local + 18) === size && u32(local + 22) === originalSize)
      }
      const length = u16(directory + 28)
      check(length === u16(local + 26) && length > 0)
      check(local + 30 + length + u16(local + 28) + size <= start)
      for (let i = 0; i < length; i++) check(bytes[local + 30 + i] === bytes[directory + 46 + i])
      check(!entries.has(name) && !Object.hasOwn(Object.prototype, name))
      check(!/[:\\]|(^|\/)\.{1,2}(\/|$)|^\/|\/\//.test(name) && !name.includes('\0'))
      check(!/(^|\/)(_xmlsignatures\/|vbaProject\.bin$)/i.test(name), unsupported)
      check(compression === 8 || (compression === 0 && originalSize === size))
      expanded += originalSize
      check(expanded <= 64 * megabyte && (originalSize <= 4 * megabyte || !/\.(xml|rels)$/i.test(name)), tooLarge)
      entries.set(name, { length: originalSize, checksum: u32(directory + 16) })
      directory += 46 + length + u16(directory + 30) + u16(directory + 32)
      return true
    },
  })
  check(directory === end)
  for (const [name, entry] of entries) {
    const data = files[name]
    check(data.length === entry.length)
    let crc = -1
    for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
    check((~crc >>> 0) === entry.checksum)
  }
  return files
}

function xml(bytes: Uint8Array) {
  check(bytes)
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  check(!/<!DOCTYPE|<!ENTITY/i.test(text))
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  check(!doc.getElementsByTagName('parsererror').length)
  return doc
}

function validatePackage(files: Record<string, Uint8Array>) {
  const types = xml(files['[Content_Types].xml']).documentElement
  check(types.localName === 'Types' && types.namespaceURI === 'http://schemas.openxmlformats.org/package/2006/content-types')
  const entries = Array.from(types.children)
  check(!entries.some(node => /macroenabled|digital-signature|vbaproject/i.test(node.getAttribute('ContentType') ?? '')), unsupported)
  check(entries.some(node => node.localName === 'Override' && node.getAttribute('PartName') === '/' + main &&
    node.getAttribute('ContentType') === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'))

  const relationships = xml(files['_rels/.rels']).documentElement
  check(relationships.localName === 'Relationships' && relationships.namespaceURI === 'http://schemas.openxmlformats.org/package/2006/relationships')
  const parts = Array.from(relationships.children)
  check(!parts.some(node => node.getAttribute('Type')?.includes('digital-signature')), unsupported)
  const documents = parts.filter(node => node.getAttribute('Type')?.endsWith('/officeDocument'))
  check(documents.length === 1 && documents[0].getAttribute('TargetMode') !== 'External')
  check(documents[0].getAttribute('Target')?.replace(/^\//, '') === main)
}

const title = /^(?:heading|标题|副标题|title|subtitle|caption|题注|toc|目录|bibliography|参考文献|quote|引文)/i
const references = /^(?:参考文献|参考资料|引用文献|References|Bibliography)[:：]?$/i

// Outline level 9 is Word's body text level.
function isHeading(outline: Element | undefined, ns: string) {
  return !!outline && outline.getAttributeNS(ns, 'val') !== '9'
}

function protectedStyles(bytes: Uint8Array | undefined, ns: string) {
  const ids = new Set<string>()
  if (!bytes) return ids
  for (const style of Array.from(xml(bytes).getElementsByTagNameNS(ns, 'style'))) {
    const name = style.getElementsByTagNameNS(ns, 'name')[0]?.getAttributeNS(ns, 'val') ?? ''
    const id = style.getAttributeNS(ns, 'styleId')
    if (id && (title.test(name) || isHeading(style.getElementsByTagNameNS(ns, 'outlineLvl')[0], ns))) ids.add(id)
  }
  return ids
}

// Map unchanged characters back to their Word runs. Keeping only the original
// run lengths would shift bold, italic or superscript text after a deletion.
function distribute(parts: string[], after: string) {
  if (parts.length === 1) return [after]
  const owner: number[] = []
  const source = parts.flatMap((part, index) => Array.from(part, char => {
    owner.push(index)
    return char
  }))
  const target = Array.from(after)
  let start = 0, n = source.length, m = target.length
  while (start < n && start < m && source[start] === target[start]) start++
  while (n > start && m > start && source[n - 1] === target[m - 1]) { n--; m-- }
  const result = parts.map(() => '')
  for (let i = 0; i < start; i++) result[owner[i]] += source[i]
  const width = m - start + 1
  const cells = (n - start + 1) * width
  if (owner[start] === owner[n - 1] || n === start) {
    result[owner[start] ?? owner[start - 1]] += target.slice(start, m).join('')
  } else {
    // A bounded longest common subsequence covers edits spanning several runs.
    check(cells <= 2_000_000, '这段文字包含过多跨格式改动，请先将长段拆开。')
    const table = new Uint32Array(cells)
    for (let i = n - 1; i >= start; i--) {
      for (let j = m - 1; j >= start; j--) {
        const k = (i - start) * width + j - start
        table[k] = source[i] === target[j] ? table[k + width + 1] + 1 : Math.max(table[k + width], table[k + 1])
      }
    }
    let i = start, j = start, anchor = start
    while (j < m) {
      const k = (i - start) * width + j - start
      if (i < n && source[i] === target[j]) {
        result[owner[i++]] += target[j++]
        anchor = i
      } else if (i < n && table[k + width] >= table[k + 1]) i++
      else result[owner[anchor] ?? owner[anchor - 1]] += target[j++]
    }
  }
  for (let i = n; i < source.length; i++) result[owner[i]] += source[i]
  check(result.join('') === after)
  return result
}

function rewriteBody(body: Element, ns: string, styles: Set<string>, review: Review) {
  let changed = false, foundText = false, skipped = 0, paragraph = 0, fields = 0
  for (const p of Array.from(body.children)) {
    if (p.namespaceURI !== ns || p.localName !== 'p') continue
    paragraph++
    const tags = Array.from(p.getElementsByTagNameNS(ns, '*'))
    let protect = fields > 0
    for (const tag of tags) {
      if (tag.localName === 'fldChar') {
        const kind = tag.getAttributeNS(ns, 'fldCharType')
        fields += kind === 'begin' ? 1 : kind === 'end' ? -1 : 0
        check(fields >= 0)
        protect = true
      } else if (tag.localName === 'pStyle') {
        const id = tag.getAttributeNS(ns, 'val') ?? ''
        if (title.test(id) || styles.has(id)) protect = true
      } else if (tag.localName === 'outlineLvl' ? isHeading(tag, ns) :
        /^(?:instrText|fldSimple|ins|del|moveFrom|moveTo|sdt|vanish)$/.test(tag.localName)) {
        protect = true
      }
    }
    if (!fields && references.test((p.textContent ?? '').replace(/\s+/g, ''))) {
      review.warnings.push('已保留参考文献章节及之后的内容。')
      break
    }
    if (protect) { skipped++; continue }

    // Links, drawings, references, tabs and explicit breaks separate editable
    // ranges. They never enter the string the reviewer can replace.
    let range: Element[] = []
    function flush() {
      const nodes = range
      range = []
      if (!nodes.length) return
      const parts = nodes.map(node => node.textContent ?? '')
      const before = parts.join('')
      if (!before.trim()) return
      foundText = true
      const change = review.polish(before, undefined, undefined, '第 ' + paragraph + ' 段')
      if (!review.record(change, '第 ' + paragraph + ' 段')) return
      check(!/[\r\n\t]/.test(change.after) && !change.after.includes('\0'), '段内修改不能包含换行符或制表符。')
      const replacements = distribute(parts, change.after)
      nodes.forEach((node, index) => {
        const value = replacements[index]
        if (value === parts[index]) return
        node.textContent = value
        if (/^\s|\s$/.test(value)) node.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve')
      })
      changed = true
    }
    for (const run of Array.from(p.children)) {
      if (run.namespaceURI === ns && /^(?:pPr|proofErr)$/.test(run.localName)) continue
      if (run.namespaceURI !== ns || run.localName !== 'r') { flush(); continue }
      for (const child of Array.from(run.children)) {
        if (child.namespaceURI === ns && child.localName === 'rPr') continue
        if (child.namespaceURI === ns && child.localName === 't' && !child.childElementCount) range.push(child)
        else flush()
      }
    }
    flush()
  }
  check(!fields)
  if (!foundText) review.warnings.push('未找到可处理的 Word 正文，文本框、图片和表格均按原样保留。')
  if (skipped) review.warnings.push('已保留 ' + skipped + ' 个标题、引文、域或修订等特殊段落。')
  return changed
}

export function rewriteDocx(bytes: Uint8Array, options: Options, excluded: number[] = []): Output {
  const review = new Review(options, excluded)
  try {
    const files = unpack(bytes)
    validatePackage(files)
    const doc = xml(files[main])
    const ns = doc.documentElement.namespaceURI
    check(ns === 'http://schemas.openxmlformats.org/wordprocessingml/2006/main' || ns === 'http://purl.oclc.org/ooxml/wordprocessingml/main')
    const body = doc.getElementsByTagNameNS(ns, 'body')[0]
    check(body && body.parentElement === doc.documentElement && doc.documentElement.localName === 'document')
    if (files['word/settings.xml']) {
      const settings = xml(files['word/settings.xml'])
      const lock = settings.getElementsByTagNameNS(ns, 'documentProtection')[0]
      check(!lock || !/^(?:1|true|on)$/i.test(lock.getAttributeNS(ns, 'enforcement') ?? ''), '此文档限制编辑，请使用允许编辑的副本。')
    }
    const styles = protectedStyles(files['word/styles.xml'], ns)
    if (!rewriteBody(body, ns, styles, review)) return review.output(bytes)
    const serialized = new XMLSerializer().serializeToString(doc)
    // zipSync distinguishes leaves from directories via instanceof Uint8Array.
    files[main] = new Uint8Array(new TextEncoder().encode(serialized).buffer)
    check(xml(files[main]).documentElement.textContent === doc.documentElement.textContent)
    return review.output(zipSync(files, { level: 3 }))
  } catch (err) {
    if (err instanceof Error && /[\u3400-\u9fff]/.test(err.message)) throw err
    throw new Error(invalid)
  }
}
