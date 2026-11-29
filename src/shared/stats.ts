/** 首页统计时间范围：年报 / 月报；all 表示近 12 个月 */
export type StatsRange =
  | { mode: 'all' }
  | { mode: 'year'; year: number }
  | { mode: 'month'; year: number; month: number }
