<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import Inputs from './Inputs.vue'
import Comparison from './Comparison.vue'
import ValuationPanel from './Valuation.vue'
import SensitivityPanel from './Sensitivity.vue'
import { example, formDefaults, tiers, validate, type Form, type Goal } from './model.ts'
import { cycleWarnings, metricFor, optimize } from './optimize.ts'
import { balances, decimal, exportCSV, money, rationale } from './format.ts'
import type { Sensitivity, Valuation } from './analysis.ts'
import './trade.css'

const goals: Record<Goal, string> = { external: '少補現金', economic: '總成本最低', reserve: '保留資產' }
const tabs = ['方案比較', '資產估值', '損益兩平']
const tab = ref(0)
const form = ref(formDefaults())
const parsed = computed(() => validate(form.value))
const scenario = computed(() => parsed.value.scenario)
const result = computed(() => scenario.value ? optimize(scenario.value, metricFor(form.value.goal)) : null)
const best = computed(() => result.value?.best)
const warnings = computed(() => scenario.value ? cycleWarnings(scenario.value) : [])
const values = shallowRef<Valuation>()
const analysis = shallowRef<Sensitivity>()
const recommendation = ref<HTMLElement>()
const saved = ref(false)
const notice = ref('')
const key = 'maple-wiki.trade.v1'
let timer: ReturnType<typeof setTimeout> | undefined
let worker: Worker | undefined
let revision = 0

function restore(data: Form) {
  const known = formDefaults()
  if (!data || !Object.hasOwn(goals, data.goal) || !Number.isInteger(data.tier) || !tiers[data.tier] ||
    typeof data.name !== 'string' || typeof data.allowResale !== 'boolean') throw new Error()
  for (const group of ['fields', 'keep'] as const) {
    for (const k of Object.keys(known[group])) {
      const value = (data[group] as Record<string, string>)[k]
      if (typeof value !== 'string' || value.length > 28) throw new Error()
    }
  }
  return data
}

function load(useExample: boolean) {
  const next = formDefaults()
  if (useExample) {
    next.fields = { ...example }
    next.name = '範例道具'
  }
  form.value = next
  tab.value = 0
  notice.value = useExample ? '已載入 10,000 MP 範例。' : '已重設所有輸入。'
}

function save() {
  try {
    if (saved.value) localStorage.setItem(key, JSON.stringify(form.value))
    else localStorage.removeItem(key)
  } catch {
    notice.value = '無法使用瀏覽器的本機儲存，仍可試算。'
  }
}

function analyze() {
  clearTimeout(timer)
  worker?.terminate()
  const id = ++revision
  values.value = undefined
  analysis.value = undefined
  const s = scenario.value
  if (!s) return
  const metric = metricFor(form.value.goal)
  timer = setTimeout(() => {
    // Some browsers disable workers. Keep all computations local in either case.
    async function fallback() {
      const core = await import('./analysis.ts')
      if (revision !== id) return
      values.value = core.valuation(s!)
      analysis.value = core.sensitivity(s!, metric)
    }
    try {
      const job = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
      worker = job
      job.onmessage = ({ data }) => {
        if (revision !== id) return
        if (data.values) values.value = data.values
        if (data.sensitivity) {
          analysis.value = data.sensitivity
          job.terminate()
        }
      }
      job.onerror = () => { job.terminate(); void fallback() }
      job.postMessage({ scenario: s, metric })
    } catch { void fallback() }
  }, 180)
}

onMounted(() => {
  try {
    const stored = localStorage.getItem(key)
    if (stored) {
      form.value = restore(JSON.parse(stored))
      saved.value = true
    }
  } catch { notice.value = '無法讀取先前設定，已載入預設值。' }
  watch([saved, form], save, { deep: true })
  watch(scenario, analyze, { immediate: true })
})
onUnmounted(() => {
  revision++
  clearTimeout(timer)
  worker?.terminate()
})

function download() {
  if (!result.value || !scenario.value) return
  const csv = exportCSV(scenario.value, result.value.plans, result.value.by)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  link.download = 'maple-trade.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
</script>

<template>
  <div class="trade">
    <div class="toolbar line">
      <div class="pills" role="group" aria-label="最佳化目標">
        <button v-for="(label, goal) in goals" :key="goal" :aria-pressed="form.goal === goal"
          @click="form.goal = goal">{{ label }}</button>
      </div>
      <div class="tools">
        <button @click="load(true)">載入範例</button>
        <button @click="load(false)">重設</button>
        <button class="export" :disabled="!result" @click="download">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>匯出 CSV
        </button>
      </div>
    </div>
    <div class="workspace">
      <button v-if="best" class="jump" @click="recommendation?.scrollIntoView({ block: 'start' })">
        <span>需補 <b>{{ money(best.external) }}</b> 元</span>
        <span>總成本 <b>{{ money(best.economic) }}</b> 元</span>
        <span>看方案 ↓</span>
      </button>
      <Inputs v-model="form" :errors="parsed.errors" />
      <section v-if="scenario && result && best" ref="recommendation" class="panel recommendation" aria-live="polite">
        <div class="line">
          <span class="eyebrow"><span class="dot"></span>已比較方案中的最佳方案</span>
          <span class="hint target">{{ scenario.target.name }} × {{ decimal(scenario.target.qty) }}</span>
        </div>
        <div class="winner">{{ best.name }}</div>
        <div class="metrics">
          <div :class="{ primary: result.by === 'external' }">
            <span>最低額外現金</span><strong>{{ money(result.cash.external) }} <small>元</small></strong>
          </div>
          <div :class="{ primary: result.by === 'economic' }">
            <span>最低總經濟成本</span><strong>{{ money(result.economic.economic) }} <small>元</small></strong>
          </div>
        </div>
        <p v-if="best.external !== result.cash.external || best.economic !== result.economic.economic" class="different">
          兩項最低值來自不同方案。此方案需補 {{ money(best.external) }} 元，總成本 {{ money(best.economic) }} 元。
        </p>
        <p class="reason">
          {{ rationale(best, scenario) }}<template v-if="result.tied > 1">{{ result.tied }} 個方案並列第一。</template><template v-if="result.next">與「{{ result.next.name }}」相比，{{ result.by === 'external' ? '少補' : '總成本少' }} <b>{{ money(result.next[result.by] - best[result.by]) }} 元</b>。</template>
        </p>
        <div class="flow">
          <div v-for="(step, i) in best.ledger.steps" :key="i">
            <span class="step-num">{{ i + 1 }}</span>
            <span>{{ step.action === 'funding' ? '額外投入' : balances(step.out) }}</span>
            <span class="arrow">→</span>
            <strong>{{ balances(step.into) }}</strong>
          </div>
        </div>
        <div class="leftover"><span>交易後持有</span> {{ balances(best.ledger.state) }}</div>
      </section>
      <section v-else class="panel pad errors" role="alert">
        <div class="section-title">請檢查輸入</div>
        <p v-for="msg in new Set(Object.values(parsed.errors))" :key="msg">{{ msg }}</p>
      </section>
    </div>
    <div class="line below">
      <label class="check"><input v-model="saved" type="checkbox">在此瀏覽器保存設定</label>
      <span class="hint" role="status">{{ notice }}</span>
      <span class="hint">固定 VIP 等級 · 單次交易試算 · 僅在本機計算</span>
    </div>
    <div v-if="warnings.length" class="warning" role="alert">
      <strong>可能出現循環套利</strong>　{{ warnings.join('、') }}。僅比較單向交易，不反覆買賣或轉售新購道具。
    </div>
    <template v-if="result && scenario">
      <div class="tabs" role="group" aria-label="結果頁籤">
        <button v-for="(label, i) in tabs" :key="label" :aria-pressed="tab === i" @click="tab = i">{{ label }}</button>
      </div>
      <Comparison v-if="tab === 0" :result="result" :scenario="scenario" />
      <ValuationPanel v-else-if="tab === 1 && values" :v="values" :scenario="scenario" />
      <SensitivityPanel v-else-if="tab === 2 && analysis && values" :data="analysis"
        :quotes="values.quotes" :scenario="scenario" :by="result.by" />
      <p v-else class="hint" role="status">正在計算不同市場條件…</p>
    </template>
  </div>
</template>
