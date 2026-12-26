<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { assets, names, units, type Scenario } from './model.ts'
import { amount, balances, decimal, fees, money, stepTitle } from './format.ts'
import { routes, type optimize } from './optimize.ts'

const props = defineProps<{ result: ReturnType<typeof optimize>, scenario: Scenario }>()
const selected = ref(0)
const detail = ref<HTMLElement>()
const full = ref(false)
watch(() => props.result, () => { selected.value = 0 }, { flush: 'sync' })
const active = computed(() => props.result.plans[selected.value] ?? props.result.plans[0])
async function select(id: number) {
  selected.value = id
  await nextTick()
  detail.value?.focus({ preventScroll: true })
  detail.value?.scrollIntoView({ block: 'start' })
}
</script>

<template>
  <section aria-label="各方案比較">
    <div class="line">
      <p class="hint">共試算 {{ result.count }} 種組合。各類保留兩項成本的首選，點方案名看明細。金額為台幣。</p>
      <label class="check"><input type="checkbox" v-model="full">完整欄位</label>
    </div>
    <div class="scroll" tabindex="0" aria-label="方案排名表，可橫向捲動">
      <table class="ranking">
        <thead><tr>
          <th>排名</th><th>方案名稱</th><th :class="{ accent: result.by === 'external' }">額外現金</th>
          <th :class="{ accent: result.by === 'economic' }">總經濟成本</th><th>剩餘價值</th>
          <template v-if="full">
            <th>消耗樂豆點</th><th>消耗 MP</th><th>消耗楓幣（億）</th>
            <th>消耗 VIP</th><th>手續費</th><th>新增 VIP</th><th>可行性</th>
          </template>
        </tr></thead>
        <tbody>
          <tr v-for="p in result.plans" :key="p.id" :class="{ chosen: active.id === p.id }">
            <td><span class="rank" :class="{ first: p.rank === 1 }">{{ p.rank }}</span></td>
            <td><button @click="select(p.id)" :aria-pressed="active.id === p.id">{{ p.name }} <span aria-hidden="true">↘</span></button></td>
            <td :class="{ accent: p.external === result.cash.external }">{{ money(p.external) }}</td>
            <td :class="{ accent: p.economic === result.economic.economic }">{{ money(p.economic) }}</td>
            <td>{{ money(p.remaining) }}</td>
            <template v-if="full">
              <td>{{ decimal(p.ledger.spent.gash) }}</td><td>{{ decimal(p.ledger.spent.mp) }}</td>
              <td>{{ amount('meso', p.ledger.spent.meso) }}</td><td>{{ decimal(p.ledger.spent.vip) }}</td>
              <td>{{ fees(p) }}</td><td>{{ decimal(p.ledger.earned) }}</td><td>可行</td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="full" class="hint">消耗量含交易過程中先取得再使用的資產。手續費列出平台費與買方損失的楓幣，已計入各項金額。</p>
    <details v-if="Object.keys(result.blocked).length" class="quiet">
      <summary>查看無法單獨完成的途徑（{{ Object.keys(result.blocked).length }}）</summary>
      <div v-for="(why, key) in result.blocked" :key="key" class="line hint"><span>{{ routes[key] }}</span>{{ why }}</div>
    </details>
    <section ref="detail" class="detail" tabindex="-1" aria-label="所選方案明細">
      <div class="line">
        <span class="section-title">{{ active.name }}</span>
        <select v-model.number="selected" aria-label="切換明細方案">
          <option v-for="p in result.plans" :key="p.id" :value="p.id">{{ p.id + 1 }} · {{ p.name }}</option>
        </select>
      </div>
      <p class="hint">交易前可變現 {{ money(result.before) }} 元 ＋ 額外投入 {{ money(active.external) }} 元 − 剩餘價值 {{ money(active.remaining) }} 元 ＝ <strong>總經濟成本 {{ money(active.economic) }} 元</strong></p>
      <div class="scroll" tabindex="0">
        <table aria-label="交易步驟明細">
          <thead><tr><th>步驟</th><th>交易行為</th><th>消耗</th><th>取得</th></tr></thead>
          <tbody><tr v-for="(step, i) in active.ledger.steps" :key="i">
            <td>{{ i + 1 }}</td><td>{{ stepTitle(step) }}</td>
            <td>{{ balances(step.out) }}</td><td>{{ balances(step.into) }}</td>
          </tr></tbody>
        </table>
      </div>
      <p class="hint">手續費 {{ fees(active) }}　·　額外台幣分開記錄，台幣變化量含投入金額。</p>
      <div class="scroll" tabindex="0">
        <table aria-label="資產變化">
          <thead><tr><th>資產</th><th>交易前</th><th>變化量</th><th>交易後</th></tr></thead>
          <tbody><tr v-for="k in assets" :key="k">
            <td>{{ names[k] }}（{{ units[k] }}）</td>
            <td>{{ amount(k, scenario.held[k]) }}</td>
            <td :class="{ muted: scenario.held[k] === active.ledger.state[k] }">
              {{ active.ledger.state[k] > scenario.held[k] ? '+' : '' }}{{ amount(k, active.ledger.state[k] - scenario.held[k]) }}
            </td>
            <td>{{ amount(k, active.ledger.state[k]) }}</td>
          </tr></tbody>
        </table>
      </div>
    </section>
  </section>
</template>
