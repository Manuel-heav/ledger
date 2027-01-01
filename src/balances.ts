import type { Book, Side } from './book'

export const sum = (xs: bigint[]) => xs.reduce((x, y) => x + y, 0n)
export const accounts = (b: Book, s: Side) => [...b.accounts.values()].filter((a) => a.side === s)
export const balance = (b: Book, id: string) => b.balances.get(id) ?? 0n
export const total = (b: Book, s: Side) => sum(accounts(b, s).map((a) => balance(b, a.id)))
export const key = (o: string, s: string) => o + '/' + s
export const reserved = (b: Book, id: string) =>
  sum([...b.allocations].filter(([pair]) => pair.split('/').includes(id)).map(([, n]) => n))
