import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as uid } from 'node:crypto'
import {
  Account,
  Batch,
  Change,
  Entry,
  Listing,
  append,
  balance,
  format,
  inverse,
  journal,
  leg,
  loanStatus,
  matches,
  reconcile,
  remaining,
  replay,
  total,
} from '../src/book'
import {
  byName,
  destinations,
  destinationLabel,
  issueLoan,
  loansFor,
  people,
  repayLoan,
} from '../src/people'
import { statementGrid } from '../src/exchange'
import { merge, synchronize, RecordRow } from '../src/sync'

const batch = (...changes: Change[]): Batch => ({ id: uid(), at: new Date().toISOString(), changes })
const account = (name: string, storage = false): Account => ({
  type: 'account',
  id: uid(),
  name,
  side: storage ? 'storage' : 'owner',
  category: storage ? 'Bank' : 'Owner',
  color: '#123456',
  mask: '',
  institution: '',
  version: 1,
  archived: false,
  initials: '',
})
const a = account('Alex'),
  b = account('Sam'),
  s = account('Cash', true)
const sam: Listing = { type: 'contact', id: uid(), name: 'Sam' }
const seed = batch(a, b, s, sam, journal(uid(), 'deposit', [leg(a.id, 100000n), leg(s.id, 100000n)]))
const date = '2026-01-10'
const terms = { amount: 40000n, note: 'Tuition', date, due: '2026-02-10' }
function setup() {
  const book = replay([seed])
  const [from, to] = people(book)
  const issue = batch(...issueLoan(book, from, to, terms, uid))
  const e = issue.changes.at(-1) as Entry
  return { book: append(book, issue), issue, e, id: e.id }
}
test('legacy transfers stay transfers, contact receivers reuse the latest active destination without rewriting history', () => {
  const first = journal(uid(), 'withdrawal', [leg(a.id, -50n), leg(s.id, -50n)], {
    party: 'Sam',
    contact: sam.id,
    receiverBank: 'Main',
    receiverAccount: '000123456',
  })
  const second = { ...first, id: uid(), receiverBank: 'Other', receiverAccount: 'AB1235' }
  const oneOff = { ...first, id: uid(), receiverBank: 'Once', rememberReceiver: false }
  const wrongContact = { ...first, id: uid(), contact: uid(), receiverBank: 'Someone else' }
  const events = [
    seed,
    batch(first),
    batch({ ...first, id: uid() }),
    batch(second, oneOff, wrongContact),
    batch(journal(uid(), 'owners', [leg(a.id, -4n), leg(b.id, 4n)])),
  ]
  const before = JSON.stringify(events)
  const book = replay(events)
  assert.equal(book.loans.size, 0)
  assert.equal(byName(book, '  sAM '), sam)
  assert.deepEqual(
    destinations(book, sam).map((d) => d.receiverBank),
    ['Other', 'Main'],
  )
  assert.equal(destinationLabel(destinations(book, sam)[1]), 'Main · •••• 3456')
  const reversed = append(book, batch(inverse(uid(), second, 'Incorrect details')))
  assert.equal(destinations(reversed, sam)[0].receiverAccount, '000123456')
  assert.equal(destinations(book, sam)[0].receiverAccount, 'AB1235')
  assert.equal(JSON.stringify(events), before)
})
test('a standalone contact can supply a bank, link to an explicitly chosen account and retain both across replay', () => {
  const pat: Listing = {
    type: 'contact',
    id: uid(),
    name: 'Pat',
    receiverBank: 'Wallet',
    receiverAccount: '00001',
  }
  const before = replay([seed, batch(pat)])
  const list = people(before)
  const person = list.find((x) => x.contact?.id === pat.id)!
  assert.equal(person.owner, undefined)
  const issued = issueLoan(
    before,
    list.find((x) => x.owner?.id === a.id)!,
    { ...person, owner: b },
    terms,
    uid,
  )
  const after = append(before, batch(...issued))
  assert.equal(people(after).find((x) => x.contact?.id === pat.id)?.owner?.id, b.id)
  assert.equal(destinations(after, pat)[0].receiverAccount, '00001')
  assert.equal(loansFor(after, { contact: pat.id }).length, 1)
  assert.equal(loansFor(after, { contact: sam.id }).length, 0)
})
test('two directions remain independent, with partial payments, full settlement and exact account statements', () => {
  const { book, issue, id, e } = setup()
  assert.equal(book.contacts.length, 2)
  assert.equal(balance(book, a.id), 60000n)
  assert.equal(balance(book, b.id), 40000n)
  assert.equal(loanStatus(book, book.loans.get(id)!, '2026-02-10'), 'Open')
  assert.equal(loanStatus(book, book.loans.get(id)!, '2026-02-11'), 'Overdue')
  assert.ok(matches(book, e, 'loan'))
  const [alex, samPerson] = people(book)
  const opposite = batch(...issueLoan(book, samPerson, alex, { ...terms, amount: 10000n }, uid))
  const reverseId = (opposite.changes.at(-1) as Entry).id
  const both = append(book, opposite)
  const part = batch(repayLoan(both, id, { date, note: 'first', amount: 15001n }, uid))
  const next = append(both, part)
  assert.equal(loansFor(next, { contact: sam.id }).length, 2)
  assert.equal(remaining(next, next.loans.get(id)!), 24999n)
  assert.equal(loanStatus(next, next.loans.get(id)!, date), 'Partly paid')
  assert.equal(remaining(next, next.loans.get(reverseId)!), 10000n)
  const settleOther = batch(repayLoan(next, reverseId, { date, note: '', amount: 10000n }, uid))
  const last = batch(repayLoan(append(next, settleOther), id, { date, note: '', amount: 24999n }, uid))
  const history = JSON.parse(JSON.stringify([seed, issue, opposite, part, settleOther, last]))
  const done = replay(history)
  assert.equal(balance(done, a.id), 100000n)
  assert.equal(balance(done, b.id), 0n)
  for (const loan of done.loans.values()) assert.equal(loanStatus(done, loan), 'Paid')
  for (const frame of [book, both, next, done]) {
    assert.equal(total(frame, 'owner'), 100000n)
    assert.equal(total(frame, 'storage'), 100000n)
    assert.equal(reconcile(frame).bookGap, 0n)
    assert.equal(statementGrid(frame, s, '', '').length, 9)
  }
  const labels = statementGrid(done, b, '', '')
    .slice(8)
    .map((row) => row[1])
  assert.deepEqual(labels, ['Loan', 'Loan', 'Loan repayment', 'Loan repayment', 'Loan repayment'])
})
test('loan reversals reopen the correct principal and block cancellation until payments are reversed', () => {
  const { book, id, e } = setup()
  const pay = repayLoan(book, id, { ...terms, amount: 20000n }, uid)
  const partial = append(book, batch(pay))
  assert.throws(() => append(partial, batch(inverse(uid(), e, 'cancel'))), /repayments/)
  assert.equal(remaining(partial, partial.loans.get(id)!), 20000n)
  const reopened = append(partial, batch(inverse(uid(), pay, 'undo')))
  assert.equal(remaining(reopened, reopened.loans.get(id)!), 40000n)
  const cancelled = append(reopened, batch(inverse(uid(), e, 'mistake')))
  assert.equal(loanStatus(cancelled, cancelled.loans.get(id)!), 'Reversed')
  assert.equal(remaining(cancelled, cancelled.loans.get(id)!), 0n)
  assert.equal(balance(cancelled, a.id), 100000n)
  assert.throws(() => append(cancelled, batch({ ...pay, id: uid() })))
  assert.equal(book.reversed.size, 0)
})
test('self-loans, wrong repayment directions, invalid dates, overpayment, fees and insufficient funds fail atomically', () => {
  const { book, e, id } = setup()
  const [from, to] = people(book)
  assert.throws(() => issueLoan(book, from, from, terms, uid))
  for (const amount of [0n, -1n, 60001n])
    assert.throws(() => issueLoan(book, from, to, { ...terms, amount }, uid))
  for (const due of ['2025-12-18', '2026-02-31'])
    assert.throws(() => issueLoan(book, from, to, { ...terms, due }, uid))
  for (const date of ['2026-01-09', '2999-01-01'])
    assert.throws(() => repayLoan(book, id, { ...terms, date }, uid))
  assert.throws(() => repayLoan(book, id, { ...terms, amount: 40001n }, uid))
  const pay = repayLoan(book, id, terms, uid)
  assert.throws(() => append(book, batch({ ...pay, legs: e.legs })))
  assert.throws(() =>
    append(book, batch({ ...pay, legs: [...pay.legs, leg(a.id, -1n, true), leg(s.id, -1n, true)] })),
  )
  assert.throws(() =>
    append(book, batch({ ...pay, kind: 'withdrawal', legs: [leg(b.id, -50n), leg(s.id, -50n)] })),
  )
  const reserved = append(
    book,
    batch({ type: 'allocation', owner: b.id, storage: s.id, before: '0', value: '1' }),
  )
  assert.throws(() => append(reserved, batch(pay)), /unallocated/)
  assert.equal(balance(book, b.id), 40000n)
  assert.equal(book.loans.get(id)?.paid, 0n)
})
test('offline repayments replay once after lost acknowledgement and block competing overpayments', async () => {
  const { book, issue, id } = setup()
  const history = [
    { batch: seed, revision: 1 },
    { batch: issue, revision: 2 },
  ]
  const payment = () => batch(repayLoan(book, id, { date, note: '', amount: 30000n }, uid))
  const first = payment(),
    other = payment()
  let local: RecordRow[] = [...history, { batch: first, revision: null }]
  const competing = [{ batch: other, revision: 3 }]
  assert.throws(() => merge(local, competing), /exceeds/)
  const cloud = history.slice()
  const remote = {
    pull: async (n: number) => cloud.slice(n),
    push: async (b: Batch, base: number) => {
      cloud.push({ batch: b, revision: base + 1 })
      throw Error('Lost response')
    },
  }
  await assert.rejects(synchronize(local, remote, (rows) => (local = rows)))
  await synchronize(local, remote, (rows) => (local = rows))
  const restored = replay(local.map((row) => row.batch))
  assert.equal(restored.loans.get(id)?.paid, 30000n)
  assert.equal(restored.loans.get(id)?.repayments.length, 1)
  assert.equal(format(balance(restored, s.id)), '1,000.00')
})
