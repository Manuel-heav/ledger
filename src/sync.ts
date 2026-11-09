import { Batch, ensure, replay } from './book'
export type RecordRow = { batch: Batch; revision: number | null }
export interface Remote {
  pull(after: number): Promise<RecordRow[]>
  push(batch: Batch, base: number): Promise<number>
}
// PostgreSQL jsonb can return object keys in a different order.
function canonical(batch: Batch) {
  return JSON.stringify(batch, (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, value[k]]),
    )
  })
}
export function merge(local: RecordRow[], incoming: RecordRow[]) {
  const confirmed = local.filter((r) => r.revision !== null)
  const pending = new Map(local.filter((r) => r.revision === null).map((r) => [r.batch.id, r.batch]))
  const known = new Set(confirmed.map((r) => r.batch.id))
  for (const row of incoming) {
    ensure(
      row.revision === confirmed.length + 1 && !known.has(row.batch.id),
      'Unexpected cloud revision',
    )
    const draft = pending.get(row.batch.id)
    if (draft) ensure(canonical(draft) === canonical(row.batch), 'Different records have the same ID')
    confirmed.push(row)
    known.add(row.batch.id)
  }
  const queue = local.filter((r) => r.revision === null && !known.has(r.batch.id))
  const result = confirmed.concat(queue)
  replay(result.map((r) => r.batch))
  return result
}
// Push only after validating the combined history. A concurrent writer makes the
// expected revision stale, in which case the next pass pulls and rebases again.
export async function synchronize(
  local: RecordRow[],
  remote: Remote,
  save: (rows: RecordRow[]) => void,
) {
  const cloud = await remote.pull(local.filter((r) => r.revision !== null).length)
  if (!cloud.length && !local.some((r) => r.revision === null)) return local
  let rows: RecordRow[]
  try {
    rows = merge(local, cloud)
  } catch (err) {
    throw Error('Conflict. Local changes retained. ' + (err as Error).message)
  }
  if (cloud.length) save(rows)
  let base = rows.filter((r) => r.revision !== null).length
  for (const row of rows.filter((r) => r.revision === null)) {
    const next = await remote.push(row.batch, base)
    ensure(next === base + 1, 'Cloud changed. Retry sync.')
    base = next
    rows = rows.map((r) => (r.batch.id === row.batch.id ? { ...r, revision: next } : r))
    save(rows)
  }
  return rows
}
