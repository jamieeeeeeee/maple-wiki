import {
  BATCH, ceil, DOLLAR, max, min, plus, wallet, YI, WAN, FULL,
  type Asset, type Scenario, type Wallet,
} from './model.ts'
import { bid, buyQuote, saleQuote } from './transactions.ts'
import { potentialMP, redeemable, reward, spendForMP, VIP_PER_MP, vipInfo } from './vip.ts'

// Pool balances BEFORE rounding. Sell the inventory in only one currency.
// All-cash and all-MESO are the endpoints of the linear sale payoff (one fee).
export function liquidity(w: Wallet, s: Scenario) {
  const { market: m, target: t, tier } = s
  const mp = w.mp + potentialMP(w.gash, w.vip, tier)
  const coins = w.meso + mp / m.officialBuy * BATCH
  const cashSale = saleQuote(coins, m) + w.item * (t.resaleCash ?? 0n)
  const mesoSale = saleQuote(coins + w.item * (t.resaleMeso ?? 0n), m)
  return w.cash + max(cashSale, mesoSale)
}

export function conversion(w: Wallet, s: Scenario) {
  const { tier, market: m } = s
  const earned = reward(w.gash, tier)
  const vip = vipInfo(w.vip + earned, tier)
  const mp = w.mp + w.gash + vip.mp
  const coins = mp / m.officialBuy * BATCH
  return { earned, vip, mp, coins, left: mp % m.officialBuy, cash: saleQuote(coins + w.meso, m) }
}

// Finite candidate set: all small counts, otherwise points on both sides of
// funding thresholds, including partial last batches.
export function choices(end: bigint, pivots: bigint[], limit = 10n) {
  if (end <= limit) return Array.from({ length: Number(end) + 1 }, (_, i) => BigInt(i))
  const values = new Set<bigint>([0n, end])
  for (const p of [0n, end, ...pivots]) {
    for (const v of [p - 1n, p, p + 1n]) if (v >= 0n && v <= end) values.add(v)
  }
  return [...values]
}

export function tenders(s: Scenario, w: Wallet) {
  const { market: m, tier, target: t } = s
  if (!t.cash) return [t.qty]
  if (!t.meso) return [0n]
  const mp = w.mp + potentialMP(w.gash, w.vip, tier)
  return choices(t.qty, [
    w.meso / t.meso, (w.meso + mp / m.officialBuy * BATCH) / t.meso,
    t.qty - w.cash / t.cash, t.qty / 2n,
  ], 16n)
}

// Rebuild the whole basket from zero. First reserve the requested GASH, MP
// and VIP balances. GASH spent to earn VIP also contributes MP. Trade in only
// one direction on the official exchange and combine private orders.
export function replacement(w: Wallet, s: Scenario) {
  const { market: m, tier, target } = s
  const requiredSpend = ceil(w.vip, tier.buy)
  const cost = w.cash + w.gash * DOLLAR
  const mpFromSpend = (n: bigint) => n + redeemable(reward(n, tier) - w.vip, tier)
  const spendFor = (mp: bigint) =>
    requiredSpend + spendForMP(mp - requiredSpend, reward(requiredSpend, tier) - w.vip, tier)
  let best: bigint | null = null
  const lots = tenders({ ...s, target: { ...target, qty: w.item } }, wallet())
  for (const qty of lots) {
    const fixed = cost + (w.item - qty) * (target.cash ?? 0n)
    const coins = w.meso + qty * (target.meso ?? 0n)
    const consider = (spend: bigint, privateCoins: bigint) => {
      const cash = fixed + spend * DOLLAR + buyQuote(privateCoins, m)
      best = best === null ? cash : min(best, cash)
    }
    // Private MESO -> official MP, possibly topped up with GASH.
    const sellMax = ceil(plus(w.mp - mpFromSpend(requiredSpend)), m.officialSell)
    for (const b of choices(sellMax, [sellMax / 2n], 64n)) {
      consider(spendFor(w.mp - b * m.officialSell), coins + b * BATCH)
    }
    // GASH -> MP -> official MESO, private market covers the remainder.
    const buyMax = ceil(coins, BATCH)
    const extra = plus(mpFromSpend(spendFor(w.mp)) - w.mp) / m.officialBuy
    for (const b of choices(buyMax, [extra, buyMax / 2n], 64n)) {
      consider(spendFor(w.mp + b * m.officialBuy), plus(coins - b * BATCH))
    }
  }
  if (best === null) throw new RangeError('缺少重置價格')
  return best
}

export function standalone(s: Scenario, k: Asset) {
  const w = wallet({ [k]: s.held[k] })
  return { cash: liquidity(w, s), reset: replacement(w, s) }
}

export function quotes(s: Scenario) {
  const { market: m, target: t, tier } = s
  const implicit = t.cash && t.meso ? Number(t.cash * YI) / Number(DOLLAR * t.meso) : null
  const ratio = t.cash && t.meso ? Number(t.meso * DOLLAR) / Number(t.cash * WAN) : null
  // Marginal comparison, before whole-batch rounding or fixed platform fees.
  const factor = tier.shop ? VIP_PER_MP + tier.buy : VIP_PER_MP
  const par = Number(BATCH * factor * FULL) / Number(WAN * VIP_PER_MP * m.officialBuy * (FULL - m.fee))
  return {
    implicit, ratio, par,
    sell: Number(YI) / Number(m.sell),
    buy: Number(YI * FULL) / Number(bid(m)),
    privateMP: buyQuote(ceil(s.held.mp, m.officialSell) * BATCH, m),
  }
}
