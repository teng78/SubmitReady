import type { WrappedPdfiumModule as Pdf } from '@embedpdf/pdfium'
import { Review, type Change, type Options } from './style'
import { inspectLine } from './evidence'

const invalid = '无法安全回写这份 PDF，请改用 TeX 源文件或重新导出文字版 PDF。'
const encrypted = '不处理加密或带数字签名的 PDF，请使用未加密、未签名的原稿。'
const complex = 'PDF 版面过于复杂，请拆分文件或改用 TeX 源码。'
const limit = 65536

function assert(ok: unknown, message = invalid): asserts ok {
  if (!ok) throw new Error(message)
}

function memory<T>(p: Pdf, size: number, fn: (ptr: number) => T) {
  const ptr = p.pdfium.wasmExports.malloc(size)
  assert(ptr, complex)
  try { return fn(ptr) }
  finally { p.pdfium.wasmExports.free(ptr) }
}

function open<T>(p: Pdf, bytes: Uint8Array, fn: (doc: number) => T) {
  assert(new TextDecoder().decode(bytes.subarray(0, 8)).startsWith('%PDF-'), '文件内容与 PDF 格式不符。')
  return memory(p, bytes.length, ptr => {
    p.pdfium.HEAPU8.set(bytes, ptr)
    const doc = p.FPDF_LoadMemDocument(ptr, bytes.length, '')
    assert(doc, p.FPDF_GetLastError() === 4 ? encrypted : '无法打开 PDF，请检查文件是否完整。')
    try {
      assert(!p.EPDF_IsEncrypted(doc) && p.FPDF_GetSignatureCount(doc) === 0, encrypted)
      return fn(doc)
    } finally { p.FPDF_CloseDocument(doc) }
  })
}

function save(p: Pdf, doc: number) {
  const writer = p.PDFiumExt_OpenFileWriter()
  assert(writer)
  try {
    assert(p.PDFiumExt_SaveAsCopy(doc, writer))
    const size = p.PDFiumExt_GetFileWriterSize(writer)
    assert(size > 0 && size <= 50 * 1024 * 1024, complex)
    return memory(p, size, ptr => {
      assert(p.PDFiumExt_GetFileWriterData(writer, ptr, size) === size)
      return p.pdfium.HEAPU8.slice(ptr, ptr + size)
    })
  } finally { p.PDFiumExt_CloseFileWriter(writer) }
}

type Run = {
  obj: number
  text: string
  font: number
  size: number
  x: number
  y: number
  end: number
  editable: boolean
}
type Page = { runs: Run[]; text: string; artwork: number[] }

function read(p: Pdf, page: number, ptr: number): Page {
  const textPage = p.FPDFText_LoadPage(page)
  assert(textPage)
  try {
    const count = p.FPDFPage_CountObjects(page)
    const chars = p.FPDFText_CountChars(textPage)
    assert(count >= 0 && count <= 12000 && chars >= 0 && chars < 30000, complex)
    const runs: Run[] = []
    const artwork: number[] = []
    // Read each object once. Do not keep the PDFium text cache while editing.
    for (let index = 0; index < count; index++) {
      const obj = p.FPDFPage_GetObject(page, index)
      const type = p.FPDFPageObj_GetType(obj)
      if (type !== 1) {
        artwork.push(type)
        continue
      }
      const n = p.FPDFTextObj_GetText(obj, textPage, ptr, limit)
      assert(n <= limit, complex)
      const text = n > 2 ? p.pdfium.UTF16ToString(ptr) : ''
      assert(p.FPDFPageObj_GetMatrix(obj, ptr))
      const [a, b, c, d, x, y] = p.pdfium.HEAPF32.slice(ptr / 4, ptr / 4 + 6)
      assert(p.FPDFTextObj_GetFontSize(obj, ptr))
      const size = Math.abs(p.pdfium.HEAPF32[ptr / 4] * d)
      assert(p.FPDFPageObj_GetBounds(obj, ptr, ptr + 4, ptr + 8, ptr + 12))
      const end = p.pdfium.HEAPF32[ptr / 4 + 2]
      const editable = p.FPDFTextObj_GetTextRenderMode(obj) === 0 && a > 0 && d > 0 &&
        Math.abs(b) + Math.abs(c) < 0.001 && size >= 5 && size <= 32 && end > x
      runs.push({ obj, text, font: p.FPDFTextObj_GetFont(obj), size, x, y, end, editable })
    }
    p.FPDFText_GetText(textPage, 0, chars, ptr)
    const text = chars ? p.pdfium.UTF16ToString(ptr) : ''
    return { runs, text, artwork }
  } finally { p.FPDFText_ClosePage(textPage) }
}

function visit<T>(p: Pdf, doc: number, index: number, fn: (page: number, data: Page, ptr: number) => T) {
  const page = p.FPDF_LoadPage(doc, index)
  assert(page)
  try { return memory(p, limit, ptr => fn(page, read(p, page, ptr), ptr)) }
  finally { p.FPDF_ClosePage(page) }
}

export function pageText(p: Pdf, bytes: Uint8Array, index: number) {
  return open(p, bytes, doc => visit(p, doc, index, (_, data) => data.text))
}

function compact(text: string) {
  return text.replace(/\s/g, '')
}

function lines(runs: Run[]) {
  const result: Run[][] = []
  let last: Run | undefined
  for (const run of runs) {
    // A new baseline, a column gap or overlapping objects ends the line.
    if (!last || !run.editable || !last.editable || Math.abs(last.y - run.y) > 0.6 ||
        run.x < last.end - 1.5 || run.x - last.end > 1.25 * last.size) result.push([])
    result[result.length - 1].push(run)
    last = run
  }
  return result
}

function keep(change: Change, note: string) {
  return { ...change, after: change.before, reasons: [], notes: [...change.notes, note] }
}

function editPage(p: Pdf, page: number, data: Page, ptr: number, review: Review, where: string) {
  let dirty = false
  const glyphs = new Map<number, Set<string>>()
  for (const run of data.runs) {
    if (!glyphs.has(run.font)) glyphs.set(run.font, new Set())
    for (const ch of run.text) glyphs.get(run.font)!.add(ch)
  }

  const rows = lines(data.runs)
  for (const [index, line] of rows.entries()) {
    // Never detach a subscript or exponent by moving its base on its own.
    const next = rows[index + 1]?.[0]
    const last = line[line.length - 1]
    const inlineMath = next && Math.abs(next.y - last.y) < last.size &&
      Math.abs(next.x - last.end) < 1.5 * last.size
    let shift = 0
    const context = review.options.course ? undefined : inspectLine(line.map(r => r.text).join(''), review.options.evidence)
    for (let i = 0; i < line.length;) {
      const first = line[i++]
      const group = [first]
      // Some producers split a Chinese line into one object per character.
      while (i < line.length && first.font === line[i].font && first.size === line[i].size &&
          /^[\u3400-\u9fff，。？！；、：]+$/u.test(line[i].text) &&
          /^[\u3400-\u9fff，。？！；、：]+$/u.test(line[i - 1].text)) group.push(line[i++])
      const before = group.map(r => r.text).join('').trim()
      const change = review.polish(before, glyphs.get(first.font), context, where)
      if (context) context.notes = []
      let proposal = change
      if (change.before !== change.after) {
        if (!first.editable || !change.after || before.length > 500 || /[\r\n\ufffd]| {2}/.test(before) ||
            change.after.length > before.length || /[∑∫√=<>^{}]/.test(before))
          proposal = keep(change, '复杂排版或公式已保留，请在源文件中核对。')
      }
      const apply = review.record(proposal, where)
      if (shift && !inlineMath) {
        for (const r of group) p.FPDFPageObj_Transform(r.obj, 1, 0, 0, 1, -shift, 0)
      }
      if (!apply) continue

      p.pdfium.stringToUTF16(proposal.after, ptr, limit)
      assert(p.FPDFText_SetText(first.obj, ptr))
      assert(p.FPDFPageObj_GetBounds(first.obj, ptr, ptr + 4, ptr + 8, ptr + 12))
      const right = p.pdfium.HEAPF32[ptr / 4 + 2]
      const saved = group[group.length - 1].end - shift - right
      assert(right > first.x - shift && saved >= -1)
      if (!inlineMath) shift += saved
      first.text = proposal.after
      for (const extra of group.slice(1)) {
        assert(p.FPDFPage_RemoveObject(page, extra.obj))
        p.FPDFPageObj_Destroy(extra.obj)
        extra.text = ''
      }
      dirty = true
    }
  }
  if (dirty) assert(p.FPDFPage_GenerateContent(page))
  return dirty
}

export function rewritePdf(p: Pdf, bytes: Uint8Array, options: Options, excluded: number[] = []) {
  const review = new Review({ ...options, edits: undefined }, excluded)
  const expected = new Map<number, { text: string; artwork: string }>()
  let pages = 0
  let blank = 0
  const result = open(p, bytes, doc => {
    pages = p.FPDF_GetPageCount(doc)
    assert(pages > 0 && pages <= 150, '请选择 1 至 150 页的 PDF。')
    for (let index = 0; index < pages; index++) {
      visit(p, doc, index, (page, data, ptr) => {
        if (!compact(data.text)) blank++
        if (editPage(p, page, data, ptr, review, '第 ' + (index + 1) + ' 页')) {
          expected.set(index, { text: compact(data.runs.map(r => r.text).join('')), artwork: data.artwork.join() })
        }
      })
    }
    assert(blank !== pages, '未找到可编辑文本。扫描件请先做 OCR，或改用 TeX 源码。')
    if (blank) review.warnings.push(blank + ' 页没有可读文字，已保留原页。')
    return expected.size ? save(p, doc) : bytes
  })

  // A subset font can map a Unicode string to missing or different glyphs.
  // Verify the serialized file, not the in-memory text cache.
  if (expected.size) open(p, result, doc => {
    assert(p.FPDF_GetPageCount(doc) === pages)
    for (const [index, check] of expected) {
      visit(p, doc, index, (_, data) => {
        assert(compact(data.runs.map(r => r.text).join('')) === check.text && data.artwork.join() === check.artwork)
      })
    }
  })
  return review.output(result)
}
