import assert from 'node:assert/strict'
import { randomUUID as uid } from 'node:crypto'
import test from 'node:test'
import * as XLSX from 'xlsx'
import {
  Account,
  accounts,
  append,
  balance,
  Batch,
  blank,
  Change,
  format,
  inverse,
  journal,
  leg,
  matches,
  receiverDetails,
  opening,
  parse,
  reconcile,
  replay,
  report,
  reserved,
  total,
} from '../src/book'
import { html, inspect, plain, sheet, statementGrid, workbook } from '../src/exchange'
import { merge, RecordRow, synchronize } from '../src/sync'
const batch = (...changes: Change[]): Batch => ({ id: uid(), changes, at: new Date().toISOString() })
const account = (name: string, side: Account['side'] = 'owner'): Account => ({
  name,
  side,
  type: 'account',
  id: uid(),
  category: side === 'owner' ? 'Owner' : 'Bank',
  version: 1,
  archived: false,
  mask: '',
  institution: side === 'storage' ? 'CBE' : '',
  color: '#000000',
  initials: '',
})
const a = account('Alex'),
  z = account('Sam'),
  s = account('CBE main', 'storage'),
  t = account('CBE savings', 'storage')
const setup = batch(a, z, s, t)
const entry = (n: bigint, date = '2026-01-02') =>
  journal(uid(), n > 0n ? 'deposit' : 'withdrawal', [leg(a.id, n), leg(s.id, n)], {
    at: date + 'T12:00:00.000Z',
  })
const income = entry(100000n),
  start = batch(income)
test('exact ETB amounts, no rounding or ambiguous grouping', () => {
  assert.deepEqual(['+1.8M', '-1M', '-249,000', '+300,000', '-120,000', '0.01', '1.24567K'].map(parse), [
    180000000n,
    -100000000n,
    -24900000n,
    30000000n,
    -12000000n,
    1n,
    124567n,
  ])
  for (const input of ['-1..2', '0.001', '249,00', '1e3', '', '1.5.0']) assert.throws(() => parse(input))
  const huge = 999999999999999999999999n
  assert.equal(parse(format(huge)), huge)
})
test('independent openings and manual checks never alter the books', () => {
  let b = replay([setup, batch(opening(uid(), a, 3000n))])
  assert.equal(reconcile(b).bookGap, -3000n)
  b = append(b, batch(opening(uid(), s, 3000n)))
  assert.equal(reconcile(b).bookGap, 0n)
  const check = (id: string, n: string): Change => ({
    type: 'check',
    at: new Date().toISOString(),
    value: n,
    expected: String(balance(b, id)),
    storage: id,
  })
  b = append(b, batch(check(s.id, '2900')))
  assert.equal(reconcile(b).actualGap, undefined)
  assert.equal(reconcile(b).checkedGap, -100n)
  b = append(b, batch(check(t.id, '100')))
  assert.equal(reconcile(b).actualGap, 0n)
  assert.deepEqual(
    reconcile(b).rows.map((r) => r.gap),
    [-100n, 100n],
  )
  assert.equal(balance(b, s.id), 3000n)
  assert.equal(b.entries.length, 2)
})
test('same-bank and ownership transfers are independent and stay balanced', () => {
  const move = journal(uid(), 'banks', [leg(s.id, -35000n), leg(t.id, 35000n)])
  let b = replay([setup, start, batch(move)])
  assert.equal(balance(b, a.id), 100000n)
  assert.equal(balance(b, t.id), 35000n)
  const reassign = journal(uid(), 'owners', [leg(a.id, -10000n), leg(z.id, 10000n)])
  b = append(b, batch(reassign))
  assert.equal(balance(b, s.id), 65000n)
  assert.equal(balance(b, z.id), 10000n)
  assert.equal(total(b, 'storage'), total(b, 'owner'))
  assert.equal(report(b, t.id).rows.length, 1)
  assert.equal(report(b, z.id).rows.length, 1)
  assert.throws(() => append(b, batch(journal(uid(), 'owners', move.legs))))
})
test('split payment plus fee charged to a different owner, edit, reverse, audit', () => {
  const payment = journal(
    uid(),
    'withdrawal',
    [
      leg(a.id, -1234n),
      leg(s.id, -1000n),
      leg(t.id, -234n),
      leg(z.id, -20n, true),
      leg(t.id, -20n, true),
    ],
    { ref: 'a1', party: 'Morgan' },
  )
  let b = replay([setup, start, batch(payment)])
  assert.equal(balance(b, z.id), -20n)
  assert.equal(balance(b, t.id), -254n)
  assert.equal(total(b, 'owner'), 98746n)
  assert.throws(() => append(b, batch({ ...payment, id: uid() })), /reference/)
  assert.equal(matches(b, payment, 'morgan'), true)
  assert.equal(matches(b, payment, '12.34'), true)
  const corrected = { ...entry(-1000n), replaces: payment.id, ref: 'a1' }
  b = append(b, batch(inverse(uid(), payment, 'Correct amount'), corrected))
  assert.equal(balance(b, t.id), 0n)
  assert.equal(balance(b, z.id), 0n)
  assert.equal(total(b, 'storage'), 99000n)
  assert.equal(total(b, 'owner'), 99000n)
  assert.equal(b.entries.length, 4)
  assert.throws(() => append(b, batch(inverse(uid(), payment, 'again'))))
  assert.throws(() => append(b, batch({ ...inverse(uid(), corrected, 'forged'), legs: income.legs })))
  b = append(b, batch(inverse(uid(), corrected, 'Cancelled')))
  assert.equal(total(b, 'owner'), 100000n)
})
test('receiver details are optional send metadata and remain separate from ownership and storage', () => {
  const legacy = JSON.stringify([setup, start])
  const details = receiverDetails('withdrawal', '  Demo Bank ', ' 00123-45678 ')
  assert.deepEqual(details, { receiverBank: 'Demo Bank', receiverAccount: '00123-45678' })
  assert.deepEqual(receiverDetails('deposit', 'Bank', '123'), {})
  assert.deepEqual(receiverDetails('banks', 'Bank', '123'), {})
  assert.deepEqual(receiverDetails('withdrawal', ' ', '  '), {})
  assert.deepEqual(receiverDetails('withdrawal', 'Bank', ''), { receiverBank: 'Bank' })
  assert.deepEqual(receiverDetails('withdrawal', '', '0001'), { receiverAccount: '0001' })
  const send = { ...entry(-1000n), ...details }
  const b = replay([...JSON.parse(legacy), JSON.parse(JSON.stringify(batch(send)))])
  assert.equal(b.accounts.size, 4)
  assert.equal(balance(b, a.id), 99000n)
  assert.equal(balance(b, s.id), 99000n)
  assert.equal(b.index.get(send.id)?.receiverAccount, '00123-45678')
  assert.ok(matches(b, send, 'demo bank') && matches(b, send, '00123'))
  const statement = statementGrid(b, s, '', '')
  assert.match(html(statement), /Demo Bank · •••• 5678/)
  assert.ok(!html(statement).includes('00123-45678'))
  const revised = {
    ...entry(-1000n),
    ...receiverDetails('withdrawal', 'Second', '00'),
    replaces: send.id,
  }
  const edited = append(b, batch(inverse(uid(), send, 'Correct recipient'), revised))
  assert.equal(edited.index.get(send.id)?.receiverAccount, '00123-45678')
  assert.equal(edited.index.get(revised.id)?.receiverAccount, '00')
  assert.equal(balance(edited, s.id), 99000n)
  assert.equal(JSON.stringify([setup, start]), legacy)
})
test('failed compound commits leave every balance, id and journal unchanged', () => {
  const b = replay([setup, start])
  assert.throws(() =>
    append(b, batch(entry(-4000n), journal(uid(), 'withdrawal', [leg(a.id, -5n), leg(s.id, -4n)]))),
  )
  assert.throws(() => append(b, start))
  assert.equal(balance(b, a.id), 100000n)
  assert.equal(b.entries.length, 1)
  assert.throws(() => append(b, batch(journal(uid(), 'adjustment', [leg(a.id, -2n), leg(s.id, -2n)]))))
})
test('pooled balances support enforceable optional earmarks', () => {
  let b = replay([setup, start])
  const alloc: Change = { type: 'allocation', owner: a.id, storage: s.id, before: '0', value: '50000' }
  assert.equal(reserved(b, a.id), 0n)
  b = append(b, batch(alloc))
  assert.equal(reserved(b, s.id), 50000n)
  assert.throws(() => append(b, batch(entry(-70000n))), /allocation/)
  b = append(b, batch({ ...alloc, before: '50000', value: '0' }, entry(-70000n)))
  assert.equal(balance(b, s.id), 30000n)
})
test('chronological dates, period opening, running balance and archived history', () => {
  const b = replay([
    setup,
    batch(opening(uid(), a, 123n), entry(-55n, '2026-02-12'), income, entry(500n, '2026-02-10'), {
      ...a,
      archived: true,
      version: 2,
    }),
  ])
  const period = report(b, a.id, '2026-02-01', '2026-02-28')
  assert.equal(period.start, 100123n)
  assert.deepEqual(
    period.rows.map((row) => row.running),
    [100623n, 100568n],
  )
  assert.equal(period.closing, balance(b, a.id))
  assert.throws(() => append(b, batch(entry(5n))), /archived/)
})
test('no account quota or institution-level conflation', () => {
  const all = Array.from({ length: 300 }, (_, i) => account('Location ' + i, 'storage'))
  const b = replay([batch(...all)])
  assert.equal(accounts(b, 'storage').length, 300)
  assert.equal(accounts(b, 'owner').length, 0)
})
test('text, CSV and Excel import preserve ambiguity and detect duplicates', () => {
  const raw = plain(
    '+1.8M\n-1M Morgan\n-249,000 Market\n+300,000 Studio\n-120,000 Alex CPO, October 17\nunknown',
  )
  assert.equal(raw[4].note, 'Alex CPO, October 17')
  assert.equal(raw[4].review, true)
  assert.equal(raw[5].amount, '')
  const values = inspect(raw, blank(), s.id, 'records')
  assert.ok(values.every((r) => r.issues.length > 0))
  const imported = sheet(
    'Date,Amount,Description\n2026-01-02,"1,000.00",Studio\n2026-01-02,"1,000.00",Studio',
    false,
  )
  assert.equal(imported.length, 2)
  const matches = inspect(imported, replay([setup, start]), s.id, 'statement')
  assert.equal(matches[0].match, income.id)
  assert.equal(matches[1].match, undefined)
  assert.ok(matches[1].duplicate)
  const excel = workbook([
    ['Date', 'Debit', 'Credit'],
    ['2026-05-10', '1,200.89', ''],
  ])
  assert.equal(sheet(excel, true)[0].amount, '-1200.89')
})
test('PDF HTML and Excel include both dimensions and safely escape text', () => {
  const b = replay([setup, batch({ ...income, note: '<script>alert(1)</script>' })])
  for (const acct of [a, s]) {
    const grid = statementGrid(b, acct, '', '')
    assert.equal(grid[8][2], a.name)
    assert.equal(grid[8][3], s.name)
    assert.ok(!html(grid).includes('<script>'))
    assert.equal(XLSX.read(workbook(grid), { type: 'base64' }).Sheets.Statement.J9.v, '1,000.00')
  }
})
test('offline queue recovers lost acknowledgements and rebases concurrent inserts', async () => {
  const initial: RecordRow[] = [
    { batch: setup, revision: 1 },
    { batch: start, revision: null },
  ]
  const second = batch(entry(-200n)),
    server: RecordRow[] = [initial[0], { batch: second, revision: 2 }]
  let local = initial
  const remote = {
    pull: async (after: number) => server.slice(after),
    push: async (item: Batch, n: number) => {
      server.push({ batch: item, revision: n + 1 })
      throw Error('Connection lost')
    },
  }
  await assert.rejects(synchronize(local, remote, (rows) => (local = rows)))
  await synchronize(local, remote, (rows) => (local = rows))
  assert.deepEqual(
    local.map((x) => x.revision),
    [1, 2, 3],
  )
  assert.equal(total(replay(local.map((x) => x.batch)), 'storage'), 99800n)
  assert.equal(server.length, 3)
})
test('offline conflicting reversals preserve local draft for review', () => {
  const local = [
    { batch: setup, revision: 1 },
    { batch: start, revision: 2 },
    { batch: batch(inverse(uid(), income, 'cancel')), revision: null },
  ]
  assert.throws(() => merge(local, [{ batch: batch(inverse(uid(), income, 'other')), revision: 3 }]))
  assert.equal(local.at(-1)?.revision, null)
})

test('a duplicate queue identifier must have an identical payload', () => {
  const item = { batch: start, revision: null }
  assert.throws(() => merge([item], [{ revision: 1, batch: { ...start, changes: [] } }]), /same ID/)
})
test('mixed journal replay preserves exact balances and both statements', () => {
  let b = replay([setup])
  for (let i = 1; i <= 400; i++) {
    const n = BigInt(i * i + 17)
    const kind = i % 4
    const e =
      kind === 0
        ? entry(n)
        : kind === 1
          ? journal(uid(), 'banks', [leg(s.id, -n), leg(t.id, n)])
          : kind === 2
            ? journal(uid(), 'owners', [leg(a.id, -n), leg(z.id, n)])
            : journal(uid(), 'withdrawal', [
                leg(z.id, -n),
                leg(t.id, 1n - n),
                leg(s.id, -1n),
                leg(a.id, -2n, true),
                leg(s.id, -2n, true),
              ])
    b = append(b, batch(e))
    assert.equal(total(b, 'owner'), total(b, 'storage'))
  }
  for (const id of [a.id, z.id, s.id, t.id]) assert.equal(report(b, id).closing, balance(b, id))
})
