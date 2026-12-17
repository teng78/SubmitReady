export type Change = { line: number; before: string; revisedLine?: number; after?: string }
export const previewLimit = 300

// The engine can collapse statements and remove standalone comments.
// Follow the actual deletions so identical adjacent lines also align correctly.
export function changedRows(original: string, edited: string, removedLines: number[]) {
  const before = original.split(/\r?\n/)
  const after = edited.split(/\r?\n/)
  const removed = new Set(removedLines)
  const changes: Change[] = []
  let next = 0
  for (let i = 0; i < before.length && changes.length <= previewLimit; i++) {
    const line = i + 1
    if (removed.has(line)) {
      changes.push({ line, before: before[i] })
      continue
    }
    if (before[i] !== after[next]) {
      changes.push({ line, before: before[i], revisedLine: next + 1, after: after[next] })
    }
    next++
  }
  return changes
}

// Display all lines consumed by a rewrite before its replacement.
export function groupChanges(changes: Change[], byLine: Map<number, string[]>) {
  const groups: { rows: Change[]; labels: string[] }[] = []
  for (const row of changes.slice(0, previewLimit)) {
    const previous = groups.at(-1)
    const labels = byLine.get(row.line) ?? []
    if (previous?.labels.length && !labels.length && row.revisedLine === undefined &&
      previous.rows.at(-1)?.line === row.line - 1) {
      previous.rows.push(row)
    } else {
      groups.push({ rows: [row], labels })
    }
  }
  return groups
}
