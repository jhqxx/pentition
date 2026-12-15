<template>
  <div class="page home">
    <div class="home-toolbar">
      <div class="layer-tabs">
        <button data-testid="home-tab-clue" :class="{ on: active === 'clue' }" @click="active = 'clue'">线索</button>
        <button data-testid="home-tab-letter" :class="{ on: active === 'letter' }" @click="active = 'letter'">信访</button>
      </div>
      <div class="toolbar-right">
        <el-radio-group v-model="reportMode" data-testid="home-report-mode" size="small">
          <el-radio-button value="year">年报</el-radio-button>
          <el-radio-button value="month">月报</el-radio-button>
        </el-radio-group>
        <el-select v-model="year" data-testid="home-year-select" size="small" class="sel-year">
          <el-option v-for="y in years" :key="y" :label="`${y} 年`" :value="y" />
        </el-select>
        <el-select v-if="reportMode === 'month'" v-model="month" data-testid="home-month-select" size="small" class="sel-month">
          <el-option v-for="m in 12" :key="m" :label="`${m} 月`" :value="m" />
        </el-select>
        <span class="meta">{{ periodText }} · 更新 {{ updatedAt }}</span>
        <el-button data-testid="home-refresh" size="small" :icon="Refresh" @click="load">刷新</el-button>
      </div>
    </div>

    <section class="card">
      <header class="card-head">
        <h2>处置方式</h2>
        <span class="card-note">{{ layerName }} · {{ layer.total }} 件</span>
      </header>
      <div class="method-wrap">
        <div class="method-grid">
          <div v-for="(m, i) in methods" :key="m.name" :data-testid="'home-method-' + m.name" class="method-card" title="查看对应数据集" @click="openMethod(m.name)">
            <span class="dot" :style="{ background: palette[i % palette.length] }" />
            <span class="m-name">{{ m.name }}</span>
            <b>{{ m.value }}</b>
            <em>{{ pctOf(m.value, layer.total) }}%</em>
          </div>
          <div v-if="!methods.length" class="empty">当前范围暂无处置方式数据</div>
        </div>
        <div class="donut-box">
          <div class="donut" :style="donutStyle">
            <span><b>{{ layer.total }}</b><em>件</em></span>
          </div>
        </div>
      </div>
    </section>

    <section class="card">
      <header class="card-head">
        <h2>{{ layerName }}数量分布</h2>
        <span class="card-note">{{ reportMode === 'month' ? '按日排列 · 悬停查看具体数据' : '按月排列 · 悬停查看具体数据' }}</span>
      </header>
      <div class="bars" :class="{ dense: reportMode === 'month' }">
        <div v-for="b in series" :key="b.label" class="bar">
          <div class="bar-track">
            <i :style="{ height: `${b.pct}%` }" />
          </div>
          <span class="bar-label">{{ b.showLabel ? b.label : '' }}</span>
          <span class="bar-tip">{{ b.full }} · {{ b.value }} 件</span>
        </div>
      </div>
    </section>

    <section class="card">
      <header class="card-head">
        <h2>在手情况</h2>
        <span class="card-note">当前未办结 {{ layer.total - layer.done }} 件</span>
      </header>
      <div class="hand-grid">
        <div class="hand-cell" data-testid="home-state-doing" title="查看正在办理的数据集" @click="openState('doing')"><span>正在办理</span><b>{{ layer.doing }}</b></div>
        <div class="hand-cell" data-testid="home-state-hold" title="查看暂存待查的数据集" @click="openState('hold')"><span>暂存待查</span><b>{{ layer.hold }}</b></div>
        <div class="hand-cell" data-testid="home-state-idle" title="查看未处置的数据集" @click="openState('idle')"><span>未处置</span><b>{{ layer.idle }}</b></div>
        <div class="hand-cell" data-testid="home-state-done" title="查看已办结的数据集" @click="openState('done')"><span>已办结</span><b class="ok">{{ layer.done }}</b></div>
      </div>
      <div class="hand-bar">
        <i
          v-for="seg in handSegments"
          :key="seg.key"
          :style="{ width: `${seg.pct}%`, background: seg.color }"
          :title="`${seg.label} ${seg.value} 件`"
        />
      </div>
      <div class="hand-legend">
        <span v-for="seg in handSegments" :key="seg.key"><i :style="{ background: seg.color }" />{{ seg.label }} {{ seg.value }}</span>
      </div>
      <div class="hand-foot">
        <span>总量 <b>{{ layer.total }}</b></span>
        <span>办结率 <b>{{ pctOf(layer.done, layer.total) }}%</b></span>
        <span>超期未处置 <b class="danger">{{ layer.overdueIdle }}</b></span>
        <span>超期未办结 <b class="danger">{{ layer.overdueOpen }}</b></span>
      </div>
    </section>

    <section class="card">
      <header class="card-head">
        <h2>处置情况</h2>
        <span class="card-note">四种形态 · 可多选 · 子字典自动展开</span>
      </header>
      <div class="forms-body">
      <div class="forms-grid">
        <div v-for="g in layer.forms" :key="g.name" :data-testid="'home-form-' + g.name" class="form-group" title="查看对应数据集" @click="openForm(g.name)">
          <div class="fg-head">
            <b>{{ g.name }}</b>
            <span>{{ g.value }} 件次</span>
          </div>
          <div class="fg-bar"><i :style="{ width: `${pctOf(g.value, layer.total)}%` }" /></div>
          <div class="fg-children">
            <span v-for="c in g.children" :key="c.name" class="fg-chip">{{ c.name }} <b>{{ c.value }}</b></span>
            <span v-if="!g.children.length" class="fg-empty">暂无子项</span>
          </div>
        </div>
        <div v-if="!layer.forms.length" class="empty">尚未维护“处置形态”字典</div>
      </div>
        <div class="forms-pie">
          <div class="pie" :style="formsDonutStyle">
            <div class="pie-center"><b>{{ formTotal }}</b><span>件次</span></div>
          </div>
          <div class="pie-legend">
            <span v-for="(g, i) in layer.forms" :key="g.name">
              <i :style="{ background: formColors[i % formColors.length] }" />{{ g.name }}
              <b>{{ pctOf(g.value, formTotal) }}%</b>
            </span>
          </div>
        </div>
      </div>
      <div class="multi-note">
        可多选：同一{{ layerName === '线索' ? '线索' : '信访件' }}可同时计入多种形态；当前合计
        <b>{{ formTotal }}</b> 件次 / {{ layer.total }} 件。
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'

type StatsRange = { mode: 'year'; year: number } | { mode: 'month'; year: number; month: number }
type ReportCount = { name: string; value: number }
type ReportFormGroup = ReportCount & { children: ReportCount[] }
type ReportLayer = {
  total: number
  doing: number
  hold: number
  idle: number
  done: number
  overdueIdle: number
  overdueOpen: number
  methods: ReportCount[]
  forms: ReportFormGroup[]
}
type SeriesPoint = { label: string; clue: number; letter: number }
type Report = { clue: ReportLayer; letter: ReportLayer; months: SeriesPoint[]; days: SeriesPoint[] }
type PeriodOptions = { years: number[]; defaultYear: number; defaultMonth: number }

const emptyLayer = (): ReportLayer => ({
  total: 0,
  doing: 0,
  hold: 0,
  idle: 0,
  done: 0,
  overdueIdle: 0,
  overdueOpen: 0,
  methods: [],
  forms: []
})

const palette = ['#1f6fb2', '#2f8f83', '#b45309', '#7a5aa8', '#c2410c', '#0e7490', '#4d7c0f', '#9d174d', '#475569', '#a16207']
const formColors = ['#1f6fb2', '#2f8f83', '#b45309', '#7a5aa8', '#0e7490']
const router = useRouter()
const active = ref<'clue' | 'letter'>('clue')
const report = ref<Report>({ clue: emptyLayer(), letter: emptyLayer(), months: [], days: [] })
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
const layer = computed(() => report.value[active.value])
const layerName = computed(() => (active.value === 'clue' ? '线索' : '信访'))
const methods = computed(() => layer.value.methods)
const formTotal = computed(() => layer.value.forms.reduce((sum, g) => sum + g.value, 0))

const formsDonutStyle = computed(() => {
  const items = layer.value.forms
    .map((g, i) => ({ ...g, color: formColors[i % formColors.length] }))
    .filter((g) => g.value > 0)
  const total = items.reduce((sum, g) => sum + g.value, 0)
  if (!total) return { background: 'conic-gradient(var(--rule) 0 100%)' }
  let cursor = 0
  const stops = items.map((g) => {
    const start = cursor
    cursor += (g.value / total) * 100
    return `${g.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`
  })
  return { background: `conic-gradient(${stops.join(', ')})` }
})
const series = computed(() => {
  const points = reportMode.value === 'month' ? report.value.days : report.value.months
  const values = points.map((p) => (active.value === 'clue' ? p.clue : p.letter))
  const max = Math.max(1, ...values)
  return points.map((p, i) => {
    const value = values[i] ?? 0
    const showLabel =
      reportMode.value === 'year' || i === 0 || (i + 1) % 5 === 0 || i === points.length - 1
    return {
      label: p.label,
      value,
      pct: Math.round((value / max) * 100),
      showLabel,
      full: reportMode.value === 'month' ? `${year.value}年${month.value}月${p.label}` : p.label
    }
  })
})
const handSegments = computed(() => {
  const total = Math.max(1, layer.value.total)
  const rows = [
    { key: 'doing', label: '正在办理', value: layer.value.doing, color: '#1f6fb2' },
    { key: 'hold', label: '暂存待查', value: layer.value.hold, color: '#b45309' },
    { key: 'idle', label: '未处置', value: layer.value.idle, color: '#7a5aa8' },
    { key: 'done', label: '已办结', value: layer.value.done, color: '#2f8f83' }
  ]
  return rows.map((row) => ({ ...row, pct: Math.round((row.value / total) * 1000) / 10 }))
})

function periodParam(): string {
  return reportMode.value === 'year' ? String(year.value) : `${year.value}-${String(month.value).padStart(2, '0')}`
}

function openDataset(query: Record<string, string>): void {
  void router.push({
    path: active.value === 'clue' ? '/clues' : '/complaints',
    query: { ...query, period: periodParam() }
  })
}

function openMethod(name: string): void {
  openDataset({ method: name === '未填' ? '__blank__' : name })
}

function openState(state: string): void {
  openDataset({ state })
}

function openForm(name: string): void {
  openDataset({ disposeForm: name })
}

const donutStyle = computed(() => {
  const items = methods.value
    .map((m, i) => ({ ...m, color: palette[i % palette.length] }))
    .filter((m) => m.value > 0)
  const total = items.reduce((sum, m) => sum + m.value, 0)
  if (!total) return { background: 'conic-gradient(var(--rule) 0 100%)' }
  let cursor = 0
  const stops = items.map((m) => {
    const start = cursor
    cursor += (m.value / total) * 100
    return `${m.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`
  })
  return { background: `conic-gradient(${stops.join(', ')})` }
})

function pctOf(value: number, total: number): number {
  return total ? Math.round((value / total) * 1000) / 10 : 0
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

watch([reportMode, year, month], () => {
  void load()
})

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
  gap: 1.25rem;
}
.home-toolbar {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 1rem;
  flex-wrap: wrap;
}
.layer-tabs {
  display: flex;
  padding: 2px;
  border: 1px solid var(--rule);
  border-radius: var(--r-md);
  background: var(--surface-alt);
}
.layer-tabs button {
  min-width: 4.5rem;
  padding: 0.3rem 0.8rem;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--ink-3);
  font-size: 0.8rem;
  cursor: pointer;
}
.layer-tabs button.on {
  background: var(--surface);
  color: var(--harbor);
  font-weight: 600;
  box-shadow: 0 1px 2px rgb(20 33 46 / 8%);
}
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.sel-year { width: 6rem; }
.sel-month { width: 5rem; }
.meta {
  font-size: 0.72rem;
  color: var(--ink-3);
}
.card {
  overflow: hidden;
  border: 1px solid var(--rule);
  border-radius: var(--r-lg);
  background: var(--surface);
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.65rem 0.9rem 0.55rem;
  border-bottom: 1px solid var(--rule);
}
.card-head h2 {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ink);
}
.card-note {
  font-size: 0.7rem;
  color: var(--ink-3);
}
.method-wrap {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 9rem;
  gap: 0.9rem;
  align-items: center;
  padding: 0.7rem 0.9rem;
}
.method-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.45rem;
}
.method-card {
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  gap: 0.4rem;
  align-items: center;
  padding: 0.45rem 0.55rem;
  border: 1px solid var(--rule);
  border-radius: var(--r-sm);
}
.method-card .dot {
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 50%;
}
.m-name {
  overflow: hidden;
  font-size: 0.74rem;
  color: var(--ink-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.method-card b {
  font-size: 1rem;
  font-variant-numeric: tabular-nums;
}
.method-card em {
  font-size: 0.66rem;
  font-style: normal;
  color: var(--ink-3);
}
.method-card:hover,
.hand-cell:hover,
.form-group:hover {
  border-color: var(--harbor);
  background: var(--surface-alt);
}
.hand-bar {
  display: flex;
  height: 0.4rem;
  margin: 0.5rem 0.9rem 0;
  border-radius: 2px;
  background: var(--rule);
  overflow: hidden;
}
.hand-bar i { display: block; height: 100%; }
.hand-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.8rem;
  padding: 0.3rem 0.9rem 0;
  font-size: 0.64rem;
  color: var(--ink-3);
}
.hand-legend i {
  display: inline-block;
  width: 0.4rem;
  height: 0.4rem;
  margin-right: 0.2rem;
  border-radius: 50%;
  vertical-align: middle;
}
.fg-bar {
  height: 0.22rem;
  margin-bottom: 0.3rem;
  border-radius: 2px;
  background: var(--surface-sunken);
  overflow: hidden;
}
.fg-bar i {
  display: block;
  height: 100%;
  background: var(--harbor);
  opacity: 0.65;
}
.donut-box {
  display: grid;
  place-items: center;
}
.donut {
  position: relative;
  width: 7.2rem;
  height: 7.2rem;
  border-radius: 50%;
}
.donut::after {
  position: absolute;
  inset: 1.55rem;
  border-radius: 50%;
  background: var(--surface);
  content: '';
}
.donut > span {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: grid;
  place-content: center;
  text-align: center;
}
.donut b {
  font-size: 1.35rem;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.donut em {
  font-size: 0.66rem;
  font-style: normal;
  color: var(--ink-3);
}
.bars {
  display: flex;
  align-items: flex-end;
  gap: 0.28rem;
  height: 8.4rem;
  padding: 0.55rem 0.9rem 0.35rem;
}
.bars.dense { gap: 0.12rem; }
.bar {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  height: 100%;
  min-width: 0;
}
.bar-track {
  display: flex;
  flex: 1;
  align-items: flex-end;
  width: 100%;
}
.bar-track i {
  width: 100%;
  min-height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--harbor);
  opacity: 0.82;
}
.bar-label {
  height: 0.9rem;
  font-size: 0.6rem;
  color: var(--ink-3);
  white-space: nowrap;
}
.bar-tip {
  position: absolute;
  bottom: 1.15rem;
  z-index: 3;
  display: none;
  padding: 0.22rem 0.4rem;
  border-radius: var(--r-sm);
  background: var(--ink);
  color: #fff;
  font-size: 0.64rem;
  white-space: nowrap;
  transform: translateY(-2px);
}
.bar:hover .bar-tip { display: block; }
.hand-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1px;
  margin: 0.65rem 0.9rem 0;
  border: 1px solid var(--rule);
  border-radius: var(--r-sm);
  background: var(--rule);
  overflow: hidden;
}
.hand-grid > div {
  display: grid;
  gap: 0.15rem;
  padding: 0.5rem 0.7rem;
  background: var(--surface);
}
.hand-grid span {
  font-size: 0.7rem;
  color: var(--ink-3);
}
.hand-grid b {
  font-size: 1.2rem;
  font-variant-numeric: tabular-nums;
}
.hand-foot {
  display: flex;
  gap: 1.1rem;
  padding: 0.45rem 0.9rem 0.65rem;
  font-size: 0.7rem;
  color: var(--ink-3);
}
.hand-foot b { color: var(--ink); }
.ok { color: var(--ok); }
.danger { color: #b42318; }
.forms-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 14rem;
  gap: 1rem;
  align-items: start;
  padding: 0.65rem 0.9rem 0;
}
.forms-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}
.forms-pie {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
}
.forms-pie .pie {
  position: relative;
  width: 7rem;
  height: 7rem;
  border-radius: 50%;
}
.pie-center {
  position: absolute;
  inset: 1.1rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--surface);
}
.pie-center b { font-size: 1.25rem; line-height: 1; color: var(--ink); }
.pie-center span { font-size: 0.62rem; color: var(--ink-3); }
.pie-legend {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  width: 100%;
  font-size: 0.66rem;
  color: var(--ink-3);
}
.pie-legend span { display: flex; align-items: center; gap: 0.25rem; }
.pie-legend i { width: 0.4rem; height: 0.4rem; border-radius: 50%; flex: none; }
.pie-legend b { margin-left: auto; color: var(--ink-2); font-weight: 600; }
.form-group {
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--rule);
  border-radius: var(--r-sm);
}
.fg-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 0.25rem;
}
.fg-head b { font-size: 0.78rem; }
.fg-head span { font-size: 0.68rem; color: var(--ink-3); }
.fg-children {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}
.fg-chip {
  padding: 0.1rem 0.35rem;
  border: 1px solid var(--rule);
  border-radius: 2px;
  font-size: 0.66rem;
  color: var(--ink-2);
  background: var(--surface-alt);
}
.fg-chip b { color: var(--ink); }
.fg-empty { font-size: 0.66rem; color: var(--ink-3); }
.multi-note {
  margin: 0.55rem 0.9rem 0.65rem;
  padding: 0.35rem 0.55rem;
  border: 1px solid #f0e0b8;
  border-radius: var(--r-sm);
  background: #fffaf0;
  font-size: 0.68rem;
  color: #7a5a12;
}
.empty {
  padding: 0.6rem;
  font-size: 0.72rem;
  color: var(--ink-3);
}
</style>
