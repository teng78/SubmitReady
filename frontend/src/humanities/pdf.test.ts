// @vitest-environment node
import { init, type WrappedPdfiumModule } from '@embedpdf/pdfium'
import { beforeAll, expect, it } from 'vitest'
import { pageText, rewritePdf } from '../lab/pdf'
import { defaults, type Options } from '../lab/style'

const reading: Options = { ...defaults, course: 'reading', person: 'check' }
let pdf: WrappedPdfiumModule
beforeAll(async () => {
  // Emscripten requires an ASCII executable name, even in Chinese workspace paths.
  const config = { thisProgram: 'humanities', arguments: [] }
  pdf = await init(config)
  pdf.PDFiumExt_Init()
})

// As in lab/pdf.test.mjs, use a standard Chinese font. Each line is a separate
// PDF text object at a different baseline, not a newline inside a single string.
function fixture(lines: string[]) {
  const ops = lines.map((line, i) => {
    const hex = [...line].map(ch => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('')
    return `BT /F 12 Tf 40 ${650 - i * 24} Td <${hex}> Tj ET`
  }).join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 4 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [5 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> >>',
    `<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`,
  ]
  let data = '%PDF-1.7\n'
  let xref = 'xref\n0 7\n0000000000 65535 f \n'
  objects.forEach((object, i) => {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n'
    data += `${i + 1} 0 obj\n${object}\nendobj\n`
  })
  return new TextEncoder().encode(data + xref + `trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${data.length}\n%%EOF\n`)
}

const read = (bytes: Uint8Array) => pageText(pdf, bytes, 0).replace(/\s/g, '')

it('回读 PDF 时跨行引文完整，只有引号外的套话和人称切换进入复核', () => {
  const quote = ['笔记里写着：“我原以为自己读懂了父亲。', '总而言之，我和我们组的同学都忽略了这句话。”']
  const input = fixture([...quote, '总而言之，我认为，我们还得再读第2段。'])
  const output = rewritePdf(pdf, input, reading)
  expect(output.warnings).toEqual([])
  expect(output.rows).toMatchObject([{
    where: '第 1 页', people: 2, reasons: ['精简套话'], notes: [expect.stringContaining('人称')],
  }])
  expect(read(output.bytes)).toBe(quote.join('') + '我认为，我们还得再读第2段。')
})

it('悦读课句式和套话可分别撤销，全部撤销逐字节保留原 PDF', () => {
  const before = ['在阅读《背影》的过程中，我注意到父亲的动作。', '值得注意的是，我当时没有读完这一段。']
  const after = ['读《背影》时，我注意到父亲的动作。', '我当时没有读完这一段。']
  const input = fixture(before)
  const output = rewritePdf(pdf, input, reading)
  expect(output.rows).toMatchObject([
    { id: 0, reasons: ['课程句式'], people: 1 },
    { id: 1, reasons: ['精简套话'], people: 1 },
  ])
  expect(read(output.bytes)).toBe(after.join(''))
  expect(read(rewritePdf(pdf, input, reading, [0]).bytes)).toBe(before[0] + after[1])
  expect(read(rewritePdf(pdf, input, reading, [1]).bytes)).toBe(after[0] + before[1])
  expect(rewritePdf(pdf, input, reading, [0, 1]).bytes).toEqual(input)
})

it('原字体缺少“时”字时，保留阅读句式，仍可精简句首套话', () => {
  const sentence = '在阅读《背影》的过程中，我注意到父亲的动作。'
  const output = rewritePdf(pdf, fixture(['总而言之，' + sentence]), reading)
  expect(output.rows[0].notes.join()).toMatch(/字形/)
  expect(read(output.bytes)).toBe(sentence)
})
