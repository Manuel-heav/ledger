import { traceHoldings } from '../src/holdings'
import { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { randomUUID as id } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { Account, Batch, Change, balance, inverse, journal, leg, remaining, replay } from '../src/book'
test('PostgreSQL migration • isolated reads, protected writes, atomic replay & reversal', async () => {
  const db = new PGlite()
  const alice = id(),
    bob = id(),
    o = id(),
    s = id(),
    bank = id()
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key);insert into auth.users values ('${alice}'),('${bob}');
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated;grant select,insert on storage.objects to authenticated;`)
    for (const name of readdirSync('supabase/migrations')
      .filter((n) => n.endsWith('.sql'))
      .sort()) {
      await db.exec(readFileSync('supabase/migrations/' + name, 'utf8'))
    }
    const auth = async (user: string) => db.exec(`set role authenticated;set test.uid='${user}';`)
    await auth(alice)
    const batch = (changes: Change[]) => ({ id: id(), at: new Date().toISOString(), changes })
    const rpc = async (b: unknown, r: number) =>
      (await db.query('select public.post_batch($1::jsonb,$2) as rev', [JSON.stringify(b), r])).rows[0]
    const acct = (uuid: string, side: 'storage' | 'owner'): Account => ({
      type: 'account',
      id: uuid,
      name: uuid,
      version: 1,
      side,
      archived: false,
      category: side === 'owner' ? 'Owner' : 'Bank',
      institution: '',
      mask: '',
      color: '#123456',
      initials: '',
    })
    const deposit = journal(id(), 'deposit', [leg(o, 500n), leg(s, 500n)])
    const first = batch([acct(o, 'owner'), acct(s, 'storage'), acct(bank, 'storage'), deposit])
    assert.deepEqual(await rpc(first, 0), { rev: 1 })
    assert.deepEqual(await rpc(first, 0), { rev: 1 })
    await assert.rejects(
      rpc(batch([journal(id(), 'deposit', [leg(o, 1n), leg(s, 2n)])]), 1),
      /Unbalanced/,
    )
    const transfer = journal(id(), 'banks', [leg(s, -250n), leg(bank, 250n)])
    await assert.rejects(rpc(batch([transfer]), 0), /Stale/)
    await rpc(batch([transfer]), 1)
    await assert.rejects(rpc(batch([journal(id(), 'owners', transfer.legs)]), 2), /shape/)
    await assert.rejects(
      rpc(batch([inverse(id(), transfer, 'wrong'), inverse(id(), transfer, 'wrong')]), 2),
    )
    await rpc(batch([inverse(id(), transfer, 'wrong')]), 2)
    assert.equal((await db.query<{ n: string }>('select sum(debit) as n from postings')).rows[0].n, '0')
    assert.equal((await db.query('select * from journals')).rows.length, 3)
    const sent = journal(id(), 'withdrawal', [leg(o, -50n), leg(s, -50n)], {
      receiverBank: 'Example bank',
      receiverAccount: '00000132',
    })
    const payment = batch([sent])
    await rpc(payment, 3)
    await rpc(payment, 3)
    assert.deepEqual((await db.query('select body from journals where id=$1', [sent.id])).rows, [
      { body: sent },
    ])
    assert.deepEqual((await db.query('select body from ledger_batches where revision=4')).rows, [
      { body: payment },
    ])
    // The deployed schema already transports contacts and loan events in the
    // same atomic batch. Exercise that contract without a hosted project.
    const second = id(),
      lenderContact = id(),
      borrowerContact = id()
    const loan = journal(id(), 'owners', [leg(o, -200n), leg(second, 200n)], {
      transferStorage: s,
      loan: { type: 'issue', lenderContact, borrowerContact, date: '2026-02-01', due: '2026-02-11' },
    })
    const lending = batch([
      acct(second, 'owner'),
      { type: 'contact', name: 'Alex', id: lenderContact },
      {
        type: 'contact',
        name: 'Sam',
        id: borrowerContact,
        receiverBank: 'Example',
        receiverAccount: '0012',
      },
      loan,
    ])
    assert.deepEqual(await rpc(lending, 4), { rev: 5 })
    const repayment = batch([
      journal(id(), 'owners', [leg(second, -70n), leg(o, 70n)], {
        transferStorage: s,
        loan: { type: 'repay', loanId: loan.id, date: '2026-02-05' },
      }),
    ])
    await assert.rejects(rpc(repayment, 4), /Stale/)
    assert.deepEqual(await rpc(repayment, 5), { rev: 6 })
    assert.deepEqual(await rpc(repayment, 5), { rev: 6 })
    const moved = journal(id(), 'banks', [leg(s, -30n), leg(bank, 30n)], { transferOwner: second })
    const transferBatch = batch([moved])
    assert.deepEqual(await rpc(transferBatch, 6), { rev: 7 })
    assert.deepEqual(await rpc(transferBatch, 6), { rev: 7 })
    const history = await db.query<{ body: Batch }>('select body from ledger_batches order by revision')
    const book = replay(history.rows.map((r) => r.body))
    assert.equal(remaining(book, book.loans.get(loan.id)!), 130n)
    assert.equal(book.contacts.find((c) => c.id === borrowerContact)?.receiverAccount, '0012')
    const trace = traceHoldings(book)
    assert.equal(book.index.get(moved.id)?.transferOwner, second)
    assert.equal(book.index.get(loan.id)?.transferStorage, s)
    assert.equal(trace.at(second, bank).amount, 30n)
    assert.equal(trace.at(second, s).amount, 100n)
    assert.equal(trace.at(o, s).amount, 320n)
    assert.equal(balance(book, s), 420n)
    assert.equal(balance(book, o), 320n)
    assert.equal(balance(book, second), 130n)
    await assert.rejects(db.exec('delete from postings'), /permission denied/)
    await db.exec(`insert into storage.objects values('receipts','${alice}/a.jpg')`)
    await auth(bob)
    for (const table of ['ledger_batches', 'journals', 'ledger_accounts', 'postings', 'storage.objects'])
      assert.equal((await db.query('select * from ' + table)).rows.length, 0)
    await assert.rejects(rpc(batch([deposit]), 0))
    await assert.rejects(db.exec(`insert into storage.objects values('receipts','${alice}/b.jpg')`))
    await db.exec('set role anon')
    await assert.rejects(rpc(first, 0), /permission denied/)
    await db.exec('reset role')
    // Removing one referenced account still fails, even for an administrator.
    await assert.rejects(db.query('delete from ledger_accounts where id=$1', [o]), /foreign key/)
    // Removing the Auth identity cascades via both accounts and batches.
    await db.query('delete from auth.users where id=$1', [alice])
    for (const table of ['ledger_batches', 'journals', 'ledger_accounts', 'postings'])
      assert.equal((await db.query('select * from ' + table)).rows.length, 0)
    assert.deepEqual((await db.query('select id from auth.users')).rows, [{ id: bob }])
  } finally {
    await db.close()
  }
})
