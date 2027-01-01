import { ChevronDown, ChevronUp, Eye, EyeOff, Landmark, Users } from 'lucide-react-native'
import React, { useMemo, useState } from 'react'
import { View } from 'react-native'
import { Account, accounts } from './book'
import { holdings, traceHoldings } from './holdings'
import {
  Avatar,
  Box,
  Btn,
  Head,
  Hero,
  Menu,
  Money,
  Row,
  Screen,
  Select,
  T,
  Tap,
  go,
  params,
  useLedger,
} from './ui'

type Holding = ReturnType<typeof holdings>['rows'][number]

function caption(a: Account) {
  return [
    a.side === 'owner' ? '' : a.institution || a.category,
    a.mask ? '•• ' + a.mask : '',
    a.archived ? 'Archived' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function HoldingsLink({ account }: { account: Account }) {
  const owner = account.side === 'owner'
  return (
    <Box style={{ paddingVertical: 9 }}>
      <Menu
        icon={owner ? Landmark : Users}
        title={owner ? 'Holdings by account' : 'Holdings by owner'}
        sub={owner ? account.name + ' · Banks, wallets and cash' : 'See each person’s share'}
        onPress={() => go('holdings', { id: account.id })}
      />
    </Box>
  )
}

function BreakdownRow({ label, n }: { label: string; n: bigint }) {
  return (
    <Row>
      <T flex muted size={13}>
        {label}
      </T>
      <View style={{ maxWidth: '52%' }}>
        <Money n={n} size={14} />
      </View>
    </Row>
  )
}

function Portion({
  account,
  row,
  open,
  toggle,
}: {
  account: Account
  row: Holding
  open: boolean
  toggle: () => void
}) {
  const { c, hidden } = useLedger()
  const { other, amount, reserved, traced, inferred } = row
  const owner = account.side === 'owner' ? account : other
  const storage = account.side === 'storage' ? account : other
  const Arrow = open ? ChevronUp : ChevronDown
  return (
    <View style={{ gap: 10 }}>
      <Tap onPress={toggle}>
        <Row style={{ minHeight: 53 }} gap={8}>
          <Avatar a={other} />
          <View style={{ flex: 1, gap: 3 }}>
            <T weight={800} lines={open ? undefined : 2}>
              {other.name}
            </T>
            {!!caption(other) && (
              <T size={12} muted>
                {caption(other)}
              </T>
            )}
          </View>
          <View style={{ maxWidth: '43%', gap: 3, alignItems: 'flex-end' }}>
            <Money n={amount} size={16} color={amount || hidden ? c.ink : c.sub} />
            {!hidden && reserved > 0n && (
              <T size={11} color={c.accent}>
                Includes reserve
              </T>
            )}
          </View>
          <Arrow size={16} color={c.sub} />
        </Row>
      </Tap>
      {open && (
        <View style={{ backgroundColor: c.shade, padding: 13, borderRadius: 14, gap: 9 }}>
          <BreakdownRow label="Reserved" n={reserved} />
          <BreakdownRow label="From transactions" n={traced} />
          <BreakdownRow label="From balances" n={inferred} />
          {!hidden && inferred > 0n && (
            <T muted size={12}>
              {owner
                ? 'The other locations cannot hold this part of the owner’s balance, so the book places it here.'
                : 'The other owners cannot account for this part of the balance, so the book assigns it to this person.'}
            </T>
          )}
          <T muted size={12}>
            Reserving money keeps it here until you release it. It does not change either balance.
          </T>
          <Btn
            small
            title="Manage allocation"
            onPress={() => go('allocations', { owner: owner.id, storage: storage.id })}
          />
          <Btn
            small
            soft
            title={other.side === 'storage' ? 'Open storage account' : 'Open owner account'}
            onPress={() => go('detail', { id: other.id })}
          />
        </View>
      )}
    </View>
  )
}

export function HoldingsView() {
  const { b, c, hidden, hide } = useLedger()
  const { id } = params()
  const [selected, select] = useState(id)
  const [expanded, expand] = useState('')
  const trace = useMemo(() => traceHoldings(b), [b])
  const account = b.accounts.get(selected)
  if (!account)
    return (
      <Screen title="Holdings">
        <T>Account unavailable.</T>
      </Screen>
    )
  const owner = account.side === 'owner'
  const { total, located, unassigned, balanced, rows } = holdings(b, account, trace)
  const options = accounts(b, account.side).map((a) => ({
    id: a.id,
    name: a.name + (a.archived ? ' · Archived' : ''),
  }))
  const width = total > 0n ? Number((located * 10000n) / total) / 100 : 0
  return (
    <Screen title={owner ? 'Holdings by account' : 'Holdings by owner'}>
      <Select
        title={owner ? 'Owner' : 'Storage account'}
        items={options}
        value={selected}
        set={(v) => {
          select(v)
          expand('')
        }}
      />
      <Hero
        n={total}
        label={owner ? 'Total owned' : 'Book balance'}
        action={
          <Tap label="Toggle amounts" onPress={hide}>
            {hidden ? <EyeOff size={18} color="#DBF4E2" /> : <Eye size={18} color="#DBF4E2" />}
          </Tap>
        }
      >
        {!hidden && total > 0n && (
          <View style={{ height: 6, backgroundColor: '#ffffff38', borderRadius: 4, overflow: 'hidden' }}>
            <View style={{ height: 6, width: `${width}%`, backgroundColor: c.lime }} />
          </View>
        )}
        <Row style={{ marginTop: 5 }}>
          <View style={{ flex: 1, gap: 3 }}>
            <T color="#D8EBDF" size={12}>
              {owner ? 'Located' : 'Assigned'}
            </T>
            <Money n={located} color="white" size={18} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <T color="#D8EBDF" size={12}>
              {unassigned < 0n ? 'Deficit' : 'Unassigned'}
            </T>
            <Money n={unassigned} color="white" size={18} />
          </View>
        </Row>
      </Hero>
      <Head
        title={unassigned > 0n ? 'Known amounts · ETB' : owner ? 'Locations · ETB' : 'Owners · ETB'}
      />
      {rows.length ? (
        <Box style={{ gap: 9 }}>
          {rows.map((row, i) => (
            <View
              key={row.other.id}
              style={i ? { paddingTop: 9, borderTopWidth: 1, borderColor: c.line } : {}}
            >
              <Portion
                account={account}
                row={row}
                open={expanded === row.other.id}
                toggle={() => expand(expanded === row.other.id ? '' : row.other.id)}
              />
            </View>
          ))}
        </Box>
      ) : (
        <Btn
          soft
          title={owner ? 'Add bank, wallet or cash' : 'Add owner'}
          onPress={() => go('account', { side: owner ? 'storage' : 'owner' })}
        />
      )}
      {unassigned > 0n && (
        <Box>
          <T weight={800}>Why is some money unassigned?</T>
          <T muted size={13}>
            {balanced
              ? 'Pooled funds can have more than one possible split. Each row shows the minimum we can place there. Tap a row to review it or reserve an amount.'
              : 'The books differ or a balance is negative. Only transactions and reservations are used. Review the accounts before assigning the rest.'}
          </T>
        </Box>
      )}
      {!balanced && <Btn soft title="Review balances" onPress={() => go('reconcile')} />}
      <T muted size={12}>
        Based on current book balances, transactions and reservations. Tap a row for the breakdown.
        Archived accounts are included.
      </T>
    </Screen>
  )
}
