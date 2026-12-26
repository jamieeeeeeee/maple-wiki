import { assets, BATCH, ceil, DOLLAR, FULL, tiers, wallet, type Scenario } from './model.ts'
import { optimize, usage, type Metric } from './optimize.ts'
import { conversion, quotes, replacement, standalone } from './valuation.ts'
import { spendForMP } from './vip.ts'

export function valuation(s: Scenario) {
  const baseline = optimize(s)
  const use = usage(s, baseline)
  const rows = assets.map(key => ({
    key, ...standalone(s, key), use: use.marginal(key),
  }))
  return {
    rows, total: { cash: baseline.before, reset: replacement(s.held, s), use: use.total },
    fromZero: use.fromZero, quotes: quotes(s),
    all: conversion(s.held, s),
    mp: conversion(wallet({ mp: s.held.mp }), s),
    vip: conversion(wallet({ vip: s.held.vip }), s),
    gash: conversion(wallet({ gash: s.held.gash }), s),
  }
}

// Sweep one input at a time. Report the first observed change of winning
// route in each direction, then bisect that bracket to input precision.
// Whole batches and ties can cause further switches outside the bracket.
function switches(s: Scenario, by: Metric, key: 'buy' | 'sell', current: string) {
  const rate = s.market[key]
  const wins = (value: bigint) =>
    optimize({ ...s, market: { ...s.market, [key]: value } }, by).best.route
  const points = [90n, 75n, 50n, 25n, 10n]
  return [false, true].map(up => {
    let same = rate
    for (const pct of points) {
      const next = up ? rate * 100n / pct : rate * pct / 100n
      if (next === same || !next) continue
      const route = wins(next)
      if (route === current) {
        same = next
        continue
      }
      let changed = next
      while (up ? changed - same > 1n : same - changed > 1n) {
        const mid = (same + changed) / 2n
        if (wins(mid) === current) same = mid
        else changed = mid
      }
      return { rate: changed, route: wins(changed) }
    }
    return null
  })
}

export function sensitivity(s: Scenario, by: Metric) {
  const current = optimize(s, by).best.route
  const levels = tiers.map(tier => {
    const result = optimize({ ...s, tier }, by)
    const points = s.target.meso ? ceil(s.target.meso * s.target.qty, BATCH) * s.market.officialBuy : null
    return {
      name: tier.name, official: points ? spendForMP(points, 0n, tier) * DOLLAR : null,
      cash: result.cash.external, economic: result.economic.economic, route: result.best.route,
    }
  })
  const fees = [...new Set([0n, s.market.fee, ...[1n, 3n, 5n, 10n].map(n => n * FULL / 100n)])]
    .sort((a, b) => Number(a - b)).map(fee => {
      const { best, plans } = optimize({ ...s, market: { ...s.market, fee } }, by)
      const privateOnly = plans.find(p => p.route === 'B')
      return { fee, route: best.route, value: best[by], privateCost: privateOnly?.[by] ?? null }
    })
  return {
    levels, fees,
    rates: { buy: switches(s, by, 'buy', current), sell: switches(s, by, 'sell', current) },
  }
}

export type Valuation = ReturnType<typeof valuation>
export type Sensitivity = ReturnType<typeof sensitivity>
