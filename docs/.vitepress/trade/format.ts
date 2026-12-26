import { assets, DOLLAR, names, scales, units, type Asset, type Scenario, type Wallet } from './model.ts'
import type { Plan } from './optimize.ts'
import { actions, type Step } from './transactions.ts'
import { tickets, vouchers } from './vip.ts'

// Use integer formatting even for values beyond Number.MAX_SAFE_INTEGER.
export function decimal(n: bigint, scale = 1n, group = true) {
  const abs = n < 0n ? -n : n
  const whole = abs / scale
  const fraction = (abs % scale).toString().padStart(String(scale).length - 1, '0').replace(/0+$/, '')
  return (n < 0n ? '−' : '') + (group ? whole.toLocaleString('zh-TW') : String(whole)) +
    (fraction ? '.' + fraction : '')
}
export const money = (n: bigint) => decimal(n, DOLLAR)
export const approx = (n: number, digits = 2) => n.toLocaleString('zh-TW', { maximumFractionDigits: digits })
export const amount = (k: Asset, n: bigint) => decimal(n, scales[k])
export const label = (k: Asset, n: bigint) =>
  amount(k, n) + ' ' + ({ cash: '元', gash: '樂豆點', mp: 'MP', meso: '億楓幣', vip: 'VIP', item: '件' })[k]
export const balances = (w: Partial<Wallet>) =>
  assets.filter(k => w[k]).map(k => label(k, w[k]!)).join('、') || '—'
export const ticketText = (counts: bigint[]) =>
  counts.map((n, i) => n ? decimal(vouchers[i]) + ' MP × ' + decimal(n) : '').filter(Boolean).join('、') || '無'
export function stepTitle(step: Step) {
  if (step.action === 'T04') return actions.T04 + '（' + ticketText(tickets(step.into.mp!)) + '）'
  return actions[step.action]
}
export function fees(p: Plan) {
  const { platform, feeCoins } = p.ledger
  return balances({ cash: platform, meso: feeCoins })
}

export function rationale(p: Plan, s: Scenario) {
  const sell = p.ledger.steps.find(step => step.action === 'T06')
  if (p.ledger.sold) return '先賣出庫存 ' + decimal(p.ledger.sold) + ' 件，抵付本次購買。'
  if (p.route === 'split') return '用楓幣買 ' + decimal(p.order.payMeso) + ' 件，其餘用台幣支付。'
  if (sell) return '賣出楓幣實收 ' + money(sell.into.cash!) + ' 元，直接抵扣道具價款。'
  if (p.route === 'A') return '直接付款可保留現有點數和楓幣。'
  if (p.route === 'B') return '一次買齊所需楓幣，可保留原有點數和楓幣。'
  if (p.order.buy) return '只需從私人市場補足 ' + amount('meso', p.order.buy) + ' 億楓幣。'
  if (p.order.vouchers) return '用 VIP 兌換 ' + decimal(p.order.vouchers) + ' MP，減少需購入的點數。'
  if (p.order.topup) return '儲值 ' + decimal(p.order.topup) + ' 元即可湊足官方市場的整批點數。'
  return '現有資產足以買齊 ' + decimal(s.target.qty) + ' 件，無須另外投入台幣。'
}

type Ranked = Plan & { rank: number, name: string }
const csvNum = (n: bigint, scale = DOLLAR) => decimal(n, scale, false).replace('−', '-')
const csvCell = (s: string) => '"' + s.replaceAll('"', '""') + '"'
export function exportCSV(s: Scenario, plans: Ranked[], by: 'external' | 'economic') {
  // Spreadsheet software may interpret user-entered names as formulas.
  const safeName = /^[\s\uFEFF]*[=+@-]/.test(s.target.name) ? "'" + s.target.name : s.target.name
  const rows: string[][] = [
    ['道具', safeName, '新購件數', String(s.target.qty), '排名依據', by === 'economic' ? '總經濟成本' : '額外現金'],
    ['排名', '方案', '額外現金（元）', '總經濟成本（元）', '剩餘價值（元）', '消耗樂豆點', '消耗 MP',
      '消耗楓幣（億）', '消耗 VIP', '平台費（元）', '交易費（億）', '新增 VIP', '可行性'],
  ]
  for (const p of plans) {
    const { spent, platform, feeCoins, earned } = p.ledger
    rows.push([String(p.rank), p.name, csvNum(p.external), csvNum(p.economic), csvNum(p.remaining),
      String(spent.gash), String(spent.mp), csvNum(spent.meso, scales.meso), String(spent.vip),
      csvNum(platform), csvNum(feeCoins, scales.meso), String(earned), '可行'])
  }
  rows.push([], ['方案', '步驟', '交易行為', '消耗', '取得'])
  for (const p of plans) p.ledger.steps.forEach((step, i) => {
    rows.push([p.name, String(i + 1), stepTitle(step), balances(step.out), balances(step.into)])
  })
  rows.push([], ['方案', '資產', '單位', '交易前', '變化量', '交易後'])
  for (const p of plans) for (const k of assets) {
    const end = p.ledger.state[k]
    rows.push([p.name, names[k], units[k], csvNum(s.held[k], scales[k]),
      csvNum(end - s.held[k], scales[k]), csvNum(end, scales[k])])
  }
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}
