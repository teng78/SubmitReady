import type { Job } from './client'
import { rewriteTex } from './tex'
import { rewritePdf } from './pdf'
import { init } from '@embedpdf/pdfium'
import wasmUrl from '@embedpdf/pdfium/pdfium.wasm?url'

async function engine() {
  try {
    const response = await fetch(wasmUrl)
    if (!response.ok) throw new Error()
    const pdf = await init({ wasmBinary: await response.arrayBuffer() })
    pdf.PDFiumExt_Init()
    return pdf
  } catch {
    throw new Error('PDF 处理模块加载失败，请检查网络后重试。')
  }
}

self.onmessage = async ({ data: { file, options, excluded } }: MessageEvent<Job>) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const result = /\.pdf$/i.test(file.name)
      ? rewritePdf(await engine(), bytes, options, excluded)
      : rewriteTex(bytes, options, excluded)
    self.postMessage(result, { transfer: [result.bytes.buffer] })
  } catch (err) {
    self.postMessage({ error: err instanceof Error && /[\u3400-\u9fff]/.test(err.message)
      ? err.message : '读取失败，请确认文件完整，或使用 UTF-8 的 TeX 源码。' })
  }
}
