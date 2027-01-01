import React, { useMemo } from 'react'
import { Box, Btn, Money, Row, Select, T, go, useLedger } from './ui'
import { accounts, format, parse } from './book'
import { traceHoldings, transferFunds } from './holdings'

export function TransferHolding({
  bank = false,
  source,
  selected,
  set,
  amount,
  edit,
}: {
  bank?: boolean
  source: string
  selected: string
  set: (id: string) => void
  amount: string
  edit?: string
}) {
  const { b, c, hidden } = useLedger()
  // The replacement is posted after an exact reversal in the same batch.
  const trace = useMemo(
    () => traceHoldings(edit ? { ...b, entries: b.entries.filter((e) => e.id !== edit) } : b),
    [b, edit],
  )
  const choices = accounts(b, bank ? 'owner' : 'storage').filter((a) => !a.archived)
  const current = choices.find((a) => a.id === selected)
  const limits = (id: string) => transferFunds(b, trace, source, id)
  const info = current && source ? limits(selected) : undefined
  let requested = 0n
  try {
    requested = parse(amount)
  } catch {}
  return (
    <>
      <Select
        title={bank ? 'Whose money?' : 'Bank, wallet or cash'}
        value={selected}
        set={set}
        placeholder="Select an active account"
        items={[
          { id: '', name: bank ? 'Pooled · No owner selected' : 'Pooled · No location selected' },
          ...choices.map((a) => {
            const name = a.name + (a.mask ? ' •• ' + a.mask : '')
            if (hidden || !source) return { id: a.id, name }
            const { limit, known } = limits(a.id)
            return {
              id: a.id,
              selectedName: name,
              name: name + ' · ' + (limit > known ? 'Up to ' : '') + format(limit) + ' ETB',
            }
          }),
        ]}
      />
      {!!selected && !current && (
        <T color={c.red}>This account is unavailable. Choose a different account.</T>
      )}
      {info && (
        <Box style={{ paddingVertical: 12, gap: 8 }}>
          <Row>
            <T flex size={13}>
              {info.known === info.limit ? 'Available here' : 'Known available'}
            </T>
            <Money n={info.known} etb size={15} />
          </Row>
          {info.limit > info.known && (
            <>
              <Row>
                <T flex size={13}>
                  Including pooled funds
                </T>
                <Money n={info.limit} etb size={15} />
              </Row>
              <T muted size={12}>
                Selecting this account assigns any extra amount from the unassigned pool.
              </T>
            </>
          )}
          {requested > info.limit && (
            <T color={c.red} size={13}>
              This amount exceeds the available funds here.
            </T>
          )}
          {info.reserve > 0n && (
            <>
              <Row>
                <T flex muted size={13}>
                  Reserved here
                </T>
                <Money n={info.reserve} size={14} etb />
              </Row>
              <Btn
                soft
                small
                title="Manage allocation"
                onPress={() =>
                  go('allocations', {
                    owner: bank ? selected : source,
                    storage: bank ? source : selected,
                  })
                }
              />
            </>
          )}
        </Box>
      )}
    </>
  )
}
