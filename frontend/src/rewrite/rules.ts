import type { Options } from './client'

type Rule = { id: string; title: string; detail: string; example: string; deep?: boolean }

export const rules: Rule[] = [
  { id: 'inline', title: '直接返回表达式', detail: '省去只用于返回的临时变量。', example: 'return a + b' },
  { id: 'boolean', title: '简化布尔返回', detail: '将返回真假的两个分支合成一个判断。', example: 'return x > 0' },
  { id: 'range', title: '精简 range 参数', detail: '省略默认起点 0 和步长 1。', example: 'range(0, n, 1) → range(n)' },
  { id: 'update', title: '简化循环更新', detail: '将循环计数器的加减改成复合赋值。', example: 'i = i + 2 → i += 2' },
  { id: 'slice', title: '合并连续位段', detail: '合并同一输入总线上按降序相邻的位段。', example: '{a[7:4], a[3:0]} → a[7:0]' },
  { id: 'repeat', title: '压缩重复拼接', detail: '使用 Verilog 的重复拼接运算符。', example: '{s, s, s, s} → {4{s}}' },
  { id: 'choice', title: '合并条件返回', detail: '两个分支各返回一个值时，改用条件表达式。', example: 'return a > b ? a : b', deep: true },
  { id: 'guards', title: '合并嵌套判断', detail: '按原顺序判断两个条件，减少一层嵌套。', example: 'if ((x > 0) && (y > 0))', deep: true },
  { id: 'collect', title: '生成列表推导式', detail: '将创建空列表、逐项追加并返回的简单循环合并。', example: 'return [i * i for i in range(n)]', deep: true },
]

export function selectedRules(value: Options, available: string[]) {
  const selected = value.refactors.split(',')
  return rules.filter(rule => available.includes(rule.id) && value.strength !== 'light'
    && (!rule.deep || value.strength === 'deep') && (value.refactors === 'all' || selected.includes(rule.id)))
}

export function readRefactors(headers: Headers) {
  const counts = JSON.parse(headers.get('X-Refactor-Counts') ?? '{}')
  const lines = JSON.parse(headers.get('X-Refactor-Lines') ?? '[]')
  const summary = rules.filter(({ id }) => Number.isSafeInteger(counts?.[id]) && counts[id] > 0)
    .map(({ id, title }) => ({ title, count: Number(counts[id]) }))
  const byLine = new Map<number, string[]>()
  if (Array.isArray(lines)) {
    for (const pair of lines) {
      if (!Array.isArray(pair) || !Number.isSafeInteger(pair[0]) || pair[0] < 1) continue
      const rule = rules.find(r => r.id === pair[1])
      if (rule) byLine.set(pair[0], [...(byLine.get(pair[0]) ?? []), rule.title])
    }
  }
  return { summary, byLine, total: summary.reduce((sum, rule) => sum + rule.count, 0) }
}
