<script setup lang="ts">
import { names, units, type Scenario } from './model.ts'
import { VIP_PER_MP } from './vip.ts'
import { amount, approx, decimal, money, ticketText } from './format.ts'
import type { Valuation } from './analysis.ts'

defineProps<{ v: Valuation, scenario: Scenario }>()
</script>

<template>
  <section aria-label="資產估值">
    <p class="hint">金額為台幣。個別變現和重置各自從單項試算，合計會合併餘額、交易批次與平台費。</p>
    <div class="scroll" tabindex="0">
      <table aria-label="各資產三種價值">
        <thead><tr><th>資產</th><th>持有量</th><th>變現價值</th><th>重置成本</th><th>使用價值</th></tr></thead>
        <tbody>
          <tr v-for="row in v.rows" :key="row.key">
            <td>{{ names[row.key] }}</td>
            <td>{{ amount(row.key, scenario.held[row.key]) }} {{ units[row.key] }}</td>
            <td>{{ money(row.cash) }}</td><td>{{ money(row.reset) }}</td><td>{{ money(row.use) }}</td>
          </tr>
          <tr class="chosen"><td colspan="2">整體資產</td><td>{{ money(v.total.cash) }}</td>
            <td>{{ money(v.total.reset) }}</td><td>{{ money(v.total.use) }}</td></tr>
        </tbody>
      </table>
    </div>
    <p class="hint">使用價值是拿掉該項持有量後，多出的最低現金支出。整體比較從零購買所需的 {{ money(v.fromZero) }} 元，各項不宜相加。</p>
    <div class="facts">
      <div class="panel pad">
        <div class="section-title">楓葉點數</div>
        <p>{{ decimal(scenario.held.mp) }} MP 可買 {{ amount('meso', v.mp.coins) }} 億，剩 {{ decimal(v.mp.left) }} MP。變現可得 {{ money(v.mp.cash) }} 元。</p>
        <p class="hint">私人買幣再官方賣幣，重置這些 MP 需 {{ money(v.quotes.privateMP) }} 元。</p>
      </div>
      <div class="panel pad">
        <div class="section-title">VIP 交換券</div>
        <p>理論等值 {{ approx(Number(scenario.held.vip) / Number(VIP_PER_MP)) }} MP，可立即兌換 {{ decimal(v.vip.vip.mp) }} MP，變現 {{ money(v.vip.cash) }} 元。</p>
        <p class="hint">最佳組合　{{ ticketText(v.vip.vip.counts) }}<br>剩 {{ decimal(v.vip.vip.left) }} VIP 點。
          <template v-if="v.vip.vip.missing !== null">改配到 {{ decimal(v.vip.vip.next) }} MP 還差 {{ decimal(v.vip.vip.missing) }} 點。</template>
          <template v-else>需達銀牌才可使用商店。</template>
        </p>
      </div>
      <div class="panel pad">
        <div class="section-title">樂豆點與回饋</div>
        <p>可得 {{ decimal(scenario.held.gash) }} MP 和 {{ decimal(v.gash.earned) }} VIP 點，可再換 {{ decimal(v.gash.vip.mp) }} MP，剩 {{ decimal(v.gash.vip.left) }} VIP 點。</p>
        <p class="hint">共可買 {{ amount('meso', v.gash.coins) }} 億，剩 {{ decimal(v.gash.left) }} MP，變現 {{ money(v.gash.cash) }} 元。</p>
      </div>
      <div class="panel pad">
        <div class="section-title">合併點數後</div>
        <p>合併既有及回饋 VIP 點數後可換 {{ decimal(v.all.vip.mp) }} MP。共 {{ decimal(v.all.mp) }} MP，可買 {{ amount('meso', v.all.coins) }} 億。</p>
        <p class="hint">{{ ticketText(v.all.vip.counts) }}　·　剩 {{ decimal(v.all.vip.left) }} VIP 點與 {{ decimal(v.all.left) }} MP。連同原楓幣售出可得 {{ money(v.all.cash) }} 元。</p>
      </div>
    </div>
    <p class="hint">重置以從零補足原持有量為準，VIP 以消費回饋取得，保留原等級。變現估值含可出售的既有道具與保留資產，實際購買仍會遵守保留設定。</p>
  </section>
</template>
