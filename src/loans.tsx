import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Calendar,
  HandCoins,
  Plus,
} from 'lucide-react-native'
import React, { useRef, useState } from 'react'
import { Alert, View } from 'react-native'
import { Account, Loan, accounts, day, ensure, format, loanStatus, parse, remaining, sum } from './book'
import {
  available,
  contactName,
  issueLoan,
  loansFor,
  loanTitle,
  people,
  Person,
  repayLoan,
} from './people'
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
  Menu,
  Money,
  options,
  params,
  pick,
  Row,
  Screen,
  SearchBar,
  Select,
  T,
  useLedger,
} from './ui'
import { uid } from './vault'
import { TransferHolding } from './TransferHolding'

type Scope = { contact?: string; owner?: string }
export function LoanLink({ contact, owner }: Scope) {
  const { b } = useLedger()
  const loans = loansFor(b, { contact, owner })
  const open = loans.filter((l) => remaining(b, l) > 0n)
  return (
    <Box style={{ paddingVertical: 9 }}>
      <Menu
        title="Loans"
        icon={HandCoins}
        sub={open.length ? open.length + ' outstanding' : 'Lend money or record a repayment'}
        onPress={() => go('loans', contact ? { contact } : owner ? { owner } : {})}
      />
    </Box>
  )
}
function Status({ loan }: { loan: Loan }) {
  const { b, c } = useLedger()
  const status = loanStatus(b, loan)
  return (
    <T weight={800} size={13} color={status === 'Overdue' ? c.red : status === 'Paid' ? c.green : c.sub}>
      {status}
    </T>
  )
}
function AmountLine({ title, amount }: { title: string; amount: bigint }) {
  return (
    <Row>
      <T muted flex>
        {title}
      </T>
      <Money n={amount} etb />
    </Row>
  )
}
export function Loans() {
  const { b } = useLedger(),
    { contact, owner } = params()
  const [view, choose] = useState('All'),
    [query, search] = useState('')
  const loans = loansFor(b, { contact, owner })
  const scope = contact ? contactName(b, contact) : owner ? b.accounts.get(owner)?.name : ''
  const active = loans.filter((l) => remaining(b, l) > 0n)
  const lent = (l: Loan) => (contact ? l.lenderContact === contact : l.lender === owner)
  const outstanding = (list: Loan[]) => sum(list.map((l) => remaining(b, l)))
  const filtered = loans.filter((l) => {
    if (view === 'Outstanding' && !remaining(b, l)) return false
    if (view === 'Paid' && loanStatus(b, l) !== 'Paid') return false
    if (view === 'Overdue' && loanStatus(b, l) !== 'Overdue') return false
    return [
      loanTitle(b, l),
      b.accounts.get(b.index.get(l.id)?.transferStorage ?? '')?.name,
      b.index.get(l.id)?.note,
      b.accounts.get(l.lender)?.name,
      b.accounts.get(l.borrower)?.name,
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  })
  const start = (borrow = false) =>
    go('lend', {
      ...(contact ? { contact } : owner ? { owner } : {}),
      ...(borrow ? { borrow: 'yes' } : {}),
    })
  return (
    <Screen title={scope ? scope + ' · Loans' : 'Loans'}>
      <Box>
        {scope ? (
          <>
            <AmountLine title="Owed to this person" amount={outstanding(active.filter(lent))} />
            <AmountLine title="This person owes" amount={outstanding(active.filter((l) => !lent(l)))} />
          </>
        ) : (
          <>
            <T muted>Outstanding principal · {active.length} open</T>
            <Money n={outstanding(active)} etb size={28} />
            <T muted size={12}>
              Already included in ownership balances. Bank and cash totals stay the same.
            </T>
          </>
        )}
      </Box>
      {scope ? (
        <Row>
          <View style={{ flex: 1 }}>
            <Btn icon={ArrowUpRight} title="Lend" onPress={() => start()} />
          </View>
          <View style={{ flex: 1 }}>
            <Btn soft icon={ArrowDownLeft} title="Borrow" onPress={() => start(true)} />
          </View>
        </Row>
      ) : (
        <Btn title="New loan" icon={Plus} onPress={() => start()} />
      )}
      {!!loans.length && (
        <Chips items={options(['All', 'Outstanding', 'Overdue', 'Paid'])} value={view} set={choose} />
      )}
      {loans.length > 4 && <SearchBar value={query} set={search} />}
      {filtered.map((l) => (
        <Box key={l.id} onPress={() => go('loan', { id: l.id })}>
          <Row>
            <T flex weight={800} size={16}>
              {loanTitle(b, l)}
            </T>
            <Status loan={l} />
          </Row>
          <Row>
            <T flex muted size={12}>
              {l.date}
              {l.due ? ' · Due ' + l.due : ''}
            </T>
            <Money n={l.principal} etb />
          </Row>
          {!!remaining(b, l) && <AmountLine title="Remaining" amount={remaining(b, l)} />}
          {!!b.index.get(l.id)?.note && (
            <T muted lines={2}>
              {b.index.get(l.id)?.note}
            </T>
          )}
        </Box>
      ))}
      {!filtered.length && (
        <Box>
          <T weight={800}>{loans.length ? 'No matching loans' : 'No loans yet'}</T>
          {!loans.length && (
            <T muted>
              Choose who lends and who borrows. Each loan has its own history, even if both people lend
              to each other.
            </T>
          )}
        </Box>
      )}
      {!!scope && <Btn soft title="All loans" onPress={() => go('loans')} />}
    </Screen>
  )
}
export function LoanDetail() {
  const { b, c } = useLedger(),
    { id } = params(),
    l = b.loans.get(id)
  if (!l)
    return (
      <Screen title="Loan">
        <T>Loan unavailable.</T>
      </Screen>
    )
  const location = b.accounts.get(b.index.get(l.id)?.transferStorage ?? '')
  const amount = remaining(b, l),
    cancelled = b.reversed.has(id)
  return (
    <Screen title="Loan details">
      <Box>
        <Row>
          <T weight={800} size={19} flex>
            {loanTitle(b, l)}
          </T>
          <Status loan={l} />
        </Row>
        <T muted size={12}>
          Lender → Borrower · {l.date}
        </T>
        {location && <T weight={700}>Loan issued in {location.name}</T>}
        <AmountLine title="Principal" amount={l.principal} />
        <AmountLine title="Repaid" amount={l.paid} />
        {!cancelled && (
          <>
            <View style={{ height: 6, backgroundColor: c.shade, borderRadius: 5, overflow: 'hidden' }}>
              <View
                style={{
                  height: 6,
                  width: (Number((l.paid * 10000n) / l.principal) / 100 + '%') as '100%',
                  backgroundColor: c.green,
                }}
              />
            </View>
            <AmountLine title="Outstanding" amount={amount} />
            {l.due && <T muted>Due {l.due}</T>}
          </>
        )}
        {!!b.index.get(l.id)?.note && <T>{b.index.get(l.id)?.note}</T>}
      </Box>
      {amount > 0n && (
        <Btn title="Record repayment" icon={HandCoins} onPress={() => go('repay', { id })} />
      )}
      <Head title="Ownership accounts" />
      <Box>
        <Menu
          title={b.accounts.get(l.lender)!.name}
          icon={ArrowUpRight}
          sub="Lender"
          onPress={() => go('detail', { id: l.lender })}
        />
        <Menu
          title={b.accounts.get(l.borrower)!.name}
          icon={ArrowDownLeft}
          sub="Borrower"
          onPress={() => go('detail', { id: l.borrower })}
        />
      </Box>
      <Head title="Loan history" />
      <Box>
        {[l.id, ...l.repayments].reverse().map((key) => {
          const e = b.index.get(key)!
          const undo = b.reversed.has(key) ? b.entries.find((r) => r.undo === key) : undefined
          return (
            <View key={key}>
              <Activity e={e} />
              {key !== l.id && !!e.note && <T muted>{e.note}</T>}
              {undo && <Activity e={undo} />}
            </View>
          )
        })}
      </Box>
      <T muted size={12}>
        Open a transaction to reverse it with a reason. Reverse any repayments before reversing the
        original loan.
      </T>
    </Screen>
  )
}

type Choice = { id: string; account?: string }
function Participant({
  label,
  choices,
  choice,
  set,
  owners,
}: {
  label: string
  choices: Person[]
  choice: Choice
  set: (v: Choice) => void
  owners: Account[]
}) {
  const selected = choices.find((p) => p.id === choice.id)
  return (
    <>
      <Select
        title={label}
        placeholder={'Choose ' + label.toLowerCase()}
        items={choices.map((p) => ({ id: p.id, name: p.name }))}
        value={choice.id}
        set={(id) => set({ id })}
      />
      {selected && !selected.owner && (
        <>
          <Select
            title={label + ' ownership account'}
            items={owners}
            value={choice.account ?? ''}
            set={(account) => set({ ...choice, account })}
          />
          <Btn
            soft
            small
            title="Create owner for this contact"
            onPress={() => go('account', { side: 'owner', contact: selected.contact!.id })}
          />
        </>
      )}
    </>
  )
}
function resolved(choices: Person[], choice: Choice, owners: Account[]) {
  const who = choices.find((p) => p.id === choice.id)
  if (!who) return
  return { ...who, owner: who.owner ?? owners.find((a) => a.id === choice.account) }
}
export function LoanForm() {
  const { b, save, c, hidden } = useLedger(),
    p = params(),
    repay = p.page === 'repay'
  const loan = repay ? b.loans.get(p.id) : undefined
  const choices = people(b),
    owners = accounts(b, 'owner').filter((a) => !a.archived)
  const initial =
    choices.find(
      (x) => (p.contact && x.contact?.id === p.contact) || (p.owner && x.owner?.id === p.owner),
    )?.id ?? ''
  const [from, F] = useState<Choice>({ id: p.borrow ? '' : initial }),
    [to, Z] = useState<Choice>({ id: p.borrow ? initial : '' })
  const original = loan && b.accounts.get(b.index.get(loan.id)?.transferStorage ?? '')
  const [location, setLocation] = useState(original && !original.archived ? original.id : '')
  const [value, V] = useState(''),
    [date, D] = useState(() => day(new Date())),
    [due, U] = useState(''),
    [note, N] = useState('')
  const busy = useRef(false)
  const lender = resolved(choices, from, owners),
    borrower = resolved(choices, to, owners)
  const source = loan ? b.accounts.get(loan.borrower) : lender?.owner
  const target = loan ? b.accounts.get(loan.lender) : borrower?.owner
  const left = loan ? remaining(b, loan) : 0n
  if (repay && !left)
    return (
      <Screen title="Repayment">
        <T>No outstanding amount on this loan.</T>
      </Screen>
    )
  function submit() {
    if (busy.current) return
    const terms = { amount: parse(value), date, note, due, storage: location }
    ensure(source && target, 'Choose a lender, borrower and both ownership accounts')
    ensure(!source.archived && !target.archived, 'Restore the archived ownership account first')
    ensure(loan || (lender && borrower), 'Choose both people')
    const changes = loan
      ? [repayLoan(b, loan.id, terms, uid)]
      : issueLoan(b, lender!, borrower!, terms, uid)
    const amount = hidden ? 'the entered amount' : format(terms.amount) + ' ETB'
    Alert.alert(
      loan ? 'Record repayment?' : 'Record loan?',
      source.name +
        ' → ' +
        target.name +
        ' · ' +
        amount +
        (location ? '\nHeld in ' + b.accounts.get(location)?.name : '\nPooled funds') +
        '\nOnly ownership changes. No bank or wallet balance will change.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: () =>
            attempt(() => {
              if (busy.current) return
              save(changes)
              busy.current = true
              back()
            }),
        },
      ],
    )
  }
  return (
    <Screen title={repay ? 'Record repayment' : 'New loan'}>
      {loan ? (
        <Box>
          <T weight={800}>
            {contactName(b, loan.borrowerContact)} repays {contactName(b, loan.lenderContact)}
          </T>
          <AmountLine title="Still owed" amount={left} />
        </Box>
      ) : (
        <>
          <Participant
            label="Lender"
            choice={from}
            set={(x) => {
              F(x)
              setLocation('')
            }}
            choices={choices}
            owners={owners}
          />
          <Row>
            <T flex muted size={13}>
              The lender provides the funds.
            </T>
            <Circle
              label="Swap lender and borrower"
              icon={ArrowLeftRight}
              tone="mint"
              onPress={() => {
                F(to)
                Z(from)
                setLocation('')
              }}
            />
          </Row>
          <Participant label="Borrower" choice={to} set={Z} choices={choices} owners={owners} />
          {owners.length < 2 && (
            <Btn title="Add owner" soft onPress={() => go('account', { side: 'owner' })} />
          )}
        </>
      )}
      {!!source && (
        <Box>
          <T weight={800} color={c.accent}>
            {source.name} → {target?.name ?? 'Choose recipient'}
          </T>
          <AmountLine title="Available to transfer" amount={available(b, source.id)} />
        </Box>
      )}
      <Field
        label={repay ? 'Repayment · ETB' : 'Principal · ETB'}
        value={value}
        onChangeText={V}
        keyboardType="decimal-pad"
        placeholder="0.00"
      />
      {loan && <Btn small soft title="Use remaining amount" onPress={() => V(format(left, false))} />}
      <TransferHolding source={source?.id ?? ''} selected={location} set={setLocation} amount={value} />
      <Btn
        soft
        icon={Calendar}
        title={(repay ? 'Repaid on ' : 'Lent on ') + date}
        onPress={() => pick(date, D)}
      />
      {!repay && (
        <Row>
          <View style={{ flex: 1 }}>
            <Btn
              soft
              icon={Calendar}
              title={due ? 'Due ' + due : 'Add due date · Optional'}
              onPress={() => pick(due, U)}
            />
          </View>
          {!!due && <Btn small soft title="Clear" onPress={() => U('')} />}
        </Row>
      )}
      <Field
        label="Note · Optional"
        value={note}
        onChangeText={N}
        placeholder={repay ? 'Payment reference' : 'What is this loan for?'}
      />
      <T muted size={13}>
        This transfers funds between owners inside Ledger. Bank balances stay unchanged. Only enter money
        that has not already been transferred in Ledger.
      </T>
      <Btn
        title={repay ? 'Record repayment' : 'Record loan'}
        icon={HandCoins}
        onPress={() => attempt(submit)}
      />
    </Screen>
  )
}
