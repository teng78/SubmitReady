import { expect, it } from 'vitest'
import { highlights } from './changes'

it('逐句标出局部改动，原句、标点和跨行内容可以完整重建', () => {
  const before = '综上所述，我还有疑问。\n读到这里，我不禁陷入了深深的思考。📙'
  const after = '我还有疑问。\n读到这里，我陷入了沉思。📖'
  const chunks = highlights(before, after)
  expect(chunks.map(c => c.before)).toEqual(['综上所述，', '不禁陷入了深深的思考', '📙'])
  expect(chunks.map(c => c.start + c.before + c.end).join('')).toBe(before)
  expect(chunks.map(c => c.start + c.after + c.end).join('')).toBe(after)
  expect(highlights('无。', '无。增补。')[0].after).toBe('增补。')
})
