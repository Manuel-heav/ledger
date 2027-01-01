import * as Crypto from 'expo-crypto'
import * as Bio from 'expo-local-authentication'
import * as Secure from 'expo-secure-store'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Cloud as CloudIcon,
  Contact,
  Files,
  FileUp,
  Fingerprint,
  History,
  HandCoins,
  Landmark,
  Lock,
  LogOut,
  RefreshCw,
  Scale,
  ShieldCheck,
  Wallet,
} from 'lucide-react-native'
import React, { useState } from 'react'
import { Alert, Image, Modal, KeyboardAvoidingView } from 'react-native'
import { ensure, format, entryLabel } from './book'
import { readFile, shareBackup } from './files'
import {
  attempt,
  Box,
  Btn,
  Chips,
  Field,
  FormScroll,
  go,
  Head,
  Menu,
  options,
  Screen,
  T,
  Tap,
  useLedger,
} from './ui'
import { client, configure, get, put, uid, Vault } from './vault'
const pinKey = 'app.lock.secret'
async function digest(pin: string) {
  let pepper = await Secure.getItemAsync(pinKey)
  if (!pepper) {
    pepper = uid() + uid()
    await Secure.setItemAsync(pinKey, pepper)
  }
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, pepper + pin)
}
async function check(pin: string) {
  const until = Number(get('until'))
  ensure(Date.now() >= until, 'Try again in ' + Math.ceil((until - Date.now()) / 1000) + ' seconds')
  const ok = get('pin') === (await digest(pin))
  const failures = ok ? 0 : Number(get('failed')) + 1
  put('failed', String(failures))
  if (failures >= 5) put('until', String(Date.now() + Math.min(3600, 30 * 2 ** (failures - 5)) * 1000))
  ensure(ok, 'Incorrect PIN')
}
async function biometric() {
  ensure(await Bio.isEnrolledAsync(), 'Enroll a fingerprint or face in Android settings first')
  const result = await Bio.authenticateAsync({
    promptMessage: 'Unlock Ledger',
    disableDeviceFallback: true,
    biometricsSecurityLevel: 'strong',
  })
  return result.success
}
export function LockScreen({ unlock }: { unlock: () => void }) {
  const { c } = useLedger(),
    [pin, P] = useState('')
  return (
    <Modal visible animationType="fade" onRequestClose={() => {}}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
        <FormScroll
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 32, gap: 20 }}
        >
          <Image
            source={require('../assets/icon.png')}
            style={{ width: 62, height: 62, borderRadius: 18 }}
          />
          <T weight={800} size={30}>
            Unlock Ledger
          </T>
          <Field
            value={pin}
            onChangeText={P}
            secureTextEntry
            autoComplete="off"
            keyboardType="number-pad"
            placeholder="Enter PIN"
            maxLength={12}
          />
          <Btn
            title="Unlock"
            icon={Lock}
            onPress={() =>
              attempt(async () => {
                try {
                  await check(pin)
                  unlock()
                } finally {
                  P('')
                }
              })
            }
          />
          {get('bio') === '1' && (
            <Btn
              title="Use biometrics"
              icon={Fingerprint}
              soft
              onPress={() =>
                attempt(async () => {
                  if (await biometric()) unlock()
                })
              }
            />
          )}
        </FormScroll>
      </KeyboardAvoidingView>
    </Modal>
  )
}
export function Security() {
  const { refresh, lock } = useLedger(),
    [pin, P] = useState(''),
    [again, A] = useState(''),
    [old, O] = useState(''),
    set = !!get('pin'),
    bio = get('bio') === '1'
  async function save(disable = false) {
    if (set) await check(old)
    if (disable) {
      put('pin', '')
      put('bio', '')
    } else {
      ensure(/^\d{6,12}$/.test(pin) && pin === again, 'Enter the same 6–12 digit PIN twice')
      put('pin', await digest(pin))
    }
    P('')
    A('')
    O('')
    refresh()
    if (!disable) lock()
  }
  return (
    <Screen title="App lock">
      <Box>
        <T weight={800}>{set ? 'PIN enabled' : 'Protect this device'}</T>
        <T muted>
          Lock Ledger whenever it goes into the background. Keep a backup. If you lose the PIN,
          local-only records cannot be recovered without a backup.
        </T>
      </Box>
      {set && (
        <Field
          label="Current PIN"
          secureTextEntry
          value={old}
          onChangeText={O}
          keyboardType="number-pad"
        />
      )}
      <Field
        label="New PIN · 6–12 digits"
        secureTextEntry
        value={pin}
        onChangeText={P}
        keyboardType="number-pad"
        maxLength={12}
      />
      <Field
        label="Repeat PIN"
        secureTextEntry
        value={again}
        onChangeText={A}
        keyboardType="number-pad"
        maxLength={12}
      />
      <Btn title={set ? 'Change PIN' : 'Enable PIN'} onPress={() => attempt(() => save())} />
      {set && (
        <>
          <Btn
            soft
            title={bio ? 'Disable biometrics' : 'Enable biometrics'}
            icon={Fingerprint}
            onPress={() =>
              attempt(async () => {
                await check(old)
                if (bio || (await biometric())) {
                  put('bio', bio ? '' : '1')
                  O('')
                  refresh()
                }
              })
            }
          />
          <Btn danger title="Disable lock" onPress={() => attempt(() => save(true))} />
        </>
      )}
    </Screen>
  )
}
export function Settings() {
  const { v, refresh, lock } = useLedger()
  return (
    <Screen title="Settings" tab="settings">
      <Box>
        <Menu
          icon={CloudIcon}
          title={v.email || 'Cloud sync'}
          sub={
            v.id === 'local'
              ? 'Local vault · On this device only'
              : v.error
                ? 'Sync needs attention'
                : v.pending + ' changes waiting'
          }
          onPress={() => go('cloud')}
        />
        <Menu
          icon={ShieldCheck}
          title="App lock"
          sub={get('pin') ? 'PIN enabled' : 'Set a PIN and enable biometrics'}
          onPress={() => go('security')}
        />
        {get('pin') !== '' && <Btn title="Lock now" soft onPress={lock} />}
      </Box>
      <Head title="Ledger tools" />
      <Box>
        <Menu icon={Landmark} title="Banks & Wallets" onPress={() => go('banks')} />
        <Menu icon={Scale} title="Reconciliation" onPress={() => go('reconcile')} />
        <Menu icon={Contact} title="Contacts" onPress={() => go('contacts')} />
        <Menu icon={HandCoins} title="Loans" onPress={() => go('loans')} />
        <Menu icon={Wallet} title="Payment methods" onPress={() => go('methods')} />
        <Menu icon={History} title="Audit history" onPress={() => go('audit')} />
      </Box>
      <Head title="Data" />
      <Box>
        <Menu icon={FileUp} title="Import records" onPress={() => go('import')} />
        <Menu
          icon={Files}
          title="Backup & restore"
          sub="Full history and receipts"
          onPress={() => go('backup')}
        />
      </Box>
      <Head title="Appearance" />
      <Chips
        items={options(['System', 'Light', 'Dark'])}
        value={get('theme') || 'System'}
        set={(s) => {
          put('theme', s)
          refresh()
        }}
      />
      <T muted size={12}>
        Ledger 1.0.1 · Ethiopian birr (ETB)
      </T>
    </Screen>
  )
}
export function Cloud() {
  const { v, sync, reload, refresh, c } = useLedger()
  const [url, U] = useState(''),
    [key, K] = useState(''),
    [email, E] = useState(''),
    [pass, P] = useState(''),
    [busy, B] = useState(false)
  async function auth(create: boolean) {
    ensure(client && email.trim() && pass, 'Enter your email and password')
    if (create) ensure(pass.length >= 12, 'Use a password with at least 12 characters')
    B(true)
    try {
      const args = { email: email.trim(), password: pass }
      const res = create ? await client.auth.signUp(args) : await client.auth.signInWithPassword(args)
      if (res.error) throw res.error
      if (!res.data.session)
        return Alert.alert('Verify your email', 'Confirm the account in your inbox, then sign in.')
      P('')
      await reload()
    } finally {
      B(false)
    }
  }
  return (
    <Screen title="Cloud sync">
      <Box>
        <T weight={800}>{v.email || 'Device-only vault'}</T>
        <T muted>
          {v.id === 'local'
            ? 'Keep working offline or sign in to a separate cloud vault. Local records stay on this device unless you explicitly copy them.'
            : 'Pending changes sync when you open Ledger and while it is active.'}
        </T>
      </Box>
      {!client ? (
        <>
          <T muted>
            Connect your Supabase project after applying the Ledger migration. Only use a publishable
            key.
          </T>
          <Field
            label="Project URL"
            value={url}
            onChangeText={U}
            autoCapitalize="none"
            placeholder="https://project.supabase.co"
          />
          <Field
            label="Publishable key"
            value={key}
            onChangeText={K}
            autoCapitalize="none"
            placeholder="sb_publishable_…"
          />
          <Btn
            title="Configure project"
            onPress={() =>
              attempt(() => {
                configure(url.trim().replace(/\/$/, ''), key.trim())
                refresh()
              })
            }
          />
        </>
      ) : v.id === 'local' ? (
        <>
          <T muted size={12}>
            {get('url')}
          </T>
          <Field
            label="Email"
            keyboardType="email-address"
            value={email}
            autoCapitalize="none"
            onChangeText={E}
          />
          <Field label="Password" secureTextEntry value={pass} autoCapitalize="none" onChangeText={P} />
          <T muted size={12}>
            New account? Use a unique password of 12 or more characters. Verify your email before signing
            in.
          </T>
          <Btn title="Sign in" disabled={busy} onPress={() => attempt(() => auth(false))} />
          <Btn soft disabled={busy} title="Create account" onPress={() => attempt(() => auth(true))} />
        </>
      ) : (
        <>
          <T>
            {v.pending} pending · {v.syncing ? 'Syncing…' : v.rows.length + ' total batches'}
          </T>
          {!!v.error && <T color={c.red}>{v.error}</T>}
          {v.error.startsWith('Conflict') && v.pending > 0 && (
            <Box>
              <T weight={800}>Resolve conflicting changes</T>
              <T muted>
                Keep a local copy of your entire ledger, move all pending changes out of the active books
                and reload the cloud records. Re-enter desired changes after reviewing the snapshot.
              </T>
              <Btn
                danger
                disabled={v.syncing}
                title="Archive pending changes"
                onPress={() =>
                  Alert.alert(
                    'Use the cloud records?',
                    String(v.pending) +
                      ' pending batches will be moved into a private recovery snapshot on this device. This can change active balances.',
                    [
                      { text: 'Cancel' },
                      {
                        text: 'Archive and reload',
                        onPress: () =>
                          attempt(async () => {
                            v.archiveConflict()
                            refresh()
                            await sync()
                          }),
                      },
                    ],
                  )
                }
              />
            </Box>
          )}
          {v.recoveries().map((row) => (
            <Box key={row.created}>
              <T>Recovery · {new Date(row.created).toLocaleString()}</T>
              <T muted>Contains personal data and receipts. Export only to a private destination.</T>
              <Btn
                soft
                title="Export unencrypted snapshot"
                onPress={() => attempt(() => shareBackup(v.snapshot(row.created)))}
              />
            </Box>
          ))}
          <Btn title="Sync now" icon={RefreshCw} disabled={v.syncing} onPress={() => attempt(sync)} />
          {!v.rows.length && (
            <Btn
              soft
              title="Copy device records to cloud"
              disabled={v.syncing}
              onPress={() =>
                Alert.alert(
                  'Upload local ledger?',
                  'This will copy all device-only records and receipts to ' + v.email + '.',
                  [
                    { text: 'Cancel' },
                    {
                      text: 'Copy',
                      onPress: () =>
                        attempt(async () => {
                          await sync()
                          ensure(!v.error && !v.rows.length, 'Cloud vault must be empty and online')
                          const local = new Vault('local')
                          ensure(local.rows.length, 'No local records')
                          v.restore(local.backup())
                          await sync()
                        }),
                    },
                  ],
                )
              }
            />
          )}
          <Btn
            title="Sign out"
            icon={LogOut}
            soft
            disabled={v.syncing}
            onPress={() =>
              attempt(async () => {
                const res = await client!.auth.signOut({ scope: 'local' })
                if (res.error) throw res.error
                await reload()
              })
            }
          />
        </>
      )}
    </Screen>
  )
}
export function Backup() {
  const { v, refresh, sync } = useLedger()
  return (
    <Screen title="Backup & restore">
      <Box>
        <T weight={800}>Full ledger backup</T>
        <T muted>
          Includes accounts, contacts, audit history, allocations, checks, statements and receipts. Login
          credentials and app PIN are excluded.
        </T>
      </Box>
      <T muted>The exported JSON is unencrypted. Save it only to a trusted private location.</T>
      <Btn
        title="Export backup"
        icon={ArrowUpFromLine}
        onPress={() =>
          Alert.alert(
            'Share private financial data?',
            'The exported file includes receipts and transaction history.',
            [
              { text: 'Cancel' },
              { text: 'Export', onPress: () => attempt(() => shareBackup(v.backup())) },
            ],
          )
        }
      />
      <Btn
        soft
        title="Restore from JSON"
        icon={ArrowDownToLine}
        disabled={!!v.rows.length || v.syncing}
        onPress={() =>
          attempt(async () => {
            const file = await readFile(true)
            if (!file) return
            v.restore(file.data)
            refresh()
            await sync()
            Alert.alert('Restore complete')
          })
        }
      />
      <T muted size={13}>
        Restore is available in an empty ledger only. Existing histories are never overwritten.
      </T>
    </Screen>
  )
}
export function Audit() {
  const { v, b } = useLedger(),
    [n, N] = useState(40)
  return (
    <Screen title="Audit history">
      {v.rows
        .slice()
        .reverse()
        .slice(0, n)
        .map(({ batch, revision }) => (
          <Box key={batch.id}>
            <T weight={800}>{new Date(batch.at).toLocaleString()}</T>
            <T muted size={11}>
              {batch.id} · {revision ? 'Cloud ' + revision : 'Local'}
            </T>
            {batch.changes.map((x, i) =>
              x.type === 'entry' ? (
                <Tap key={i} onPress={() => go('entry', { id: x.id })}>
                  <T>
                    {entryLabel(x)} · {x.note || x.party || format(x.legs[0].delta)} →
                  </T>
                </Tap>
              ) : (
                <T key={i} size={13}>
                  {x.type === 'account'
                    ? x.side +
                      ' · ' +
                      x.name +
                      ' · v' +
                      x.version +
                      (x.archived ? ' · Archived' : '') +
                      ' ' +
                      x.institution +
                      (x.mask ? ' •• ' + x.mask : '')
                    : x.type === 'contact' || x.type === 'method'
                      ? x.type + ' · ' + x.name
                      : x.type === 'check'
                        ? 'Verified ' + b.accounts.get(x.storage)?.name + ' · ' + format(x.value)
                        : x.type === 'allocation'
                          ? 'Allocation ' +
                            b.accounts.get(x.owner)?.name +
                            ' / ' +
                            b.accounts.get(x.storage)?.name +
                            ' · ' +
                            format(x.before) +
                            ' → ' +
                            format(x.value)
                          : 'Statement review'}
                </T>
              ),
            )}
          </Box>
        ))}
      {v.rows.length > n ? (
        <Btn soft title="Load more" onPress={() => N(n + 40)} />
      ) : (
        !v.rows.length && <T muted>Saved changes will appear here.</T>
      )}
    </Screen>
  )
}
