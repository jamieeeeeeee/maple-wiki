import { ceil, plus, type Tier } from './model.ts'

export const VIP_PER_MP = 300n
export const vouchers = [1000n, 500n, 300n, 150n] as const
export const reward = (spent: bigint, tier: Tier, mode: 'buy' | 'gift' = 'buy') => spent * tier[mode]

// 1000 and 300 are doubles of 500 and 150. Three 500s can be
// replaced by ten 150s, so the last three possible counts cover every residue.
export function redeemable(balance: bigint, tier: Tier) {
  if (!tier.shop) return 0n
  const cap = balance / VIP_PER_MP
  const five = cap / 500n
  let best = 0n
  for (let b = five; b >= 0n && b > five - 3n; b--) {
    const total = cap - (cap - b * 500n) % 150n
    if (total > best) best = total
  }
  return best
}

export function tickets(mp: bigint) {
  const five = mp / 500n
  for (let b = five; b >= 0n && b > five - 3n; b--) {
    const rest = mp - b * 500n
    if (rest % 150n === 0n) {
      const a = rest / 150n
      return [b / 2n, b % 2n, a / 2n, a % 2n]
    }
  }
  throw new RangeError('交換券無法組成指定點數')
}

// Select a subset of a maximum combination. Keep the rest redeemable later.
export function useVouchers(need: bigint, capacity: bigint) {
  if (need <= 0n) return 0n
  if (need > capacity) throw new RangeError('VIP 點數不足')
  // In any maximum combination the overshoot is at most one 1000 MP voucher.
  for (let v = ceil(need, 50n) * 50n; v < capacity && v <= need + 1000n; v += 50n) {
    if (representable(v) && representable(capacity - v)) return v
  }
  return capacity
}

function representable(mp: bigint) {
  // Try zero, one or two 500s modulo 150.
  return mp >= 0n && mp % 50n === 0n && mp >= ((mp / 50n) % 3n) * 500n
}

export function vipInfo(balance: bigint, tier: Tier) {
  const mp = redeemable(balance, tier)
  let next = mp + 50n
  while (!representable(next)) next += 50n
  return {
    mp, counts: tickets(mp), left: balance - mp * VIP_PER_MP,
    missing: tier.shop ? next * VIP_PER_MP - balance : null, next,
  }
}

export function potentialMP(gash: bigint, vip: bigint, tier: Tier) {
  return gash + redeemable(vip + reward(gash, tier), tier)
}

// Monotone even at coupon thresholds. Minimum whole GASH that covers an MP gap.
export function spendForMP(need: bigint, vip: bigint, tier: Tier) {
  if (!tier.shop || need <= 0n) return plus(need)
  let low = 0n
  let high = need
  while (low < high) {
    const mid = (low + high) / 2n
    if (potentialMP(mid, vip, tier) >= need) high = mid
    else low = mid + 1n
  }
  return low
}
