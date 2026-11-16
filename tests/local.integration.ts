// Run against the local Supabase CLI development stack only.
import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID as uid } from 'node:crypto'
import test from 'node:test'
import { Account, Batch, journal, leg } from '../src/book'
test('local Auth → PostgREST → storage isolation with two real sessions', async () => {
  const cli = process.env.SUPABASE_BIN || 'supabase'
  const raw = execFileSync(cli, ['status', '-o', 'env'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  function prop(name: string) {
    return raw.match(new RegExp('^' + name + '="?([^"\\n]+)', 'm'))?.[1] || ''
  }
  const url = prop('API_URL')
  assert.match(url, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/)
  const key = prop('PUBLISHABLE_KEY') || prop('ANON_KEY')
  assert.ok(key)
  const signup = async () => {
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const credentials = { email: 'ledger-' + uid() + '@example.com', password: 'App!' + uid() }
    const { error, data } = await client.auth.signUp(credentials)
    if (error) throw error
    assert.ok(data.session)
    await client.auth.signOut()
    const again = await client.auth.signInWithPassword(credentials)
    if (again.error) throw again.error
    assert.ok(again.data.session)
    return { client, user: again.data.user.id }
  }
  const a = await signup(),
    b = await signup(),
    bucket = 'receipts'
  const account = (side: Account['side']): Account => ({
    id: uid(),
    version: 1,
    type: 'account',
    side,
    name: side,
    category: side === 'owner' ? 'Owner' : 'Cash',
    mask: '',
    institution: '',
    initials: '',
    archived: false,
    color: '#175644',
  })
  const owner = account('owner'),
    cash = account('storage')
  const tx = journal(uid(), 'deposit', [leg(owner.id, 110n), leg(cash.id, 110n)])
  const payload: Batch = { id: uid(), at: new Date().toISOString(), changes: [owner, cash, tx] }
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await a.client.rpc('post_batch', { payload, expected: 0 })
    if (result.error) throw result.error
    assert.equal(result.data, 1)
  }
  for (const person of [a, b]) {
    const { data, error } = await person.client.from('ledger_batches').select('body')
    if (error) throw error
    assert.equal(data?.length, person === a ? 1 : 0)
  }
  const path = a.user + '/' + uid() + '.jpg'
  const upload = await a.client.storage
    .from(bucket)
    .upload(path, new Uint8Array([255, 216, 255, 217]), { contentType: 'image/jpeg' })
  if (upload.error) throw upload.error
  assert.ok((await b.client.storage.from(bucket).download(path)).error)
  assert.ok(
    (
      await b.client.storage
        .from(bucket)
        .upload(a.user + '/' + uid() + '.jpg', new Uint8Array([255, 216, 255, 217]), {
          contentType: 'image/jpeg',
        })
    ).error,
  )
  const own = await a.client.storage.from(bucket).download(path)
  assert.equal(own.data?.size, 4)
  await Promise.all([a.client.auth.signOut(), b.client.auth.signOut()])
})
