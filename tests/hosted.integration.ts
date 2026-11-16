import assert from 'node:assert/strict'
import { randomUUID as id } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { Account, Batch, Change, journal, leg, replay, total } from '../src/book'
import { Remote, RecordRow, synchronize } from '../src/sync'

// Explicit opt-in. Only preprovisioned, empty disposable users may be used.
test('hosted Auth, RLS, atomic RPC and lost-response recovery', async () => {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL!,
    key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  assert.ok(url.startsWith('https://') && key.startsWith('sb_publishable_'))
  const users = JSON.parse(readFileSync(process.env.LEDGER_TEST_USERS!, 'utf8')) as {
    id: string
    email: string
    password: string
  }[]
  assert.equal(users.length, 2)
  const auth = async (i: number) => {
    const { email, password, id } = users[i]
    assert.ok(email.endsWith('@example.invalid'))
    const c = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const result = await c.auth.signInWithPassword({ email, password })
    if (result.error) throw result.error
    assert.equal(result.data.user.id, id)
    return c
  }
  const a = await auth(0),
    second = await auth(0),
    b = await auth(1)
  const remote = (client: typeof a): Remote => ({
    pull: async (after) => {
      const result = await client
        .from('ledger_batches')
        .select('revision,body')
        .gt('revision', after)
        .order('revision')
      if (result.error) throw result.error
      return result.data.map((r) => ({ batch: r.body, revision: r.revision }))
    },
    push: async (payload, expected) => {
      const result = await client.rpc('post_batch', { payload, expected })
      if (result.error) throw result.error
      return Number(result.data)
    },
  })
  const batch = (...changes: Change[]): Batch => ({ id: id(), at: new Date().toISOString(), changes })
  const account = (side: Account['side']): Account => ({
    type: 'account',
    side,
    category: side === 'owner' ? 'Owner' : 'Bank',
    id: id(),
    name: side === 'owner' ? 'Cloud owner' : 'Cloud bank',
    institution: side === 'owner' ? '' : 'QA',
    version: 1,
    archived: false,
    color: '#167C59',
    mask: '',
    initials: '',
  })
  const owner = account('owner'),
    bank = account('storage')
  const deposit = (amount: bigint) =>
    journal(id(), 'deposit', [leg(owner.id, amount), leg(bank.id, amount)])
  const first = batch(owner, bank, deposit(100000n))
  const api = remote(a),
    other = remote(second)
  try {
    assert.deepEqual(await api.pull(0), [])
    assert.equal(await api.push(first, 0), 1)
    assert.equal(await api.push(first, 0), 1)
    assert.deepEqual(await remote(b).pull(0), [])
    assert.ok((await b.from('postings').select('*')).data?.length === 0)
    assert.ok(
      (await a.from('ledger_batches').insert({ user_id: users[0].id, id: id(), revision: 2, body: {} }))
        .error,
    )
    await assert.rejects(
      api.push(batch(deposit(100n), journal(id(), 'deposit', [leg(owner.id, 2n), leg(bank.id, 1n)])), 1),
    )
    assert.equal((await api.pull(0)).length, 1)
    const base = await api.pull(0)
    let queue: RecordRow[] = [...base, { batch: batch(deposit(25000n)), revision: null }]
    await assert.rejects(
      synchronize(
        queue,
        {
          ...api,
          pull: async () => {
            throw Error('Offline')
          },
        },
        (r) => {
          queue = r
        },
      ),
    )
    assert.equal(queue.at(-1)?.revision, null)
    const concurrent = batch(journal(id(), 'withdrawal', [leg(owner.id, -5000n), leg(bank.id, -5000n)]))
    await other.push(concurrent, 1)
    await assert.rejects(api.push(queue.at(-1)!.batch, 1))
    await assert.rejects(
      synchronize(
        queue,
        {
          ...api,
          push: async (x, expected) => {
            await api.push(x, expected)
            throw Error('Response lost')
          },
        },
        (r) => {
          queue = r
        },
      ),
      /Response lost/,
    )
    await synchronize(queue, api, (r) => {
      queue = r
    })
    assert.deepEqual(
      queue.map((x) => x.revision),
      [1, 2, 3],
    )
    const b1 = replay((await other.pull(0)).map((r) => r.batch))
    assert.equal(total(b1, 'owner'), 120000n)
    assert.equal(total(b1, 'storage'), 120000n)
    await api.push(
      batch({
        type: 'check',
        storage: bank.id,
        at: new Date().toISOString(),
        value: '119999',
        expected: '120000',
      }),
      3,
    )
    assert.equal((await a.from('verifications').select('actual')).data?.[0]?.actual, 119999)
    const bucket = a.storage.from('receipts'),
      path = users[0].id + '/qa-private-proof.jpg'
    const file = new Uint8Array([255, 216, 255, 217])
    const uploaded = await bucket.upload(path, file, { contentType: 'image/jpeg' })
    if (uploaded.error) throw uploaded.error
    try {
      assert.equal((await bucket.download(path)).data?.size, 4)
      assert.ok((await b.storage.from('receipts').download(path)).error)
      assert.ok(
        (await b.storage.from('receipts').upload(path + '.jpg', file, { contentType: 'image/jpeg' }))
          .error,
      )
    } finally {
      const del = await bucket.remove([path])
      assert.equal(del.data?.length, 1)
    }
  } finally {
    for (const api of [a, second, b]) await api.auth.signOut({ scope: 'local' })
  }
})
