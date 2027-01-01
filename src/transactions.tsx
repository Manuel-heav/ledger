import { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import * as Picker from 'expo-image-picker'
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  History,
  Paperclip,
  Plus,
  Undo2,
  X,
} from 'lucide-react-native'
import React, { useMemo, useRef, useState } from 'react'
import { Alert, Image, Switch, View } from 'react-native'
import {
  abs,
  accounts,
  Change,
  clearing,
  day,
  ensure,
  format,
  inverse,
  journal,
  Kind,
  Destination,
  entryLabel,
  holdingAccount,
  loanId,
  maskedAccount,
  receiverDetails,
  leg,
  Leg,
  parse,
  sum,
  validDate,
} from './book'
import {
  Activity,
  attempt,
  back,
  Box,
  Btn,
  Chips,
  Circle,
  Field,
  go,
  Head,
  Money,
  options,
  params,
  Row,
  Screen,
  SearchBar,
  Select,
  T,
  Tap,
  useLedger,
} from './ui'
import { get, uid } from './vault'
import { byName, belongsTo, destinations, destinationLabel, loansFor, people } from './people'
import { TransferHolding } from './TransferHolding'
import { HoldingsLink } from './HoldingsView'
import { LoanLink } from './loans'
function ReceiverFields({
  bank,
  account,
  setBank,
  setAccount,
}: {
  bank: string
  account: string
  setBank: (v: string) => void
  setAccount: (v: string) => void
}) {
  return (
    <>
      {' '}
      <Field
        label="Receiver bank · Optional"
        placeholder="Bank or wallet name"
        value={bank}
        autoCapitalize="words"
        maxLength={120}
        onChangeText={setBank}
      />
      <Field
        label="Receiver account · Optional"
        placeholder="Account number or IBAN"
        value={account}
        autoCorrect={false}
        autoCapitalize="none"
        autoComplete="off"
        maxLength={80}
        onChangeText={setAccount}
      />
    </>
  )
}
function ReceiverInfo({ entry, title = 'Receiver details' }: { entry: Destination; title?: string }) {
  const [visible, setVisible] = useState(false)
  return (
    <Box>
      <T muted>{title}</T>
      {!!entry.receiverBank && <T>{entry.receiverBank}</T>}
      {!!entry.receiverAccount && (
        <Row>
          <T flex>{visible ? entry.receiverAccount : maskedAccount(entry.receiverAccount)}</T>
          <Btn
            soft
            small
            title={visible ? 'Hide account' : 'Show account'}
            onPress={() => setVisible(!visible)}
          />
        </Row>
      )}
    </Box>
  )
}
export const standard = ['Commercial Bank of Ethiopia', 'Other bank', 'Telebirr', 'Cash', 'CPO']
export function TransactionForm() {
  const p = params(),
    { b, c, save, v } = useLedger(),
    edit = b.index.get(p.id)
  const existing = edit?.legs.filter((l) => !l.fee) ?? [],
    extra = edit?.legs.filter((l) => l.fee) ?? []
  const os = accounts(b, 'owner').filter((a) => !a.archived),
    ss = accounts(b, 'storage').filter((a) => !a.archived)
  const first = (legs: Leg[], side: string) => legs.find((l) => b.accounts.get(l.id)?.side === side)?.id
  const defaultBank = ss.find((a) => a.id === get('default' + v.id))?.id ?? ss[0]?.id ?? ''
  const [kind, K] = useState<Kind>(
      edit?.kind ??
        (['deposit', 'withdrawal', 'banks', 'owners', 'fee', 'adjustment'].includes(p.kind)
          ? (p.kind as Kind)
          : 'deposit'),
    ),
    [amount, A] = useState(edit ? format(abs(BigInt(existing[0].delta)), false) : (p.amount ?? ''))
  const [o, O] = useState(first(existing, 'owner') || p.owner || os[0]?.id || ''),
    [s, S] = useState(first(existing, 'storage') || p.storage || defaultBank)
  const [to, Z] = useState(edit && (kind === 'banks' || kind === 'owners') ? existing[1].id : '')
  const [fixed, setFixed] = useState(edit?.transferOwner ?? edit?.transferStorage ?? '')
  const [parts, P] = useState(
    existing
      .filter((l) => b.accounts.get(l.id)?.side === 'storage')
      .slice(1)
      .map((l) => ({ id: l.id, amount: format(abs(BigInt(l.delta)), false) })),
  )
  const [fee, F] = useState(extra.length ? format(abs(BigInt(extra[0].delta)), false) : ''),
    [fo, FO] = useState(first(extra, 'owner') || ''),
    [fs, FS] = useState(first(extra, 'storage') || '')
  const initial = b.contacts.find((x) => x.id === p.contact)
  const [preset] = useState(() => edit ?? (initial ? destinations(b, initial)[0] : undefined))
  const [note, N] = useState(edit?.note ?? p.note ?? ''),
    [party, Y] = useState(edit?.party ?? initial?.name ?? ''),
    [receiverBank, setReceiverBank] = useState(preset?.receiverBank ?? ''),
    [receiverAccount, setReceiverAccount] = useState(preset?.receiverAccount ?? ''),
    [remember, setRemember] = useState(edit?.rememberReceiver !== false),
    [contact, C] = useState(edit?.contact ?? initial?.id ?? ''),
    [method, M] = useState(edit?.method ?? ''),
    [ref, R] = useState(edit?.ref ?? '')
  const [at, D] = useState(
    validDate(p.date) ? new Date(p.date + 'T12:00:00') : edit ? new Date(edit.at) : new Date(),
  )
  const [photo, H] = useState<{ id: string; data: string } | undefined>(),
    [receipt, U] = useState(edit?.receipt),
    [expanded, E] = useState(!!edit),
    [sign, G] = useState(existing[0]?.delta.startsWith('-') ? 'Decrease' : 'Increase'),
    [reason, B] = useState('')
  const [cashID] = useState(uid)
  const [token] = useState(uid),
    busy = useRef(false)
  const between = kind === 'owners' || kind === 'banks',
    isOwner = kind !== 'banks',
    isStorage = kind !== 'owners'
  const quickCash = accounts(b, 'storage').length === 0 && (kind === 'deposit' || kind === 'withdrawal')
  const owner = o || os[0]?.id || '',
    storage = s || defaultBank || (quickCash ? cashID : ''),
    source = isOwner ? owner : storage,
    targetOptions = (isOwner ? os : ss).filter((a) => a.id !== source)
  const feeOwner = fo || (kind === 'banks' && fixed) || owner
  const feeStorage = fs || (kind === 'owners' && fixed) || storage
  const categories: Kind[] = ['deposit', 'withdrawal', 'owners', 'banks', 'fee', 'adjustment']
  const titles = ['Receive', 'Send', 'Owner transfer', 'Bank transfer', 'Fee', 'Correct']
  const selected = b.contacts.find((item) => item.id === contact)
  const saved = useMemo(() => destinations(b, selected), [b, selected])
  const enteredFor = useRef(edit?.party?.trim().toLowerCase() ?? '')
  const onReceiverEdit = (set: (value: string) => void) => (value: string) => {
    enteredFor.current = party.trim().toLowerCase()
    set(value)
  }
  const chooseDestination = (d?: Destination) => {
    enteredFor.current = ''
    setReceiverBank(d?.receiverBank ?? '')
    setReceiverAccount(d?.receiverAccount ?? '')
  }
  const changeParty = (value: string, explicit = false) => {
    const next = byName(b, value)
    // Never carry one person's account into a payment to somebody else.
    if (
      explicit ||
      (contact && contact !== next?.id) ||
      (enteredFor.current && enteredFor.current !== value.trim().toLowerCase()) ||
      (next && next.id !== contact)
    ) {
      chooseDestination(destinations(b, next)[0])
      setRemember(true)
    }
    Y(value)
    C(next?.id ?? '')
  }
  const contactPicker = !!b.contacts.length && (
    <Select
      title="Saved contact"
      value={contact}
      items={[{ id: '', name: 'Enter a name' }, ...b.contacts]}
      set={(id) => changeParty(b.contacts.find((o) => o.id === id)?.name ?? '', true)}
    />
  )
  if (edit?.loan)
    return (
      <Screen title={entryLabel(edit)}>
        <T>Reverse this record from the loan history before entering a correction.</T>
      </Screen>
    )
  let residual: bigint | undefined
  try {
    residual = parse(amount) - sum(parts.map((r) => parse(r.amount)))
  } catch {}
  function addPhoto() {
    attempt(async () => {
      const r = await Picker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.72,
        base64: true,
      })
      if (r.canceled) return
      const data = r.assets[0].base64
      ensure(data && data.length < 10500000, 'Choose an image under 7.5 MB')
      const id = uid()
      H({ id, data })
      U(id)
    })
  }
  function submit() {
    if (busy.current) return
    const n = parse(amount)
    ensure(n > 0n, 'Enter a positive amount')
    const legs: Leg[] = []
    if (between) {
      ensure(source && to && source !== to, 'Choose different source and destination accounts')
      legs.push(leg(source, -n), leg(to, n))
    } else {
      const direction = kind === 'deposit' || (kind === 'adjustment' && sign === 'Increase') ? 1n : -1n
      ensure(owner && storage, 'Choose an owner and a storage account')
      ensure(residual && residual > 0n, 'The primary account must cover a positive remainder')
      legs.push(leg(owner, n * direction), leg(storage, residual * direction))
      for (const part of parts) {
        const value = parse(part.amount)
        ensure(value > 0n && part.id, 'Complete the payment split')
        legs.push(leg(part.id, value * direction))
      }
    }
    if (fee) {
      const f = parse(fee)
      ensure(f > 0n && !!feeOwner && !!feeStorage, 'Choose where to charge the positive fee')
      legs.push(leg(feeOwner, -f, true), leg(feeStorage, -f, true))
    }
    const changes: Change[] = []
    if (quickCash)
      changes.push({
        type: 'account',
        side: 'storage',
        name: 'Cash',
        initials: '',
        category: 'Cash',
        institution: '',
        mask: '',
        color: '#28765B',
        version: 1,
        id: cashID,
        archived: false,
      })
    let linked = contact
    if (party.trim() && !linked) {
      linked = byName(b, party)?.id || uid()
      if (!b.contacts.some((i) => i.id === linked))
        changes.push({ type: 'contact', id: linked, name: party.trim() })
    }
    if (edit) {
      ensure(reason.trim(), 'Give a reason for the edit')
      changes.push({ ...inverse(uid(), edit, reason.trim()), at: edit.at })
    }
    const entry = journal(uid(), kind, legs, {
      at: at.toISOString(),
      party: party.trim(),
      ...receiverDetails(kind, receiverBank, receiverAccount),
      ...(kind === 'banks' && fixed ? { transferOwner: fixed } : {}),
      ...(kind === 'owners' && fixed ? { transferStorage: fixed } : {}),
      ...(kind === 'withdrawal' && linked && !remember ? { rememberReceiver: false } : {}),
      note: note.trim(),
      method,
      contact: linked || undefined,
      ref: ref.trim(),
      receipt,
      replaces: edit?.id,
    })
    changes.push(entry)
    const finish = () => {
      if (busy.current) return
      save(changes, photo, token)
      busy.current = true
      back()
    }
    const duplicate = b.entries.some(
      (e) =>
        !b.reversed.has(e.id) &&
        e.id !== edit?.id &&
        e.kind === kind &&
        e.transferOwner === entry.transferOwner &&
        e.transferStorage === entry.transferStorage &&
        day(e.at) === day(entry.at) &&
        JSON.stringify(e.legs) === JSON.stringify(legs) &&
        e.party.toLowerCase() === entry.party.toLowerCase(),
    )
    if (duplicate)
      Alert.alert('Possible duplicate', 'A similar transaction exists on this date.', [
        { text: 'Review', style: 'cancel' },
        { text: 'Record separately', onPress: () => attempt(finish) },
      ])
    else finish()
  }
  function date(mode: 'date' | 'time') {
    DateTimePickerAndroid.open({
      mode,
      value: at,
      onChange: (event, value) => {
        if (event.type === 'set' && value) D(value)
      },
    })
  }
  return (
    <Screen title={edit ? 'Edit transaction' : 'New transaction'}>
      <Chips
        value={kind}
        items={categories.map((id, i) => ({ id, name: titles[i] }))}
        set={(k) => {
          if (k === kind) return
          setFixed('')
          K(k as Kind)
          P([])
          Z('')
          if (k === 'fee') F('')
        }}
      />
      <Box style={{ gap: 3 }}>
        <T muted size={13}>
          Amount · ETB
        </T>
        <Field
          placeholder="0.00"
          value={amount}
          onChangeText={A}
          keyboardType="decimal-pad"
          style={{
            fontFamily: 'Heavy',
            fontSize: 34,
            padding: 0,
            paddingHorizontal: 0,
            paddingVertical: 0,
            borderWidth: 0,
          }}
        />
      </Box>
      {kind === 'adjustment' && <Chips value={sign} items={options(['Increase', 'Decrease'])} set={G} />}
      {isOwner && (
        <>
          {!!os.length && (
            <Select
              title={between ? 'From owner' : 'Owner'}
              items={os}
              value={owner}
              set={(id) => {
                if (id !== owner && between) {
                  setFixed('')
                  if (id === to) Z('')
                }
                O(id)
              }}
            />
          )}
          {(!os.length || (kind === 'owners' && os.length < 2)) && (
            <Btn title="Add owner" soft icon={Plus} onPress={() => go('account', { side: 'owner' })} />
          )}
        </>
      )}
      {quickCash && (
        <Box>
          <T weight={800}>Storage · Cash</T>
          <T size={13} muted>
            Saving will create a Cash account. Add a bank or wallet below to use it instead.
          </T>
        </Box>
      )}
      {isStorage && (
        <>
          {!!ss.length && (
            <Select
              title={between ? 'From storage' : kind === 'deposit' ? 'Deposit into' : 'Storage account'}
              items={ss}
              value={storage}
              set={(id) => {
                if (id !== storage && between) {
                  setFixed('')
                  if (id === to) Z('')
                }
                S(id)
              }}
            />
          )}
          {(!ss.length || (kind === 'banks' && ss.length < 2)) && (
            <Btn
              title="Add bank, wallet or cash"
              soft
              icon={Plus}
              onPress={() => go('account', { side: 'storage' })}
            />
          )}
        </>
      )}
      {between && (
        <>
          <Select title={isOwner ? 'To owner' : 'To storage'} items={targetOptions} value={to} set={Z} />
          <TransferHolding
            bank={!isOwner}
            source={source}
            selected={fixed}
            set={setFixed}
            amount={amount}
            edit={edit?.id}
          />
          <T muted size={13}>
            {isOwner ? 'Only ownership changes.' : 'Only storage changes.'} Any additional fee is charged
            separately.
          </T>
        </>
      )}
      {kind === 'withdrawal' && ss.length > 1 && (
        <>
          {parts.map((part, i) => (
            <Box key={i}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Select
                    title="Additional storage"
                    items={ss.filter((a) => a.id !== storage)}
                    value={part.id}
                    set={(id) => P(parts.map((r, j) => (i === j ? { ...r, id } : r)))}
                  />
                </View>
                <Circle
                  label="Remove split"
                  tone="shade"
                  icon={X}
                  onPress={() => P(parts.filter((_, j) => j !== i))}
                />
              </Row>
              <Field
                label="Amount from this account"
                value={part.amount}
                keyboardType="decimal-pad"
                onChangeText={(amount) => P(parts.map((r, j) => (i === j ? { ...r, amount } : r)))}
              />
            </Box>
          ))}
          {!!parts.length && residual !== undefined && (
            <Row>
              <T flex>From primary account</T>
              <Money n={residual} color={residual <= 0n ? c.red : c.ink} />
            </Row>
          )}
          {parts.length < ss.length - 1 && (
            <Btn
              soft
              small
              title="Split across accounts"
              icon={Plus}
              onPress={() => P([...parts, { id: '', amount: '' }])}
            />
          )}
        </>
      )}
      {kind === 'withdrawal' && contactPicker}
      {!between && (
        <Field
          label={kind === 'deposit' ? 'Sender · Optional' : 'Recipient · Optional'}
          placeholder="Name or organization"
          value={party}
          onChangeText={changeParty}
        />
      )}
      {kind === 'withdrawal' && (
        <>
          {saved.length > 1 && (
            <Select
              title="Saved accounts"
              value={String(
                saved.findIndex(
                  (d) =>
                    (d.receiverBank ?? '') === receiverBank &&
                    (d.receiverAccount ?? '') === receiverAccount,
                ),
              )}
              placeholder="Use a saved account"
              items={saved.map((d, i) => ({
                id: String(i),
                name: (i === 0 ? 'Latest · ' : '') + destinationLabel(d),
              }))}
              set={(id) => chooseDestination(saved[Number(id)])}
            />
          )}
          <ReceiverFields
            bank={receiverBank}
            account={receiverAccount}
            setBank={onReceiverEdit(setReceiverBank)}
            setAccount={onReceiverEdit(setReceiverAccount)}
          />
          {!!party.trim() && !!(receiverBank.trim() || receiverAccount.trim()) && (
            <Row>
              <T flex size={13}>
                Remember these details in Contacts
              </T>
              <Switch
                accessibilityLabel="Remember these details in Contacts"
                value={remember}
                onValueChange={setRemember}
                trackColor={{ true: c.accent }}
              />
            </Row>
          )}
        </>
      )}
      {kind === 'adjustment' && <Field label="Reason for correction" value={note} onChangeText={N} />}
      <Tap onPress={() => E(!expanded)}>
        <Row style={{ paddingVertical: 6 }}>
          <T flex weight={800} color={c.accent}>
            Details, fees & receipt
          </T>
          {expanded ? <ChevronUp color={c.sub} /> : <ChevronDown color={c.sub} />}
        </Row>
      </Tap>
      {expanded && (
        <>
          <Row>
            <Btn small soft icon={Calendar} title={day(at)} onPress={() => date('date')} />
            <Btn
              small
              soft
              icon={Clock}
              title={at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
              onPress={() => date('time')}
            />
          </Row>
          {kind !== 'withdrawal' && contactPicker}
          {between && <Field label="Sender or recipient" value={party} onChangeText={changeParty} />}
          {kind !== 'adjustment' && (
            <Field label="Description" value={note} onChangeText={N} placeholder="What was this for?" />
          )}
          <Select
            title="Payment method"
            items={options(['', ...standard, ...b.methods.map((i) => i.name)]).map((i) =>
              i.name ? i : { id: '', name: 'Unspecified' },
            )}
            value={method}
            set={M}
          />
          <Field label="Reference number" value={ref} onChangeText={R} autoCapitalize="none" />
          {kind !== 'fee' && (
            <Field
              label="Additional bank fee · ETB"
              value={fee}
              onChangeText={F}
              keyboardType="decimal-pad"
              placeholder="0.00"
            />
          )}
          {!!fee && (
            <>
              <Select title="Fee charged to owner" value={feeOwner} set={FO} items={os} />
              <Select title="Fee taken from storage" value={feeStorage} set={FS} items={ss} />
            </>
          )}
          <Btn
            soft
            icon={Paperclip}
            title={receipt ? 'Replace receipt' : 'Attach receipt'}
            onPress={addPhoto}
          />
          {!!receipt && (
            <Btn
              danger
              title="Remove receipt"
              onPress={() => {
                H(undefined)
                U(undefined)
              }}
            />
          )}
        </>
      )}
      {edit && <Field label="Why are you editing this record?" value={reason} onChangeText={B} />}
      <Btn
        title={edit ? 'Reverse & save replacement' : 'Save transaction'}
        icon={Check}
        onPress={() => attempt(submit)}
      />
    </Screen>
  )
}
export function EntryDetail() {
  const { b, v, save } = useLedger(),
    id = params().id,
    e = b.index.get(id)
  const [reason, R] = useState(''),
    [show, S] = useState(false)
  if (!e)
    return (
      <Screen title="Record">
        <T>Entry unavailable</T>
      </Screen>
    )
  const reversal = b.entries.find((r) => r.undo === id),
    replacement = b.entries.find((r) => r.replaces === id),
    record = v.rows.find((r) => r.batch.changes.some((x) => x.type === 'entry' && x.id === id))
  const photo = e.receipt && v.photo(e.receipt)
  const loan = loanId(e.undo ? (b.index.get(e.undo) ?? e) : e)
  const fixed = holdingAccount(b, e)
  const activeRepayments = e.loan?.type === 'issue' && !!b.loans.get(e.id)?.paid
  return (
    <Screen title={entryLabel(e)}>
      {loan && <Btn soft title="View loan and repayments" onPress={() => go('loan', { id: loan })} />}
      {!!e.contact && !e.loan && (
        <Btn small soft title="View contact" onPress={() => go('contacts', { contact: e.contact! })} />
      )}
      <T muted>{new Date(e.at).toLocaleString()}</T>
      {fixed && (
        <Box onPress={() => go('detail', { id: fixed.id })}>
          <T muted>{fixed.side === 'owner' ? 'Money belongs to' : 'Money held in'}</T>
          <T weight={800}>
            {fixed.name}
            {fixed.mask ? ' •• ' + fixed.mask : ''}
          </T>
        </Box>
      )}
      {(['owner', 'storage', 'clearing'] as const).map((side) => {
        const legs = e.legs.filter((l) =>
          side === 'clearing' ? l.id === clearing : b.accounts.get(l.id)?.side === side,
        )
        return legs.length ? (
          <Box key={side}>
            <T muted>
              {side === 'owner' ? 'Ownership' : side === 'storage' ? 'Storage' : 'Opening offset'}
            </T>
            {legs.map((l, i) => (
              <Row key={i}>
                <T flex>{(b.accounts.get(l.id)?.name ?? 'Clearing') + (l.fee ? ' · Fee' : '')}</T>
                <Money signed n={l.delta} />
              </Row>
            ))}
          </Box>
        ) : null
      })}
      <Box>
        {[e.party, e.note, e.method, e.ref && 'Ref. ' + e.ref].filter(Boolean).map((s, i) => (
          <T key={i}>{s}</T>
        ))}
        <T muted size={12}>
          Recorded {record && new Date(record.batch.at).toLocaleString()}
        </T>
        <T muted size={11}>
          {id}
        </T>
      </Box>
      {(e.receiverBank || e.receiverAccount) && <ReceiverInfo entry={e} />}
      {photo && (
        <Image
          source={{ uri: 'data:image/jpeg;base64,' + photo }}
          resizeMode="contain"
          style={{ height: 320, borderRadius: 17 }}
        />
      )}
      {(
        [
          ['Reversed by', reversal?.id],
          ['Replaced by', replacement?.id],
          ['Reversal of', e.undo],
          ['Replaces', e.replaces],
        ] as const
      ).map(([label, link]) =>
        link ? (
          <Btn
            key={label}
            title={label + ' · View record'}
            soft
            onPress={() => go('entry', { id: link })}
          />
        ) : null,
      )}
      {activeRepayments && <T muted>Reverse the repayments first to cancel this loan.</T>}
      {!reversal && !e.undo && !activeRepayments && (
        <>
          {e.kind !== 'opening' && !e.loan && (
            <Btn title="Edit transaction" icon={Edit3} onPress={() => go('new', { id })} />
          )}
          <Btn danger title="Reverse entry" icon={Undo2} onPress={() => S(!show)} />
          {show && (
            <>
              <Field label="Reason for reversing" value={reason} onChangeText={R} />
              <Btn
                title="Confirm reversal"
                onPress={() =>
                  attempt(() => {
                    save([inverse(uid(), e, reason)])
                    S(false)
                  })
                }
              />
            </>
          )}
        </>
      )}
    </Screen>
  )
}
export function Directory() {
  const { b, c, save } = useLedger(),
    p = params(),
    method = p.page === 'methods',
    [name, N] = useState(''),
    [contact, C] = useState(p.contact ?? ''),
    [bank, setBank] = useState(''),
    [number, setNumber] = useState(''),
    [details, showDetails] = useState(false),
    [q, Q] = useState('')
  const list = method ? b.methods : b.contacts,
    chosen = list.find((a) => a.id === contact)
  const linkedOwner =
    chosen && !method ? people(b).find((person) => person.contact?.id === chosen.id)?.owner : undefined
  const saved = destinations(b, chosen)
  const associated = chosen ? loansFor(b, { contact: chosen.id }) : []
  const history = chosen
    ? b.entries
        .filter((e) => {
          const linked = loanId(e.undo ? (b.index.get(e.undo) ?? e) : e)
          return linked ? associated.some((l) => l.id === linked) : belongsTo(e, chosen)
        })
        .reverse()
    : []
  return (
    <Screen title={chosen?.name ?? (method ? 'Payment methods' : 'Contacts')}>
      {chosen ? (
        <>
          <Btn title="All contacts" soft onPress={() => C('')} />
          <Btn
            title="Send money"
            onPress={() => go('new', { contact: chosen.id, kind: 'withdrawal' })}
          />
          {saved.map((d, i) => (
            <ReceiverInfo
              key={JSON.stringify(d)}
              entry={d}
              title={i === 0 ? 'Receiver details · Latest' : 'Saved receiver details'}
            />
          ))}
          {!saved.length && <T muted>Enter a bank and account when sending money to save them here.</T>}
          {linkedOwner && <HoldingsLink account={linkedOwner} />}
          <LoanLink contact={chosen.id} />
          <Head title="Across all accounts" />
          <Box>
            {history.map((e) => (
              <Activity key={e.id} e={e} />
            ))}
            {!history.length && <T muted>No transactions yet.</T>}
          </Box>
        </>
      ) : (
        <>
          <Field
            label={method ? 'New method' : 'New contact'}
            value={name}
            onChangeText={N}
            placeholder={method ? 'Payment method' : 'Name or organization'}
          />
          {!method && (
            <Btn
              soft
              small
              title={details ? 'Hide receiver fields' : 'Add receiver details'}
              onPress={() => showDetails(!details)}
            />
          )}
          {details && !method && (
            <ReceiverFields bank={bank} account={number} setBank={setBank} setAccount={setNumber} />
          )}
          <Btn
            icon={Plus}
            title={method ? 'Add method' : 'Add contact'}
            onPress={() =>
              attempt(() => {
                if (method) ensure(!standard.includes(name.trim()), 'Method exists')
                save([
                  {
                    type: method ? 'method' : 'contact',
                    name: name.trim(),
                    id: uid(),
                    ...(!method && details ? receiverDetails('withdrawal', bank, number) : {}),
                  },
                ])
                N('')
                setBank('')
                setNumber('')
                showDetails(false)
              })
            }
          />
          {!method && <SearchBar value={q} set={Q} />}
          <Box>
            {method && standard.map((n) => <T key={n}>{n}</T>)}
            {list
              .filter((o) => o.name.toLowerCase().includes(q.toLowerCase()))
              .map((o) =>
                method ? (
                  <T key={o.id}>{o.name}</T>
                ) : (
                  <Tap key={o.id} onPress={() => C(o.id)} style={{ paddingVertical: 7 }}>
                    <Row>
                      <T flex weight={700}>
                        {o.name}
                      </T>
                      <History size={19} color={c.sub} />
                    </Row>
                  </Tap>
                ),
              )}
            {!list.length && !method && <T muted>Names entered on transactions also appear here.</T>}
          </Box>
        </>
      )}
    </Screen>
  )
}
