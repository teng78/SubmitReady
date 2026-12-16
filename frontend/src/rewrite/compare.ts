export type Change = { line: number; before: string; revisedLine?: number; after?: string }
export const previewLimit = 300

// The engine only changes lines in place or drops entire comment lines.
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
