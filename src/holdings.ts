import { Account, Book, Leg, accounts, balance, key, sum } from './book'

const positive = (n: bigint) => (n > 0n ? n : 0n)
const max = (a: bigint, b: bigint) => (a > b ? a : b)

// A read-only projection, never a posting or a constraint on spending. Each
// tracked santim is visible from both ends of an owner / location pair.
export function traceHoldings(b: Book) {
  const pairs = new Map<string, Map<string, bigint>>()
  const balances = new Map<string, bigint>()
  const held = (id: string) => balances.get(id) ?? 0n
  function links(id: string) {
    let row = pairs.get(id)
    if (!row) {
      row = new Map()
      pairs.set(id, row)
    }
    return row
  }
  function set(a: string, z: string, n: bigint) {
    if (n > 0n) {
      links(a).set(z, n)
      links(z).set(a, n)
    } else {
      links(a).delete(z)
      links(z).delete(a)
    }
  }
  const get = (a: string, z: string) => pairs.get(a)?.get(z) ?? 0n
  function uncertainOutflow(id: string, n: bigint) {
    // The shortfall could have consumed any of the other tracked portions.
    if (n > 0n) for (const [other, value] of links(id)) set(id, other, value - n)
  }
  function transfer(from: string, to: string, n: bigint) {
    // If one person owns the whole bank, a bank transfer follows that
    // person. With mixed funds, carry only what could not have stayed.
    // The same rule applies to owner transfers, loans and repayments.
    const left = positive(held(from) - n)
    for (const [other, value] of links(from)) {
      set(from, other, value - n)
      const moved = positive(value - left - positive(-held(to)))
      if (moved) set(to, other, get(to, other) + moved)
    }
  }
  function payment(legs: Leg[]) {
    const owner = legs.find((l) => b.accounts.get(l.id)?.side === 'owner')!.id
    let shortfall = 0n
    for (const l of legs) {
      if (l.id === owner) continue
      const delta = BigInt(l.delta),
        current = get(owner, l.id)
      if (delta > 0n) {
        // A deposit first covers any deficit. When split, avoid assuming
        // which location paid down the owner's negative balance.
        const deficit = positive(max(-held(owner), -held(l.id)))
        set(owner, l.id, current + positive(delta - deficit))
      } else {
        set(owner, l.id, current + delta)
        const excess = positive(-delta - current)
        uncertainOutflow(l.id, excess)
        shortfall += excess
      }
    }
    uncertainOutflow(owner, shortfall)
  }
  function post(legs: Leg[]) {
    for (const l of legs) balances.set(l.id, held(l.id) + BigInt(l.delta))
  }
  // Treat independent opening amounts as unassigned. Replacements take
  // their effective date, so reversing a transfer restores its prior links.
  const entries = b.entries.filter((e) => e.kind !== 'reversal' && !b.reversed.has(e.id))
  for (const e of entries) if (e.kind === 'opening') post(e.legs)
  for (const e of entries.sort((a, z) => a.at.localeCompare(z.at))) {
    if (e.kind === 'opening') continue
    const main = e.legs.filter((l) => !l.fee),
      fees = e.legs.filter((l) => l.fee)
    if (e.kind === 'banks' || e.kind === 'owners')
      transfer(main[0].id, main[1].id, BigInt(main[1].delta))
    else payment(main)
    post(main)
    if (fees.length) {
      payment(fees)
      post(fees)
    }
  }
  // A reservation is a floor, never additional money. If it displaces
  // other links, remove uncertain portions without picking a winner.
  for (const [pair, n] of b.allocations) {
    const [owner, location] = pair.split('/')
    set(owner, location, max(n, get(owner, location)))
  }
  const excess = new Map<string, bigint>()
  for (const [id, row] of pairs)
    excess.set(id, positive(sum([...row.values()]) - positive(balance(b, id))))
  for (const [owner, row] of pairs) {
    if (b.accounts.get(owner)?.side !== 'owner') continue
    for (const [location, n] of row) {
      const reserved = b.allocations.get(key(owner, location)) ?? 0n
      set(owner, location, max(reserved, n - max(excess.get(owner)!, excess.get(location)!)))
    }
  }
  // In a balanced, nonnegative book, the rest of this person's money
  // cannot exceed the room at all OTHER locations. Use only this minimum.
  // Compute it on demand, without materializing an owners × accounts grid.
  const room = new Map<string, bigint>()
  let owned = 0n,
    stored = 0n,
    nonnegative = true
  for (const a of b.accounts.values()) {
    const free = balance(b, a.id) - sum([...links(a.id).values()])
    room.set(a.id, free)
    if (free < 0n) nonnegative = false
    if (a.side === 'owner') owned += free
    else stored += free
  }
  const balanced = nonnegative && owned === stored
  function at(a: string, z: string) {
    const inferred = balanced ? positive(room.get(a)! + room.get(z)! - stored) : 0n
    return { amount: get(a, z) + inferred, inferred }
  }
  return { at, balanced }
}

export function holdings(b: Book, account: Account, trace = traceHoldings(b)) {
  const owner = account.side === 'owner'
  const rows = accounts(b, owner ? 'storage' : 'owner')
    .map((other) => {
      const pair = owner ? key(account.id, other.id) : key(other.id, account.id)
      const { amount, inferred } = trace.at(account.id, other.id)
      const reserved = b.allocations.get(pair) ?? 0n
      return { other, amount, reserved, inferred, traced: amount - reserved - inferred }
    })
    .sort((a, z) =>
      a.amount === z.amount ? a.other.name.localeCompare(z.other.name) : a.amount > z.amount ? -1 : 1,
    )
  const total = balance(b, account.id)
  const located = sum(rows.map((r) => r.amount))
  return { total, located, unassigned: total - located, balanced: trace.balanced, rows }
}
