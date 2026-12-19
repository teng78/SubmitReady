import type { Options, Output } from './style'

export type Job = { file: File; options: Options; excluded: number[] }
export type Result = Omit<Output, 'bytes'> & {
  blob: Blob; url: string; excluded: number[]; changed: number
}

export const extensions = ['.tex', '.latex', '.xelatex', '.pdf']
export const isReport = (name: string) => extensions.some(ext => name.toLowerCase().endsWith(ext))
export const isPdf = (name: string) => /\.pdf$/i.test(name)

export function validate(file: File) {
  if (!isReport(file.name)) return '请选择 TeX 源码或文字版 PDF。'
  if (!file.size) return '文件为空，请重新选择。'
  const max = isPdf(file.name) ? 20 : 2
  if (file.size > max * 1024 * 1024) return '文件过大，请选择不超过 ' + max + ' MB 的文件。'
}

export function exampleReport() {
  const source = String.raw`\documentclass[UTF8]{ctexart}
\begin{document}
\section{RC 电路的阶跃响应}
在本次实验中，我们使用示波器对电容两端的电压进行了测量。

值得注意的是，稳态电压为 $4.98\,\mathrm{V}$。
通过本次实验，我们可以清晰地看到，电压在充电初期上升较快，随后逐渐趋于稳定。
\[
u_C(t) = U(1-e^{-t/RC})
\]
综上所述，我们测得时间常数为 $1.02\,\mathrm{ms}$，相对误差为 $2.0\%$。
我认为，误差可能来自电容实际值与标称值的偏差。

通过本次实验，我受益匪浅。
\end{document}
`
  return new File([source], 'RC 电路实验.tex', { type: 'text/plain' })
}

export async function runReport(job: Job, signal: AbortSignal): Promise<Omit<Result, 'url'>> {
  const worker = new Worker(new URL('./report.worker.ts', import.meta.url), { type: 'module' })
  try {
    const output = await new Promise<Output>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      worker.onerror = () => reject(new Error('报告处理模块未能运行，请刷新页面后重试。'))
      worker.onmessage = ({ data }: MessageEvent<Output | { error: string }>) => {
        if ('error' in data) reject(new Error(data.error))
        else resolve(data)
      }
      worker.postMessage(job)
    })
    const { bytes, rows, warnings } = output
    const blob = new Blob([new Uint8Array(bytes)], { type: isPdf(job.file.name) ? 'application/pdf' : 'application/x-tex' })
    const changed = rows.filter(r => r.before !== r.after && !job.excluded.includes(r.id)).length
    return { blob, rows, warnings, excluded: job.excluded, changed }
  } finally { worker.terminate() }
}
