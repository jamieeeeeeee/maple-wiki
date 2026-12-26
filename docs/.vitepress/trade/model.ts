// Amounts are integers. Store currency in millionths of a dollar and MESO in single coins.
export const DOLLAR = 1_000_000n
export const YI = 100_000_000n
export const WAN = 10_000n
export const BATCH = 10n * YI
export const FULL = 1_000_000n // 100%, precision 0.0001 percentage point
export const assets = ['cash', 'gash', 'mp', 'meso', 'vip', 'item'] as const
export type Asset = typeof assets[number]
export type Wallet = Record<Asset, bigint>
export const names: Record<Asset, string> = {
  cash: '台幣', gash: '樂豆點', mp: '楓葉點數', meso: '楓幣', vip: 'VIP 點數', item: '目標道具',
}
export const units: Record<Asset, string> = {
  cash: '元', gash: '點', mp: 'MP', meso: '億', vip: '點', item: '件',
}
export const scales: Wallet = { cash: DOLLAR, gash: 1n, mp: 1n, meso: YI, vip: 1n, item: 1n }
export const wallet = (v: Partial<Wallet> = {}): Wallet =>
  ({ cash: 0n, gash: 0n, mp: 0n, meso: 0n, vip: 0n, item: 0n, ...v })

export const tiers = [
  { name: '非 VIP', buy: 20n, gift: 16n, shop: false },
  { name: '銀牌', buy: 20n, gift: 16n, shop: true },
  { name: '金牌', buy: 30n, gift: 24n, shop: true },
  { name: '鑽石', buy: 40n, gift: 32n, shop: true },
  { name: '皇家', buy: 50n, gift: 40n, shop: true },
  { name: '皇家黑', buy: 50n, gift: 40n, shop: true },
] as const
export type Tier = typeof tiers[number]
export interface Market {
  buy: bigint // base coins per dollar before fees
  sell: bigint
  fee: bigint
  platform: bigint
  officialBuy: bigint
  officialSell: bigint
}
export interface Target {
  name: string
  qty: bigint
  cash: bigint | null
  meso: bigint | null
  resaleCash: bigint | null
  resaleMeso: bigint | null
}
export interface Scenario {
  held: Wallet
  reserve: Wallet
  market: Market
  tier: Tier
  target: Target
  allowResale: boolean
}
export type Goal = 'external' | 'economic' | 'reserve'
export const max = (a: bigint, b: bigint) => a > b ? a : b
export const min = (a: bigint, b: bigint) => a < b ? a : b
export const plus = (a: bigint) => max(0n, a)
export const ceil = (a: bigint, b: bigint) => (a + b - 1n) / b // nonnegative
export const available = (s: Scenario) => {
  const free = wallet()
  for (const k of assets) free[k] = s.held[k] - s.reserve[k]
  return free
}

// Text fields let users clear one quote without confusing it with a free item.
export const defaults = {
  cash: '0', gash: '0', mp: '10000', meso: '0', vip: '0', item: '0',
  buy: '2500', sell: '2500', fee: '', platform: '0', officialBuy: '51', officialSell: '50',
  priceCash: '13000', priceMeso: '4000', qty: '1', resaleCash: '', resaleMeso: '',
}
export type Field = keyof typeof defaults
export const example = { ...defaults, fee: '0' }
export const noReserves = { cash: '0', gash: '0', mp: '0', meso: '0', vip: '0', item: '0' }
export const formDefaults = () => ({
  fields: { ...defaults }, name: '', tier: 0, goal: 'external' as Goal,
  keep: { ...noReserves }, allowResale: false,
})
export type Form = ReturnType<typeof formDefaults>

export function parseNumber(raw: string, scale: bigint): bigint | null {
  const s = raw.normalize('NFKC').trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?$/.test(s) || s.length > 28) return null
  const [whole, frac = ''] = s.replaceAll(',', '').split('.')
  const digits = String(scale).length - 1
  if (frac.replace(/0+$/, '').length > digits) return null
  return BigInt(whole) * scale + BigInt(frac.slice(0, digits).padEnd(digits, '0') || '0')
}

export function validate(form: Form) {
  const errors: Record<string, string> = {}
  function read(key: string, text: string, scale = 1n, positive = false) {
    const amount = parseNumber(text, scale)
    if (amount === null || (positive && amount === 0n)) {
      const precision = scale === 1n ? '整數' : '數字，最多 ' + (String(scale).length - 1) + ' 位小數'
      errors[key] = '請填' + (positive ? '正' : '非負') + precision
    }
    return amount ?? 0n
  }
  const f = form.fields
  const held = wallet()
  const reserve = wallet()
  for (const k of assets) {
    held[k] = read(k, f[k], scales[k])
    if (form.goal === 'reserve') {
      reserve[k] = read('keep-' + k, form.keep[k], scales[k])
      if (reserve[k] > held[k]) errors['keep-' + k] = '保留量超過持有量'
    }
  }
  const market: Market = {
    buy: read('buy', f.buy, WAN, true), sell: read('sell', f.sell, WAN, true),
    platform: read('platform', f.platform, DOLLAR),
    fee: read('fee', f.fee.trim() || '0', FULL / 100n),
    officialBuy: read('officialBuy', f.officialBuy, 1n, true),
    officialSell: read('officialSell', f.officialSell, 1n, true),
  }
  if (market.fee >= FULL) errors.fee = '手續費須低於 100%'
  const optional = (k: Field, scale: bigint) => f[k].trim() ? read(k, f[k], scale, true) : null
  const target: Target = {
    name: form.name.trim() || '目標道具', qty: read('qty', f.qty, 1n, true),
    cash: optional('priceCash', DOLLAR), meso: optional('priceMeso', YI),
    resaleCash: optional('resaleCash', DOLLAR), resaleMeso: optional('resaleMeso', YI),
  }
  if (target.cash === null && target.meso === null) errors.priceCash = '至少填一種購買單價'
  const scenario: Scenario = { held, reserve, target, market, tier: tiers[form.tier], allowResale: form.allowResale }
  return { errors, scenario: Object.keys(errors).length ? null : scenario }
}
