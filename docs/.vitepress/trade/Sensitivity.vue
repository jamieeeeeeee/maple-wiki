<script setup lang="ts">
import { computed } from 'vue'
import { FULL, WAN, type Scenario } from './model.ts'
import { routes, type Metric } from './optimize.ts'
import { approx, decimal, money } from './format.ts'
import type { Sensitivity, Valuation } from './analysis.ts'

const props = defineProps<{ data: Sensitivity, quotes: Valuation['quotes'], scenario: Scenario, by: Metric }>()
const labels = { buy: '私人購入', sell: '私人出售' }
const peak = computed(() => Math.max(1, ...props.data.fees.flatMap(row =>
  [Number(row.value), Number(row.privateCost)])))
function width(n: bigint) {
  return Math.max(0, Number(n) / peak.value) * 100 + '%'
}
</script>

<template>
  <section aria-label="損益兩平分析">
    <div class="facts">
      <div class="panel pad">
        <div class="section-title">道具隱含匯率</div>
        <template v-if="quotes.implicit !== null && quotes.ratio !== null">
          <p>每億 <strong>{{ approx(quotes.implicit, 6) }} 元</strong>，相當於每元 <strong>{{ approx(quotes.ratio) }} 萬</strong>。</p>
          <p class="hint">按兩種單價換算。私人市場每億變現約 {{ approx(quotes.sell, 4) }} 元，重置約 {{ approx(quotes.buy, 4) }} 元，未扣固定平台費。</p>
        </template>
        <p v-else class="hint">需同時填入台幣及楓幣單價。</p>
      </div>
      <div class="panel pad">
        <div class="section-title">私人與官方購入成本相同時</div>
        <p>私人買價約為每元 <strong>{{ approx(quotes.par) }} 萬</strong>。報價更高時，私人市場每元取得較多楓幣。</p>
        <p class="hint">長期平均，含手續費與可用 VIP 回饋，忽略平台固定費、整批限制與換券餘數。實際換方案的試算見下表。</p>
      </div>
    </div>
    <div class="section-title subsection">推薦方案在哪裡改變</div>
    <div class="scroll" tabindex="0">
      <table aria-label="匯率切換點">
        <thead><tr><th>萬楓幣／元</th><th>目前</th><th>往下調至</th><th>往上調至</th></tr></thead>
        <tbody>
          <tr v-for="(label, key) in labels" :key="key">
            <td>{{ label }}</td><td>{{ decimal(scenario.market[key], WAN) }}</td>
            <td v-for="(change, i) in data.rates[key]" :key="i">
              <template v-if="change">{{ decimal(change.rate, WAN) }}<br>{{ routes[change.route] }}</template>
              <template v-else>未觀察到切換</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="hint">一次只改一種匯率，在目前的 0.1 至 10 倍之間取樣，再縮小到觀察到方案切換的區間。可能有其他短暫切換點。</p>
    <div class="section-title subsection">手續費對{{ by === 'economic' ? '總經濟成本' : '額外現金' }}的影響</div>
    <p class="hint"><span class="key recommended"></span>推薦方案（元）　<span class="key private"></span>全部私人購入楓幣（元）</p>
    <div v-for="f in data.fees" :key="String(f.fee)" class="bar-row">
      <b :class="{ accent: f.fee === scenario.market.fee }">{{ decimal(f.fee, FULL / 100n) }}%</b>
      <div>
        <div class="bar-line"><span class="recommended" :style="{ width: width(f.value) }"></span>{{ money(f.value) }}</div>
        <div v-if="f.privateCost !== null" class="bar-line"><span class="private" :style="{ width: width(f.privateCost) }"></span>{{ money(f.privateCost) }}</div>
      </div>
      <span>{{ routes[f.route] }}</span>
    </div>
    <div class="section-title subsection">不同 VIP 等級的取得成本</div>
    <div class="scroll" tabindex="0">
      <table aria-label="VIP 等級成本">
        <thead><tr><th>等級</th><th>全額儲值</th><th>最低額外現金</th><th>最低總經濟成本</th><th>推薦方式</th></tr></thead>
        <tbody><tr v-for="level in data.levels" :key="level.name" :class="{ chosen: level.name === scenario.tier.name }">
          <td>{{ level.name }}</td><td>{{ level.official === null ? '—' : money(level.official) }}</td>
          <td>{{ money(level.cash) }}</td><td>{{ money(level.economic) }}</td><td>{{ routes[level.route] }}</td>
        </tr></tbody>
      </table>
    </div>
    <p class="hint">全額儲值從零起算，含該等級可用的回饋換券。其餘欄位沿用現有資產及市場條件，金額為台幣。</p>
  </section>
</template>
