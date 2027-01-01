import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as uid } from 'node:crypto'
import {
  Account,
  Book,
  Change,
  Entry,
  append,
  balance,
  day,
  inverse,
  journal,
  key,
  leg,
  opening,
  reconcile,
  replay,
  sum,
} from '../src/book'
import { holdings, traceHoldings } from '../src/holdings'
import { issueLoan, people, repayLoan } from '../src/people'

const account = (name: string, category: Account['category'] = 'Owner', mask = ''): Account => ({
  type: 'account',
  id: uid(),
  version: 1,
  name,
  category,
  mask,
  side: category === 'Owner' ? 'owner' : 'storage',
  institution: category === 'Bank' ? 'CBE' : '',
  initials: '',
  color: '#337755',
  archived: false,
})
const alex = account('Alex'),
  sam = account('Sam')
const main = account('Everyday', 'Bank', '5092'),
  savings = account('Savings', 'Bank', '1234')
const wallet = account('Mobile', 'Wallet'),
  cash = account('Cash', 'Cash')
const batch = (...changes: Change[]) => ({ id: uid(), changes, at: new Date().toISOString() })
const setup = batch(alex, sam, main, savings, wallet, cash)
const deposit = (o: Account, s: Account, n: bigint) =>
  journal(uid(), 'deposit', [leg(o.id, n), leg(s.id, n)])
const reserve = (o: Account, s: Account, value: bigint, before = 0n): Change => ({
  type: 'allocation',
  owner: o.id,
  storage: s.id,
  before: String(before),
  value: String(value),
})
const portion = (b: Book, o: Account, s: Account) =>
  holdings(b, o).rows.find((row) => row.other.id === s.id)!

function check(b: Book) {
  const trace = traceHoldings(b)
  for (const a of b.accounts.values()) {
    const result = holdings(b, a, trace)
    assert.equal(result.located + result.unassigned, balance(b, a.id))
    assert.equal(result.located, sum(result.rows.map((r) => r.amount)))
    assert.ok(result.located <= (result.total > 0n ? result.total : 0n))
    for (const row of result.rows) {
      assert.ok(row.traced >= 0n && row.inferred >= 0n)
      assert.equal(row.amount, row.reserved + row.traced + row.inferred)
      assert.equal(row.amount, trace.at(row.other.id, a.id).amount)
    }
  }
}

test('one person across same-bank accounts, wallet and cash with splits, separate fees and archived locations', () => {
  const payment = journal(
    uid(),
    'withdrawal',
    [
      leg(alex.id, -3500n),
      leg(main.id, -2500n),
      leg(savings.id, -1000n),
      leg(sam.id, -5n, true),
      leg(cash.id, -5n, true),
    ],
    { receiverBank: 'CBE', receiverAccount: '0001234' },
  )
  const history = [
    setup,
    batch(
      deposit(alex, main, 10000n),
      deposit(alex, savings, 7000n),
      deposit(alex, wallet, 1300n),
      deposit(sam, main, 2000n),
      deposit(sam, cash, 500n),
      payment,
      { ...wallet, archived: true, version: 2 },
      {
        type: 'check',
        at: new Date().toISOString(),
        storage: savings.id,
        expected: '6000',
        value: '8000',
      },
    ),
  ]
  const before = JSON.stringify(history)
  const b = replay(history)
  const summary = holdings(b, alex)
  assert.deepEqual(
    summary.rows.map((r) => [r.other.name, r.amount]),
    [
      ['Everyday', 7500n],
      ['Savings', 6000n],
      ['Mobile', 1300n],
      ['Cash', 0n],
    ],
  )
  assert.equal(summary.total, 14800n)
  assert.equal(summary.unassigned, 0n)
  assert.equal(portion(b, sam, cash).amount, 495n)
  assert.equal(portion(b, main, sam).amount, 2000n)
  assert.equal(portion(b, main, alex).amount, 7500n)
  assert.equal(holdings(b, main).total, 9500n)
  assert.equal(reconcile(b).checkedGap, 2000n)
  assert.equal(JSON.stringify(history), before)
  assert.equal(b.allocations.size, 0)
  check(b)
  const undone = append(b, batch(inverse(uid(), payment, 'Cancelled')))
  assert.equal(portion(undone, alex, main).amount, 10000n)
  assert.equal(portion(undone, sam, cash).amount, 500n)
  check(undone)
})

test('separate openings and pooled transfers show minimum shares without arbitrary assignment', () => {
  const unlinked = replay([
    setup,
    batch(
      opening(uid(), alex, 500n),
      opening(uid(), sam, 500n),
      opening(uid(), main, 500n),
      opening(uid(), savings, 500n),
    ),
  ])
  assert.equal(holdings(unlinked, alex).unassigned, 500n)
  assert.equal(holdings(unlinked, main).located, 0n)
  const linked = append(unlinked, batch(reserve(sam, savings, 500n)))
  assert.equal(portion(linked, alex, main).inferred, 500n)
  assert.equal(portion(linked, sam, savings).reserved, 500n)
  assert.equal(holdings(linked, main).unassigned, 0n)
  check(linked)
  const move = journal(uid(), 'banks', [leg(main.id, -400n), leg(savings.id, 400n)])
  const b = replay([setup, batch(deposit(alex, main, 700n), deposit(sam, main, 300n), move)])
  assert.equal(portion(b, alex, main).amount, 300n)
  assert.equal(portion(b, alex, savings).amount, 100n)
  assert.equal(holdings(b, alex).unassigned, 300n)
  assert.equal(holdings(b, sam).unassigned, 300n)
  assert.equal(holdings(b, savings).unassigned, 300n)
  check(b)
  const reversed = append(b, batch(inverse(uid(), move, 'Wrong account')))
  assert.equal(portion(reversed, alex, main).amount, 700n)
  assert.equal(portion(reversed, sam, main).amount, 300n)
  check(reversed)
})

test('reservations take priority, overlap existing holdings and release without changing balances', () => {
  const initial = replay([setup, batch(deposit(alex, main, 1000n), deposit(sam, savings, 1000n))])
  const b = append(initial, batch(reserve(alex, main, 250n), reserve(alex, savings, 300n)))
  assert.equal(portion(b, alex, main).traced, 450n)
  assert.equal(portion(b, alex, main).reserved, 250n)
  assert.equal(portion(b, alex, savings).amount, 300n)
  assert.equal(portion(b, sam, main).inferred, 300n)
  assert.equal(b.allocations.get(key(alex.id, main.id)), 250n)
  assert.deepEqual(reconcile(b), reconcile(initial))
  check(b)
  const released = append(b, batch(reserve(alex, savings, 0n, 300n)))
  assert.equal(portion(released, alex, main).amount, 1000n)
  assert.equal(holdings(released, alex).unassigned, 0n)
  check(released)
})

test('traceable transfers, loans, repayments and reversals change the right shares', () => {
  const initial = replay([
    setup,
    batch(
      deposit(alex, main, 10000n),
      deposit(sam, wallet, 5000n),
      journal(uid(), 'banks', [leg(main.id, -10000n), leg(savings.id, 10000n)]),
    ),
  ])
  const [from, to] = people(initial)
  const date = new Date()
  // Keep all postings on the same local day as the deposits.
  const terms = { amount: 3000n, date: day(date), note: 'Test loan' }
  const changes = issueLoan(initial, from, to, terms, uid)
  const id = (changes.at(-1) as Entry).id
  const lent = append(initial, batch(...changes))
  assert.equal(portion(lent, alex, savings).amount, 7000n)
  assert.equal(portion(lent, sam, savings).amount, 3000n)
  assert.equal(portion(lent, sam, wallet).amount, 5000n)
  assert.equal(holdings(lent, savings).total, 10000n)
  const repay = repayLoan(lent, id, terms, uid)
  const paid = append(lent, batch(repay))
  // Sam held funds in two locations and the repayment specified neither.
  assert.equal(holdings(paid, alex).total, 10000n)
  assert.equal(holdings(paid, sam).total, 5000n)
  assert.equal(holdings(paid, alex).unassigned, 3000n)
  const undone = append(paid, batch(inverse(uid(), repay, 'Correction')))
  assert.deepEqual(holdings(undone, alex), holdings(lent, alex))
  for (const b of [initial, lent, paid, undone]) check(b)
})

test('gaps, deficits and overdrawn payments do not invent a bank or allocate negative funds', () => {
  const a = replay([setup, batch(opening(uid(), alex, 900n), opening(uid(), main, 1000n))])
  assert.equal(holdings(a, alex).located, 0n)
  assert.equal(holdings(a, main).unassigned, 1000n)
  const debit = journal(uid(), 'withdrawal', [leg(alex.id, -1050n), leg(main.id, -1050n)])
  const b = append(a, batch(debit))
  assert.equal(holdings(b, alex).unassigned, -150n)
  assert.equal(holdings(b, main).located, 0n)
  const c = append(b, batch(deposit(alex, cash, 300n)))
  assert.equal(portion(c, alex, cash).amount, 150n)
  assert.equal(holdings(c, cash).unassigned, 150n)
  for (const book of [a, b, c]) check(book)
})

test('mixed posting sequences always stay within both books and replay identically', () => {
  const owners = [alex, sam, account('Pat')]
  const storage = [main, savings, wallet, cash]
  let seed = 54321
  const pick = (n: number) => {
    seed = (seed * 16807) % 2147483647
    return seed % n
  }
  const events = [batch(...owners, ...storage)]
  let b = replay(events)
  for (let i = 0; i < 180; i++) {
    const o = owners[pick(owners.length)],
      s = storage[pick(storage.length)]
    const n = BigInt(1 + pick(777))
    const dest = (list: Account[], a: Account) =>
      list.filter((item) => item !== a)[pick(list.length - 1)]
    const kind = pick(7)
    let next: Change
    if (kind === 0) next = journal(uid(), 'owners', [leg(o.id, -n), leg(dest(owners, o).id, n)])
    else if (kind === 1) next = journal(uid(), 'banks', [leg(s.id, -n), leg(dest(storage, s).id, n)])
    else if (kind === 2) next = journal(uid(), 'fee', [leg(o.id, -n), leg(s.id, -n)])
    else if (kind === 3)
      next = journal(uid(), 'withdrawal', [
        leg(o.id, -2n * n),
        leg(s.id, -n),
        leg(dest(storage, s).id, -n),
      ])
    else if (kind === 4)
      next = journal(uid(), 'adjustment', [leg(o.id, n), leg(s.id, n)], { note: 'Correction' })
    else next = deposit(o, s, n)
    const event = batch(next)
    events.push(event)
    b = append(b, event)
    check(b)
  }
  for (const o of owners) assert.deepEqual(holdings(b, o), holdings(replay(events), o))
})
