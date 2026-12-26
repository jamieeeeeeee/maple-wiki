import {
  available, BATCH, ceil, DOLLAR, FULL, min, plus, wallet, type Scenario, type Wallet,
} from './model.ts'
import { bid, buyQuote, coinsForCash, Ledger, saleQuote } from './transactions.ts'
import { choices, liquidity, tenders } from './valuation.ts'
import { potentialMP, redeemable, reward, spendForMP, useVouchers, vipInfo, VIP_PER_MP } from './vip.ts'

export const routes = {
  A: '台幣直接購買', B: '全部私人購入楓幣', C: '儲值買 MP 換楓幣',
  D: '現有 MP 換楓幣', E: '現有楓幣購買', F: 'VIP 兌換 MP 換楓幣',
  G: 'MP 變現後台幣購買', H: '楓幣變現後台幣購買',
  Dplus: '使用 MP 後私人補足', Eplus: '使用楓幣後私人補足', Fplus: '使用 VIP 後私人補足',
  pooled: '合併資產換楓幣', liquid: '合併資產變現後購買', topup: '合併資產再儲值補足',
  mixed: '官方與私人市場混合購入', split: '分件用台幣與楓幣購買', stock: '先轉售庫存再購買',
}
export type Route = keyof typeof routes
type Inventory = { forCash: bigint, forMeso: bigint }
const noSale: Inventory = { forCash: 0n, forMeso: 0n }

interface Order extends Inventory {
  payMeso: bigint // items paid for with MESO
  topup: bigint
  gash: bigint
  vouchers: bigint
  batches: bigint
  buy: bigint
  sell: bigint
}
const order = (payMeso: bigint, sale = noSale): Order => ({
  payMeso, ...sale, topup: 0n, gash: 0n, vouchers: 0n, batches: 0n, buy: 0n, sell: 0n,
})

export interface Plan {
  route: Route
  order: Order
  ledger: Ledger
  external: bigint
  economic: bigint
  remaining: bigint
}
export type Metric = 'external' | 'economic'
export const metricFor = (goal: string): Metric => goal === 'economic' ? 'economic' : 'external'

function execute(s: Scenario, o: Order, route: Route, before: bigint): Plan {
  const { market: m, target: t } = s
  const ledger = new Ledger(s)
  ledger.trade('T12', o.forCash)
  ledger.trade('T13', o.forMeso)
  ledger.fundFor(o.topup * DOLLAR)
  ledger.trade('T01', o.topup)
  ledger.trade('T02', o.gash)
  ledger.trade('T04', o.vouchers)
  ledger.trade('T07', o.batches)
  ledger.trade('T06', o.sell)
  ledger.fundFor(buyQuote(o.buy, m))
  ledger.trade('T05', o.buy)
  ledger.trade('T11', o.payMeso)
  ledger.fundFor((t.cash ?? 0n) * (t.qty - o.payMeso))
  ledger.trade('T10', t.qty - o.payMeso)
  if (ledger.state.item !== s.held.item - ledger.sold + t.qty) throw new Error('購入件數不符')
  const remaining = liquidity({ ...ledger.state, item: ledger.state.item - t.qty }, s)
  const external = ledger.external
  return { route, order: o, ledger, external, remaining, economic: before + external - remaining }
}

// Direct, MP-only, VIP-only and MESO-only alternatives remain visible even if
// pooling balances is cheaper. Every route is executed by the same ledger.
function benchmarks(s: Scenario, free: Wallet, add: (key: Route, o: Order) => void) {
  const { market: m, target: t, tier } = s
  const blocked: Partial<Record<Route, string>> = {}
  const mpLots = free.mp / m.officialBuy
  if (t.cash) {
    add('A', order(0n))
    const need = coinsForCash(t.cash * t.qty, m)
    for (const route of ['G', 'H'] as const) {
      const sell = min(need, route === 'G' ? mpLots * BATCH : free.meso)
      if (saleQuote(sell, m)) {
        add(route, { ...order(0n), sell, batches: route === 'G' ? ceil(sell, BATCH) : 0n })
      } else blocked[route] = '可用餘額不足以變現'
    }
  }
  if (t.meso) {
    const need = t.meso * t.qty
    const batches = ceil(need, BATCH)
    const mp = batches * m.officialBuy
    const base = order(t.qty)
    add('B', { ...base, buy: need })
    const gash = spendForMP(mp, 0n, tier)
    const vouchers = useVouchers(mp - gash, redeemable(reward(gash, tier), tier))
    add('C', { ...base, batches, gash, topup: gash, vouchers })
    if (free.meso >= need) add('E', base)
    else {
      blocked.E = '可用楓幣不足'
      if (free.meso) add('Eplus', { ...base, buy: need - free.meso })
    }
    const vipMP = redeemable(free.vip, tier)
    for (const route of ['D', 'F'] as const) {
      const lots = min(batches, route === 'D' ? mpLots : vipMP / m.officialBuy)
      const buy = plus(need - lots * BATCH)
      if (buy) blocked[route] = route === 'D' ? '現有 MP 不足' : tier.shop ? '可兌換 MP 不足' : '需銀牌以上'
      if (lots) add(buy ? (route === 'D' ? 'Dplus' : 'Fplus') : route, {
        ...base, batches: lots, buy,
        vouchers: route === 'F' ? useVouchers(lots * m.officialBuy, vipMP) : 0n,
      })
    }
  }
  return blocked
}

// Only inventory present before this purchase can fund it. Consider partial
// sales near the cash/MESO shortfall as well as a split between both tenders.
function inventory(s: Scenario, w: Wallet): Inventory[] {
  const { target: t } = s
  const result = [noSale]
  if (!s.allowResale || !w.item || (!t.resaleCash && !t.resaleMeso)) return result
  const cashGap = plus((t.cash ?? 0n) * t.qty - w.cash)
  const mesoGap = plus((t.meso ?? 0n) * t.qty - w.meso)
  const cashCount = t.resaleCash ? ceil(cashGap, t.resaleCash) : 0n
  const mesoCount = t.resaleMeso ? ceil(mesoGap, t.resaleMeso) : 0n
  for (const count of choices(w.item, [cashCount, mesoCount], 4n)) {
    if (!count) continue
    if (t.resaleCash) result.push({ forCash: count, forMeso: 0n })
    if (t.resaleMeso) result.push({ forCash: 0n, forMeso: count })
    if (t.resaleCash && t.resaleMeso && count > 1n) {
      const forCash = min(count - 1n, cashCount || count / 2n)
      result.push({ forCash, forMeso: count - forCash })
    }
  }
  return result
}

// Treat the path as a directed acyclic sequence. Search item tenders,
// inventory sales, official batch counts and the private-market remainder.
// Solve the minimum GASH spend including joint VIP thresholds for each count.
function mixedOrders(s: Scenario, free: Wallet, add: (key: Route, o: Order) => void) {
  const { market: m, tier, target: t } = s
  const funded = (free.mp + potentialMP(free.gash, free.vip, tier)) / m.officialBuy
  // A small top-up can unlock several batches at once. Include both the next
  // coupon threshold and the last one reached by fully funding the order.
  const missing = vipInfo(free.vip + reward(free.gash, tier), tier).missing
  const lotsAt = (spend: bigint) => (free.mp + potentialMP(spend, free.vip, tier)) / m.officialBuy
  const next = missing ? lotsAt(free.gash + ceil(missing, tier.buy)) : funded
  const cached = new Map<bigint, Pick<Order, 'gash' | 'vouchers' | 'topup'>>()
  function cover(batches: bigint) {
    const known = cached.get(batches)
    if (known) return known
    const gap = plus(batches * m.officialBuy - free.mp)
    const gash = spendForMP(gap, free.vip, tier)
    const vip = free.vip + reward(gash, tier)
    const vouchers = useVouchers(gap - gash, redeemable(vip, tier))
    const mix = { gash, vouchers, topup: plus(gash - free.gash) }
    cached.set(batches, mix)
    return mix
  }
  for (const sale of inventory(s, free)) {
    const w = {
      ...free,
      cash: free.cash + sale.forCash * (t.resaleCash ?? 0n),
      meso: free.meso + sale.forMeso * (t.resaleMeso ?? 0n),
    }
    for (const payMeso of tenders(s, w)) {
      const cashGap = plus((t.qty - payMeso) * (t.cash ?? 0n) - w.cash)
      const coins = payMeso * (t.meso ?? 0n)
      const gap = plus(coins - w.meso)
      const lots = ceil(gap, BATCH)
      const toSell = coinsForCash(cashGap, m)
      const maxSale = min(funded, ceil(plus(coins + toSell - w.meso), BATCH))
      const pivots = [funded, free.mp / m.officialBuy, lots / 2n]
      if (tier.shop && lots > funded) {
        const cap = redeemable(free.vip + reward(cover(lots).gash, tier), tier)
        const trigger = ceil(plus(cap * VIP_PER_MP - free.vip), tier.buy)
        pivots.push(next, lotsAt(trigger))
      }
      const options = choices(lots, pivots)
      if (cashGap && maxSale > lots) options.push(maxSale)
      for (const batches of options) {
        const o = { ...order(payMeso, sale), ...cover(batches), batches }
        const delta = w.meso + batches * BATCH - coins
        o.buy = plus(-delta)
        // Only sell existing assets. Never buy and sell on the same market,
        // or top up for the purpose of selling back into TWD.
        if (!o.topup && delta > 0n && toSell) {
          const sell = min(delta, toSell)
          if (saleQuote(sell, m)) o.sell = sell
        }
        const key = sale !== noSale ? 'stock'
          : payMeso && payMeso < t.qty ? 'split'
          : !payMeso ? 'liquid'
          : o.buy && batches ? 'mixed'
          : o.topup ? 'topup' : 'pooled'
        add(key, o)
      }
    }
  }
}

function compare(a: Plan, b: Plan, by: Metric) {
  const other = by === 'external' ? 'economic' : 'external'
  const diff = a[by] - b[by] || a[other] - b[other]
  return diff < 0n ? -1 : diff > 0n ? 1 : a.ledger.steps.length - b.ledger.steps.length
}

export function optimize(s: Scenario, by: Metric = 'external') {
  const before = liquidity(s.held, s)
  const free = available(s)
  const seen = new Set<string>()
  // Retain both winners for each family. Two different routes with the same
  // primary metric remain tied, even when the secondary metric differs.
  const leaders = new Map<string, Plan>()
  function add(route: Route, o: Order) {
    const id = Object.values(o).join('/')
    if (seen.has(id)) return
    seen.add(id)
    const plan = execute(s, o, route, before)
    for (const metric of ['external', 'economic'] as const) {
      const key = route + metric
      const current = leaders.get(key)
      if (!current || compare(plan, current, metric) < 0) leaders.set(key, plan)
    }
  }
  const blocked = benchmarks(s, free, add)
  mixedOrders(s, free, add)
  const plans = [...new Set(leaders.values())].sort((a, b) => compare(a, b, by))
  const bestFor = (k: Metric) => plans.reduce((a, b) => compare(a, b, k) <= 0 ? a : b)
  const cash = bestFor('external')
  const economic = bestFor('economic')
  const ranked = plans.map((p, i) => ({
    ...p, rank: 1 + plans.findIndex(q => q[by] === p[by]), id: i,
    name: routes[p.route] + (leaders.get(p.route + 'external') === leaders.get(p.route + 'economic')
      ? '' : p === leaders.get(p.route + 'external') ? '（現金優先）' : '（成本優先）'),
  }))
  const best = ranked[0]
  return {
    before, by, plans: ranked, best, cash, economic, blocked, count: seen.size,
    tied: plans.filter(p => p[by] === best[by]).length,
    next: ranked.find(p => p[by] > best[by]),
  }
}

export function usage(s: Scenario, result: ReturnType<typeof optimize>) {
  const fromZero = optimize({ ...s, held: wallet(), reserve: wallet() }).cash.external
  const marginal = (k: keyof Wallet) => {
    if (s.held[k] === s.reserve[k]) return 0n
    const without = { ...s, held: { ...s.held, [k]: 0n }, reserve: { ...s.reserve, [k]: 0n } }
    return plus(optimize(without).cash.external - result.cash.external)
  }
  return { fromZero, total: plus(fromZero - result.cash.external), marginal }
}

export function cycleWarnings(s: Scenario) {
  const { market: m, target: t, tier } = s
  const warnings: string[] = []
  if (m.officialSell > m.officialBuy) warnings.push('官方賣價高於買價')
  if (bid(m) > m.sell * FULL) warnings.push('私人買進後再出售可能獲利')
  const factor = VIP_PER_MP + (tier.shop ? tier.buy : 0n)
  const official = BATCH * factor
  const divisor = m.officialBuy * VIP_PER_MP
  if (official > m.sell * divisor) warnings.push('儲值換幣再出售可能獲利')
  const cash = t.resaleCash ?? 0n
  const meso = t.resaleMeso ?? 0n
  const cashOut = cash * m.sell > meso * DOLLAR ? cash * m.sell : meso * DOLLAR
  if ((t.cash && t.cash * m.sell < cashOut) ||
      (t.meso && (t.meso < meso || t.meso * DOLLAR < cash * m.sell ||
        t.meso * DOLLAR * FULL < cash * bid(m) || t.meso * DOLLAR * divisor < cash * official)))
    warnings.push('道具轉售可能形成價差循環')
  return warnings
}
