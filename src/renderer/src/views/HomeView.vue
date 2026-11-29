<template>
  <div class="page home">
    <div class="toolbar home-toolbar">
      <div class="scope">
        <el-radio-group v-model="reportMode" size="small" @change="load">
          <el-radio-button label="year">年报</el-radio-button>
          <el-radio-button label="month">月报</el-radio-button>
        </el-radio-group>
        <el-select v-model="year" size="small" class="period-select" @change="load">
          <el-option v-for="y in years" :key="y" :label="`${y} 年`" :value="y" />
        </el-select>
        <el-select v-if="reportMode === 'month'" v-model="month" size="small" class="period-select" @change="load">
          <el-option v-for="m in 12" :key="m" :label="`${m} 月`" :value="m" />
        </el-select>
        <span class="toolbar-meta">{{ periodText }} · 数据更新于 {{ updatedAt }}</span>
      </div>
      <span class="filter-actions">
        <el-button :icon="Refresh" @click="load">刷新</el-button>
      </span>
    </div>

    <section class="kpis">
      <article v-for="(k, i) in kpis" :key="k.label" class="kpi" :style="{ '--d': `${i * 40}ms` }">
        <span class="kpi-label">{{ k.label }}</span>
        <strong class="kpi-value">{{ k.value }}<em v-if="k.suffix">{{ k.suffix }}</em></strong>
        <span class="kpi-note">{{ k.note }}</span>
      </article>
    </section>

    <section class="grid-main">
      <article class="card">
        <header class="card-head">
          <h2>处置方式统计</h2>
        </header>
        <div class="body table-wrap">
          <table class="rp-table">
            <thead>
              <tr>
                <th class="col-name">处置方式</th>
                <th>线索</th>
                <th>信访</th>
                <th>合计</th>
                <th class="col-bar">占比</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in report.methods" :key="m.name">
                <td class="col-name">{{ m.name }}</td>
                <td>{{ m.clue }}</td>
                <td>{{ m.letter }}</td>
                <td><b>{{ m.total }}</b></td>
                <td class="col-bar">
                  <span class="pct"><i :style="{ width: `${pct(m.total)}%` }" />{{ pct(m.total) }}%</span>
                </td>
              </tr>
              <tr class="total-row">
                <td class="col-name">合计</td>
                <td>{{ report.clue.total }}</td>
                <td>{{ report.letter.total }}</td>
                <td><b>{{ totalAll }}</b></td>
                <td class="col-bar">100%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </article>

      <article class="card hand-card">
        <header class="card-head">
          <h2>在手情况</h2>
          <span class="card-note">当前未办结</span>
        </header>
        <div class="body">
          <div class="hand-block">
            <h3>在手线索 <b>{{ report.clue.total - report.clue.done }}</b></h3>
            <div class="hand-grid">
              <div><span>正在办理线索</span><b>{{ report.clue.doing }}</b></div>
              <div><span>暂存线索</span><b>{{ report.clue.hold }}</b></div>
              <div><span>未处置线索</span><b>{{ report.clue.idle }}</b></div>
              <div><span>已办结线索</span><b class="ok">{{ report.clue.done }}</b></div>
            </div>
          </div>
          <div class="hand-block">
            <h3>在手案件 <b>{{ report.letter.total - report.letter.done }}</b></h3>
            <div class="hand-grid two">
              <div><span>正在办理案件</span><b>{{ report.letter.doing + report.letter.hold + report.letter.idle }}</b></div>
              <div><span>已办结案件</span><b class="ok">{{ report.letter.done }}</b></div>
            </div>
          </div>
          <div class="rate-line">
            <span>办结率</span>
            <i><b :style="{ width: `${completionRate}%` }" /></i>
            <strong>{{ completionRate }}%</strong>
          </div>
          <div class="overdue-line">
            <div><span>超期未处置</span><b class="danger">{{ report.clue.overdueIdle + report.letter.overdueIdle }}</b></div>
            <div><span>超期未办结</span><b class="danger">{{ report.clue.overdueOpen + report.letter.overdueOpen }}</b></div>
          </div>
        </div>
      </article>
    </section>

    <section class="grid-bottom">
      <article class="card">
        <header class="card-head">
          <h2>线索统计报表</h2>
          <span class="card-note">按线索</span>
        </header>
        <div class="body">
          <div class="form-list">
            <div v-for="f in forms" :key="f.label" class="form-row">
              <span class="f-label">{{ f.label }}</span>
              <div class="f-track"><i :style="{ width: `${formPct(f.value)}%` }" /></div>
              <b>{{ f.value }}</b>
              <em>{{ formPct(f.value) }}%</em>
            </div>
          </div>
          <div class="mini-line">
            <span>线索总量 <b>{{ report.clue.total }}</b></span>
            <span>已办结 <b>{{ report.clue.done }}</b></span>
            <span>办结率 <b>{{ rateOf(report.clue) }}%</b></span>
            <span>暂存 <b>{{ report.clue.hold }}</b></span>
          </div>
        </div>
      </article>

      <article class="card">
        <header class="card-head">
          <h2>工作情况</h2>
          <span class="card-note">按月 · 柱状图</span>
        </header>
        <div class="body work-body">
          <div class="work-block">
            <div class="work-title"><b>线索情况</b><span>{{ year }} 年</span></div>
            <div class="bars">
              <div v-for="m in report.months" :key="m.label" class="bar-item">
                <i :style="{ height: `${barH(m.clue, 'clue')}%` }" />
                <span>{{ m.label }}</span>
              </div>
            </div>
            <div class="work-foot">在手线索：正在办理 {{ report.clue.doing }} · 暂存 {{ report.clue.hold }} · 未处置 {{ report.clue.idle }} · 已办结 {{ report.clue.done }}</div>
          </div>
          <div class="work-block">
            <div class="work-title"><b>案件情况</b><span>{{ year }} 年</span></div>
            <div class="bars">
              <div v-for="m in report.months" :key="m.label" class="bar-item">
                <i class="teal" :style="{ height: `${barH(m.letter, 'letter')}%` }" />
                <span>{{ m.label }}</span>
              </div>
            </div>
            <div class="work-foot">在手案件：正在办理 {{ report.letter.doing + report.letter.hold + report.letter.idle }} · 已办结 {{ report.letter.done }}</div>
          </div>
        </div>
      </article>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'

type StatsRange = { mode: 'year'; year: number } | { mode: 'month'; year: number; month: number }
type Layer = {
  total: number
  doing: number
  hold: number
  idle: number
  done: number
  overdueIdle: number
  overdueOpen: number
  forms: number[]
}
type Report = {
  methods: Array<{ name: string; clue: number; letter: number; total: number }>
  clue: Layer
  letter: Layer
  months: Array<{ label: string; clue: number; letter: number }>
}
type PeriodOptions = { years: number[]; defaultYear: number; defaultMonth: number }

const emptyLayer = (): Layer => ({
  total: 0,
  doing: 0,
  hold: 0,
  idle: 0,
  done: 0,
  overdueIdle: 0,
  overdueOpen: 0,
  forms: [0, 0, 0, 0]
})
const report = ref<Report>({ methods: [], clue: emptyLayer(), letter: emptyLayer(), months: [] })
const reportMode = ref<'year' | 'month'>('year')
const years = ref<number[]>([new Date().getFullYear()])
const year = ref(new Date().getFullYear())
const month = ref(new Date().getMonth() + 1)
const updatedAt = ref('—')

const range = computed<StatsRange>(() =>
  reportMode.value === 'year'
    ? { mode: 'year', year: year.value }
    : { mode: 'month', year: year.value, month: month.value }
)
const periodText = computed(() =>
  reportMode.value === 'year' ? `${year.value} 年报` : `${year.value} 年 ${month.value} 月`
)
const totalAll = computed(() => report.value.clue.total + report.value.letter.total)
const completionRate = computed(() => {
  const t = totalAll.value
  return t ? Math.round(((report.value.clue.done + report.value.letter.done) / t) * 1000) / 10 : 0
})
const forms = computed(() => {
  const labels = ['第一种形态', '第二种形态', '第三种形态', '第四种形态']
  return labels.map((label, i) => ({ label, value: report.value.clue.forms[i] ?? 0 }))
})
const kpis = computed(() => [
  {
    label: '线索总量',
    value: report.value.clue.total,
    note: `办结 ${report.value.clue.done} · 在手 ${report.value.clue.total - report.value.clue.done}`
  },
  {
    label: '信访总量',
    value: report.value.letter.total,
    note: `办结 ${report.value.letter.done} · 在手 ${report.value.letter.total - report.value.letter.done}`
  },
  {
    label: '超期合计',
    value: report.value.clue.overdueOpen + report.value.letter.overdueOpen,
    note: '超期未办结'
  },
  { label: '办结率', value: completionRate.value, suffix: '%', note: '线索 + 信访' }
])

function pct(v: number): number {
  return totalAll.value ? Math.round((v / totalAll.value) * 1000) / 10 : 0
}
function rateOf(layer: Layer): number {
  return layer.total ? Math.round((layer.done / layer.total) * 1000) / 10 : 0
}
const maxMonthly = computed(() =>
  Math.max(1, ...report.value.months.map((m) => Math.max(m.clue, m.letter)))
)
function barH(v: number, _kind: 'clue' | 'letter'): number {
  return Math.round((v / maxMonthly.value) * 100)
}
function formPct(v: number): number {
  const total = report.value.clue.total || 1
  return Math.round((v / total) * 100)
}

let requestSeq = 0
async function load(): Promise<void> {
  const seq = ++requestSeq
  try {
    const res = await window.api.stats.report(range.value)
    if (seq !== requestSeq) return
    if (res?.ok && res.data) report.value = res.data as Report
    updatedAt.value = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  } catch (error) {
    if (seq === requestSeq) ElMessage.error(`统计加载失败：${error instanceof Error ? error.message : String(error)}`)
  }
}

let offDictChanged: (() => void) | null = null

onMounted(async () => {
  const res = await window.api.stats.periods()
  if (res?.ok && res.data) {
    const data = res.data as PeriodOptions
    if (Array.isArray(data.years) && data.years.length) years.value = data.years
    if (Number.isFinite(data.defaultYear)) year.value = data.defaultYear
    if (Number.isFinite(data.defaultMonth)) month.value = Math.min(12, Math.max(1, data.defaultMonth))
  }
  offDictChanged = window.api.events.onDictChanged(() => {
    void load()
  })
  await load()
})

onBeforeUnmount(() => {
  offDictChanged?.()
  offDictChanged = null
})
</script>

<style scoped>
.home {
  display: grid;
  gap: 1rem;
}
.scope {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}
.period-select {
  width: 6rem;
}
.toolbar-meta {
  font-size: 0.75rem;
  color: var(--ink-3);
}

.kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1px;
  background: var(--rule);
  border: 1px solid var(--rule);
  border-radius: var(--r-lg);
  overflow: hidden;
}
.kpi {
  display: grid;
  gap: 0.3rem;
  padding: 0.9rem 1rem;
  background: var(--surface);
}
.kpi-label {
  font-size: 0.7rem;
  color: var(--ink-3);
}
.kpi-value {
  font-size: 1.75rem;
  line-height: 1.05;
  font-weight: 700;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.kpi-value em {
  font-size: 0.9rem;
  font-style: normal;
  font-weight: 600;
  margin-left: 0.1rem;
}
.kpi-note {
  font-size: 0.7rem;
  color: var(--ink-3);
}

.grid-main {
  display: grid;
  grid-template-columns: minmax(0, 1.42fr) minmax(0, 1fr);
  gap: 1rem;
}
.grid-bottom {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.55fr);
  gap: 1rem;
}
.grid-main > .card,
.grid-bottom > .card {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.grid-main > .card > .body,
.grid-bottom > .card > .body:not(.work-body) {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-bottom: 0.6rem;
  border-bottom: 1px solid var(--rule);
  margin-bottom: 0.7rem;
}
.card-head h2 {
  font-size: 0.98rem;
  font-weight: 600;
  letter-spacing: 0.01em;
}
.card-note {
  font-size: 0.7rem;
}

.table-wrap {
  padding: 0 0 0.25rem;
  overflow-x: auto;
}
.rp-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 0.78rem;
}
.rp-table th:nth-child(1),
.rp-table td:nth-child(1) { width: 34%; }
.rp-table th:nth-child(2),
.rp-table td:nth-child(2),
.rp-table th:nth-child(3),
.rp-table td:nth-child(3) { width: 13%; }
.rp-table th:nth-child(4),
.rp-table td:nth-child(4) { width: 14%; }
.rp-table th:nth-child(5),
.rp-table td:nth-child(5) { width: 26%; }
.rp-table th {
  padding: 0.45rem 0.55rem;
  text-align: right;
  font-weight: 500;
  color: var(--ink-3);
  border-bottom: 1px solid var(--rule);
  white-space: nowrap;
}
.rp-table th.col-name,
.rp-table td.col-name {
  text-align: left;
}
.rp-table td {
  padding: 0.46rem 0.55rem;
  text-align: right;
  border-bottom: 1px solid var(--rule);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.rp-table tbody tr:hover {
  background: var(--surface-alt);
}
.rp-table b {
  font-weight: 600;
}
.total-row td {
  border-top: 1px solid var(--rule-2);
  border-bottom: 0;
  font-weight: 600;
  background: var(--surface-alt);
}
.col-bar {
  width: auto;
}
.pct {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.4rem;
  color: var(--ink-3);
  font-size: 0.7rem;
}
.pct i {
  order: -1;
  height: 5px;
  max-width: 90px;
  flex: 1;
  background: var(--harbor);
  border-radius: 99px;
  opacity: 0.55;
}

.hand-block + .hand-block {
  margin-top: 0.9rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--rule);
}
.hand-block h3 {
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--ink-3);
}
.hand-block h3 b {
  color: var(--ink);
  font-size: 0.95rem;
  margin-left: 0.25rem;
}
.hand-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.4rem;
}
.hand-grid.two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.hand-grid div {
  display: grid;
  gap: 0.2rem;
  padding: 0.5rem 0.55rem;
  background: var(--surface-alt);
  border-radius: var(--r-sm);
}
.hand-grid span {
  font-size: 0.66rem;
  color: var(--ink-3);
  white-space: nowrap;
}
.hand-grid b {
  font-size: 1.05rem;
  font-variant-numeric: tabular-nums;
}
.hand-grid b.ok {
  color: var(--ok, #157f5d);
}
.hand-grid b.danger,
.overdue-line b.danger {
  color: var(--signal, #b45309);
}
.rate-line {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin-top: 1.1rem;
  font-size: 0.7rem;
  color: var(--ink-3);
}
.rate-line > i {
  flex: 1;
  height: 6px;
  background: var(--surface-sunken);
  border-radius: 99px;
  overflow: hidden;
}
.rate-line > i b {
  display: block;
  height: 100%;
  background: var(--harbor);
  border-radius: 99px;
}
.rate-line strong {
  font-size: 0.85rem;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.overdue-line {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
  margin-top: auto;
  padding-top: 0.85rem;
  border-top: 1px solid var(--rule);
}
.overdue-line div {
  display: grid;
  gap: 0.2rem;
}
.overdue-line span {
  font-size: 0.66rem;
  color: var(--ink-3);
}
.overdue-line b {
  font-size: 1rem;
}

.form-list {
  display: flex;
  flex-direction: column;
}
.form-row {
  display: grid;
  grid-template-columns: 5.4rem minmax(0, 1fr) 2.4rem 2.8rem;
  align-items: center;
  gap: 0.65rem;
  padding: 0.44rem 0;
  border-bottom: 1px solid var(--rule);
}
.form-row:last-child {
  border-bottom: 0;
}
.f-label {
  font-size: 0.72rem;
  color: var(--ink-3);
  white-space: nowrap;
}
.f-track {
  height: 6px;
  background: var(--surface-sunken);
  border-radius: 99px;
  overflow: hidden;
}
.f-track i {
  display: block;
  height: 100%;
  background: var(--harbor);
  opacity: 0.55;
  border-radius: 99px;
}
.form-row b {
  text-align: right;
  font-size: 0.92rem;
  font-variant-numeric: tabular-nums;
}
.form-row em {
  text-align: right;
  font-style: normal;
  font-size: 0.7rem;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}

.mini-line {
  display: flex;
  flex-wrap: wrap;
  gap: 1.1rem;
  margin-top: auto;
  padding-top: 0.7rem;
  border-top: 1px solid var(--rule);
  font-size: 0.72rem;
  color: var(--ink-3);
}
.mini-line b {
  color: var(--ink);
  margin-left: 0.2rem;
}

.work-body {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.25rem;
}
.work-block {
  min-width: 0;
}
.work-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 0.72rem;
  color: var(--ink-3);
  margin-bottom: 0.35rem;
}
.work-title b {
  color: var(--ink);
  font-weight: 600;
  font-size: 0.75rem;
}
.bars {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  align-items: end;
  gap: 0.28rem;
  height: 8.2rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--rule);
}
.bar-item {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  height: 100%;
  position: relative;
}
.bar-item i {
  width: 100%;
  max-width: 18px;
  background: var(--harbor);
  border-radius: 2px 2px 0 0;
  min-height: 1px;
}
.bar-item i.teal {
  background: var(--teal);
}
.bar-item span {
  position: absolute;
  bottom: -1rem;
  font-size: 0.6rem;
  color: var(--ink-3);
}
.work-foot {
  margin-top: 1.1rem;
  font-size: 0.68rem;
  color: var(--ink-3);
  line-height: 1.5;
}

@media (max-width: 1180px) {
  .grid-main,
  .grid-bottom {
    grid-template-columns: minmax(0, 1fr);
  }
  .work-body {
    grid-template-columns: 1fr;
  }
}
</style>
