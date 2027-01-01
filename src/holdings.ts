import type { Account, Book, Entry, Leg } from './book'
import { accounts, balance, key, sum } from './balances'

const positive = (n: bigint) => (n > 0n ? n : 0n)
const max = (a: bigint, b: bigint) => (a > b ? a : b)

// A read-only projection, never a posting or a constraint on spending. Each
// tracked santim is visible from both ends of an owner / location pair.
function projection(b: Book) {
  let pairs = new Map<string, Map<string, bigint>>()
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
  function transfer(from: string, to: string, n: bigint, fixed?: string, prior = 0n) {
    if (fixed) {
      // The selected person (or location) stays fixed. A choice can
      // identify previously pooled funds. Never create a negative share.
      const was = get(from, fixed)
      set(from, fixed, was - n)
      const added = positive(n - positive(-held(to)))
      // An existing reservation belongs to the pre-transfer balance. A
      // reservation made later may instead cover the new funds themselves.
      set(to, fixed, max(prior, get(to, fixed)) + added)
      return
    }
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
  function apply(e: Entry) {
    if (e.kind === 'opening') return post(e.legs)
    const main = e.legs.filter((l) => !l.fee),
      fees = e.legs.filter((l) => l.fee)
    if (e.kind === 'banks' || e.kind === 'owners')
      transfer(
        main[0].id,
        main[1].id,
        BigInt(main[1].delta),
        e.transferOwner ?? e.transferStorage,
        b.reservedAtCredit.get(e.id),
      )
    else payment(main)
    post(main)
    if (fees.length) {
      payment(fees)
      post(fees)
    }
  }
  function snapshot() {
    // Overlay current reservations on a copy. Reservations must not change
    // the running history when they are later edited or released.
    const raw = pairs
    pairs = new Map([...raw].map(([id, row]) => [id, new Map(row)]))
    // A reservation is a floor, never additional money. If it displaces
    // other links, remove uncertain portions without picking a winner.
    for (const [pair, n] of b.allocations) {
      const [owner, location] = pair.split('/')
      set(owner, location, max(n, get(owner, location)))
    }
    const excess = new Map<string, bigint>()
    for (const [id, row] of pairs) excess.set(id, positive(sum([...row.values()]) - positive(held(id))))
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
      const free = held(a.id) - sum([...links(a.id).values()])
      room.set(a.id, free)
      if (free < 0n) nonnegative = false
      if (a.side === 'owner') owned += free
      else stored += free
    }
    const balanced = nonnegative && owned === stored
    const result = pairs
    pairs = raw
    function at(a: string, z: string) {
      const inferred = balanced ? positive(room.get(a)! + room.get(z)! - stored) : 0n
      const current = result.get(a)?.get(z) ?? 0n
      const x = positive(room.get(a) ?? 0n),
        y = positive(room.get(z) ?? 0n)
      const maximum = current + (x < y ? x : y)
      return { amount: current + inferred, inferred, maximum }
    }
    return { at, balanced }
  }
  return { apply, snapshot }
}

// Replay normally advances in journal order. Only backdating, opening
// balances and reversals require rebuilding the earlier part of the trace.
export function holdingTracker(b: Book) {
  let state = projection(b),
    cursor = 0,
    last = ''
  function through(at?: string) {
    const next = b.entries.slice(cursor)
    let rebuild = !!at && at < last
    for (const e of next) {
      if (e.undo || e.kind === 'opening' || e.at < last || (at && e.at > at)) rebuild = true
      last = e.at
    }
    if (rebuild) {
      state = projection(b)
      const active = b.entries.filter((e) => !e.undo && !b.reversed.has(e.id))
      for (const e of active) if (e.kind === 'opening') state.apply(e)
      const ordered = active
        .filter((e) => e.kind !== 'opening' && (!at || e.at <= at))
        .sort((a, z) => a.at.localeCompare(z.at))
      for (const e of ordered) state.apply(e)
      last = ordered.at(-1)?.at ?? ''
    } else {
      for (const e of next) state.apply(e)
    }
    cursor = b.entries.length
    const snapshot = state.snapshot()
    if (at) {
      cursor = 0
      last = ''
      state = projection(b)
    }
    return snapshot
  }
  return through
}

export function traceHoldings(b: Book) {
  return holdingTracker(b)()
}

export function transferFunds(
  b: Book,
  trace: ReturnType<typeof traceHoldings>,
  source: string,
  fixed: string,
) {
  const owner = b.accounts.get(source)?.side === 'owner'
  const reserve = b.allocations.get(owner ? key(source, fixed) : key(fixed, source)) ?? 0n
  const { amount, maximum } = trace.at(source, fixed)
  return { known: positive(amount - reserve), limit: positive(maximum - reserve), reserve }
}

export function checkTransfer(b: Book, e: Entry, tracker: ReturnType<typeof holdingTracker>) {
  const bank = e.kind === 'banks'
  const id = bank ? e.transferOwner : e.transferStorage
  const account = typeof id === 'string' ? b.accounts.get(id) : undefined
  if (
    !account ||
    account.archived ||
    !(bank || e.kind === 'owners') ||
    (bank
      ? e.transferStorage !== undefined || account.side !== 'owner'
      : e.transferOwner !== undefined || account.side !== 'storage')
  )
    throw Error('Select an active owner for bank transfers or an active location for owner transfers')
  const [from, to] = e.legs.filter((l) => !l.fee)
  const amount = BigInt(to.delta)
  const fee = e.legs.filter((l) => l.fee)
  const same = fee.some((l) => l.id === from.id) && fee.some((l) => l.id === account.id)
  const needed = amount + (same ? -BigInt(fee[0].delta) : 0n)
  const check = (trace: ReturnType<typeof traceHoldings>) => {
    const { limit } = transferFunds(b, trace, from.id, account.id)
    if (needed > limit)
      throw Error(
        'Insufficient funds for this owner at this location. Check the amount, fees and reservations.',
      )
  }
  check(tracker())
  if (b.entries.some((x) => x.at > e.at && !x.undo && !b.reversed.has(x.id))) check(tracker(e.at))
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
