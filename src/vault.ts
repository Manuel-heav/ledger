import 'react-native-url-polyfill/auto'
import { createClient, processLock, SupabaseClient } from '@supabase/supabase-js'
import { toByteArray } from 'base64-js'
import * as Crypto from 'expo-crypto'
import * as Secure from 'expo-secure-store'
import * as SQLite from 'expo-sqlite'
import { append, Batch, blank, Change, ensure, replay } from './book'
import { RecordRow, synchronize } from './sync'
export const uid = () => Crypto.randomUUID()
let db: SQLite.SQLiteDatabase
export function get(k: string) {
  return db.getFirstSync<{ v: string }>('select v from prefs where k=?', k)?.v ?? ''
}
export function put(k: string, v: string) {
  db.runSync('insert or replace into prefs(k,v) values(?,?)', k, v)
}
export let client: SupabaseClient | undefined
const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL
const envKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export function configure(url: string, publishable: string) {
  ensure(
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && /^sb_publishable_[\w-]+$/.test(publishable),
    'Use the project URL and publishable key',
  )
  if (get('url')) ensure(get('url') === url, 'This vault is linked to another project')
  put('url', url)
  put('public', publishable)
  client = createClient(url, publishable, {
    auth: {
      storageKey: 'ledger.session.v1',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      lock: processLock,
      storage: {
        getItem: (k) => get('auth.' + k) || null,
        setItem: (k, v) => put('auth.' + k, v),
        removeItem: (k) => put('auth.' + k, ''),
      },
    },
  })
}
export async function init() {
  if (!db) {
    let secret = await Secure.getItemAsync('database_key')
    if (!secret) {
      secret = Array.from(await Crypto.getRandomBytesAsync(32), (v) =>
        v.toString(16).padStart(2, '0'),
      ).join('')
      await Secure.setItemAsync('database_key', secret)
    }
    db = SQLite.openDatabaseSync('ledger.db')
    db.execSync(`PRAGMA key = "x'${secret}'";`)
    ensure(db.getFirstSync('pragma cipher_version'), 'SQLCipher unavailable. Use the native build.')
    db.execSync(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS recovery(vault text not null,created text not null,snapshot text not null,primary key(vault,created));
    CREATE TABLE IF NOT EXISTS prefs(k text primary key,v text not null);
    CREATE TABLE IF NOT EXISTS history(seq integer primary key autoincrement, vault text not null, id text not null, body text not null, revision integer,unique(vault,id),unique(vault,revision));
    CREATE TABLE IF NOT EXISTS receipts(vault text not null,id text not null,body text not null,primary key(vault,id));`)
    const url = get('url') || envUrl
    const key = (url === envUrl ? envKey : undefined) || get('public')
    if (url && key) {
      const prior = get('auth.sb-' + url.split('.')[0].split('/').pop() + '-auth-token')
      if (prior && !get('auth.ledger.session.v1')) {
        db.withTransactionSync(() => {
          put('auth.ledger.session.v1', prior)
          put('auth.sb-' + url.split('.')[0].split('/').pop() + '-auth-token', '')
        })
      }
      configure(url, key)
    }
  }
  // Select the on-device encrypted vault without waiting on token refresh.
  // Remote operations still require a current authenticated session and RLS.
  const cache = get('auth.ledger.session.v1')
  if (client && cache) {
    const localSession = JSON.parse(cache)
    if (localSession?.user?.id && localSession?.refresh_token)
      return new Vault(localSession.user.id, localSession.user.email)
  }
  const session = await client?.auth.getSession()
  return new Vault(session?.data.session?.user.id ?? 'local', session?.data.session?.user.email)
}
function photos(batch: Batch) {
  return [...new Set(batch.changes.flatMap((c) => (c.type === 'entry' && c.receipt ? [c.receipt] : [])))]
}
export class Vault {
  rows: RecordRow[] = []
  book = blank()
  syncing = false
  error = ''
  constructor(
    public id: string,
    public email?: string,
  ) {
    const records = db.getAllSync<{ body: string; revision: number | null }>(
      'select body, revision from history where vault=? order by revision is null,revision,seq',
      id,
    )
    this.rows = records.map((r) => ({ batch: JSON.parse(r.body), revision: r.revision }))
    this.book = replay(this.rows.map((r) => r.batch))
  }
  get pending() {
    return this.rows.filter((r) => r.revision === null).length
  }
  photo(id: string) {
    return db.getFirstSync<{ body: string }>(
      'select body from receipts where vault=? and id=?',
      this.id,
      id,
    )?.body
  }
  savePhoto(id: string, v: string) {
    db.runSync('insert or ignore into receipts(vault,id,body) values (?,?,?)', this.id, id, v)
  }
  private write({ batch, revision }: RecordRow) {
    db.runSync(
      'insert into history(vault,id,body,revision) values(?,?,?,?) on conflict(vault,id) do update set revision=excluded.revision',
      this.id,
      batch.id,
      JSON.stringify(batch),
      revision,
    )
  }
  commit(changes: Change[], image?: { id: string; data: string }, id = uid()) {
    const batch = { id, at: new Date().toISOString(), changes }
    const next = append(this.book, batch)
    const row = { batch, revision: null }
    db.withTransactionSync(() => {
      if (image) this.savePhoto(image.id, image.data)
      for (const p of photos(batch)) ensure(this.photo(p), 'Receipt unavailable')
      this.write(row)
    })
    this.book = next
    this.rows.push(row)
  }
  backup() {
    const batches = this.rows.map((r) => r.batch),
      receipts: Record<string, string> = {}
    for (const p of batches.flatMap(photos)) {
      const data = this.photo(p)
      ensure(data, 'Download missing receipts before export')
      receipts[p] = data
    }
    return JSON.stringify({ schema: 1, batches, receipts })
  }
  restore(json: string) {
    ensure(!this.rows.length && !this.syncing, 'Restore requires an empty ledger')
    const { schema, batches, receipts } = JSON.parse(json)
    ensure(schema === 1 && Array.isArray(batches), 'Unsupported backup')
    const book = replay(batches)
    const rows = batches.map((batch) => ({ batch, revision: null }))
    db.withTransactionSync(() => {
      for (const row of rows) {
        this.write(row)
        for (const id of photos(row.batch)) {
          ensure(receipts[id], 'Missing receipt')
          this.savePhoto(id, receipts[id])
        }
      }
    })
    this.book = book
    this.rows = rows
  }
  recoveries() {
    return db.getAllSync<{ created: string }>(
      'select created from recovery where vault=? order by created desc',
      this.id,
    )
  }
  snapshot(created: string) {
    const row = db.getFirstSync<{ snapshot: string }>(
      'select snapshot from recovery where vault=? and created=?',
      this.id,
      created,
    )
    ensure(row, 'Recovery snapshot unavailable')
    return row.snapshot
  }
  archiveConflict() {
    ensure(!this.syncing && this.error && this.pending, 'Wait for sync to finish')
    const copy = this.backup(),
      when = new Date().toISOString()
    const confirmed = this.rows.filter((r) => r.revision !== null)
    const book = replay(confirmed.map((r) => r.batch))
    db.withTransactionSync(() => {
      db.runSync('insert into recovery(vault,created,snapshot) values(?,?,?)', this.id, when, copy)
      db.runSync(
        'update history set vault=? where vault=? and revision is null',
        this.id + '.recovery.' + when,
        this.id,
      )
    })
    this.rows = confirmed
    this.book = book
  }
  async sync() {
    const api = client
    if (!api || this.id === 'local' || this.syncing) return
    this.syncing = true
    try {
      const { data } = await api.auth.getSession()
      ensure(data.session?.user.id === this.id, 'Sign in again to sync this vault')
      const bucket = api.storage.from('receipts')
      const start = this.rows.slice()
      await synchronize(
        start,
        {
          pull: async (after) => {
            const cloud: RecordRow[] = []
            for (;;) {
              const { error, data } = await api
                .from('ledger_batches')
                .select('revision,body')
                .eq('user_id', this.id)
                .gt('revision', after + cloud.length)
                .order('revision')
                .limit(200)
              if (error) throw error
              if (!data.length) break
              for (const record of data) {
                for (const id of photos(record.body))
                  if (!this.photo(id)) {
                    const file = await bucket.download(this.id + '/' + id + '.jpg')
                    if (file.error) throw file.error
                    const base64 = await new Promise<string>((res, rej) => {
                      const reader = new FileReader()
                      reader.onerror = () => rej(Error('Receipt download failed'))
                      reader.onload = () => res(String(reader.result).split(',')[1])
                      reader.readAsDataURL(file.data)
                    })
                    this.savePhoto(id, base64)
                  }
                cloud.push({ batch: record.body, revision: record.revision })
              }
            }
            return cloud
          },
          push: async (batch, base) => {
            for (const id of photos(batch)) {
              const bytes = toByteArray(this.photo(id)!)
              const up = await bucket.upload(this.id + '/' + id + '.jpg', bytes.buffer as ArrayBuffer, {
                contentType: 'image/jpeg',
                upsert: false,
              })
              if (
                up.error &&
                String((up.error as any).statusCode) !== '409' &&
                !/already exists/i.test(up.error.message)
              )
                throw up.error
            }
            const { error, data } = await api.rpc('post_batch', { payload: batch, expected: base })
            if (error) throw error
            return Number(data)
          },
        },
        (updated) => {
          const changed = new Map(updated.map((r) => [r.batch.id, r]))
          const rows = updated.concat(this.rows.filter((r) => !changed.has(r.batch.id)))
          const previous = new Map(this.rows.map((r) => [r.batch.id, r.revision]))
          const next = replay(rows.map((r) => r.batch))
          db.withTransactionSync(() => {
            for (const r of updated) if (previous.get(r.batch.id) !== r.revision) this.write(r)
          })
          this.rows = rows
          this.book = next
        },
      )
      this.error = ''
    } catch (e) {
      this.error = (e as Error).message || 'Could not sync. Saved on this device.'
    } finally {
      this.syncing = false
    }
  }
}
