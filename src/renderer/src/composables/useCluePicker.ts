import { computed, ref } from 'vue'

export interface ClueOption {
  code: string
  name: string
  summary: string
}

/**
 * 「关联线索」下拉的数据源。
 *
 * 线索台账上百条，一次全塞进下拉既卡又难找：默认只取最近 10 条，
 * 输入关键词时再按编号 / 被反映人 / 单位 / 摘要去后端检索。
 */
export function useCluePicker(defaultLimit = 10) {
  const items = ref<ClueOption[]>([])
  /** 当前查询命中的总条数（不限 limit），用来提示「还有多少没显示」 */
  const total = ref(0)
  /** 最近一次真正生效的检索词，空串表示默认的最近 N 条 */
  const keyword = ref('')
  const loading = ref(false)
  /** 请求序号：打字快时只认最后一次返回，防止旧结果盖掉新结果 */
  let seq = 0
  let timer: number | undefined
  /**
   * 当前记录已关联的那条线索。它往往比「最近 N 条」更早，不在默认结果里；
   * el-select 拿不到对应选项就只显示裸编号，所以要钉在默认列表最前面。
   */
  let pinned: ClueOption | null = null

  async function fetchOptions(kw: string): Promise<void> {
    const token = ++seq
    loading.value = true
    const res = await window.api.complaints.clueOptions({ keyword: kw, limit: defaultLimit })
    if (token !== seq) return
    loading.value = false
    if (!res?.ok) return
    const list = res.data?.items ?? []
    if (!kw && pinned && !list.some((item) => item.code === pinned?.code)) list.unshift(pinned)
    items.value = list
    total.value = Number(res.data?.total ?? 0)
    keyword.value = kw
  }

  /** 打开下拉前重置成默认的最近 N 条 */
  async function reset(): Promise<void> {
    window.clearTimeout(timer)
    keyword.value = ''
    pinned = null
    await fetchOptions('')
  }

  /** el-select 的 remote-method：250ms 防抖，清空输入就回到最近 N 条 */
  function search(input: string): void {
    const kw = String(input ?? '').trim()
    window.clearTimeout(timer)
    timer = window.setTimeout(() => void fetchOptions(kw), 250)
  }

  /**
   * 已关联的线索可能比最近 N 条更早，单独补进下拉，
   * 否则 el-select 拿不到选项，只能显示裸编号。
   */
  async function ensure(code: string): Promise<void> {
    const target = String(code ?? '').trim()
    if (!target) return
    const existing = items.value.find((item) => item.code === target)
    if (existing) {
      pinned = existing
      return
    }
    const res = await window.api.complaints.clueOptions({ keyword: target, limit: 5 })
    if (!res?.ok) return
    const found = (res.data?.items ?? []).find((item) => item.code === target)
    if (!found) return
    pinned = found
    if (!items.value.some((item) => item.code === found.code)) items.value = [found, ...items.value]
  }

  /** 下拉底部的一行说明：默认列表 / 检索命中 / 空 */
  const footText = computed(() => {
    const all = total.value
    if (keyword.value) {
      const shown = items.value.length
      if (!all) return '没有匹配的线索'
      return all > shown ? `找到 ${all} 条，显示前 ${shown} 条` : `找到 ${all} 条`
    }
    if (!all) return '还没有线索'
    const extra = items.value.length - defaultLimit
    const base = `最近 ${Math.min(items.value.length, defaultLimit)} 条`
    return `${extra > 0 ? `${base} + 已关联 ${extra} 条` : base}（共 ${all} 条）· 输入关键词检索全部`
  })

  return { items, total, keyword, loading, footText, reset, search, ensure }
}
