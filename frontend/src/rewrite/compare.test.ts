import { expect, it } from 'vitest'
import { changedRows, groupChanges } from './compare'

it('aligns remaining lines after standalone comments are removed', () => {
  const before = 'def add(a, b):\r\n    # 求和\r\n    ans=a+b\r\n    # 返回结果\r\n    return ans\r\n'
  const after = 'def add(a, b):\r\n    ans = a + b\r\n    return ans\r\n'
  expect(changedRows(before, after, [2, 4])).toEqual([
    { line: 2, before: '    # 求和' },
    { line: 3, before: '    ans=a+b', revisedLine: 2, after: '    ans = a + b' },
    { line: 4, before: '    # 返回结果' },
  ])
})

it('keeps an inline edit distinct from an entire line deletion', () => {
  expect(changedRows('x=a+b # 求和\n\nx=1', 'x=a+b\n\nx=1', [])).toEqual([
    { line: 1, before: 'x=a+b # 求和', revisedLine: 1, after: 'x=a+b' },
  ])
})

it('bounds very long comparisons without inventing extra edits', () => {
  const before = '# 求和\nx=a+b\n'.repeat(400)
  const deleted = Array.from({length:301}, (_,i) => 2*i+1)
  const result = changedRows(before, 'x=a+b\n'.repeat(400), deleted)
  expect(result).toHaveLength(301)
  expect(result.at(-1)).toEqual({line:601, before:'# 求和'})
})

it('keeps merged lines together and shows the result after the complete original block', () => {
  const rows = changedRows('if x:\n    return True\nreturn False\na=1', 'return bool(x)\na = 1', [2, 3])
  const groups = groupChanges(rows, new Map([[1, ['简化布尔返回']]]))
  expect(groups.map(g => g.rows.map(r => r.line))).toEqual([[1, 2, 3], [4]])
  expect(groups[0].labels).toEqual(['简化布尔返回'])
  expect(groups[0].rows[0].after).toBe('return bool(x)')
  expect(groups[1].labels).toEqual([])
})
