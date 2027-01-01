import {
  Archive,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRightLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  CloudOff,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Landmark,
  HandCoins,
  Plus,
  Scale,
  Search,
  Settings2,
  Upload,
  UserPlus,
  Wallet,
} from 'lucide-react-native'
import React, { useState } from 'react'
import { Image, ScrollView, View } from 'react-native'
import {
  Account,
  Entry,
  Side,
  abs,
  accounts,
  balance,
  day,
  format,
  key,
  matches,
  opening,
  parse,
  reconcile,
  report,
  reserved,
  total,
} from './book'
import { LoanLink } from './loans'
import { HoldingsLink } from './HoldingsView'
import { shareReport } from './files'
import {
  AccountRow,
  Activity,
  Avatar,
  Box,
  Btn,
  Chips,
  Circle,
  Field,
  Flow,
  Head,
  Hero,
  Menu,
  Money,
  Range,
  Row,
  Screen,
  SearchBar,
  Select,
  T,
  Tap,
  attempt,
  back,
  go,
  options,
  params,
  useLedger,
} from './ui'
import { get, put, uid } from './vault'
const colors = ['#28765B', '#986344', '#775AA8', '#326697', '#B74C66', '#4C737F', '#667B38']
export function Dashboard() {
  const { c, b, v, hidden, hide } = useLedger(),
    owners = accounts(b, 'owner'),
    banks = accounts(b, 'storage'),
    r = reconcile(b)
  const entries = b.entries.slice().sort((a, z) => z.at.localeCompare(a.at))
  let income = 0n,
    out = 0n
  for (const e of entries) {
    if (b.reversed.has(e.id) || e.kind === 'reversal') continue
    for (const l of e.legs)
      if (b.accounts.get(l.id)?.side === 'owner') {
        if (l.fee || e.kind === 'withdrawal' || e.kind === 'fee') out -= BigInt(l.delta)
        else if (e.kind === 'deposit') income += BigInt(l.delta)
      }
  }
  const money = owners.filter((a) => !a.archived || balance(b, a.id) !== 0n)
  return (
    <Screen
      tab="home"
      custom={
        <Row gap={9}>
          <Image
            source={require('../assets/icon.png')}
            style={{ width: 36, height: 36, borderRadius: 12 }}
          />
          <T size={26} weight={800} flex>
            Ledger
          </T>
          <Circle
            icon={Search}
            onPress={() => go('transactions', { focus: 'yes' })}
            label="Search transactions"
          />
          <Circle icon={Landmark} onPress={() => go('banks')} label="Banks & Wallets" />
        </Row>
      }
    >
      <Hero
        label="Total funds held"
        n={r.stored}
        action={
          <Tap label="Toggle amounts" onPress={hide}>
            {hidden ? <EyeOff size={18} color="#DBF4E2" /> : <Eye size={18} color="#DBF4E2" />}
          </Tap>
        }
      >
        <Flow income={income} out={out} />
      </Hero>
      <Row gap={2} style={{ justifyContent: 'space-evenly' }}>
        {[
          { icon: ArrowDownLeft, name: 'Receive', kind: 'deposit' },
          { icon: ArrowUpRight, name: 'Send', kind: 'withdrawal' },
          { icon: ArrowLeftRight, name: 'Transfer', kind: 'owners' },
          { icon: HandCoins, name: 'Loans', kind: 'loans' },
          { icon: Scale, name: 'Reconcile', kind: '' },
        ].map(({ icon: Icon, name, kind }, i) => (
          <Tap
            key={name}
            style={{ flex: 1, alignItems: 'center', gap: 7 }}
            onPress={() =>
              kind === 'loans' ? go('loans') : kind ? go('new', { kind }) : go('reconcile')
            }
          >
            <View
              style={{
                width: 50,
                height: 50,
                borderRadius: 18,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: i === 0 ? c.mint : i === 1 ? c.rose : c.card,
              }}
            >
              <Icon size={23} color={i === 1 ? c.red : c.accent} />
            </View>
            <T weight={700} size={12}>
              {name}
            </T>
          </Tap>
        ))}
      </Row>
      {v.error !== '' && (
        <Box onPress={() => go('cloud')}>
          <Row>
            <CloudOff size={18} color={c.red} />
            <T flex color={c.red}>
              Sync needs attention · {v.pending} pending
            </T>
            <ChevronRight color={c.red} size={18} />
          </Row>
        </Box>
      )}
      {(r.bookGap !== 0n || r.rows.some((i) => i.gap)) && (
        <Box onPress={() => go('reconcile')} style={{ backgroundColor: c.rose }}>
          <Row>
            <Scale color={c.red} size={21} />
            <T color={c.red} flex>
              {r.bookGap ? 'Storage minus ownership' : 'Bank check differs from book'}
            </T>
            {!!r.bookGap && <Money n={r.bookGap} color={c.red} />}
            <ChevronRight size={16} color={c.red} />
          </Row>
        </Box>
      )}
      <Head
        title="Ownership accounts"
        action={owners.length ? 'View all' : 'Add owner'}
        onPress={() => go(owners.length ? 'accounts' : 'account', { side: 'owner' })}
      />
      {owners.length > 0 && (
        <Row style={{ marginTop: -8 }}>
          <T size={13} muted>
            Total owned
          </T>
          <Money n={r.owned} size={14} etb />
        </Row>
      )}
      {!money.length ? (
        <Box>
          <Menu
            icon={UserPlus}
            title="Who owns the money?"
            sub="Add yourself or a family member"
            onPress={() => go('account', { side: 'owner' })}
          />
        </Box>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 11 }}
        >
          {money.map((a) => (
            <Box key={a.id} onPress={() => go('detail', { id: a.id })} style={{ width: 166, gap: 15 }}>
              <Row>
                <Avatar a={a} />
                <T flex lines={1} weight={800}>
                  {a.name}
                </T>
              </Row>
              <Money n={balance(b, a.id)} size={19} />
            </Box>
          ))}
          <Box
            onPress={() => go('account', { side: 'owner' })}
            style={{ justifyContent: 'center', alignItems: 'center' }}
          >
            <Plus size={22} color={c.accent} />
            <T muted>Add owner</T>
          </Box>
        </ScrollView>
      )}
      <Box style={{ paddingVertical: 9 }}>
        <Menu
          title="Banks & Wallets"
          icon={Landmark}
          sub={
            banks.length
              ? banks.length + ' storage account' + (banks.length === 1 ? '' : 's')
              : 'Add a bank, wallet or cash holding'
          }
          onPress={() => go('banks')}
          tail={banks.length ? <Money n={r.stored} /> : undefined}
        />
      </Box>
      <Head title="Recent transactions" action="View all" onPress={() => go('transactions')} />
      <Box style={{ gap: 6 }}>
        {entries.length ? (
          entries.slice(0, 5).map((e) => <Activity e={e} key={e.id} />)
        ) : (
          <Menu
            title="Import existing records"
            sub="Paste text or open a CSV or Excel file"
            onPress={() => go('import')}
            icon={Upload}
          />
        )}
      </Box>
    </Screen>
  )
}
export function Accounts({ storage = false }: { storage?: boolean }) {
  const { b, c } = useLedger(),
    side = storage ? 'storage' : 'owner',
    list = accounts(b, side)
  const [q, set] = useState(''),
    [archive, toggle] = useState(false)
  const filtered = list.filter(
    (a) =>
      a.archived === archive &&
      [a.name, a.institution, a.mask].join(' ').toLowerCase().includes(q.toLowerCase()),
  )
  const add = () => go('account', { side })
  return (
    <Screen
      title={storage ? 'Banks & Wallets' : 'Accounts'}
      tab={storage ? undefined : 'accounts'}
      right={<Circle icon={Plus} label="Create account" onPress={add} />}
    >
      <Hero n={total(b, side)} label={storage ? 'Total funds held' : 'Total owned'}>
        <T color="#D5EFDF" size={12}>
          {list.length} {storage ? 'storage' : 'ownership'} accounts · Including archived funds
        </T>
      </Hero>
      <Box style={{ paddingVertical: 9 }}>
        {storage ? (
          <Menu
            icon={Scale}
            title="Reconcile balances"
            sub="Check actual funds against the book"
            onPress={() => go('reconcile')}
          />
        ) : (
          <Menu
            icon={Landmark}
            title="Banks & Wallets"
            sub="See where funds are held"
            onPress={() => go('banks')}
          />
        )}
      </Box>
      {list.length > 4 && <SearchBar value={q} set={set} />}
      <Head
        title={archive ? 'Archived' : storage ? 'Storage accounts' : 'Owners'}
        action={archive ? 'Show active' : 'Archived'}
        onPress={() => toggle(!archive)}
      />
      {filtered.map((a) => {
        const check = b.checks.get(a.id),
          gap = check ? BigInt(check.value) - balance(b, a.id) : undefined
        return (
          <Box key={a.id}>
            <AccountRow a={a} />
            {storage && (
              <Tap onPress={() => go('verify', { id: a.id })}>
                <Row style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 10 }}>
                  <T size={12} muted flex>
                    {check ? 'Verified ' + day(check.at) : 'No manual balance yet'}
                  </T>
                  {check && <Money size={13} n={check.value} color={gap ? c.red : c.green} />}
                  <T color={gap ? c.red : c.accent} size={12}>
                    {gap ? 'Review' : 'Check'}
                  </T>
                </Row>
              </Tap>
            )}
          </Box>
        )
      })}
      {!filtered.length && (
        <T muted>
          {archive || q
            ? 'No matching accounts.'
            : storage
              ? 'Use a different nickname for each account, even at the same bank.'
              : 'Add yourself and each person whose funds you manage.'}
        </T>
      )}
      {!archive && (
        <Btn icon={Plus} onPress={add} title={storage ? 'Add bank, wallet or cash' : 'Add owner'} />
      )}
      <Btn icon={ArrowRightLeft} title="Fund allocations" soft onPress={() => go('allocations')} />
    </Screen>
  )
}
export function AccountForm() {
  const { b, save, v } = useLedger(),
    p = params(),
    a = b.accounts.get(p.id),
    side = a?.side ?? (p.side as Side) ?? 'owner',
    owner = side === 'owner'
  const [name, N] = useState(
      a?.name ?? (owner ? b.contacts.find((c) => c.id === p.contact)?.name : undefined) ?? '',
    ),
    [initial, I] = useState(a?.initials ?? ''),
    [inst, S] = useState(a?.institution ?? ''),
    [mask, M] = useState(a?.mask ?? ''),
    [cat, C] = useState<Account['category']>(a?.category ?? (owner ? 'Owner' : 'Bank')),
    [amount, A] = useState(''),
    [color, K] = useState(a?.color ?? colors[b.accounts.size % colors.length])
  const [main, D] = useState(get('default' + v.id) === p.id || !accounts(b, 'storage').length)
  function submit() {
    const x: Account = {
      type: 'account',
      side,
      name: name.trim(),
      id: a?.id ?? uid(),
      version: (a?.version ?? 0) + 1,
      color,
      category: cat,
      initials: initial.trim().toUpperCase(),
      institution: inst.trim(),
      mask: mask.trim(),
      archived: a?.archived ?? false,
    }
    const n = amount ? parse(amount) : 0n
    save(n ? [x, opening(uid(), x, n)] : [x])
    if (!owner) {
      if (main) put('default' + v.id, x.id)
      else if (get('default' + v.id) === x.id) put('default' + v.id, '')
    }
    back()
  }
  return (
    <Screen title={a ? 'Edit account' : owner ? 'Add owner' : 'Add storage'}>
      {!owner && (
        <Chips
          items={options(['Bank', 'Wallet', 'Cash'])}
          value={cat}
          set={(s) => C(s as Account['category'])}
        />
      )}
      <Field
        label={owner ? 'Owner name' : 'Account nickname'}
        value={name}
        onChangeText={N}
        placeholder={owner ? 'e.g. Alex' : 'e.g. CBE • Main'}
      />
      {owner ? (
        <Field
          label="Initials · Optional"
          value={initial}
          onChangeText={I}
          maxLength={3}
          placeholder="Automatic"
        />
      ) : (
        <>
          <Field
            label="Institution"
            value={inst}
            onChangeText={S}
            placeholder={cat === 'Cash' ? 'Cash location' : 'Bank or wallet provider'}
          />
          {cat !== 'Cash' && (
            <Field
              label="Account number · Last four digits only"
              keyboardType="number-pad"
              maxLength={4}
              value={mask}
              onChangeText={M}
              placeholder="••••"
            />
          )}
          <Btn
            soft={main}
            onPress={() => D(!main)}
            icon={main ? Check : Wallet}
            title={main ? 'Default for quick entry' : 'Set as default'}
          />
        </>
      )}
      <T muted size={13}>
        Account color
      </T>
      <Row style={{ flexWrap: 'wrap' }}>
        {colors.map((col, i) => (
          <Tap
            key={col}
            label={'Color ' + (i + 1)}
            onPress={() => K(col)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: col,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {color === col && <Check color="white" size={19} />}
          </Tap>
        ))}
      </Row>
      {!a && (
        <>
          <Field
            label="Opening balance · ETB"
            keyboardType="numeric"
            value={amount}
            onChangeText={A}
            placeholder="0.00"
          />
          <T muted size={13}>
            This starting amount affects {owner ? 'ownership' : 'storage'} only. Enter the other side
            separately. Any difference appears in Reconciliation.
          </T>
        </>
      )}
      <Btn onPress={() => attempt(submit)} title={a ? 'Save changes' : 'Create account'} />
      {a && (
        <Btn
          soft
          icon={Archive}
          title={a.archived ? 'Restore account' : 'Archive account'}
          onPress={() =>
            attempt(() => {
              save([{ ...a, version: a.version + 1, archived: !a.archived }])
              back()
            })
          }
        />
      )}
    </Screen>
  )
}
export function Transactions({ detail = false }: { detail?: boolean }) {
  const { b, c } = useLedger(),
    p = params(),
    a = detail ? b.accounts.get(p.id) : undefined
  const [q, set] = useState(''),
    [from, F] = useState(''),
    [to, Z] = useState(''),
    [count, more] = useState(50),
    [side, S] = useState('All')
  const r = a ? report(b, a.id, from, to) : null
  const lines: { e: Entry; running?: bigint }[] = r
    ? r.rows.slice().reverse()
    : b.entries
        .slice()
        .sort((a, z) => z.at.localeCompare(a.at))
        .map((e) => ({ e }))
  const results = lines.filter(
    ({ e }) =>
      matches(b, e, q) &&
      (!from || day(e.at) >= from) &&
      (!to || day(e.at) <= to) &&
      (side === 'All' ||
        (side === 'Ownership'
          ? e.kind === 'owners'
          : side === 'Storage'
            ? e.kind === 'banks'
            : e.kind === 'deposit' || e.kind === 'withdrawal' || e.kind === 'fee')),
  )
  if (detail && !a)
    return (
      <Screen title="Account">
        <T>Account unavailable</T>
      </Screen>
    )
  return (
    <Screen
      title={a ? a.name : 'Transactions'}
      tab={a ? undefined : 'transactions'}
      right={
        <Circle
          label={a ? 'Edit account' : 'Import'}
          icon={a ? Settings2 : Upload}
          onPress={() => (a ? go('account', { id: a.id }) : go('import'))}
        />
      }
    >
      {a && r && (
        <>
          <Hero
            n={balance(b, a.id)}
            label={a.side === 'owner' ? 'Current ownership' : 'Current book balance'}
          >
            <Flow income={r.received} out={r.sent} />
          </Hero>
          <Row>
            <View style={{ flex: 1 }}>
              <T muted size={12}>
                Period opening
              </T>
              <Money n={r.start} />
            </View>
            <View style={{ flex: 1 }}>
              <T muted size={12}>
                Period closing
              </T>
              <Money n={r.closing} />
            </View>
            <Circle
              icon={Plus}
              label="New entry"
              tone="mint"
              onPress={() => go('new', { [a.side]: a.id })}
            />
          </Row>
          <HoldingsLink account={a} />
          {a.side === 'owner' && <LoanLink owner={a.id} />}
          {a.side === 'storage' && (
            <Box>
              <Menu
                icon={Scale}
                title="Verify actual balance"
                sub={
                  b.checks.has(a.id)
                    ? 'Last checked ' + day(b.checks.get(a.id)!.at)
                    : 'No balance recorded'
                }
                onPress={() => go('verify', { id: a.id })}
              />
              <Menu
                icon={Upload}
                title="Match bank statement"
                onPress={() => go('import', { storage: a.id, mode: 'statement' })}
              />
            </Box>
          )}
          <Btn
            small
            soft
            title="View fund allocations"
            onPress={() => go('allocations', { [a.side]: a.id })}
          />
        </>
      )}
      <SearchBar value={q} set={set} focus={!!p.focus} />
      <Range from={from} to={to} a={F} z={Z} />
      {from > to && !!to && <T color={c.red}>Start date must come first.</T>}
      {!a ? (
        <Chips items={options(['All', 'Payments', 'Ownership', 'Storage'])} value={side} set={S} />
      ) : (
        <>
          <Row>
            <View style={{ flex: 1 }}>
              <Btn
                icon={FileText}
                small
                title="Share PDF"
                onPress={() => attempt(() => shareReport(b, a, from, to, 'pdf'))}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Btn
                icon={FileSpreadsheet}
                small
                soft
                title="Share Excel"
                onPress={() => attempt(() => shareReport(b, a, from, to, 'xlsx'))}
              />
            </View>
          </Row>
          <T size={12} muted>
            Statements include all entries for the selected dates. The smaller figure is the running
            balance.
          </T>
        </>
      )}
      <Box style={{ gap: 5 }}>
        {results.slice(0, count).map((row) => (
          <Activity key={row.e.id} {...row} account={a?.id} />
        ))}
        {!results.length && <T muted>No matching transactions.</T>}
        {results.length > count && <Btn title="Load more" soft onPress={() => more(count + 50)} />}
      </Box>
    </Screen>
  )
}
export function Reconciliation() {
  const { b, c } = useLedger(),
    r = reconcile(b)
  return (
    <Screen title="Reconciliation">
      <Box>
        {[
          ['Total owned', r.owned],
          ['Storage book', r.stored],
          ['Book minus owned', r.bookGap],
          ['Last verified total', r.missing ? undefined : r.actual],
          ['Actual minus book', r.actualGap],
          ['Actual minus owned', r.ownerGap],
        ].map(([label, v], i) => (
          <Row key={String(label)}>
            <T flex muted>
              {label}
            </T>
            {v === undefined ? (
              <T muted>Incomplete</T>
            ) : (
              <Money n={v} color={[2, 4, 5].includes(i) ? (v ? c.red : c.green) : c.ink} />
            )}
          </Row>
        ))}
      </Box>
      {!!r.missing && (
        <Box>
          <T muted>{r.missing} account(s) still need a balance check.</T>
          <Row>
            <T flex>Verified subset difference</T>
            <Money n={r.checkedGap} color={r.checkedGap ? c.red : c.green} />
          </Row>
        </Box>
      )}
      <T muted size={13}>
        Latest checks may be from different dates. Differences compare those values with current books.
        No entry is posted by a check.
      </T>
      <Head
        title="Banks & Wallets"
        action="Add storage"
        onPress={() => go('account', { side: 'storage' })}
      />
      {r.rows.map(({ a, check, gap }) => (
        <Box key={a.id}>
          <AccountRow a={a} />
          <Row>
            <T flex muted>
              {check ? 'Actual · ' + day(check.at) : 'Unchecked'}
            </T>
            {check && <Money n={check.value} />}
          </Row>
          {gap !== undefined && (
            <Row>
              <T flex>Difference</T>
              <Money n={gap} signed color={gap ? c.red : c.green} />
            </Row>
          )}
          <Row>
            <Btn title="Verify" small onPress={() => go('verify', { id: a.id })} />
            <Btn
              title="Match statement"
              small
              soft
              onPress={() => go('import', { storage: a.id, mode: 'statement' })}
            />
          </Row>
        </Box>
      ))}
      {!!b.statements.length && <Head title="Statement reviews" />}
      {b.statements
        .slice()
        .reverse()
        .map((s) => (
          <Box key={s.id}>
            <T weight={800}>
              {b.accounts.get(s.storage)?.name} · {day(s.at)}
            </T>
            {s.lines.map((l, i) => (
              <Tap
                key={i}
                onPress={() =>
                  l.match
                    ? go('entry', { id: l.match })
                    : go('new', {
                        storage: s.storage,
                        amount: format(abs(BigInt(l.value)), false),
                        kind: BigInt(l.value) > 0n ? 'deposit' : 'withdrawal',
                        note: l.note,
                        date: l.date,
                      })
                }
              >
                <Row>
                  <T flex size={12}>
                    {l.date} · {l.note}
                    {'\n'}
                    {l.match ? 'Matched' : 'Unmatched at review'}
                  </T>
                  <Money n={l.value} color={l.match ? c.green : c.red} />
                </Row>
              </Tap>
            ))}
          </Box>
        ))}
    </Screen>
  )
}
export function Verify() {
  const { b, c, v, save } = useLedger(),
    id = params().id,
    a = b.accounts.get(id)!,
    book = balance(b, id)
  const [value, set] = useState('')
  if (!a || a.side !== 'storage')
    return (
      <Screen title="Balance check">
        <T>Storage account unavailable</T>
      </Screen>
    )
  let gap: bigint | undefined
  try {
    gap = parse(value) - book
  } catch {}
  return (
    <Screen title="Verify balance">
      <Box>
        <AccountRow a={a} />
      </Box>
      <Field
        label="Actual available · ETB"
        keyboardType="numeric"
        value={value}
        onChangeText={set}
        placeholder="Enter bank or wallet balance"
      />
      {gap != null && (
        <Row>
          <T flex>Actual minus book</T>
          <Money n={gap} color={gap ? c.red : c.green} />
        </Row>
      )}
      <Btn
        disabled={gap == null}
        title="Save check only"
        onPress={() =>
          attempt(() => {
            save([
              {
                type: 'check',
                storage: id,
                at: new Date().toISOString(),
                value: String(parse(value)),
                expected: String(book),
              },
            ])
            back()
          })
        }
      />
      <Btn
        title="Record a separate correction"
        soft
        onPress={() => go('new', { kind: 'adjustment', storage: id })}
      />
      <Head title="Previous checks" />
      {v.rows
        .flatMap((r) => r.batch.changes)
        .reverse()
        .map((x, i) =>
          x.type === 'check' && x.storage === id ? (
            <Box key={i}>
              <T muted>{new Date(x.at).toLocaleString()}</T>
              <Row>
                <T flex>Actual</T>
                <Money n={x.value} />
              </Row>
              <Row>
                <T flex>Book at check</T>
                <Money n={x.expected} />
              </Row>
            </Box>
          ) : null,
        )}
    </Screen>
  )
}
export function Allocations() {
  const { b, save } = useLedger(),
    p = params(),
    os = accounts(b, 'owner'),
    ss = accounts(b, 'storage')
  const [o, O] = useState(p.owner || os[0]?.id || ''),
    [s, S] = useState(p.storage || ss[0]?.id || ''),
    [v, V] = useState('')
  const n = b.allocations.get(key(o, s)) ?? 0n
  return (
    <Screen title="Fund allocations">
      <T muted>
        By default, funds are pooled. Reserve an amount for one owner at one location. Release it before
        spending those reserved funds.
      </T>
      <Select title="Owner" items={os} value={o} set={O} />
      <Select title="Location" items={ss} value={s} set={S} />
      <Box>
        <Row>
          <T flex>Currently reserved</T>
          <Money n={n} />
        </Row>
        {[o, s].filter(Boolean).map((id) => (
          <Row key={id}>
            <T flex muted>
              {b.accounts.get(id)?.name} · Pooled
            </T>
            <Money n={balance(b, id) - reserved(b, id)} />
          </Row>
        ))}
      </Box>
      <Field
        label="New reserved total · ETB"
        value={v}
        onChangeText={V}
        keyboardType="numeric"
        placeholder="Enter 0 to release"
      />
      <Btn
        title="Update allocation"
        onPress={() =>
          attempt(() => {
            save([
              { type: 'allocation', owner: o, storage: s, before: String(n), value: String(parse(v)) },
            ])
            V('')
          })
        }
      />
      <Head title="All allocations" />
      {[...b.allocations].map(([pair, n]) => {
        const [i, j] = pair.split('/')
        return (
          <Box
            key={pair}
            onPress={() => {
              O(i)
              S(j)
              V('')
            }}
          >
            <Row>
              <T flex>
                {b.accounts.get(i)?.name} · {b.accounts.get(j)?.name}
              </T>
              <Money n={n} />
            </Row>
          </Box>
        )
      })}
    </Screen>
  )
}
