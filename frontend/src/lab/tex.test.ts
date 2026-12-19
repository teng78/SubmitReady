import { expect, it } from 'vitest'
import { defaults } from './style'
import { rewriteTex } from './tex'

const encode = (s: string) => new TextEncoder().encode(s)
const decode = (b: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b)
const fixture = String.raw`\documentclass{ctexart}
% \begin{document}
\title{我们使用示波器}
\newcommand{\foo}[1]{我们测得#1}
\begin{document}
\section{我们记录了数据}
综上所述，我们测得 $U=5\,\mathrm{V}$，误差为 2\%。% 我们测得
\label{我们测得}\cite[见{综上所述，我们测得}]{lab}\ref{fig}
\begin{align*}
\text{我们测得} &= 5
\end{align*}
\begin{table}\begin{tabular}{cc}我们测得 & 2\\\end{tabular}\end{table}
\begin{lstlisting}[language=C]
printf("我们测得");
\end{lstlisting}
\verb|综上所述，我们测得| \( \text{我们测得} \)
\begin{itemize}\item 我们记录了波形。\end{itemize}
\end{document}
我们测得。`

it('只处理正文，保留 BOM、换行、指令、注释、表格、代码、行内及跨行数学环境', () => {
  const input = '\ufeff' + fixture.replaceAll('\n', '\r\n')
  const result = rewriteTex(encode(input), defaults)
  expect(decode(result.bytes)).toBe(input.replace('综上所述，我们测得 $', '测得 $').replace('我们记录了波形', '记录了波形'))
  expect(result.rows.filter(row => row.before !== row.after).map(row => row.where)).toEqual(['第 7 行', '第 17 行'])
  expect(decode(rewriteTex(encode(input), defaults, result.rows.map(row => row.id)).bytes)).toBe(input)
})
it('可处理独立章节并保留缺少闭合的公式', () => {
  const input = '我们测得电流。\n$$\n我们使用电表。'
  expect(decode(rewriteTex(encode(input), defaults).bytes)).toBe('测得电流。\n$$\n我们使用电表。')
})
it('拒绝二进制、损坏编码和空文本', () => {
  for (const input of [encode('abc\0'), encode('  '), new Uint8Array([0xff, 0xfe]), encode('%PDF-1.5\n')]) {
    expect(() => rewriteTex(input, defaults)).toThrow()
  }
})

it('保留复核所需的行内测量值和公式上下文', () => {
  const input = '我们测得电压为 $4.98\\,\\mathrm{V}$。误差为 2\\%。'
  const { rows } = rewriteTex(encode(input), defaults)
  expect(rows[0].before).toBe(input)
  expect(rows[0].after).toBe(input.slice(2))
})
it('保护公式两侧的比较对象，复核读数方向但不改写公式', () => {
  const text = '我们测得电压为 $4.9 V$，实验组测得电压为 $5.0 V$。\n电压从 $4.8\\,\\mathrm{V}$ 降至 $5.2\\,\\mathrm{V}$。'
  const result = rewriteTex(new TextEncoder().encode(text), defaults)
  expect(new TextDecoder().decode(result.bytes)).toBe(text)
  expect(result.rows.find(r => r.where === '第 2 行')?.notes.join()).toContain('方向')
})
it('保留跨公式和跨行的直接引文，后面的正常文字仍然处理', () => {
  const s = '记录原文为“读数正常，我们测得 $4.98 V$。”\n“下一次，\n我们记录了电流。”\n我们记录了电压。'
  expect(decode(rewriteTex(encode(s), defaults).bytes)).toBe(s.replace('我们记录了电压。', '记录了电压。'))
})
it.each([
  '对照组测得电压为 5.1 V，\n我们测得电压为 4.8 V。',
  '我们测得电压为 4.8 V，\n对照组测得电压为 5.1 V。',
])('跨行对比中保留测量主体 %s', s => {
  expect(decode(rewriteTex(encode(s), defaults).bytes)).toBe(s)
})
