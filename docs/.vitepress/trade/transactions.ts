import {
  assets, BATCH, ceil, DOLLAR, FULL, plus, wallet,
  type Market, type Scenario, type Wallet,
} from './model.ts'
import { reward, tickets, VIP_PER_MP } from './vip.ts'

// A single private order. Round only at the base-coin and micro-dollar boundary.
export const bid = (m: Market) => m.buy * (FULL - m.fee)
export const buyQuote = (coins: bigint, m: Market) =>
  coins > 0n ? ceil(coins * DOLLAR * FULL, bid(m)) + m.platform : 0n
export const saleQuote = (coins: bigint, m: Market) => plus(coins * DOLLAR / m.sell - m.platform)
export const coinsForCash = (cash: bigint, m: Market) =>
  cash > 0n ? ceil((cash + m.platform) * m.sell, DOLLAR) : 0n

export const actions = {
  funding: '額外投入台幣',
  T01: '官方儲值',
  T02: '購買 MP 並取得 VIP 回饋',
  T04: 'VIP 兌換 MP',
  T05: '私人購入楓幣',
  T06: '私人出售楓幣',
  T07: '官方購入楓幣',
  T08: '官方出售楓幣',
  T10: '台幣購買道具',
  T11: '楓幣購買道具',
  T12: '庫存道具轉售台幣',
  T13: '庫存道具轉售楓幣',
}
export type Action = keyof typeof actions
export interface Step {
  action: Action
  out: Partial<Wallet>
  into: Partial<Wallet>
  after: Wallet
}

// Only pre-existing inventory may be sold. Funding is explicit and never a negative balance.
export class Ledger {
  scenario: Scenario
  state: Wallet
  spent = wallet()
  steps: Step[] = []
  external = 0n
  platform = 0n
  feeCoins = 0n
  earned = 0n
  sold = 0n

  constructor(scenario: Scenario) {
    this.scenario = scenario
    this.state = { ...scenario.held }
    this.check(this.state)
  }

  private check(w: Wallet) {
    for (const k of assets) {
      if (w[k] < 0n || w[k] < this.scenario.reserve[k]) throw new RangeError('資產不足或動用保留量')
    }
  }

  private record(action: Action, out: Partial<Wallet>, into: Partial<Wallet>) {
    const after = { ...this.state }
    for (const k of assets) after[k] -= out[k] ?? 0n
    this.check(after)
    for (const k of assets) {
      after[k] += into[k] ?? 0n
      this.spent[k] += out[k] ?? 0n
    }
    this.steps.push({ action, out, into, after })
    this.state = after
  }

  fundFor(cost: bigint) {
    const need = cost - this.state.cash + this.scenario.reserve.cash
    if (need > 0n) {
      this.record('funding', {}, { cash: need })
      this.external += need
    }
  }

  // n is a whole point, voucher MP, base coin, whole official batch or whole item.
  trade(action: Exclude<Action, 'funding'>, n: bigint) {
    if (n < 0n) throw new RangeError('交易量不可為負')
    if (!n) return
    const { market: m, tier, target: t, allowResale, held, reserve } = this.scenario
    switch (action) {
      case 'T01':
        return this.record(action, { cash: n * DOLLAR }, { gash: n })
      case 'T02': {
        const vip = reward(n, tier)
        this.record(action, { gash: n }, { mp: n, vip }) // T03 is part of T02
        this.earned += vip
        return
      }
      case 'T04':
        if (!tier.shop) throw new RangeError('銀牌以上才可兌換')
        tickets(n)
        return this.record(action, { vip: n * VIP_PER_MP }, { mp: n })
      case 'T05': {
        const cash = buyQuote(n, m)
        const gross = (cash - m.platform) * m.buy
        const meso = gross * (FULL - m.fee) / (DOLLAR * FULL)
        this.record(action, { cash }, { meso })
        this.feeCoins += gross / DOLLAR - meso
        this.platform += m.platform
        return
      }
      case 'T06': {
        const cash = saleQuote(n, m)
        if (!cash) throw new RangeError('出售所得不足以支付平台費')
        this.record(action, { meso: n }, { cash })
        this.platform += m.platform
        return
      }
      case 'T07':
        return this.record(action, { mp: n * m.officialBuy }, { meso: n * BATCH })
      case 'T08':
        return this.record(action, { meso: n * BATCH }, { mp: n * m.officialSell })
      case 'T10':
        if (!t.cash) throw new RangeError('缺台幣單價')
        return this.record(action, { cash: n * t.cash }, { item: n })
      case 'T11':
        if (!t.meso) throw new RangeError('缺楓幣單價')
        return this.record(action, { meso: n * t.meso }, { item: n })
      case 'T12':
      case 'T13': {
        const price = action === 'T12' ? t.resaleCash : t.resaleMeso
        if (!price || !allowResale || n + this.sold > held.item - reserve.item)
          throw new RangeError('無法轉售庫存道具')
        this.record(action, { item: n }, action === 'T12' ? { cash: n * price } : { meso: n * price })
        this.sold += n
      }
    }
  }
}
