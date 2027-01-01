import { sum, accounts, balance, total, key, reserved } from './balances'
import { holdingTracker, checkTransfer } from './holdings'

// All amounts on disk and over the wire are signed decimal strings of santim.
// Normal balances are positive: assets are debit-normal, owners credit-normal.
export type Side = 'owner' | 'storage'
export type Account = {
  type: 'account'
  id: string
  side: Side
  name: string
  color: string
  initials: string
  institution: string
  mask: string
  category: 'Bank' | 'Wallet' | 'Cash' | 'Owner'
  archived: boolean
  version: number
}
export type Destination = { receiverBank?: string; receiverAccount?: string }
export type Listing = { type: 'contact' | 'method'; name: string; id: string } & Destination
export type LoanEvent =
  | { type: 'issue'; lenderContact: string; borrowerContact: string; date: string; due?: string }
  | { type: 'repay'; loanId: string; date: string }
export type Loan = {
  id: string
  lender: string
  borrower: string
  lenderContact: string
  borrowerContact: string
  date: string
  due?: string
  principal: bigint
  paid: bigint
  repayments: string[]
}
export type Kind =
  'deposit' | 'withdrawal' | 'owners' | 'banks' | 'adjustment' | 'fee' | 'opening' | 'reversal'
export const labels: Record<Kind, string> = {
  deposit: 'Received',
  withdrawal: 'Sent',
  owners: 'Owner transfer',
  banks: 'Bank transfer',
  adjustment: 'Correction',
  fee: 'Bank fee',
  opening: 'Opening balance',
  reversal: 'Reversal',
}
export interface Leg {
  id: string
  delta: string
  fee?: boolean
}
export interface Entry extends Destination {
  type: 'entry'
  id: string
  kind: Kind
  at: string
  legs: Leg[]
  note: string
  party: string
  // A payment keeps its own snapshot even after later sends to this contact.
  rememberReceiver?: boolean
  // Attribution is separate from postings. It never moves money on the other ledger.
  transferOwner?: string
  transferStorage?: string
  loan?: LoanEvent
  contact?: string
  method: string
  ref: string
  receipt?: string
  undo?: string
  replaces?: string
}
export type Allocation = {
  type: 'allocation'
  owner: string
  storage: string
  value: string
  before: string
}
export type Check = { type: 'check'; storage: string; value: string; at: string; expected: string }
export type Line = { date: string; value: string; note: string; match?: string }
export type Statement = { type: 'statement'; storage: string; at: string; lines: Line[]; id: string }
export type Change = Account | Listing | Entry | Allocation | Check | Statement
export type Batch = { id: string; at: string; changes: Change[] }
export type Book = {
  accounts: Map<string, Account>
  balances: Map<string, bigint>
  entries: Entry[]
  index: Map<string, Entry>
  reversed: Set<string>
  checks: Map<string, Check>
  allocations: Map<string, bigint>
  // Derived during replay, never written back into the journal.
  reservedAtCredit: Map<string, bigint>
  loans: Map<string, Loan>
  contacts: Listing[]
  methods: Listing[]
  statements: Statement[]
  refs: Set<string>
  ids: Set<string>
}
export const clearing = 'clearing'
export function ensure(test: unknown, why: string): asserts test {
  if (!test) throw Error(why)
}
export function parse(raw: string) {
  const parts = /^([+-]?)\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*([kKmM]?)$/.exec(raw.trim())
  ensure(parts, 'Enter a valid amount, for example 1,250.50')
  const places = ({ k: 5, m: 8 } as Record<string, number>)[parts[4].toLowerCase()] ?? 2
  const digits = (parts[3] ?? '').replace(/0+$/, '')
  ensure(digits.length <= places, 'Amount has fractions smaller than 0.01 ETB')
  return BigInt(parts[2].replace(/,/g, '') + digits.padEnd(places, '0')) * (parts[1] === '-' ? -1n : 1n)
}
export function format(x: bigint | string, group = true) {
  const n = BigInt(x),
    s = (n < 0n ? -n : n).toString().padStart(3, '0')
  return (
    (n < 0n ? '-' : '') +
    (group ? s.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : s.slice(0, -2)) +
    '.' +
    s.slice(-2)
  )
}
export const abs = (n: bigint) => (n < 0n ? -n : n)
export const day = (d: Date | string) => {
  const v = new Date(d)
  return [
    v.getFullYear(),
    String(v.getMonth() + 1).padStart(2, '0'),
    String(v.getDate()).padStart(2, '0'),
  ].join('-')
}
export const validDate = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && day(s + 'T12:00:00') === s
export { sum, accounts, balance, total, key, reserved } from './balances'
export const change = (e: Entry, id: string) =>
  sum(e.legs.filter((l) => l.id === id).map((l) => BigInt(l.delta)))
export const net = (b: Book, e: Entry, side: Side) =>
  sum(e.legs.filter((l) => b.accounts.get(l.id)?.side === side).map((l) => BigInt(l.delta)))
export const leg = (id: string, amount: bigint, fee = false): Leg => ({
  id,
  delta: String(amount),
  ...(fee ? { fee: true } : {}),
})
export function journal(id: string, kind: Kind, legs: Leg[], fields: Partial<Entry> = {}): Entry {
  return {
    note: '',
    party: '',
    method: '',
    ref: '',
    at: new Date().toISOString(),
    ...fields,
    type: 'entry',
    kind,
    id,
    legs,
  }
}
export function receiverDetails(kind: Kind, bank: string, account: string) {
  if (kind !== 'withdrawal') return {}
  return {
    ...(bank.trim() && { receiverBank: bank.trim() }),
    ...(account.trim() && { receiverAccount: account.trim() }),
  }
}
export function maskedAccount(account: string) {
  const compact = account.replace(/[\s-]/g, '')
  return compact.length > 4 ? '•••• ' + compact.slice(-4) : '••••'
}
export function opening(id: string, a: Account, value: bigint) {
  return journal(id, 'opening', [leg(a.id, value), leg(clearing, a.side === 'owner' ? value : -value)])
}
export function inverse(id: string, e: Entry, note: string) {
  return journal(
    id,
    'reversal',
    e.legs.map((l) => leg(l.id, -BigInt(l.delta), l.fee)),
    { undo: e.id, note, party: e.party, contact: e.contact, method: e.method },
  )
}
export function blank(): Book {
  return {
    accounts: new Map(),
    balances: new Map(),
    entries: [],
    index: new Map(),
    reversed: new Set(),
    checks: new Map(),
    allocations: new Map(),
    reservedAtCredit: new Map(),
    loans: new Map(),
    contacts: [],
    methods: [],
    statements: [],
    refs: new Set(),
    ids: new Set(),
  }
}
const canonical = (s: string) => typeof s === 'string' && /^(0|-?[1-9]\d*)$/.test(s)
export function entryLabel(e: Entry) {
  return e.loan ? (e.loan.type === 'issue' ? 'Loan' : 'Loan repayment') : labels[e.kind]
}
export function loanId(e: Entry) {
  return e.loan?.type === 'repay' ? e.loan.loanId : e.loan ? e.id : undefined
}
export const remaining = (b: Book, loan: Loan) =>
  b.reversed.has(loan.id) ? 0n : loan.principal - loan.paid
export function loanStatus(b: Book, loan: Loan, today = day(new Date())) {
  if (b.reversed.has(loan.id)) return 'Reversed'
  if (!remaining(b, loan)) return 'Paid'
  if (loan.due && loan.due < today) return 'Overdue'
  return loan.paid ? 'Partly paid' : 'Open'
}

// A loan is a tagged owner transfer. Its amount and direction come exclusively
// from the two balanced postings. A reversal adjusts the same projection.
function postLoan(b: Book, e: Entry) {
  const original = e.undo ? b.index.get(e.undo) : undefined
  const event = original?.loan ?? e.loan
  if (!event) return
  ensure(
    !e.loan ||
      (e.kind === 'owners' && !e.replaces && e.legs.length === 2 && e.legs.every((l) => !l.fee)),
    'Loans must transfer ownership only',
  )
  ensure(typeof event.date === 'string' && validDate(event.date), 'Invalid loan date')
  const source = original ?? e
  const [from, to] = source.legs
  const amount = BigInt(to.delta)
  if (event.type === 'issue') {
    if (original) {
      ensure(!b.loans.get(source.id)?.paid, 'Reverse the repayments before reversing this loan')
      return
    }
    ensure(
      event.lenderContact !== event.borrowerContact &&
        [event.lenderContact, event.borrowerContact].every((id) => b.contacts.some((c) => c.id === id)),
      'Choose two different contacts',
    )
    ensure(
      event.due === undefined ||
        (typeof event.due === 'string' && validDate(event.due) && event.due >= event.date),
      'The due date cannot precede the loan',
    )
    b.loans.set(e.id, {
      id: e.id,
      lender: from.id,
      borrower: to.id,
      lenderContact: event.lenderContact,
      borrowerContact: event.borrowerContact,
      date: event.date,
      due: event.due,
      principal: amount,
      paid: 0n,
      repayments: [],
    })
  } else {
    ensure(event.type === 'repay', 'Unknown loan activity')
    const loan = b.loans.get(event.loanId)
    ensure(loan && !b.reversed.has(loan.id), 'Select an active loan')
    ensure(
      from.id === loan.borrower && to.id === loan.lender,
      'Repayment must go from borrower to lender',
    )
    ensure(event.date >= loan.date, 'Repayment cannot precede the loan')
    const paid = loan.paid + (original ? -amount : amount)
    ensure(paid >= 0n && paid <= loan.principal, 'Repayment exceeds the outstanding loan')
    b.loans.set(loan.id, {
      ...loan,
      paid,
      repayments: original ? loan.repayments : [...loan.repayments, e.id],
    })
  }
  if (!original)
    ensure(
      amount <= balance(b, from.id) - reserved(b, from.id),
      'The paying owner has insufficient unallocated funds',
    )
}
function post(b: Book, e: Entry, tracker: ReturnType<typeof holdingTracker>) {
  ensure(
    [e.note, e.party, e.method, e.ref].every((v) => typeof v === 'string') &&
      (e.rememberReceiver === undefined ||
        (typeof e.rememberReceiver === 'boolean' && e.kind === 'withdrawal')) &&
      [e.receiverBank, e.receiverAccount].every(
        (v) => v === undefined || (e.kind === 'withdrawal' && typeof v === 'string'),
      ) &&
      typeof e.at === 'string' &&
      new Date(e.at).toISOString() === e.at,
    'Invalid transaction metadata',
  )
  ensure(!e.receipt || /^[0-9a-f-]{36}$/i.test(e.receipt), 'Invalid receipt identifier')
  ensure(!b.index.has(e.id) && e.id && Number.isFinite(Date.parse(e.at)), 'Invalid or repeated entry')
  ensure(
    e.legs.every(
      (l) => canonical(l.delta) && l.delta !== '0' && (l.id === clearing || b.accounts.has(l.id)),
    ),
    'Missing account or zero amount',
  )
  const side = (l: Leg) => (l.id === clearing ? 'clearing' : b.accounts.get(l.id)?.side)
  const debit = (l: Leg) => BigInt(l.delta) * (side(l) === 'owner' ? -1n : 1n)
  const all = e.legs.filter((l) => !l.fee),
    fees = e.legs.filter((l) => l.fee)
  const own = all.filter((l) => side(l) === 'owner'),
    store = all.filter((l) => side(l) === 'storage')
  ensure(
    all.length >= 2 && sum(all.map(debit)) === 0n && sum(fees.map(debit)) === 0n,
    'Debits and credits must balance',
  )
  if (e.kind === 'reversal') {
    const target = b.index.get(e.undo ?? '')
    ensure(
      target && target.kind !== 'reversal' && !b.reversed.has(target.id) && e.note.trim(),
      'Already reversed or missing reason',
    )
    ensure(
      target.legs.length === e.legs.length &&
        target.legs.every(
          (l, i) =>
            l.id === e.legs[i].id &&
            !!l.fee === !!e.legs[i].fee &&
            BigInt(l.delta) === -BigInt(e.legs[i].delta),
        ),
      'Reversal must exactly offset original',
    )
    b.reversed.add(target.id)
    if (target.ref) b.refs.delete(target.ref.trim().toLowerCase())
  } else {
    ensure(!e.undo, 'Unexpected reversal link')
    ensure(!e.replaces || b.reversed.has(e.replaces), 'Missing reversal')
    ensure(
      e.legs.every((l) => !b.accounts.get(l.id)?.archived),
      'Restore the archived account first',
    )
    ensure(
      !fees.length ||
        (fees.length === 2 &&
          fees.some((l) => side(l) === 'owner') &&
          fees.some((l) => side(l) === 'storage') &&
          fees.every((l) => BigInt(l.delta) < 0n)),
      'Select a fee owner and bank',
    )
    ensure(new Set(all.map((l) => l.id)).size === all.length, 'Choose distinct accounts')
    if (e.kind === 'opening') {
      ensure(
        all.length === 2 &&
          all[1].id === clearing &&
          !fees.length &&
          !b.entries.some(
            (x) => x.kind === 'opening' && x.legs[0].id === all[0].id && !b.reversed.has(x.id),
          ),
        'Opening balance already recorded',
      )
    } else {
      ensure(own.length + store.length === all.length, 'Invalid clearing entry')
      if (e.kind === 'banks' || e.kind === 'owners') {
        ensure(
          all.length === 2 &&
            (e.kind === 'banks' ? store : own).length === 2 &&
            BigInt(all[0].delta) < 0n,
          'Choose two accounts on the same ledger',
        )
      } else {
        ensure(
          ['deposit', 'withdrawal', 'adjustment', 'fee'].includes(e.kind) &&
            own.length === 1 &&
            store.length >= 1,
          'Choose an owner and where funds are held',
        )
        const sign =
          e.kind === 'deposit' ? 1n : e.kind === 'adjustment' && BigInt(own[0].delta) > 0n ? 1n : -1n
        ensure(
          all.every((l) => BigInt(l.delta) * sign > 0n),
          'Split amounts must be positive and add up to the total',
        )
        if (e.kind === 'adjustment') ensure(e.note.trim(), 'Describe why the correction is needed')
      }
    }
    if (e.ref.trim()) {
      const r = e.ref.trim().toLowerCase()
      ensure(!b.refs.has(r), 'This reference is already recorded')
      b.refs.add(r)
    }
  }
  if (e.transferOwner !== undefined || e.transferStorage !== undefined) {
    checkTransfer(b, e, tracker)
    const destination = e.transferOwner
      ? key(e.transferOwner, all[1].id)
      : key(all[1].id, e.transferStorage!)
    const prior = b.allocations.get(destination)
    if (prior) b.reservedAtCredit.set(e.id, prior)
  }
  postLoan(b, e)
  for (const l of e.legs) b.balances.set(l.id, balance(b, l.id) + BigInt(l.delta))
  b.index.set(e.id, e)
  b.entries.push(e)
}
// Mutate a private draft only. The caller publishes the result after durable commit.
function apply(b: Book, batch: Batch, tracker = holdingTracker(b)) {
  ensure(
    typeof batch.at === 'string' &&
      Number.isFinite(Date.parse(batch.at)) &&
      Array.isArray(batch.changes),
    'Invalid history record',
  )
  ensure(
    batch.id && batch.changes.length && !b.ids.has(batch.id),
    'Batch is empty or was already recorded',
  )
  b.ids.add(batch.id)
  for (const x of batch.changes) {
    switch (x.type) {
      case 'account': {
        const prev = b.accounts.get(x.id)
        ensure(
          x.id &&
            x.id !== clearing &&
            !x.id.includes('/') &&
            ['owner', 'storage'].includes(x.side) &&
            x.name.trim(),
          'Enter an account name',
        )
        ensure(
          /^#[0-9a-f]{6}$/i.test(x.color) &&
            typeof x.initials === 'string' &&
            typeof x.institution === 'string' &&
            typeof x.archived === 'boolean',
          'Invalid account details',
        )
        ensure(!x.mask || /^\d{1,4}$/.test(x.mask), 'Use only the last four digits')
        ensure(
          (!prev || prev.side === x.side) && x.version === (prev?.version ?? 0) + 1,
          'Account changed on another device',
        )
        ensure(
          !accounts(b, x.side).some(
            (a) => a.id !== x.id && a.name.trim().toLowerCase() === x.name.trim().toLowerCase(),
          ),
          'Use a distinct account nickname',
        )
        b.accounts.set(x.id, x)
        break
      }
      case 'method':
      case 'contact': {
        const list = x.type === 'method' ? b.methods : b.contacts
        ensure(
          x.name.trim() &&
            !list.some((l) => l.id === x.id || l.name.toLowerCase() === x.name.toLowerCase()),
          'Provide a new name',
        )
        ensure(
          [x.receiverBank, x.receiverAccount].every(
            (v) => v === undefined || (x.type === 'contact' && typeof v === 'string'),
          ),
          'Invalid receiver details',
        )
        list.push(x)
        break
      }
      case 'entry':
        post(b, x, tracker)
        break
      case 'allocation': {
        ensure(
          b.accounts.get(x.owner)?.side === 'owner' && b.accounts.get(x.storage)?.side === 'storage',
          'Select an owner and storage',
        )
        const pair = key(x.owner, x.storage)
        ensure(
          canonical(x.value) &&
            BigInt(x.value) >= 0n &&
            String(b.allocations.get(pair) ?? 0n) === x.before,
          'Invalid or stale allocation',
        )
        if (x.value === '0') b.allocations.delete(pair)
        else b.allocations.set(pair, BigInt(x.value))
        break
      }
      case 'check':
        ensure(
          b.accounts.get(x.storage)?.side === 'storage' && canonical(x.value) && canonical(x.expected),
          'Invalid balance verification',
        )
        if ((b.checks.get(x.storage)?.at ?? '') <= x.at) b.checks.set(x.storage, x)
        break
      case 'statement': {
        ensure(
          b.accounts.get(x.storage)?.side === 'storage' && x.lines.length,
          'Choose a storage account',
        )
        const seen = new Set<string>()
        for (const line of x.lines) {
          ensure(validDate(line.date) && canonical(line.value), 'Check statement dates and values')
          if (line.match) {
            const e = b.index.get(line.match)
            ensure(
              e &&
                !seen.has(e.id) &&
                change(e, x.storage) === BigInt(line.value) &&
                day(e.at) === line.date,
              'Statement match changed',
            )
            seen.add(e.id)
          }
        }
        b.statements.push(x)
        break
      }
      default:
        throw Error('Unknown event. Update Ledger before syncing.')
    }
  }
  for (const a of b.accounts.values()) {
    const n = reserved(b, a.id)
    ensure(!n || n <= balance(b, a.id), `Release some of the allocation for ${a.name} first`)
  }
}
export function replay(batches: Batch[]) {
  const b = blank()
  const tracker = holdingTracker(b)
  for (const batch of batches) apply(b, batch, tracker)
  return b
}
export function append(b: Book, batch: Batch) {
  const draft: Book = {
    ...b,
    accounts: new Map(b.accounts),
    balances: new Map(b.balances),
    index: new Map(b.index),
    ids: new Set(b.ids),
    entries: b.entries.slice(),
    allocations: new Map(b.allocations),
    reservedAtCredit: new Map(b.reservedAtCredit),
    loans: new Map(b.loans),
    contacts: b.contacts.slice(),
    methods: b.methods.slice(),
    statements: b.statements.slice(),
    reversed: new Set(b.reversed),
    refs: new Set(b.refs),
    checks: new Map(b.checks),
  }
  apply(draft, batch)
  return draft
}
export function reconcile(b: Book) {
  const owned = total(b, 'owner'),
    stored = total(b, 'storage')
  const rows = accounts(b, 'storage').map((a) => {
    const check = b.checks.get(a.id),
      book = balance(b, a.id)
    return { a, book, check, gap: check ? BigInt(check.value) - book : undefined }
  })
  const missing = rows.filter((r) => !r.check).length
  const actual = sum(rows.map((r) => BigInt(r.check?.value ?? '0')))
  return {
    rows,
    owned,
    stored,
    missing,
    actual,
    bookGap: stored - owned,
    actualGap: missing ? undefined : actual - stored,
    ownerGap: missing ? undefined : actual - owned,
    checkedGap: sum(rows.map((r) => r.gap ?? 0n)),
  }
}
export function report(b: Book, id: string, from = '', to = '') {
  let start = 0n,
    received = 0n,
    sent = 0n
  const items = b.entries
    .filter((e) => e.legs.some((l) => l.id === id))
    .sort((a, c) => a.at.localeCompare(c.at))
  const rows: { e: Entry; delta: bigint; running: bigint }[] = []
  for (const e of items) {
    const d = day(e.at),
      v = change(e, id)
    if (e.kind === 'opening' || (from && d < from)) start += v
    else if (!to || d <= to) {
      const pieces = e.legs.filter((l) => l.id === id).map((l) => BigInt(l.delta))
      received += sum(pieces.filter((x) => x > 0n))
      sent -= sum(pieces.filter((x) => x < 0n))
      rows.push({ e, delta: v, running: received - sent })
    }
  }
  return {
    start,
    received,
    sent,
    closing: start + received - sent,
    rows: rows.map((row) => ({ ...row, running: row.running + start })),
  }
}
export function holdingAccount(b: Book, e: Entry) {
  const original = e.undo ? b.index.get(e.undo) : e
  return b.accounts.get(original?.transferOwner ?? original?.transferStorage ?? '')
}
export function matches(b: Book, e: Entry, q: string) {
  const term = q.trim().toLowerCase().replace(/,/g, '')
  return (
    !term ||
    [
      entryLabel(e),
      labels[e.kind],
      holdingAccount(b, e)?.name ?? '',
      e.note,
      e.ref,
      e.party,
      e.receiverBank ?? '',
      e.receiverAccount ?? '',
      e.method,
      ...e.legs.flatMap((l) => [b.accounts.get(l.id)?.name ?? '', format(l.delta, false)]),
    ].some((v) => v.toLowerCase().includes(term))
  )
}
export function describe(b: Book, e: Entry, side: Side) {
  const fixed = holdingAccount(b, e)
  const posted = e.legs
    .filter((l) => b.accounts.get(l.id)?.side === side)
    .map((l) => b.accounts.get(l.id)!.name + (l.fee ? ' (fee)' : ''))
    .join(' → ')
  if (fixed?.side !== side) return posted
  return [fixed.name + (side === 'owner' ? ' (owner)' : ' (held here)'), posted]
    .filter(Boolean)
    .join(' · ')
}
