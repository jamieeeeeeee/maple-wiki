<script setup lang="ts">
import { computed, ref, watchPostEffect } from 'vue'
import { assets, names, tiers, units, type Field, type Form } from './model.ts'
import NumberField from './NumberField.vue'

const form = defineModel<Form>({ required: true })
const props = defineProps<{ errors: Record<string, string> }>()
const market: { key: Field, label: string, unit: string, hint?: string }[] = [
  { key: 'buy', label: '私人購入匯率', unit: '萬／元' },
  { key: 'sell', label: '私人出售匯率', unit: '萬／元' },
  { key: 'officialBuy', label: '官方購入價', unit: 'MP／10 億' },
  { key: 'officialSell', label: '官方出售價', unit: 'MP／10 億' },
  { key: 'fee', label: '玩家交易手續費', unit: '%', hint: '暫按 0' },
  { key: 'platform', label: '私人平台費', unit: '元／筆' },
]
const heldText = computed(() => {
  const f = form.value.fields
  const owned = assets.filter(k => Number(f[k].replaceAll(',', '')))
  if (owned.length > 1) return owned.length + ' 種資產'
  const k = owned[0]
  return k ? names[k] + ' ' + f[k] : '無持有資產'
})
const holdings = ref<HTMLDetailsElement>()
const rates = ref<HTMLDetailsElement>()
const resale = ref<HTMLDetailsElement>()
// Reveal invalid settings restored from storage without collapsing a group
// when the player clears an input and starts typing a valid replacement.
watchPostEffect(() => {
  const errors = props.errors
  if (holdings.value && assets.some(k => errors[k])) holdings.value.open = true
  if (rates.value && market.some(x => errors[x.key])) rates.value.open = true
  if (resale.value && (errors.resaleCash || errors.resaleMeso)) resale.value.open = true
})
</script>

<template>
  <section class="panel editor" aria-label="試算輸入">
    <div class="pad">
      <div class="section-title">購買目標</div>
      <div class="fields">
        <label class="trade-field">
          <span>道具名稱</span>
          <span class="input-box">
            <input v-model="form.name" name="name" placeholder="選填" maxlength="60" autocomplete="off">
          </span>
        </label>
        <NumberField field="qty" label="新購數量" unit="件" v-model="form.fields.qty" :error="errors.qty" />
        <NumberField field="priceCash" label="台幣單價" unit="元" hint="不使用"
          v-model="form.fields.priceCash" :error="errors.priceCash" />
        <NumberField field="priceMeso" label="楓幣單價" unit="億" hint="不使用"
          v-model="form.fields.priceMeso" :error="errors.priceMeso" />
      </div>
      <p class="hint">只填一種單價，就只比較該種付款方式。</p>
    </div>

    <details ref="holdings">
      <summary>持有資產 <span>{{ heldText }} · {{ tiers[form.tier].name }}</span></summary>
      <div class="pad body">
        <div class="fields">
          <NumberField v-for="k in assets" :key="k" :field="k" :label="'持有' + names[k]"
            :unit="units[k]" v-model="form.fields[k]" :error="errors[k]" />
          <label class="trade-field">
            <span>VIP 等級</span>
            <select v-model.number="form.tier" name="tier" aria-label="VIP 等級">
              <option v-for="(level, i) in tiers" :key="level.name" :value="i">{{ level.name }}</option>
            </select>
          </label>
          <div class="hint tier-hint">每花 1 樂豆點回饋 {{ tiers[form.tier].buy }} VIP 點。{{ !tiers[form.tier].shop ? '銀牌起可兌換。' : '' }}</div>
        </div>
      </div>
    </details>

    <details ref="rates">
      <summary>市場與手續費 <span>{{ form.fields.buy }} 萬／元 · {{ form.fields.fee || '暫按 0' }}%</span></summary>
      <div class="pad body">
        <div class="fields">
          <NumberField v-for="f in market" :key="f.key" :field="f.key" :label="f.label" :hint="f.hint"
            :unit="f.unit" v-model="form.fields[f.key]" :error="errors[f.key]" />
        </div>
        <p class="hint">購入和出售皆以我方交易楓幣的方向填寫。買方負擔交易費，平台費按我方每筆收取。</p>
      </div>
    </details>

    <details ref="resale">
      <summary>庫存道具轉售 <span>{{ form.allowResale ? '允許轉售' : '預設保留' }}</span></summary>
      <div class="pad body">
        <div class="fields">
          <NumberField field="resaleCash" label="每件實收台幣" unit="元" v-model="form.fields.resaleCash"
            hint="選填" :error="errors.resaleCash" />
          <NumberField field="resaleMeso" label="每件實收楓幣" unit="億" v-model="form.fields.resaleMeso"
            hint="選填" :error="errors.resaleMeso" />
        </div>
        <label class="check"><input type="checkbox" v-model="form.allowResale">允許先賣出庫存支付本次購買</label>
        <p class="hint">未填實收價的途徑不計入估值或轉售。賣出舊道具會減少庫存，新購件數不變。</p>
      </div>
    </details>

    <div v-if="form.goal === 'reserve'" class="pad reserves">
      <div class="section-title">至少保留</div>
      <div class="fields">
        <NumberField v-for="k in assets" :key="k" :field="'keep-' + k" :label="'保留' + names[k]"
          :unit="units[k]" v-model="form.keep[k]" :error="errors['keep-' + k]" />
      </div>
      <p class="hint">填入持有量即可鎖定該資產。每一步都會保留這些數量，再依額外現金由低到高排序。</p>
    </div>
  </section>
</template>
