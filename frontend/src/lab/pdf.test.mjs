// @vitest-environment node
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { beforeAll, expect, it } from 'vitest'
import { init } from '@embedpdf/pdfium'
import { defaults } from './style'
import { rewritePdf, pageText } from './pdf'

let pdf
beforeAll(async () => {
  const wasmBinary = readFileSync(createRequire(import.meta.url).resolve('@embedpdf/pdfium/pdfium.wasm'))
  pdf = await init({ wasmBinary, thisProgram: 'lab' })
  pdf.PDFiumExt_Init()
})

// Small, unencrypted text PDF with a standard Chinese composite font.
function fixture(text) {
  const hex = [...text].map(ch => ch.charCodeAt(0).toString(16).padStart(4, '0')).join('')
  const ops = text ? 'BT /F 12 Tf 40 650 Td <' + hex + '> Tj ET' : '10 10 20 20 re S'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F 4 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [5 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> >>',
    '<< /Length ' + ops.length + ' >>\nstream\n' + ops + '\nendstream',
  ]
  let data = '%PDF-1.7\n'
  let xref = 'xref\n0 7\n0000000000 65535 f \n'
  objects.forEach((object, i) => {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n'
    data += (i + 1) + ' 0 obj\n' + object + '\nendobj\n'
  })
  return new TextEncoder().encode(data + xref + 'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n' + data.length + '\n%%EOF\n')
}

it('在 PDF 中实际替换正文并回读，保留数据，不留下隐藏原句', () => {
  const bytes = fixture('综上所述，我们测得电压为4.98V。')
  const out = rewritePdf(pdf, bytes, defaults)
  expect(out.rows[0]).toMatchObject({ where: '第 1 页', people: 1 })
  expect(pageText(pdf, out.bytes, 0).replace(/\s/g, '')).toEqual('测得电压为4.98V。')
  expect(rewritePdf(pdf, bytes, defaults, [0]).bytes).toEqual(bytes)
})
it('无须改写时逐字节保留输入，纯图片或损坏文件给出明确提示', () => {
  const bytes = fixture('电压逐渐上升。')
  expect(rewritePdf(pdf, bytes, defaults).bytes).toEqual(bytes)
  expect(() => rewritePdf(pdf, fixture(''), defaults)).toThrow(/文本|扫描/)
  expect(() => rewritePdf(pdf, new Uint8Array([1,2]), defaults)).toThrow(/PDF/)
})

it('缺少新字形时仍能精简独立的套话，并保存原有主观判断', () => {
  const bytes = fixture('综上所述，我们认为，电路可靠。')
  const out = rewritePdf(pdf, bytes, defaults)
  expect(out.rows[0].notes.length).toBeGreaterThan(0)
  expect(pageText(pdf, out.bytes, 0).replace(/\s/g, '')).toBe('我们认为，电路可靠。')
})
