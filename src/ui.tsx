import { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { LinearGradient } from 'expo-linear-gradient'
import { router, useLocalSearchParams } from 'expo-router'
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Check,
  ChevronDown,
  ChevronRight,
  Landmark,
  LayoutGrid,
  LucideIcon,
  Plus,
  Search,
  Settings2,
  Users,
  Wallet,
  X,
} from 'lucide-react-native'
import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import {
  abs,
  Account,
  balance,
  Book,
  Change,
  change,
  day,
  describe,
  Entry,
  format,
  entryLabel,
  net,
} from './book'
import type { Vault } from './vault'
export const light = {
  bg: '#F5F6F1',
  card: '#FFFFFF',
  ink: '#142E28',
  sub: '#657670',
  line: '#E2E8E1',
  accent: '#14664D',
  mint: '#E0F2E7',
  green: '#107654',
  red: '#C64245',
  rose: '#FDEDEC',
  lime: '#C4F184',
  shade: '#EFF2EC',
}
export const dark = {
  bg: '#0E1816',
  card: '#192622',
  ink: '#F2F7F0',
  sub: '#A4B8AF',
  line: '#2D4039',
  accent: '#A3E4BB',
  mint: '#244635',
  green: '#72DFA7',
  red: '#FF9089',
  rose: '#472828',
  lime: '#C4F184',
  shade: '#22342E',
}
export type Ctx = {
  b: Book
  v: Vault
  c: typeof light
  save: (x: Change[], image?: { id: string; data: string }, id?: string) => void
  refresh: () => void
  reload: () => Promise<void>
  lock: () => void
  sync: () => Promise<void>
  hidden: boolean
  hide: () => void
}
export const Context = createContext<Ctx>(null as any)
export const useLedger = () => useContext(Context)
export const params = () => useLocalSearchParams<Record<string, string>>()
export const go = (page: string, p: Record<string, string> = {}) =>
  router.push({ pathname: '/[page]', params: { page, ...p } })
export const back = () => (router.canGoBack() ? router.back() : router.replace('/'))
export function error(e: unknown) {
  Alert.alert('Ledger', (e as Error)?.message || 'Could not complete this action.')
}
export async function attempt(fn: () => unknown) {
  try {
    await fn()
  } catch (e) {
    error(e)
  }
}
export const font = (weight: number) =>
  weight >= 800 ? 'Heavy' : weight >= 700 ? 'Bold' : weight >= 600 ? 'Semi' : 'Regular'
type TextProps = {
  children: ReactNode
  size?: number
  weight?: number
  color?: string
  muted?: boolean
  lines?: number
  flex?: boolean
  right?: boolean
  fit?: boolean
}
export function T({
  children,
  size = 14,
  weight = 600,
  color,
  muted,
  lines,
  flex,
  right,
  fit,
}: TextProps) {
  const { c } = useLedger()
  return (
    <Text
      numberOfLines={fit ? 1 : lines}
      adjustsFontSizeToFit={fit}
      style={{
        color: color || (muted ? c.sub : c.ink),
        fontFamily: font(weight),
        fontSize: size,
        letterSpacing: size > 22 ? -1 : 0,
        flex: flex ? 1 : undefined,
        textAlign: right ? 'right' : 'left',
        fontVariant: ['tabular-nums'],
      }}
    >
      {children}
    </Text>
  )
}
export function Money({
  n,
  size = 16,
  signed = false,
  color,
  etb = false,
}: {
  n: bigint | string
  size?: number
  signed?: boolean
  color?: string
  etb?: boolean
}) {
  const { c, hidden } = useLedger(),
    v = BigInt(n)
  return (
    <T
      size={size}
      fit
      weight={800}
      color={color || (signed && v !== 0n ? (v > 0n ? c.green : c.red) : c.ink)}
    >
      {hidden ? '••••••' : (signed && v > 0n ? '+' : '') + format(v)}
      {etb ? ' ETB' : ''}
    </T>
  )
}
export function Row({
  children,
  style,
  gap = 10,
}: {
  children: ReactNode
  style?: ViewStyle
  gap?: number
}) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
}
export function Box({
  children,
  style,
  onPress,
}: {
  children: ReactNode
  style?: ViewStyle
  onPress?: () => void
}) {
  const { c } = useLedger()
  const card = (
    <View
      style={[
        {
          borderRadius: 21,
          padding: 16,
          gap: 12,
          backgroundColor: c.card,
          borderColor: c.line,
          borderWidth: StyleSheet.hairlineWidth,
        },
        style,
      ]}
    >
      {children}
    </View>
  )
  return onPress ? <Tap onPress={onPress}>{card}</Tap> : card
}
export function Tap({
  children,
  onPress,
  style,
  label,
  disabled,
}: {
  children: ReactNode
  onPress: () => void
  style?: ViewStyle
  label?: string
  disabled?: boolean
}) {
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={3}
      onPress={onPress}
      style={({ pressed }) => [style, { opacity: disabled ? 0.42 : pressed ? 0.66 : 1 }]}
    >
      {children}
    </Pressable>
  )
}
export function Btn({
  title,
  onPress,
  icon: Icon,
  soft,
  small,
  danger,
  disabled,
}: {
  title: string
  onPress: () => void
  icon?: LucideIcon
  soft?: boolean
  small?: boolean
  danger?: boolean
  disabled?: boolean
}) {
  const { c } = useLedger(),
    color = danger ? c.red : soft ? c.accent : '#fff'
  return (
    <Tap
      disabled={disabled}
      onPress={onPress}
      style={{
        backgroundColor: danger ? c.rose : soft ? c.mint : '#155B46',
        borderRadius: small ? 14 : 17,
        paddingHorizontal: small ? 13 : 17,
        minHeight: small ? 41 : 53,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 7,
      }}
    >
      {Icon && <Icon size={19} color={color} />}
      <T size={small ? 13 : 15} weight={800} color={color}>
        {title}
      </T>
    </Tap>
  )
}
export function Circle({
  icon: Icon,
  onPress,
  label,
  tone = 'card',
}: {
  icon: LucideIcon
  onPress: () => void
  label: string
  tone?: 'card' | 'shade' | 'mint'
}) {
  const { c } = useLedger()
  return (
    <Tap
      label={label}
      onPress={onPress}
      style={{
        backgroundColor: c[tone],
        width: 43,
        height: 43,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon size={21} color={c.ink} />
    </Tap>
  )
}
export function Head({
  title,
  action,
  onPress,
}: {
  title: string
  action?: string
  onPress?: () => void
}) {
  const { c } = useLedger()
  return (
    <Row style={{ marginTop: 6 }}>
      <T weight={800} size={18} flex>
        {title}
      </T>
      {action && onPress && (
        <Tap onPress={onPress}>
          <T weight={800} size={13} color={c.accent}>
            {action}
          </T>
        </Tap>
      )}
    </Row>
  )
}
export function Menu({
  title,
  sub,
  icon: Icon,
  onPress,
  tail,
}: {
  title: string
  sub?: string
  icon: LucideIcon
  onPress: () => void
  tail?: ReactNode
}) {
  const { c } = useLedger()
  return (
    <Tap onPress={onPress}>
      <Row style={{ minHeight: 52 }}>
        <View style={{ borderRadius: 15, backgroundColor: c.mint, padding: 11 }}>
          <Icon color={c.accent} size={20} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T size={15} weight={800}>
            {title}
          </T>
          {sub && (
            <T muted size={12}>
              {sub}
            </T>
          )}
        </View>
        {tail ?? <ChevronRight color={c.sub} size={18} />}
      </Row>
    </Tap>
  )
}
// Track focus within this form only. Recheck after the keyboard resizes the
// viewport, and when moving between fields with the keyboard already open.
const FocusField = createContext<(field: TextInput) => void>(() => {})
export function FormScroll({ children, ...props }: React.ComponentProps<typeof ScrollView>) {
  const scroll = useRef<ScrollView>(null)
  const active = useRef<TextInput | null>(null)
  const offset = useRef(0)
  const frame = useRef<number | undefined>(undefined)
  const reveal = useCallback(() => {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      const field = active.current
      const view = scroll.current?.getNativeScrollRef()
      if (!field?.isFocused() || !view) return
      view.measureInWindow((_, top, _width, height) => {
        field.measureInWindow((_x, y, _w, h) => {
          if (!field.isFocused() || !height || !h) return
          const bottom = Math.min(top + height, Keyboard.metrics()?.screenY ?? Infinity)
          const below = y + h + 20 - bottom
          const above = y - 28 - top
          const delta = below > 0 ? below : Math.min(0, above)
          if (Math.abs(delta) > 1)
            scroll.current?.scrollTo({ y: Math.max(0, offset.current + delta), animated: true })
        })
      })
    })
  }, [])
  useEffect(() => {
    const opened = Keyboard.addListener('keyboardDidShow', reveal)
    return () => {
      opened.remove()
      if (frame.current !== undefined) cancelAnimationFrame(frame.current)
    }
  }, [reveal])
  const focus = useCallback(
    (field: TextInput) => {
      active.current = field
      reveal()
    },
    [reveal],
  )
  return (
    <FocusField.Provider value={focus}>
      <ScrollView
        {...props}
        ref={scroll}
        onLayout={reveal}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.y
        }}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="none"
      >
        {children}
      </ScrollView>
    </FocusField.Provider>
  )
}
function FormInput(props: TextInputProps) {
  const ref = useRef<TextInput>(null)
  const focus = useContext(FocusField)
  return (
    <TextInput
      {...props}
      ref={ref}
      onFocus={(e) => {
        if (ref.current) focus(ref.current)
        props.onFocus?.(e)
      }}
    />
  )
}
export function Field({ label, style, ...p }: TextInputProps & { label?: string }) {
  const { c } = useLedger()
  return (
    <View style={{ gap: 6 }}>
      {label && (
        <T size={13} muted weight={700}>
          {label}
        </T>
      )}
      <FormInput
        placeholderTextColor={c.sub}
        selectionColor={c.accent}
        {...p}
        style={[
          {
            backgroundColor: c.card,
            borderColor: c.line,
            borderWidth: 1,
            paddingHorizontal: 14,
            paddingVertical: 12,
            minHeight: 51,
            color: c.ink,
            borderRadius: 15,
            fontFamily: 'Semi',
            fontSize: 15,
          },
          style,
        ]}
      />
    </View>
  )
}
export function SearchBar({
  value,
  set,
  focus,
}: {
  value: string
  set: (s: string) => void
  focus?: boolean
}) {
  const { c } = useLedger()
  return (
    <Row
      style={{
        backgroundColor: c.card,
        borderColor: c.line,
        borderWidth: 1,
        borderRadius: 16,
        paddingHorizontal: 14,
      }}
    >
      <Search size={19} color={c.sub} />
      <FormInput
        autoFocus={focus}
        placeholder="Name, description or amount"
        placeholderTextColor={c.sub}
        style={{ flex: 1, color: c.ink, height: 50, fontFamily: 'Semi' }}
        value={value}
        onChangeText={set}
      />
      {!!value && (
        <Tap label="Clear" onPress={() => set('')}>
          <X color={c.sub} size={19} />
        </Tap>
      )}
    </Row>
  )
}
export type Option = { id: string; name: string; selectedName?: string }
export function Select({
  title,
  items,
  value,
  set,
  placeholder = 'Choose…',
}: {
  title: string
  items: Option[]
  value: string
  set: (s: string) => void
  placeholder?: string
}) {
  const [open, show] = useState(false),
    [q, find] = useState(''),
    { c } = useLedger()
  const chosen = items.find((i) => i.id === value)
  return (
    <View style={{ gap: 6 }}>
      <T muted size={13} weight={700}>
        {title}
      </T>
      <Tap
        onPress={() => {
          show(true)
          find('')
        }}
      >
        <Row
          style={{
            borderColor: c.line,
            borderWidth: 1,
            paddingHorizontal: 14,
            minHeight: 52,
            borderRadius: 15,
            backgroundColor: c.card,
          }}
        >
          <T flex lines={1} muted={!chosen}>
            {chosen?.selectedName ?? chosen?.name ?? placeholder}
          </T>
          <ChevronDown color={c.sub} size={19} />
        </Row>
      </Tap>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => show(false)}>
        <KeyboardAvoidingView
          behavior="padding"
          style={{ flex: 1, backgroundColor: '#00191269', justifyContent: 'flex-end' }}
        >
          <Pressable style={{ flex: 1 }} onPress={() => show(false)} />
          <View
            style={{
              maxHeight: '82%',
              backgroundColor: c.bg,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              padding: 22,
              gap: 16,
              paddingBottom: 42,
            }}
          >
            <Row>
              <T flex size={21} weight={800}>
                {title}
              </T>
              <Circle icon={X} onPress={() => show(false)} label="Close" />
            </Row>
            {items.length > 7 && (
              <FocusField.Provider value={() => {}}>
                <SearchBar value={q} set={find} />
              </FocusField.Provider>
            )}
            <ScrollView keyboardShouldPersistTaps="handled">
              {!items.length && <T muted>Create an account first.</T>}
              {items
                .filter((i) => i.name.toLowerCase().includes(q.toLowerCase()))
                .map((i) => (
                  <Tap
                    key={i.id}
                    onPress={() => {
                      set(i.id)
                      show(false)
                    }}
                  >
                    <Row
                      style={{ paddingVertical: 16, borderBottomColor: c.line, borderBottomWidth: 1 }}
                    >
                      <T size={16} flex>
                        {i.name}
                      </T>
                      {i.id === value && <Check color={c.accent} size={19} />}
                    </Row>
                  </Tap>
                ))}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}
export function Chips({
  items,
  value,
  set,
}: {
  items: Option[]
  value: string
  set: (s: string) => void
}) {
  const { c } = useLedger()
  return (
    <Row gap={7} style={{ flexWrap: 'wrap' }}>
      {items.map((o) => (
        <Tap
          onPress={() => set(o.id)}
          key={o.id}
          style={{
            paddingVertical: 10,
            paddingHorizontal: 14,
            borderRadius: 24,
            backgroundColor: value === o.id ? '#155B46' : c.card,
            borderWidth: 1,
            borderColor: value === o.id ? '#155B46' : c.line,
          }}
        >
          <T size={13} color={value === o.id ? 'white' : c.ink} weight={700}>
            {o.name}
          </T>
        </Tap>
      ))}
    </Row>
  )
}
export const options = (names: string[]) => names.map((name) => ({ name, id: name }))
export const pick = (value: string, set: (s: string) => void) =>
  DateTimePickerAndroid.open({
    value: value ? new Date(value + 'T12:00:00') : new Date(),
    mode: 'date',
    onChange: (event, date) => {
      if (date && event.type === 'set') set(day(date))
    },
  })
export function Range({
  from,
  to,
  a,
  z,
}: {
  from: string
  to: string
  a: (x: string) => void
  z: (x: string) => void
}) {
  return (
    <Row>
      <View style={{ flex: 1 }}>
        <Btn small soft title={from || 'Start date'} onPress={() => pick(from, a)} />
      </View>
      <T muted>–</T>
      <View style={{ flex: 1 }}>
        <Btn small soft title={to || 'End date'} onPress={() => pick(to, z)} />
      </View>
      {!!(from || to) && (
        <Circle
          icon={X}
          label="All dates"
          onPress={() => {
            a('')
            z('')
          }}
        />
      )}
    </Row>
  )
}
export function Avatar({ a }: { a: Account }) {
  const Icon = a.category === 'Wallet' ? Wallet : a.category === 'Cash' ? Banknote : Landmark
  return (
    <View
      style={{
        backgroundColor: a.color,
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: a.side === 'owner' ? 22 : 15,
      }}
    >
      {a.side === 'owner' ? (
        <T color="#fff" weight={800} size={16}>
          {a.initials || a.name.slice(0, 2).toUpperCase()}
        </T>
      ) : (
        <Icon size={22} color="#fff" />
      )}
    </View>
  )
}
export function AccountRow({ a }: { a: Account }) {
  const { b, c } = useLedger()
  return (
    <Tap onPress={() => go('detail', { id: a.id })}>
      <Row style={{ minHeight: 54 }}>
        <Avatar a={a} />
        <View style={{ flex: 1 }}>
          <T lines={1} weight={800} size={15}>
            {a.name}
          </T>
          <T lines={1} muted size={12}>
            {a.archived
              ? 'Archived'
              : a.side === 'owner'
                ? 'Owner'
                : (a.institution || a.category) + (a.mask ? ' •• ' + a.mask : '')}
          </T>
        </View>
        <View style={{ maxWidth: '46%' }}>
          <Money n={balance(b, a.id)} />
        </View>
        <ChevronRight size={16} color={c.sub} />
      </Row>
    </Tap>
  )
}
export function Activity({ e, account, running }: { e: Entry; account?: string; running?: bigint }) {
  const { b, c } = useLedger(),
    delta = account ? change(e, account) : net(b, e, 'owner')
  const Icon = delta > 0n ? ArrowDownLeft : delta < 0n ? ArrowUpRight : ArrowLeftRight
  const when = new Date(e.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const from = describe(b, e, 'owner'),
    where = describe(b, e, 'storage')
  return (
    <Tap onPress={() => go('entry', { id: e.id })}>
      <Row style={{ minHeight: 62 }}>
        <View
          style={{
            padding: 11,
            borderRadius: 23,
            backgroundColor: delta > 0n ? c.mint : delta < 0n ? c.rose : c.shade,
          }}
        >
          <Icon color={delta > 0n ? c.green : delta < 0n ? c.red : c.sub} size={19} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <T weight={800} lines={1} size={14}>
            {e.loan ? entryLabel(e) : e.party || entryLabel(e)}
            {b.reversed.has(e.id) ? ' · Reversed' : ''}
          </T>
          <T muted size={12} lines={1}>
            {[when, from, where].filter(Boolean).join(' · ')}
          </T>
        </View>
        <View style={{ maxWidth: '42%', alignItems: 'flex-end', gap: 3 }}>
          <Money size={15} signed={!!delta} n={delta || abs(BigInt(e.legs[0].delta))} />
          {running != null && <Money size={11} color={c.sub} n={running} />}
        </View>
      </Row>
    </Tap>
  )
}
export function Hero({
  label,
  n,
  children,
  action,
}: {
  label: string
  n: bigint
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <LinearGradient
      colors={['#113A31', '#195942', '#187153']}
      start={{ x: 0.03, y: 0.25 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: 27, padding: 21, overflow: 'hidden', gap: 8 }}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 355 200" preserveAspectRatio="none">
          {Array.from({ length: 28 }, (_, i) => (
            <Path
              key={i}
              d={`M ${90 + i * 6} 260 C ${260 + i * 5} ${186 - i * 5} ${172 + i * 6} ${22 + i * 3} 411 ${-80 + i * 5}`}
              stroke="#BAEEA9"
              strokeWidth=".85"
              strokeOpacity=".16"
              fill="none"
            />
          ))}
        </Svg>
      </View>
      <Row>
        <T color="#D8EBDF" weight={700}>
          {label}
        </T>
        {action}
      </Row>
      <Row gap={7} style={{ marginBottom: 6 }}>
        <View style={{ flexShrink: 1 }}>
          <Money size={36} n={n} color="white" />
        </View>
        <T size={14} color="#CAEE9F" weight={800}>
          ETB
        </T>
      </Row>
      {children}
    </LinearGradient>
  )
}
export function Flow({ income, out }: { income: bigint; out: bigint }) {
  return (
    <Row gap={16} style={{ paddingTop: 15, borderTopWidth: 1, borderTopColor: '#ffffff30' }}>
      {[income, out].map((v, i) => {
        const Icon = i ? ArrowUpRight : ArrowDownLeft
        return (
          <View key={i} style={{ flex: 1, gap: 5 }}>
            <Row gap={5}>
              <Icon color={i ? '#FFB7A8' : '#C1F17E'} size={17} />
              <T size={12} color="#E9F8ED">
                {i ? 'Sent' : 'Received'}
              </T>
            </Row>
            <Money size={17} n={v} color="white" />
          </View>
        )
      })}
    </Row>
  )
}
const tabs = [
  ['Dashboard', LayoutGrid, 'home'],
  ['Accounts', Users, 'accounts'],
  ['Transactions', ArrowLeftRight, 'transactions'],
  ['Settings', Settings2, 'settings'],
] as const
function Nav({ tab }: { tab: string }) {
  const { c } = useLedger(),
    insets = useSafeAreaInsets()
  return (
    <Row
      gap={0}
      style={{
        paddingTop: 12,
        paddingBottom: Math.max(insets.bottom, 10),
        backgroundColor: c.card,
        borderTopWidth: 1,
        borderColor: c.line,
      }}
    >
      {tabs.map(([label, Icon, page], i) => {
        const color = tab === page ? c.accent : c.sub
        return (
          <React.Fragment key={page}>
            {i === 2 && (
              <Tap
                label="New transaction"
                style={{
                  backgroundColor: '#155B46',
                  borderRadius: 29,
                  marginTop: -22,
                  width: 57,
                  height: 57,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 4,
                  borderColor: c.bg,
                }}
                onPress={() => go('new')}
              >
                <Plus color="#fff" size={27} />
              </Tap>
            )}
            <Tap
              onPress={() => {
                if (tab !== page)
                  router.replace(page === 'home' ? '/' : { pathname: '/[page]', params: { page } })
              }}
              style={{ flex: 1, alignItems: 'center', gap: 5 }}
            >
              <Icon color={color} size={22} strokeWidth={tab === page ? 2.6 : 1.8} />
              <T size={10} weight={tab === page ? 800 : 600} color={color} fit>
                {label}
              </T>
            </Tap>
          </React.Fragment>
        )
      })}
    </Row>
  )
}
// Android can either resize the window or draw the IME over it. Reserve only
// the actual overlap and clear it unconditionally on hide, including when a
// different screen owned the keyboard. Hide coordinates can still report an inset.
export function KeyboardFrame({ children }: { children: ReactNode }) {
  const [bottom, setBottom] = useState(0)
  const [keyboard, setKeyboard] = useState(() => Keyboard.metrics()?.screenY)
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const show = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) =>
      setKeyboard(endCoordinates.screenY),
    )
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(undefined))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  if (Platform.OS !== 'android')
    return (
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {children}
      </KeyboardAvoidingView>
    )
  return (
    <View
      style={{ flex: 1, paddingBottom: keyboard === undefined ? 0 : Math.max(0, bottom - keyboard) }}
      onLayout={({ nativeEvent: { layout } }) => setBottom(layout.y + layout.height)}
    >
      {children}
    </View>
  )
}
export function Screen({
  title,
  tab,
  children,
  right,
  custom,
}: {
  title?: string
  tab?: string
  children: ReactNode
  right?: ReactNode
  custom?: ReactNode
}) {
  const { c } = useLedger()
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: c.bg }}
      edges={tab ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']}
    >
      <KeyboardFrame>
        <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', flex: 1 }}>
          <View style={{ paddingHorizontal: 19, paddingVertical: 14 }}>
            {custom ?? (
              <Row style={{ minHeight: 44 }}>
                {!tab && <Circle label="Back" icon={ArrowLeft} onPress={back} />}
                <T weight={800} size={tab ? 26 : 21} flex fit>
                  {title}
                </T>
                {right}
              </Row>
            )}
          </View>
          <FormScroll
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: 15, paddingHorizontal: 19, paddingTop: 3, paddingBottom: 40 }}
          >
            {children}
          </FormScroll>
        </View>
        {tab && <Nav tab={tab} />}
      </KeyboardFrame>
    </SafeAreaView>
  )
}
