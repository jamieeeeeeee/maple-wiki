import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assets, BATCH, DOLLAR, formDefaults, tiers, validate, wallet, YI, type Field, type Scenario,
} from '../docs/.vitepress/trade/model.ts'
import { reward, redeemable, spendForMP, tickets, useVouchers, vipInfo, vouchers } from '../docs/.vitepress/trade/vip.ts'
import { buyQuote, Ledger, saleQuote } from '../docs/.vitepress/trade/transactions.ts'
import { liquidity, replacement } from '../docs/.vitepress/trade/valuation.ts'
import { cycleWarnings, optimize, type Route } from '../docs/.vitepress/trade/optimize.ts'
import { sensitivity, valuation } from '../docs/.vitepress/trade/analysis.ts'
import { exportCSV } from '../docs/.vitepress/trade/format.ts'

function scenario(fields: Partial<Record<Field, string>> = {}, tier = 0): Scenario {
  const form = formDefaults()
  Object.assign(form.fields, { fee: '0' }, fields)
  form.tier = tier
  const parsed = validate(form)
  assert.ok(parsed.scenario, JSON.stringify(parsed.errors))
  return parsed.scenario
}
const twd = (n: number) => BigInt(n) * DOLLAR
const coins = (n: number) => BigInt(n) * YI
function plan(result: ReturnType<typeof optimize>, route: Route) {
  const found = result.plans.find(p => p.route === route)
  assert.ok(found, route)
  return found
}

test('案例一・10,000 MP 變現、整批餘額及私人重置', () => {
  const v = valuation(scenario())
  assert.equal(v.mp.coins, coins(1960))
  assert.equal(v.mp.left, 4n)
  assert.equal(v.mp.cash, twd(7840))
  assert.equal(v.quotes.privateMP, twd(8000))
  assert.equal(v.total.reset, twd(8000))
  assert.equal(v.total.use, twd(7840))
})

test('案例二・現金缺口、經濟成本、並列排名及明細', () => {
  const s = scenario()
  const r = optimize(s)
  for (const [key, external, economic] of [
    ['A', 13000, 13000], ['B', 16000, 16000], ['Dplus', 8160, 16000], ['G', 5160, 13000],
  ] as const) {
    const p = plan(r, key)
    assert.equal(p.external, twd(external))
    assert.equal(p.economic, twd(economic))
  }
  assert.equal(r.best.route, 'G')
  assert.equal(r.cash.external, twd(5160))
  assert.equal(r.economic.economic, twd(13000))
  assert.deepEqual(r.best.ledger.steps.map(x => x.action), ['T07', 'T06', 'funding', 'T10'])
  assert.deepEqual(r.best.ledger.state, wallet({ mp: 4n, item: 1n }))
  const e = optimize(s, 'economic')
  assert.equal(plan(e, 'A').rank, 1)
  assert.equal(plan(e, 'G').rank, 1)
  assert.equal(e.tied, 2)
  assert.equal(new Set(r.plans.map(p => p.name)).size, r.plans.length)
})

test('少量新儲值觸發 VIP 門檻，先換三批再以私人市場補足大額訂單', () => {
  const s = scenario({ mp: '2', vip: '44980', priceCash: '', priceMeso: '4000' }, 1)
  const p = optimize(s).best
  assert.equal(p.order.topup, 1n)
  assert.equal(p.order.vouchers, 150n)
  assert.equal(p.order.batches, 3n)
  assert.equal(p.order.buy, coins(3970))
  assert.equal(p.external, twd(15881))
})

test('案例三・八組 VIP 門檻、交換券組合及剩餘點數', () => {
  for (const [vip, mp, left] of [
    [44999, 0, 44999], [45000, 150, 0], [45001, 150, 1], [100000, 300, 10000],
    [150000, 500, 0], [200000, 650, 5000], [300000, 1000, 0], [1000000, 3300, 10000],
  ]) {
    const v = vipInfo(BigInt(vip), tiers[1])
    assert.equal(v.mp, BigInt(mp))
    assert.equal(v.left, BigInt(left))
    assert.equal(v.counts.reduce((sum, n, i) => sum + n * vouchers[i], 0n), v.mp)
  }
  assert.equal(vipInfo(44999n, tiers[1]).missing, 1n)
  assert.equal(vipInfo(149999n, tiers[1]).missing, 1n)
  assert.equal(vipInfo(45000n, tiers[0]).mp, 0n)
  assert.equal(vipInfo(45000n, tiers[0]).left, 45000n)
  assert.throws(() => tickets(350n))
})

test('案例四・隱含匯率與足額楓幣的 3,000 元機會成本差距', () => {
  const s = scenario({ mp: '0', meso: '4000' })
  const v = valuation(s)
  assert.equal(v.quotes.implicit, 3.25)
  assert.equal(v.quotes.ratio?.toFixed(2), '3076.92')
  const r = optimize(s)
  assert.equal(plan(r, 'E').economic - plan(r, 'A').economic, twd(3000))
  assert.equal(plan(r, 'E').external, 0n)
})

test('兌換公式與逐點動態規劃相符，按需兌換後仍能取回餘券', () => {
  const reach = new Set([0])
  let maximum = 0
  for (let i = 0; i <= 5000; i++) {
    if ([150, 300, 500, 1000].some(x => reach.has(i - x))) reach.add(i)
    if (reach.has(i)) maximum = i
    const capacity = redeemable(BigInt(i) * 300n + 299n, tiers[1])
    assert.equal(capacity, BigInt(maximum))
    const taken = useVouchers(capacity / 3n, capacity)
    assert.ok(taken >= capacity / 3n && reach.has(Number(taken)) && reach.has(Number(capacity - taken)))
  }
  assert.equal(redeemable(30_000_000_000_000_000_000n, tiers[5]), 100_000_000_000_000_000n)
})

test('儲值不回饋，購買只扣一次，VIP 兌換不再回饋，官方買賣都保留餘額', () => {
  const s = scenario({ cash: '2', mp: '2', vip: '44980', meso: '1' }, 1)
  const l = new Ledger(s)
  l.trade('T01', 1n)
  assert.equal(l.state.vip, 44980n)
  l.trade('T02', 1n)
  assert.equal(l.state.gash, 0n)
  assert.equal(l.state.vip, 45000n)
  l.trade('T04', 150n)
  assert.equal(l.earned, 20n)
  assert.equal(l.state.vip, 0n)
  l.trade('T07', 3n)
  assert.equal(l.state.mp, 0n)
  l.trade('T08', 3n)
  assert.equal(l.state.meso, YI)
  assert.equal(l.state.mp, 150n)
  assert.throws(() => l.trade('T08', 1n))
  assert.throws(() => l.trade('T07', -1n))
  assert.throws(() => new Ledger(scenario({ vip: '45000' })).trade('T04', 150n))
  assert.deepEqual(tiers.map(t => reward(1n, t, 'gift')), [16n,16n,24n,32n,40n,40n])
})

test('合併 VIP、樂豆點、MP 與楓幣後才達成門檻，私人平台費只扣一筆', () => {
  const s = scenario({ mp: '2', gash: '1', vip: '44980', meso: '1', platform: '3', priceMeso: '31' }, 1)
  const v = valuation(s)
  assert.equal(v.total.cash, twd(121))
  assert.equal(v.all.vip.mp, 150n)
  assert.equal(v.all.left, 0n)
  assert.equal(v.rows.reduce((sum, x) => sum + x.cash, 0n), twd(1))
  const r = optimize(s)
  assert.equal(r.cash.external, 0n)
  assert.deepEqual(r.best.ledger.state, wallet({ item: 1n }))
  assert.equal(r.best.ledger.earned, 20n)
  assert.equal(spendForMP(151n, 44980n, tiers[1]), 1n)
  assert.equal(replacement(wallet({ vip: 20n, mp: 1n }), s), twd(1))
})

test('私人市場分向匯率、小數手續費及固定費，賣方不扣買方費用', () => {
  const s = scenario({ buy: '2500', sell: '2000', fee: '2.5', platform: '10', cash: '410' }, 5)
  assert.equal(buyQuote(coins(97) + YI / 2n, s.market), twd(410))
  const l = new Ledger(s)
  l.trade('T05', coins(97) + YI / 2n)
  assert.equal(l.state.cash, 0n)
  assert.equal(l.state.meso, coins(97) + YI / 2n)
  assert.equal(l.feeCoins, 250000000n)
  l.trade('T06', coins(20))
  assert.equal(l.state.cash, twd(90))
  assert.equal(saleQuote(YI, s.market), 0n)
  assert.equal(l.platform, twd(20))
  assert.deepEqual(cycleWarnings(s), ['私人買進後再出售可能獲利', '儲值換幣再出售可能獲利'])
})

test('現有台幣與外加台幣獨立，未填的單價不產生路徑', () => {
  const s = scenario({ cash: '2000', priceMeso: '' })
  const r = optimize(s)
  assert.equal(r.best.external, twd(3160))
  assert.equal(r.best.economic, twd(13000))
  assert.ok(r.plans.every(p => !p.order.payMeso))
  const m = optimize(scenario({ priceCash: '' }))
  assert.ok(m.plans.every(p => p.order.payMeso === 1n))
  assert.equal(m.cash.external, twd(8160))
})

test('維持所有保留量及禁止負餘額，保留 MP 時重新求解', () => {
  const s = scenario({ cash: '3000', vip: '120000', gash: '300', meso: '30', item: '1', resaleCash: '50' }, 2)
  s.reserve = { ...s.held }
  s.allowResale = true
  assert.throws(() => new Ledger(s).trade('T02', 1n))
  const r = optimize(s)
  assert.equal(r.cash.external, twd(13000))
  for (const p of r.plans) for (const step of p.ledger.steps) {
    for (const k of assets) assert.ok(step.after[k] >= s.reserve[k])
  }
  s.reserve.mp = 5000n
  assert.equal(optimize(s).cash.external, twd(9080))
})

test('庫存須有明確報價，僅轉售原有道具，排除新購入的價值', () => {
  const s = scenario({ cash: '0', mp: '0', item: '1', priceMeso: '' })
  assert.equal(liquidity(s.held, s), 0n)
  s.target.resaleCash = twd(500)
  s.target.resaleMeso = coins(250)
  assert.equal(liquidity(s.held, s), twd(1000))
  assert.equal(optimize(s).cash.external, twd(13000))
  s.allowResale = true
  const p = optimize(s).best
  assert.equal(p.external, twd(12000))
  assert.equal(p.economic, twd(13000))
  assert.equal(p.remaining, 0n)
  assert.equal(p.ledger.state.item, 1n)
  assert.throws(() => p.ledger.trade('T12', 1n))
  s.target.resaleCash = twd(14000)
  assert.ok(cycleWarnings(s).length)
  assert.equal(optimize(s).best.ledger.sold, 1n)
})

test('多件混合付款會勝過單一路徑，兩個成本目標可有不同答案', () => {
  const s = scenario({ mp: '0', meso: '100', priceCash: '350', priceMeso: '100', qty: '2', platform: '100' })
  const r = optimize(s)
  assert.equal(r.best.route, 'split')
  assert.equal(r.best.external, twd(350))
  assert.equal(r.best.order.payMeso, 1n)
  // With 100 of 200 reserved, a separate private sale incurs a second fee
  // when valuing the remainder. Spending 100 directly costs 650 - 250 = 400.
  const other = scenario({ mp: '0', meso: '200', priceCash: '350', priceMeso: '100', platform: '150' })
  other.reserve.meso = coins(100)
  const e = optimize(other, 'economic')
  assert.equal(e.best.economic, twd(350))
  assert.equal(e.best.route, 'A')
  assert.equal(e.cash.economic, twd(400))
  assert.equal(e.cash.external, 0n)
  assert.equal(e.best.external, twd(350))
})

test('單價、點數、保留量及百分比驗證，支援逗號與單一楓幣', () => {
  const f = formDefaults()
  Object.assign(f.fields, { priceCash: '', priceMeso: '', qty: '1.5', mp: '-1', fee: '100', buy: '0' })
  f.goal = 'reserve'
  f.keep.gash = '3'
  const result = validate(f)
  assert.equal(result.scenario, null)
  for (const k of ['priceCash','qty','mp','fee','buy','keep-gash']) assert.ok(result.errors[k])
  const s = scenario({ mp: '10,000', meso: '0.00000001', fee: '1.125' })
  assert.equal(s.held.meso, 1n)
  assert.equal(s.market.fee, 11250n)
})

test('匯率與手續費敏感度重新求解，VIP 影響儲值成本', () => {
  const s = scenario()
  const d = sensitivity(s, 'external')
  assert.equal(d.levels.length, 6)
  assert.equal(d.levels[0].official, twd(20400))
  assert.ok(d.levels[4].official! < d.levels[0].official!)
  assert.equal(d.fees[0].privateCost, twd(16000))
  assert.ok(d.fees[1].privateCost! > d.fees[0].privateCost!)
  const change = d.rates.buy[1]!
  assert.ok(change)
  s.market.buy = change.rate
  assert.equal(optimize(s).best.route, change.route)
  s.market.buy--
  assert.equal(optimize(s).best.route, 'G')
})

test('固定種子的多組市場與持倉，逐步核對帳本、費用、保留與成本守恆', () => {
  for (let i = 1; i <= 60; i++) {
    const s = scenario({
      mp: String(i * 47), gash: String(i * 77), vip: String(i * 20001), cash: String(i * 30),
      meso: String(i * 11.5), qty: String(1 + i % 3), priceCash: String(i * 730), priceMeso: String(i * 13),
      buy: String(900 + i * 50), sell: String(3000 - i * 20), fee: String(i / 4), platform: String(i),
      officialBuy: String(40 + i % 15), officialSell: String(45 + i % 5),
    }, i % 6)
    for (const k of assets) s.reserve[k] = s.held[k] / 3n
    const result = optimize(s)
    for (const p of result.plans) {
      const w = { ...s.held }
      let funding = 0n
      assert.ok(!(p.order.buy && p.order.sell))
      assert.ok(!(p.order.topup && p.order.sell))
      for (const step of p.ledger.steps) {
        if (step.action === 'funding') funding += step.into.cash!
        for (const k of assets) {
          w[k] -= step.out[k] ?? 0n
          assert.ok(w[k] >= s.reserve[k])
          w[k] += step.into[k] ?? 0n
        }
        assert.deepEqual(w, step.after)
      }
      assert.equal(w.item, s.target.qty)
      assert.equal(p.external, funding)
      assert.equal(p.economic, result.before + funding - p.remaining)
      assert.equal(p.ledger.spent.mp, p.order.batches * s.market.officialBuy)
      assert.ok(p.order.batches * BATCH <= s.target.qty * s.target.meso! + BATCH || p.order.sell)
    }
  }
})

test('CSV 有中文欄位、完整步驟和資產差異，使用者道具名稱不能觸發公式', () => {
  const s = scenario()
  s.target.name = '=1+2,"測試"'
  const r = optimize(s)
  const csv = exportCSV(s, r.plans, r.by)
  assert.ok(csv.startsWith('\uFEFF'))
  assert.ok(csv.includes("'=1+2," + '""測試""'))
  for (const x of ['總經濟成本', '交易行為', '變化量', '5160', '13000']) assert.ok(csv.includes(x))
})
