import { Check, FileUp, X } from 'lucide-react-native'
import React, { useMemo, useState } from 'react'
import { accounts, Change, ensure, journal, leg, Line, opening } from './book'
import { inspect, plain, Raw } from './exchange'
import { readRows } from './files'
import {
  attempt,
  back,
  Box,
  Btn,
  Chips,
  Circle,
  Field,
  go,
  Head,
  options,
  params,
  pick,
  Row,
  Screen,
  Select,
  T,
  useLedger,
} from './ui'
import { get, uid } from './vault'
export function Importer() {
  const { b, v, c, save } = useLedger(),
    p = params(),
    os = accounts(b, 'owner').filter((a) => !a.archived),
    ss = accounts(b, 'storage').filter((a) => !a.archived)
  const [mode, M] = useState(p.mode ?? 'records'),
    [owner, O] = useState(os[0]?.id ?? ''),
    [storage, S] = useState(
      p.storage || ss.find((a) => a.id === get('default' + v.id))?.id || ss[0]?.id || '',
    )
  const [input, I] = useState(''),
    [rows, R] = useState<Raw[]>([]),
    [start, B] = useState(0),
    [accepted, A] = useState(false),
    [token] = useState(uid)
  const [side, D] = useState('Ownership'),
    openingMode = mode === 'opening',
    statement = mode === 'statement',
    useOwner = !statement && (!openingMode || side === 'Ownership'),
    useStorage = !openingMode || side === 'Storage'
  const bank = storage || ss[0]?.id || '',
    who = owner || os[0]?.id || ''
  const status = useMemo(() => inspect(rows, b, bank, mode), [rows, b, bank, mode])
  function replace(xs: Raw[]) {
    R(xs)
    A(false)
    B(0)
  }
  const complete = status.every((x) => !x.issues.length),
    checked = rows.filter((_, i) => status[i].match).length
  function commit() {
    ensure(rows.length && complete && accepted, 'Review all flagged fields before saving')
    ensure((!useOwner || who) && (!useStorage || bank), 'Choose the relevant accounts')
    let records: Change[] = []
    if (statement) {
      const lines: Line[] = rows.map((r, i) => ({
        date: r.date,
        note: [r.note, r.ref].filter(Boolean).join(' · '),
        value: String(status[i].n),
        match: status[i].match,
      }))
      records.push({ type: 'statement', storage: bank, at: new Date().toISOString(), id: uid(), lines })
    } else if (openingMode) {
      ensure(rows.length === 1, 'Import one opening balance per account')
      records.push({
        ...opening(uid(), b.accounts.get(useOwner ? who : bank)!, status[0].n),
        note: rows[0].note,
        ref: rows[0].ref,
      })
    } else {
      records = rows.map((r, i) => {
        const { n } = status[i]
        return journal(uid(), n > 0n ? 'deposit' : 'withdrawal', [leg(who, n), leg(bank, n)], {
          note: r.note,
          ref: r.ref.trim(),
          at: new Date(r.date + 'T12:00:00').toISOString(),
        })
      })
    }
    save(records, undefined, token)
    back()
  }
  return (
    <Screen title="Import & review">
      <Chips
        value={mode}
        items={[
          { id: 'records', name: 'Records' },
          { id: 'statement', name: 'Statement' },
          { id: 'opening', name: 'Opening' },
        ]}
        set={(s) => {
          M(s)
          A(false)
        }}
      />
      {openingMode && <Chips value={side} items={options(['Ownership', 'Storage'])} set={D} />}
      {useOwner &&
        (os.length ? (
          <Select title="Owner" items={os} value={who} set={O} />
        ) : (
          <Btn title="Add owner" soft onPress={() => go('account', { side: 'owner' })} />
        ))}
      {useStorage &&
        (ss.length ? (
          <Select title="Storage account" items={ss} value={bank} set={S} />
        ) : (
          <Btn title="Add storage" soft onPress={() => go('account', { side: 'storage' })} />
        ))}
      <T muted size={13}>
        {statement
          ? 'Match by date, signed amount and reference when provided. Saving a review never posts money.'
          : openingMode
            ? 'One signed opening per account. Enter each side independently.'
            : 'Positive amounts are received. Negative amounts are sent. Descriptions stay as written.'}
      </T>
      {!rows.length ? (
        <>
          <Field
            label="Paste one amount per line"
            multiline
            textAlignVertical="top"
            style={{ height: 134 }}
            placeholder={'+1.8M\n-249,000 Market\n-120,000 Alex CPO, October 17'}
            value={input}
            onChangeText={I}
          />
          <Btn title="Preview text" disabled={!input.trim()} onPress={() => replace(plain(input))} />
          <Btn
            soft
            title="Open CSV, Excel or TXT"
            icon={FileUp}
            onPress={() =>
              attempt(async () => {
                const list = await readRows()
                if (list) {
                  ensure(list.length, 'No rows found')
                  replace(list)
                }
              })
            }
          />
          <T muted size={13}>
            Use column headers Date, Amount, Description and Reference. You can also supply Debit and
            Credit instead of Amount. Use YYYY-MM-DD dates.
          </T>
        </>
      ) : (
        <>
          <Head title={rows.length + ' rows'} action="Start over" onPress={() => replace([])} />
          {statement && (
            <Box>
              <T weight={800}>
                {checked} matched · {rows.length - checked} unmatched
              </T>
              <T muted size={12}>
                If multiple entries could match, the line stays unmatched. Review exceptions under
                Reconciliation.
              </T>
            </Box>
          )}
          {!openingMode && rows.some((x) => !x.date) && (
            <Btn
              soft
              small
              title="Set all missing dates"
              onPress={() => pick('', (date) => replace(rows.map((x) => (x.date ? x : { ...x, date }))))}
            />
          )}
          {rows.slice(start, start + 10).map((r, j) => {
            const i = start + j,
              { issues, duplicate, match } = status[i]
            const update = (patch: Partial<Raw>) => {
              A(false)
              R(rows.map((x, k) => (k === i ? { ...x, ...patch } : x)))
            }
            return (
              <Box key={i}>
                <Row>
                  <T flex weight={800}>
                    Row {i + 1}
                  </T>
                  {statement && <T color={match ? c.green : c.red}>{match ? 'Matched' : 'Unmatched'}</T>}
                  <Circle
                    tone="shade"
                    label="Remove row"
                    icon={X}
                    onPress={() => replace(rows.filter((_, k) => k !== i))}
                  />
                </Row>
                <Field
                  label="Signed amount · ETB"
                  value={r.amount}
                  onChangeText={(amount) => update({ amount })}
                />
                {!openingMode && (
                  <Field
                    label="Date"
                    value={r.date}
                    placeholder="YYYY-MM-DD"
                    onChangeText={(date) => update({ date })}
                  />
                )}
                <Field
                  value={r.note}
                  label="Description"
                  onChangeText={(note) => update({ note, review: false })}
                />
                <Field value={r.ref} label="Reference" onChangeText={(ref) => update({ ref })} />
                {r.review && (
                  <T muted size={12}>
                    Confirm the description and any names or dates in it.
                  </T>
                )}
                {duplicate && <T color={c.red}>Possible duplicate · Review first</T>}
                {issues.map((m) => (
                  <T key={m} color={c.red}>
                    {m}
                  </T>
                ))}
              </Box>
            )
          })}
          {rows.length > 10 && (
            <Row>
              <Btn disabled={!start} small title="Previous" soft onPress={() => B(start - 10)} />
              <T flex>
                {start + 1} – {Math.min(start + 10, rows.length)}
              </T>
              <Btn
                disabled={start + 10 >= rows.length}
                small
                title="Next"
                soft
                onPress={() => B(start + 10)}
              />
            </Row>
          )}
          <Btn
            soft
            title={accepted ? 'Reviewed all rows' : 'Confirm rows & duplicate warnings'}
            icon={accepted ? Check : undefined}
            onPress={() => A(!accepted)}
          />
          <Btn
            disabled={!accepted || !complete}
            title={statement ? 'Save review only' : 'Commit import'}
            onPress={() => attempt(commit)}
          />
          {!complete && <T color={c.red}>Fix invalid amounts and dates before saving.</T>}
        </>
      )}
    </Screen>
  )
}
