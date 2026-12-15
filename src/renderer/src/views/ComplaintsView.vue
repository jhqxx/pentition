<template>
  <div class="page">

    <div v-if="drilldownText" class="drilldown-bar">
      <span>报表下钻：{{ drilldownText }}</span>
      <el-button data-testid="complaints-drilldown-cancel" link type="primary" size="small" @click="clearDrilldown">取消</el-button>
    </div>

    <section class="filters">
      <div class="filter-main">
        <span v-if="!isClue && filter.clue" class="scope-chip">
          仅看线索 {{ filter.clue }}
          <el-button data-testid="complaints-clue-scope-cancel" link type="primary" size="small" @click="clearClueScope">取消</el-button>
        </span>
        <span v-if="filter.code" class="scope-chip">
          仅看 {{ filter.code }}
          <el-button data-testid="complaints-code-scope-cancel" link type="primary" size="small" @click="clearCodeScope">取消</el-button>
        </span>
        <el-select v-if="!convertView" v-model="filter.disposeForm" data-testid="complaints-filter-dispose-form" placeholder="处置形态" clearable class="w-132" @change="reload">
          <el-option v-for="item in disposeOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <el-select v-if="!convertView" v-model="filter.late" data-testid="complaints-filter-late" placeholder="办结时效" clearable class="w-112" @change="reload">
          <el-option label="超期办结" value="1" />
        </el-select>
        <el-input
          v-model="filter.keyword"
          data-testid="complaints-filter-keyword"
          placeholder="编号 / 姓名 / 摘要 / 主办人"
          clearable
          class="search-input"
          @keyup.enter="searchNow"
        />
      </div>
      <div class="head-actions">
        <el-button data-testid="complaints-search" :icon="Search" @click="reload">搜索</el-button>
        <el-button data-testid="complaints-reset" :icon="RefreshLeft" @click="reset">重置</el-button>
        <el-button v-if="!filter.deleted && !convertView" data-testid="complaints-new" type="primary" :icon="Plus" @click="openNew">
          {{ isClue ? '新增线索' : '登记信访件' }}
        </el-button>
        <el-button v-if="selection.length && !filter.deleted && !convertView" data-testid="complaints-delete-selected" :icon="Delete" type="danger" plain @click="removeSelected">
          删除 {{ selection.length }} 条
        </el-button>
        <el-button v-if="selection.length && filter.deleted && !convertView" data-testid="complaints-restore-selected" :icon="RefreshRight" @click="restoreSelected">
          恢复 {{ selection.length }} 条
        </el-button>
        <el-button v-if="!filter.deleted && !convertView" data-testid="complaints-export" :icon="Download" @click="openExport">导出</el-button>
        <template v-if="!convertView">
          <el-dropdown v-if="pageCommands.length > 1" trigger="click" @command="onPageCommand">
            <el-button data-testid="complaints-more" :icon="MoreFilled">更多</el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="item in pageCommands" :key="item.cmd" :data-testid="'complaints-command-' + item.cmd" :command="item.cmd" :icon="item.icon">
                  {{ item.label }}
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button v-else-if="pageCommands.length === 1" :data-testid="'complaints-command-' + pageCommands[0].cmd" :icon="pageCommands[0].icon" @click="onPageCommand(pageCommands[0].cmd)">
            {{ pageCommands[0].label }}
          </el-button>
        </template>
        <span v-if="selection.length" class="sel-chip">
          已选 {{ selection.length }} 条
          <el-button data-testid="complaints-selection-clear" link type="primary" @click="clearSelection">清空</el-button>
        </span>
      </div>
    </section>

    <div v-if="!convertView" class="list-bar">
      <el-tabs v-if="!filter.deleted && !statusLocked && !convertView" v-model="filter.tab" class="tabs" @tab-change="reload">
        <el-tab-pane :label="`全部 (${tabs.all ?? 0})`" name="all" />
        <el-tab-pane v-if="!isClue" :label="`实名举报 (${tabs.real ?? 0})`" name="real" />
        <el-tab-pane v-if="!isClue" :label="`匿名举报 (${tabs.anonymous ?? 0})`" name="anonymous" />
        <el-tab-pane :label="`办理中 (${tabs.processing ?? 0})`" name="processing" />
        <el-tab-pane :label="`已办结 (${tabs.completed ?? 0})`" name="completed" />
        <el-tab-pane :label="`已超期 (${tabs.overdue ?? 0})`" name="overdue" />
      </el-tabs>
      <div v-if="!convertView" class="list-meta">
        <span>共 {{ total }} 件</span>
        <span class="meta-sep"></span>
        <span class="meta-over">超期 {{ tabs.overdue ?? 0 }}</span>
      </div>
    </div>

    <div ref="tableWrap" class="table-wrap">
      <el-table
      :key="tableKey"
      ref="tableRef"
      class="complaints-table"
      scrollbar-always-on
      @header-contextmenu="openHeaderMenu"
      @header-dragend="onHeaderDragEnd"
      v-loading="loading"
      :data="rows"
      border
      stripe
      :row-class-name="rowClass"
      :height="tableHeight"
      row-key="OriginalCode"
      @selection-change="onSelectionChange"
      @row-click="onRowClick"
    >
      <template #empty>
        <div class="tbl-empty">
          <p>{{ filter.deleted ? '回收站为空' : hasFilter ? '没有符合条件的记录' : '暂无记录' }}</p>
          <el-button v-if="hasFilter && !filter.deleted" data-testid="complaints-empty-reset" link type="primary" @click="reset">清空筛选条件</el-button>
        </div>
      </template>
      <template v-if="!convertView">
      <el-table-column type="selection" width="34" fixed="left" reserve-selection />
      <el-table-column prop="OriginalCode" :label="isClue ? '线索编号' : '信访编号'" :width="w('编号')" class-name="cell-mono" fixed="left">
        <template #default="{ row }">
          <div class="code-cell">
            <el-button link type="primary" :data-testid="'row-code-' + row.OriginalCode" class="code-link" @click="openDetail(row)">{{ row.OriginalCode }}</el-button>
          </div>
          <div v-if="!isClue && row.ParentCode" class="code-sub">
            线索
            <el-button link type="primary" :data-testid="'row-parent-clue-' + row.OriginalCode" @click="openLinked(row.ParentCode, 'clue')">{{ row.ParentCode }}</el-button>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="被反映对象" :width="w('对象')" class-name="cell-target">
        <template #default="{ row }">
          <el-tooltip :content="targetFull(row)" placement="top" :show-after="350" popper-class="target-tip">
            <div class="target-main">{{ targetPrimary(row) }}</div>
          </el-tooltip>
          <div class="target-sub">{{ targetSub(row) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="问题摘要" :width="w('摘要')">
        <template #default="{ row }">
          <div class="summary-cell" :class="{ 'has-tag': !!problemTypeText(row) }">
            <el-tag v-if="problemTypeText(row)" size="small" effect="plain" class="type-tag">{{ problemTypeText(row) }}</el-tag>
            <el-tooltip
              :content="tipOf(row.ProblemSummary)"
              placement="top"
              effect="dark"
              :show-after="350"
              popper-class="summary-tip"
            >
              <span class="cell-summary">{{ row.ProblemSummary }}</span>
            </el-tooltip>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="来源" :width="w('来源')">
        <template #default="{ row }">
          <div class="src-text">{{ labelOf(clueLabelMap, row.ClueSource) }}</div>
          <div class="cell-sub2">{{ reportFormLabel(row.ReportForm) }}</div>
        </template>
      </el-table-column>
      <el-table-column v-if="isClue" label="信访" width="56">
        <template #default="{ row }">
          <el-button
            v-if="childCounts[row.OriginalCode]"
            link
            type="primary"
            :data-testid="'row-letters-' + row.OriginalCode"
            @click="focusLetters(row.OriginalCode)"
          >
            {{ childCounts[row.OriginalCode] }}
          </el-button>
          <span v-else class="muted">—</span>
        </template>
      </el-table-column>
      <el-table-column label="承办" :width="w('承办')">
        <template #default="{ row }">
          <div class="handler-main">{{ row.MainHandler || '—' }}</div>
          <div class="cell-sub2">{{ handlerSub(row) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态" :width="w('状态')">
        <template #default="{ row }">
          <el-tooltip :disabled="row.IsLateCompleted !== '是'" placement="top" :show-after="300" :content="lateTip(row)">
            <span class="status-stack">
              <span :class="['status-pill', 'tone-' + statusOf(row).tone]">{{ statusOf(row).label }}</span>
              <span :class="['sla', slaClass(row)]">{{ slaText(row) }}</span>
            </span>
          </el-tooltip>
        </template>
      </el-table-column>
      <el-table-column label="接收时间" :width="w('接收')" class-name="cell-mono">
        <template #default="{ row }">
          <el-tooltip :content="shortTime(row.ReceiveTime)" placement="top" :show-after="300">
            <span class="cell-date">{{ dateOnly(row.ReceiveTime) }}</span>
          </el-tooltip>
          <div v-if="row.EffDeadline || row.Deadline" class="cell-sub2">应办结 {{ dateOnly(row.EffDeadline || row.Deadline) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" :width="w('操作')" align="left" class-name="cell-actions">
        <template #default="{ row }">
          <template v-if="filter.deleted">
            <div class="act-line">
              <el-button link type="primary" :data-testid="'row-detail-' + row.OriginalCode" @click="openDetail(row)">查看</el-button>
              <el-button link :data-testid="'row-restore-' + row.OriginalCode" @click="restoreRow(row)">恢复</el-button>
            </div>
          </template>
          <template v-else-if="isClue">
            <div class="act-line">
              <el-button link type="primary" :data-testid="'row-handle-' + row.OriginalCode" @click="openHandle(row)">办理</el-button>
              <el-button link type="primary" :data-testid="'row-detail-' + row.OriginalCode" @click="openDetail(row)">查看</el-button>
              <el-button link :data-testid="'row-edit-' + row.OriginalCode" @click="openEdit(row)">编辑</el-button>
              <el-button link type="danger" :data-testid="'row-delete-' + row.OriginalCode" @click="removeRow(row)">删除</el-button>
            </div>
          </template>
          <template v-else>
            <div class="act-line">
              <el-button v-if="!filter.deleted" link type="primary" :data-testid="'row-handle-' + row.OriginalCode" @click="openHandle(row)">办理</el-button>
              <el-button link type="primary" :data-testid="'row-detail-' + row.OriginalCode" @click="openDetail(row)">查看</el-button>
              <el-button
                v-if="!isClue && !row.ParentCode"
                link
                type="primary"
                :data-testid="'row-convert-' + row.OriginalCode"
                @click="convertToClue('basic', String(row.OriginalCode))"
              >转线索</el-button>
            </div>
            <div class="act-line">
              <el-button link :data-testid="'row-edit-' + row.OriginalCode" @click="openEdit(row)">编辑</el-button>
              <el-tooltip
                v-if="!isClue && row.ParentCode"
                :content="!allowUnlink && row.ConvertedTime ? '系统设置已禁止取消该关联' : ''"
                placement="top"
                :show-after="300"
                :disabled="allowUnlink || !row.ConvertedTime"
              >
                <el-button link :data-testid="'row-unlink-' + row.OriginalCode" :disabled="!allowUnlink && !!row.ConvertedTime" @click="unlinkRow(row)">取消关联</el-button>
              </el-tooltip>
              <el-button v-if="!isClue" link :data-testid="'row-assign-' + row.OriginalCode" @click="openAssign(row)">
                {{ row.ParentCode ? '调整关联' : '关联' }}
              </el-button>
              <el-button link type="danger" :data-testid="'row-delete-' + row.OriginalCode" @click="removeRow(row)">删除</el-button>
            </div>
          </template>
        </template>
      </el-table-column>
      </template>
      <template v-else>
        <el-table-column type="index" label="序号" :width="cw('序号', 60)" align="center" />
        <el-table-column label="信访编号" :width="cw('信访编号', 156)" class-name="cell-mono">
          <template #default="{ row }">
            <el-button link type="primary" :data-testid="'row-code-' + row.OriginalCode" class="code-link" @click="openDetail(row)">{{ row.OriginalCode }}</el-button>
          </template>
        </el-table-column>
        <el-table-column label="被反映人/单位" :min-width="cw('被反映人/单位', 200)">
          <template #default="{ row }">
            <span>{{ targetPrimary(row) }}</span>
            <span class="cell-sub">{{ targetSub(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="接收时间" width="120" class-name="cell-mono">
          <template #default="{ row }">{{ dateOnly(row.ReceiveTime) }}</template>
        </el-table-column>
        <el-table-column label="转线索状态" :width="cw('转线索状态', 230)">
          <template #default="{ row }">
            <div v-if="row.ParentCode" class="conv-cell">
              <el-tag size="small" type="success" effect="plain">已转</el-tag>
              <el-button link type="primary" :data-testid="'convert-row-focus-clue-' + row.OriginalCode" @click="focusClue(row.ParentCode)">{{ row.ParentCode }}</el-button>
            </div>
            <div v-else class="conv-cell">
              <el-tag size="small" effect="plain">—</el-tag>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="操作" :width="cw('操作', 156)" fixed="right" align="left" class-name="cell-actions">
          <template #default="{ row }">
            <div class="act-line">
              <el-button link type="primary" :data-testid="'row-detail-' + row.OriginalCode" @click="openDetail(row)">查看</el-button>
              <el-button v-if="row.ParentCode" link type="danger" :data-testid="'convert-row-cancel-' + row.OriginalCode" @click="cancelConvert(row)">取消转线索</el-button>
            </div>
          </template>
        </el-table-column>
      </template>
    </el-table>
    </div>
    <div v-if="tableOverflow" class="table-scroll-hint">← 左右滑动表格，查看完整列 →</div>

    <div class="pager">
      <el-pagination
        v-model:current-page="page"
        v-model:page-size="pageSize"
        :total="total"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        @current-change="load"
        @size-change="reload"
      />
    </div>

    <el-drawer v-model="detailVisible" :title="isClue ? '线索详情' : '信访详情'" size="46%">
      <template #header>
        <div class="drawer-head">
          <span class="drawer-title">{{ isClue ? '线索详情' : '信访详情' }}</span>
          <div class="drawer-actions">
            <template v-if="detail && !isClue">
              <template v-if="!detail.ParentCode">
                <el-button class="act" data-testid="detail-convert-basic" size="small" @click="convertToClue('basic')">转为线索</el-button>
                <el-button class="act" data-testid="detail-convert-full" size="small" type="primary" plain @click="convertToClue('full')">转线索（含办理）</el-button>
              </template>
              <span v-else class="converted-tag">已转线索</span>
            </template>
              <el-button v-if="detail && !detail.IsDeleted" class="act" data-testid="detail-handle" size="small" @click="handleFromDetail">办理</el-button>
              <el-button v-if="detail && !detail.IsDeleted" class="act" data-testid="detail-edit" size="small" :icon="Edit" @click="editFromDetail">
              编辑
            </el-button>
            <el-button v-if="detail" class="act" data-testid="detail-print" size="small" :icon="Printer" @click="printOne">打印</el-button>
          </div>
        </div>
      </template>
      <div v-if="detail" class="detail">
        <section v-if="!isClue && detail.ParentCode" class="linked">
          <h3>所属线索</h3>
          <p class="linked-row">
            <el-button link type="primary" class="mono" data-testid="detail-linked-clue" @click="openLinked(detail.ParentCode, 'clue')">
              {{ detail.ParentCode }}
            </el-button>
            <span class="linked-hint">点编号查看线索详情</span>
          </p>
        </section>

        <section v-if="isClue && related.length" class="linked">
          <h3>关联信访件（{{ related.length }}）</h3>
          <el-table
            :data="related"
            border
            size="small"
            class="related-table"
            :row-class-name="rowClass"
          >
            <el-table-column prop="OriginalCode" label="原始编号" width="118" class-name="cell-mono" />
            <el-table-column prop="TargetName" label="被反映人" min-width="110" show-overflow-tooltip />
            <el-table-column label="问题摘要" min-width="150">
              <template #default="{ row }">
                <el-tooltip
                  :content="tipOf(row.ProblemSummary)"
                  placement="top"
                  effect="dark"
                  :show-after="350"
                  popper-class="summary-tip"
                >
                  <span class="cell-ellipsis">{{ row.ProblemSummary }}</span>
                </el-tooltip>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="92">
              <template #default="{ row }">
                <span class="status-text">{{ statusOf(row).label }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="70">
              <template #default="{ row }">
                <el-button link type="primary" :data-testid="'detail-related-view-' + row.OriginalCode" @click="openLinked(row.OriginalCode, 'letter')">查看</el-button>
              </template>
            </el-table-column>
          </el-table>
        </section>

        <section v-for="group in detailGroups" :key="group.title">
          <h3>{{ group.title }}</h3>
          <dl>
            <template v-for="field in group.fields" :key="field.label">
              <dt>{{ field.label }}</dt>
              <dd>{{ field.value || '—' }}</dd>
            </template>
          </dl>
        </section>
      </div>
    </el-drawer>

    <el-drawer
      v-model="handleVisible"
      :title="handleRow ? `办理 · ${handleRow.OriginalCode}` : '办理'"
      size="34rem"
      append-to-body
    >
      <div class="handle">
        <section class="hblock">
          <h4 class="hblock-title">处置信息</h4>
          <el-form label-position="top" class="hform">
            <div class="hgrid">
              <el-form-item label="处置时间">
                <el-date-picker
                  v-model="handleForm.DisposeTime"
                  type="datetime"
                  value-format="YYYY-MM-DD HH:mm:ss"
                  format="YYYY-MM-DD HH:mm"
                  placeholder="选择时间"
                  style="width: 100%"
                />
              </el-form-item>
              <el-form-item label="问题类型">
                <el-input v-model="handleForm.ProblemType" maxlength="100" placeholder="手工填写" />
              </el-form-item>
              <el-form-item label="处置方式">
                <el-select v-model="handleForm.DisposeMethod" clearable placeholder="选择处置方式" style="width: 100%">
                  <el-option v-for="o in handleOptions['处置方式']" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
              </el-form-item>
              <el-form-item label="目前处置状态">
                <el-select v-model="handleForm.DisposeStatus" clearable placeholder="同处置方式" style="width: 100%">
                  <el-option v-for="o in handleOptions['处置方式']" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
              </el-form-item>
              <el-form-item label="应办结时间">
                <el-date-picker
                  v-model="handleForm.Deadline"
                  type="date"
                  value-format="YYYY-MM-DD"
                  format="YYYY-MM-DD"
                  placeholder="选择日期"
                  style="width: 100%"
                />
              </el-form-item>
              <el-form-item label="处置形态（可多选）" class="hspan2">
                <el-select v-model="handleForms" multiple collapse-tags collapse-tags-tooltip placeholder="可同时选择多种形态" style="width: 100%">
                  <el-option v-for="o in disposeOptions" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
              </el-form-item>
              <el-form-item label="处置进度情况" class="hspan2">
                <el-input v-model="handleForm.DisposeProgress" type="textarea" :rows="3" maxlength="2000" show-word-limit />
              </el-form-item>
              <el-form-item label="办理情况" class="hspan2">
                <el-input v-model="handleForm.HandleStatus" type="textarea" :rows="2" maxlength="500" />
              </el-form-item>
            </div>
          </el-form>
        </section>

        <section class="hblock">
          <h4 class="hblock-title">处置（核实）结果</h4>
          <el-form label-position="top" class="hform">
            <div class="hgrid">
              <el-form-item label="处置结果" class="hspan2">
                <el-select
                  v-model="handleForm.DisposeResult"
                  filterable
                  allow-create
                  default-first-option
                  clearable
                  placeholder="选择或直接输入"
                  style="width: 100%"
                >
                  <el-option v-for="o in handleOptions['处置（核实）结果']" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
              </el-form-item>
              <el-form-item label="是否办结">
                <el-select v-model="handleForm.IsCompleted" style="width: 100%" @change="syncHandleComplete">
                  <el-option v-for="o in handleOptions['是否办结']" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
              </el-form-item>
              <el-form-item label="办结时间">
                <el-date-picker
                  v-model="handleForm.CompleteTime"
                  type="datetime"
                  value-format="YYYY-MM-DD HH:mm:ss"
                  format="YYYY-MM-DD HH:mm"
                  :disabled="handleForm.IsCompleted !== '是'"
                  placeholder="办结后自动带出"
                  style="width: 100%"
                />
              </el-form-item>
              <el-form-item label="是否超期">
                <div class="static-value">
                  <el-tag :type="overdueAuto === '是' ? 'danger' : 'info'" effect="plain" size="small">{{ overdueAuto }}</el-tag>
                  <el-tag v-if="handleLate === '是'" type="danger" effect="plain" size="small">超期办结</el-tag>
                  <span v-if="handleLate === '是'" class="late-hint">{{ lateTip({ ...handleRow, Deadline: handleForm.Deadline, CompleteTime: handleForm.CompleteTime }) }}</span>
                </div>
              </el-form-item>
              <el-form-item label="超期原因">
                <el-input v-model="handleForm.OverdueReason" maxlength="200" placeholder="超期时填写" />
              </el-form-item>
            </div>
          </el-form>
        </section>

        <section class="hblock">
          <h4 class="hblock-title">承办与签批</h4>
          <el-form label-position="top" class="hform">
            <div class="hgrid">
              <el-form-item label="主办人">
                <el-input v-model="handleForm.MainHandler" maxlength="40" />
              </el-form-item>
              <el-form-item label="协办人">
                <el-input v-model="handleForm.AssistantHandler" maxlength="40" />
              </el-form-item>
              <el-form-item label="审核人">
                <el-input v-model="handleForm.AuditHandler" maxlength="40" />
              </el-form-item>
              <el-form-item label="领导签批">
                <el-select v-model="handleForm.LeaderApproval" clearable placeholder="选择" style="width: 100%">
                  <el-option v-for="o in handleOptions['领导签批']" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
              </el-form-item>
              <el-form-item label="签批情况">
                <el-select v-model="handleForm.ApprovalStatus" clearable placeholder="选择" style="width: 100%">
                  <el-option v-for="o in handleOptions['签批情况']" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
              </el-form-item>
              <el-form-item label="实名举报反馈情况" class="hspan2">
                <el-input v-model="handleForm.RealNameReport" type="textarea" :rows="2" maxlength="500" />
              </el-form-item>
            </div>
          </el-form>
        </section>
      </div>
      <template #footer>
        <div class="hfoot">
          <span class="hfoot-hint">是否办结选「是」会自动带出办结时间；是否超期选「是」需填超期原因</span>
          <div class="hfoot-acts">
            <el-button data-testid="handle-cancel" @click="handleVisible = false">取消</el-button>
            <el-button data-testid="handle-save" type="primary" :loading="handleSaving" @click="saveHandle">保存办理情况</el-button>
          </div>
        </div>
      </template>
    </el-drawer>

    <el-drawer v-model="linkedVisible" :title="linkedTitle" size="46%" append-to-body>
      <div v-if="linked" class="detail">
        <section v-if="linkedKind === 'letter' && linked.ParentCode" class="linked">
          <h3>所属线索</h3>
          <p class="linked-row">
            <el-button link type="primary" class="mono" data-testid="linked-parent-clue" @click="openLinked(linked.ParentCode, 'clue')">
              {{ linked.ParentCode }}
            </el-button>
            <span class="linked-hint">点编号查看线索详情</span>
          </p>
        </section>
        <section v-if="linkedKind === 'clue'" class="linked">
          <h3>关联信访件（{{ related.length }}）</h3>
          <p v-if="!related.length" class="linked-hint">这条线索下还没有关联的信访件</p>
          <el-table v-else :data="related" border class="related-table" :row-class-name="rowClass">
            <el-table-column prop="OriginalCode" label="原始编号" width="140" class-name="cell-mono" />
            <el-table-column label="被反映对象" min-width="120" show-overflow-tooltip>
              <template #default="{ row }">
                {{ targetPrimary(row) }}<span v-if="targetSub(row)" class="target-sub">{{ targetSub(row) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="92">
              <template #default="{ row }">
                <span class="status-text">{{ statusOf(row).label }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="76" class-name="cell-actions">
              <template #default="{ row }">
                <el-button link type="primary" :data-testid="'linked-related-view-' + row.OriginalCode" @click="openLinked(String(row.OriginalCode), 'letter')">查看</el-button>
              </template>
            </el-table-column>
          </el-table>
        </section>
        <section v-for="group in linkedGroups" :key="group.title">
          <h3>{{ group.title }}</h3>
          <dl>
            <template v-for="field in group.fields" :key="field.label">
              <dt>{{ field.label }}</dt>
              <dd>{{ field.value || '—' }}</dd>
            </template>
          </dl>
        </section>
      </div>
    </el-drawer>

    <Teleport to="body">
    <div
      v-if="headerMenu"
      class="col-menu"
      role="menu"
      :style="{ left: `${headerMenu.x}px`, top: `${headerMenu.y}px` }"
      @mousedown.stop
      @keydown="onHeaderMenuKeydown"
    >
      <button ref="colMenuFirst" data-testid="header-menu-export-column" type="button" class="col-menu-item" role="menuitem" @click="exportHeaderColumn">
        <span class="col-menu-name">{{ headerMenu.label }}</span>
        <span class="col-menu-hint">只导出这一列</span>
      </button>
      <button data-testid="header-menu-export-all" type="button" class="col-menu-item" role="menuitem" @click="exportWholeTable">
        <span class="col-menu-name">全部列</span>
        <span class="col-menu-hint">打开导出面板</span>
      </button>
    </div>
    </Teleport>

    <el-drawer v-model="exportVisible" size="26rem" :with-header="false" class="export-drawer">
      <div class="ex-head">
        <div class="ex-head-text">
          <h2>导出{{ isClue ? '线索' : '信访件' }}</h2>
          <p>选好行范围和列，导出的 Excel 只含你勾的列。</p>
        </div>
        <el-button class="ex-close" data-testid="export-close" link :icon="Close" title="关闭" @click="exportVisible = false" />
      </div>
      <div class="ex-body">
        <section class="ex-sec">
          <h3>哪些行</h3>
          <el-radio-group v-model="exportScope" size="small" class="ex-scope">
            <el-radio-button value="filter">当前筛选 {{ total }} 行</el-radio-button>
            <el-radio-button value="selected" :disabled="!selection.length">已勾选 {{ selection.length }} 行</el-radio-button>
          </el-radio-group>
          <p v-if="!selection.length" class="ex-hint">只导某几行时，先在列表左侧勾选。</p>
        </section>
        <section class="ex-sec ex-sec-grow">
          <h3>哪些列 <span class="ex-count">{{ pickedColumns.length }} / {{ allColumns.length }}</span></h3>
          <div class="ex-tools">
            <el-input v-model="colKeyword" data-testid="export-column-search" size="small" clearable placeholder="搜索列名" />
            <el-button data-testid="export-pick-all" link type="primary" @click="pickAllColumns">全选</el-button>
            <el-button data-testid="export-clear-columns" link @click="pickedColumns = []">清空</el-button>
          </div>
          <div class="ex-list">
            <template v-for="group in filteredGroups" :key="group.title">
              <p class="ex-group">{{ group.title }}</p>
              <div v-for="name in group.columns" :key="name" class="ex-row">
                <el-checkbox v-model="pickedColumns" :data-testid="'export-column-' + name" :value="name">{{ name }}</el-checkbox>
                <el-button link class="ex-only" :data-testid="'export-only-' + name" @click="pickedColumns = [name]">仅此列</el-button>
              </div>
            </template>
            <p v-if="!filteredGroups.length" class="ex-hint">没有匹配的列名。</p>
          </div>
        </section>
        <section class="ex-sec ex-sec-preview">
          <h3>
            预览
            <span class="ex-count">共 {{ previewTotal || previewRows.length || 0 }} 行 · {{ previewColumns.length }} 列<span class="ex-count-hint">（被反映人多人时一人一行）</span></span>
          </h3>
          <div class="ex-preview">
            <p class="ex-preview-title">{{ previewTitle || '—' }}</p>
            <div class="ex-preview-scroll">
              <table>
                <thead>
                  <tr>
                    <th v-for="name in previewColumns" :key="name">{{ name }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, index) in previewRows" :key="index">
                    <td v-for="name in previewColumns" :key="name">{{ row[name] || '—' }}</td>
                  </tr>
                  <tr v-if="!previewRows.length">
                    <td class="ex-preview-empty" :colspan="previewColumns.length || 1">暂无数据</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
      <footer class="ex-foot">
        <div class="ex-foot-main">
          <span class="ex-summary" :class="{ 'is-warn': !pickedColumns.length }">
            {{ pickedColumns.length ? exportSummary : '至少选一列' }}
          </span>
          <p v-if="lastExport" class="ex-last">
            上次导出：<span class="mono">{{ lastExport.file }}</span> · {{ lastExport.time }}
            <el-button data-testid="export-reveal-downloads" link type="primary" @click="revealDownloads">打开下载文件夹</el-button>
          </p>
        </div>
        <div class="ex-actions">
          <el-button data-testid="export-cancel" @click="exportVisible = false">取消</el-button>
          <el-button data-testid="export-submit" type="primary" :disabled="!pickedColumns.length" :loading="exporting" @click="doExport">导出</el-button>
        </div>
      </footer>
    </el-drawer>

    <el-dialog v-model="assignVisible" title="关联线索" width="32rem">
      <p class="assign-hint">已选 {{ assignCodes.length }} 件信访件。选择一条问题线索作为主单。</p>
      <el-select
        v-model="assignClue"
        data-testid="assign-clue-select"
        filterable
        remote
        remote-show-suffix
        clearable
        fit-input-width
        :remote-method="searchClue"
        :loading="clueLoading"
        popper-class="assign-select-popper"
        placeholder="搜索编号 / 被反映人 / 摘要"
        no-data-text="没有匹配的线索"
        class="assign-select"
      >
        <el-option v-for="item in clueChoices" :key="item.code" :label="`${item.code} · ${item.name}`" :value="item.code">
          <div class="assign-opt">
            <div class="assign-opt-top">
              <span class="assign-code mono">{{ item.code }}</span>
              <span class="assign-name">{{ item.name }}</span>
            </div>
            <div v-if="item.summary" class="assign-summary">{{ item.summary }}</div>
          </div>
        </el-option>
        <template #footer>
          <div class="assign-foot">{{ clueFootText }}</div>
        </template>
      </el-select>
      <template #footer>
        <div class="assign-footer">
          <el-button v-if="assignExisting" data-testid="assign-detach" link type="danger" @click="detachAssign">解除当前关联</el-button>
          <span class="assign-spacer"></span>
          <el-button data-testid="assign-cancel" @click="assignVisible = false">取消</el-button>
          <el-button data-testid="assign-confirm" :disabled="!assignClue" type="primary" @click="confirmAssign">关联</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isClueCategory, isCompleted, isOverdue, isUnitTarget } from '@/utils/enums'
import { useCluePicker } from '@/composables/useCluePicker'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Close, Delete, Document, Download, Edit, MoreFilled, Plus, Printer, RefreshLeft, RefreshRight, Search, Upload } from '@element-plus/icons-vue'

type Row = Record<string, any>

const router = useRouter()
const route = useRoute()
const isClue = computed(() => route.meta.kind === 'clue')
/** 信访转线索页：展示全部信访件，并在列里标出「已转 / 未转」 */
const convertView = ref(false)
/** 系统设置里是否允许取消信访件与线索的关联 */
const allowUnlink = ref(true)

/** 导航「未完结 / 已完结 / 信访转线索」是同一页的不同入口，标题跟着走 */
/** 从「案件管理 / 未完结、已完结」进来时，页面锁定在该状态，不再给切换条件 */
const statusLocked = computed(() => route.query.completed === '否' || route.query.completed === '是')

const pageCommands = computed<Array<{ cmd: string; label: string; icon: any }>>(() => {
  const items: Array<{ cmd: string; label: string; icon: any }> = []
  if (!isClue.value && !filter.deleted) {
    items.push({ cmd: 'import', label: '导入 Excel', icon: Upload })
    items.push({ cmd: 'template', label: '下载导入模板', icon: Document })
  }
  if (!filter.deleted) items.push({ cmd: 'print', label: '打印台账', icon: Printer })
  items.push({ cmd: 'recycle', label: filter.deleted ? '返回列表' : '回收站', icon: RefreshLeft })
  return items
})

const pageTitle = computed(() => {
  if (route.query.deleted === '1') return '回收站'
  if (route.query.completed === '否') return '未完结'
  if (route.query.completed === '是') return '已完结'
  if (route.query.parent === 'any') return '信访转线索'
  return isClue.value ? '线索' : '信访'
})
const loading = ref(false)
const hasFilter = computed(() =>
  Boolean(filter.keyword || filter.disposeForm || filter.late || filter.parent || filter.deleted || filter.tab !== 'all')
)
const rows = ref<Row[]>([])
/** 关联编号列只在真的有值时才出现（历史数据里 NewCode/CategoryCode 常为空） */
const showRelatedCode = computed(() =>
  rows.value.some((r) => Boolean(r.NewCode || r.CategoryCode)),
)
const childCounts = ref<Record<string, number>>({})
/** 关联线索下拉：默认最近 10 条，输入关键词再检索 */
const {
  items: clueChoices,
  loading: clueLoading,
  footText: clueFootText,
  reset: resetClueChoices,
  search: searchClue,
  ensure: ensureClueChoice,
} = useCluePicker(10)
const assignVisible = ref(false)
const assignCodes = ref<string[]>([])
const assignClue = ref('')
const assignExisting = ref('')
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)

/** 列表只显示日期，完整时间进 tooltip，避免窄列折成三行 */
function dateOnly(value: unknown): string {
  const text = String(value ?? '')
  return text ? text.slice(0, 10) : '—'
}


/** 列表里的被反映人：主被反映人 + 「等 N 人」 */
function targetPrimary(row: Record<string, any>): string {
  const name = isUnitTarget(row.TargetType) ? row.OrganizationName : row.TargetName
  const count = Number(row.TargetCount ?? 0)
  const base = name || '—'
  return count > 1 ? `${base} 等${count}人` : base
}

function targetSub(row: Record<string, any>): string {
  const count = Number(row.TargetCount ?? 0)
  const bits = [targetTypeLabel(row.TargetType)]
  if (count > 1) bits.push(`共 ${count} 人`)
  if (isUnitTarget(row.TargetType) && row.LegalPerson) bits.push(`法人 ${row.LegalPerson}`)
  return bits.join(' · ')
}

/** hover 预览用完整对象描述（名称 + 类型/人数/职务） */
function targetFull(row: Record<string, any>): string {
  const sub = targetSub(row)
  return sub ? `${targetPrimary(row)}（${sub}）` : targetPrimary(row)
}

/** 承办列第二行：优先协办人，其次承办部室 */
function handlerSub(row: Record<string, any>): string {
  if (row.AssistantHandler) return `协办 ${row.AssistantHandler}`
  return String(row.UndertakeDept ?? '')
}

/** 问题类型标签文本（字典有翻译就用翻译，没有就显示原值） */
function problemTypeText(row: Record<string, any>): string {
  const raw = String(row.ProblemType ?? '').trim()
  if (!raw) return ''
  return dictLabel('问题类型', raw) || raw
}

/** 序号跨页连续：第 2 页第 1 行是 21（按当前排序后的行序） */
function indexMethod(index: number): number {
  return (page.value - 1) * pageSize.value + index + 1
}
const tabs = ref<Record<string, number>>({})
const selection = ref<Row[]>([])
const disposeOptions = ref<Array<{ label: string; value: string }>>([])
const disposeLabelMap = ref<Record<string, string>>({})
/** 转线索视图的列宽（固定像素，单独记忆） */
const colWidths = ref<Record<string, number>>({})
const colStorageKey = computed(
  () => `ui.colWidths.${route.path}${convertView.value ? ':convert' : ''}`,
)

function cw(key: string, fallback = 100): number {
  const base = colWidths.value[key]
  return Number.isFinite(base) ? Math.max(40, Math.round(base)) : fallback
}

function loadColWidths(): void {
  try {
    const raw = localStorage.getItem(colStorageKey.value)
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {}
    colWidths.value = Object.fromEntries(Object.entries(parsed).filter(([, w]) => Number(w) >= 40))
  } catch {
    colWidths.value = {}
  }
}

function saveColWidths(): void {
  try {
    localStorage.setItem(colStorageKey.value, JSON.stringify(colWidths.value))
  } catch {
    /* 存不下就算了，只影响记忆 */
  }
}

/** 主表列宽：按容器宽度比例分配；比例可拖拽调整并记忆，窗口缩放时所有列一起伸缩 */
interface RatioCfg { ratio: number; min: number; max: number }
const RATIO_COLS: Record<string, RatioCfg> = {
  编号: { ratio: 12, min: 120, max: 170 },
  对象: { ratio: 14, min: 132, max: 280 },
  摘要: { ratio: 19, min: 140, max: Number.POSITIVE_INFINITY },
  来源: { ratio: 9, min: 96, max: 180 },
  承办: { ratio: 9, min: 88, max: 180 },
  状态: { ratio: 10, min: 104, max: 170 },
  接收: { ratio: 10, min: 136, max: 180 },
  操作: { ratio: 17, min: 154, max: 210 },
}
const RATIO_KEYS = Object.keys(RATIO_COLS)
const TABLE_FIXED = 34 // 勾选列固定宽
const extraFixed = computed(() => (isClue.value && !convertView.value ? 56 : 0))

const defaultRatios = (): Record<string, number> =>
  Object.fromEntries(RATIO_KEYS.map((key) => [key, RATIO_COLS[key].ratio]))

const colRatios = ref<Record<string, number>>(defaultRatios())
const ratioStorageKey = computed(
  () => `ui.colRatios.v3.${route.path}${convertView.value ? ':convert' : ''}`,
)
const tableAvail = ref(1000)

const colPx = computed<Record<string, number>>(() => {
  const avail = Math.max(360, tableAvail.value - TABLE_FIXED - extraFixed.value)
  const totalRatio = RATIO_KEYS.reduce((n, key) => n + (colRatios.value[key] ?? RATIO_COLS[key].ratio), 0) || 100
  const out: Record<string, number> = {}
  let used = 0
  for (const key of RATIO_KEYS) {
    const cfg = RATIO_COLS[key]
    const ratio = colRatios.value[key] ?? cfg.ratio
    const width = Math.min(cfg.max, Math.max(cfg.min, (avail * ratio) / totalRatio))
    out[key] = width
    used += width
  }
  // 宽屏时把富余给摘要；窄屏时先让摘要吸收超出的列宽（保底 150），仍不够再横向滚动
  if (used < avail) {
    out['摘要'] += avail - used
  } else if (used > avail) {
    out['摘要'] = Math.max(150, out['摘要'] - (used - avail))
  }
  return out
})

function w(key: string): number {
  return Math.round(colPx.value[key] ?? 100)
}

function loadRatios(): void {
  try {
    const raw = localStorage.getItem(ratioStorageKey.value)
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {}
    const next = defaultRatios()
    for (const key of RATIO_KEYS) {
      const value = Number(parsed[key])
      if (Number.isFinite(value) && value > 0) next[key] = Math.min(60, Math.max(1, value))
    }
    colRatios.value = next
  } catch {
    colRatios.value = defaultRatios()
  }
}

function saveRatios(): void {
  try {
    localStorage.setItem(ratioStorageKey.value, JSON.stringify(colRatios.value))
  } catch {
    /* 存不下就算了，只影响记忆 */
  }
}

function tableEl(): HTMLElement | null {
  return (
    ((tableRef.value as unknown as { $el?: HTMLElement } | null)?.$el as HTMLElement | undefined) ??
    (document.querySelector('.page .el-table') as HTMLElement | null)
  )
}

function relayout(): void {
  void nextTick(() => tableRef.value?.doLayout?.())
}

function onWindowResize(): void {
  measureTable()
  relayout()
  window.setTimeout(relayout, 160)
}

const DRAG_KEY: Record<string, string> = {
  线索编号: '编号',
  信访编号: '编号',
  被反映对象: '对象',
  问题摘要: '摘要',
  来源: '来源',
  主办: '承办',
  承办: '承办',
  状态: '状态',
  接收时间: '接收',
  操作: '操作',
}

/** 拖完列边框后，按当前实际宽度重算比例：左右相邻列一起变，操作列也能被拖窄 */
function captureRatios(): void {
  const el = tableEl()
  if (!el) return
  const ths = [...el.querySelectorAll('.el-table__header-wrapper th')] as HTMLElement[]
  const avail = Math.max(360, tableAvail.value - TABLE_FIXED - extraFixed.value)
  const next: Record<string, number> = { ...colRatios.value }
  let tracked = 0
  for (const th of ths) {
    const label = (th.innerText || '').trim().split('\n')[0]
    const key = DRAG_KEY[label]
    if (!key) continue
    const width = th.getBoundingClientRect().width
    if (width < 30) continue
    next[key] = (width / avail) * 100
    tracked += width
  }
  // 只按实际读到的列宽归一化，不再把“剩余宽度”硬塞给摘要列，避免拖一次就畸形
  if (!tracked || tracked < avail * 0.5) return
  const sum = RATIO_KEYS.reduce((n, key) => n + (next[key] ?? 0), 0) || 100
  for (const key of RATIO_KEYS) {
    const ratio = ((next[key] ?? 0) / sum) * 100
    next[key] = Math.min(40, Math.max(2, ratio))
  }
  const norm = RATIO_KEYS.reduce((n, key) => n + next[key], 0) || 100
  for (const key of RATIO_KEYS) next[key] = (next[key] / norm) * 100
  colRatios.value = next
  saveRatios()
}

function onHeaderDragEnd(newWidth: number, _oldWidth: number, column: { label?: string; property?: string }): void {
  const key = DRAG_KEY[column.label || '']
  if (!key) return
  if (convertView.value) {
    colWidths.value = { ...colWidths.value, [key]: Math.max(60, Math.round(newWidth)) }
    saveColWidths()
  } else {
    const avail = Math.max(420, tableAvail.value - 34)
    const cur = colPx.value
    const others = RATIO_KEYS.filter(k => k !== key)
    const restOld = others.reduce((n, k) => n + cur[k], 0)
    const minRest = others.reduce((n, k) => n + RATIO_COLS[k].min, 0)
    const target = Math.min(
      Math.max(newWidth, RATIO_COLS[key].min),
      Math.max(RATIO_COLS[key].min, avail - minRest)
    )
    const restNew = Math.max(0, avail - target)
    const next = { ...cur }
    next[key] = target
    for (const k of others) next[k] = restOld > 0 ? (cur[k] * restNew) / restOld : restNew / others.length
    const sum = RATIO_KEYS.reduce((n, k) => n + next[k], 0) || 1
    const ratios: Record<string, number> = {}
    for (const k of RATIO_KEYS) ratios[k] = (next[k] / sum) * 100
    colRatios.value = ratios
    saveRatios()
  }
  // 拖拽后 Element Plus 会保留自己的列宽缓存；重建表格让比例宽重新落到总宽=容器
  nextTick(() => {
    tableKey.value += 1
    nextTick(() => {
      measureTable()
      relayout()
    })
  })
}

const tableKey = ref(0)
const tableWrap = ref<HTMLElement | null>(null)
const tableRef = ref<{ clearSelection: () => void; doLayout?: () => void } | null>(null)
const tableHeight = ref(420)
const tableOverflow = ref(false)
let wrapObserver: ResizeObserver | null = null

function measureTable(): void {
  const el = tableWrap.value
  if (!el) return
  tableHeight.value = Math.max(240, Math.round(el.clientHeight))
  tableAvail.value = el.clientWidth
  requestAnimationFrame(() => {
    const wrap = el.querySelector('.el-scrollbar__wrap') as HTMLElement | null
    tableOverflow.value = !!wrap && wrap.scrollWidth - wrap.clientWidth > 12
  })
}

onMounted(() => {
  window.addEventListener('resize', onWindowResize)
  document.addEventListener('click', closeHeaderMenu)
  measureTable()
  if (tableWrap.value) {
    wrapObserver = new ResizeObserver(() => {
      measureTable()
      relayout()
    })
    wrapObserver.observe(tableWrap.value)
  }
})

onUnmounted(() => {
  window.removeEventListener('resize', onWindowResize)
  document.removeEventListener('click', closeHeaderMenu)
  wrapObserver?.disconnect()
  wrapObserver = null
})

const exporting = ref(false)
const lastExport = ref<{ file: string; time: string } | null>(readLastExport())

function readLastExport(): { file: string; time: string } | null {
  try {
    const raw = localStorage.getItem('ui.exportLastExport')
    if (!raw) return null
    const parsed = JSON.parse(raw) as { file?: string; time?: string }
    return parsed.file ? { file: parsed.file, time: parsed.time ?? '' } : null
  } catch {
    return null
  }
}

function revealDownloads(): void {
  void window.api.app.reveal('downloads')
}
const handleVisible = ref(false)
const handleSaving = ref(false)
const handleRow = ref<Row | null>(null)
const handleForm = ref<Record<string, string>>({})
const handleForms = ref<string[]>([])
const handleOptions = ref<Record<string, Array<{ label: string; value: string }>>>({})
const overdueAuto = computed<string>(() => {
  const row = handleRow.value
  const f = handleForm.value
  if (!row) return '否'
  if (f.IsCompleted === '是') return '否'
  const raw = String(f.Deadline ?? '').trim()
  const base = raw || String(row.ReceiveTime ?? '').trim()
  if (!base) return '否'
  const start = new Date(base.replace(' ', 'T')).getTime()
  if (Number.isNaN(start)) return '否'
  const days = isClueCategory(row.Category) ? clueSlaDays.value : letterSlaDays.value
  const due = raw ? start : start + days * 86400000
  return due < Date.now() ? '是' : '否'
})

const handleLate = computed<string>(() => {
  const row = handleRow.value
  const f = handleForm.value
  if (!row || f.IsCompleted !== '是') return '否'
  const raw = String(f.Deadline || row.Deadline || '').trim()
  const base = raw || String(row.ReceiveTime ?? '').trim()
  if (!base) return '否'
  const start = new Date(base.replace(' ', 'T')).getTime()
  if (Number.isNaN(start)) return '否'
  const days = isClueCategory(row.Category) ? clueSlaDays.value : letterSlaDays.value
  const due = raw ? start : start + days * 86400000
  const done = new Date(String(f.CompleteTime || '').replace(' ', 'T')).getTime()
  if (Number.isNaN(done)) return '否'
  return done > due ? '是' : '否'
})
const detailVisible = ref(false)
const colMenuFirst = ref<HTMLButtonElement | null>(null)
const linkedVisible = ref(false)
const linked = ref<Record<string, any> | null>(null)
const linkedKind = ref<'clue' | 'letter'>('clue')
const related = ref<Array<Record<string, any>>>([])
const linkedTitle = computed(() => (linkedKind.value === 'clue' ? '线索详情' : '信访详情'))
const detail = ref<Row | null>(null)

const filter = reactive({
  deleted: false,
  tab: 'all',
  parent: '',
  convertedOnly: false,
  clue: '',
  code: '',
  disposeForm: '',
  disposeMethod: '',
  state: '',
  receivedFrom: '',
  receivedTo: '',
  late: '',
  reportForm: '',
  isCompleted: '',
  keyword: '',
})

const drilldownText = computed(() => {
  const parts: string[] = []
  const method = typeof route.query.method === 'string' ? route.query.method : ''
  const state = typeof route.query.state === 'string' ? route.query.state : ''
  const form = typeof route.query.disposeForm === 'string' ? route.query.disposeForm : ''
  const period = typeof route.query.period === 'string' ? route.query.period : ''
  if (period) {
    if (/^\d{4}$/.test(period)) parts.push(`${period} 年`)
    else if (/^\d{4}-\d{2}$/.test(period)) {
      const [y, m] = period.split('-')
      parts.push(`${y} 年 ${Number(m)} 月`)
    }
  }
  if (method) parts.push(`处置方式：${method === '__blank__' ? '未填' : method}`)
  if (form) parts.push(`处置形态：${form}`)
  if (state) {
    const label = { doing: '正在办理', hold: '暂存待查', idle: '未处置', done: '已办结' }[state] ?? state
    parts.push(`状态：${label}`)
  }
  return parts.join(' · ')
})

function clearDrilldown(): void {
  const q = { ...route.query }
  delete q.method
  delete q.state
  delete q.period
  if (q.disposeForm) delete q.disposeForm
  filter.disposeMethod = ''
  filter.state = ''
  filter.receivedFrom = ''
  filter.receivedTo = ''
  if (typeof route.query.disposeForm === 'string') filter.disposeForm = ''
  void router.replace({ path: route.path, query: q })
  load()
}

const categoryOptions = ref<Array<{ label: string; value: string }>>([])
const categoryMap = ref<Record<string, string>>({
  '0': '问题线索',
  '1': '信访件',
  问题线索: '问题线索',
  信访件: '信访件',
})
const targetTypeMap = ref<Record<string, string>>({ ORG: '单位', IND: '个人', 单位: '单位', 个人: '个人' })
const reportFormMap: Record<string, string> = {
  JB1001: '实名',
  JB1002: '匿名',
  实名: '实名',
  匿名: '匿名',
}
const clueLabelMap = ref<Record<string, string>>({})
const dictMaps = ref<Record<string, Record<string, string>>>({})
const dictLabel = (className: string, value: unknown) => {
  if (value == null || value === '') return ''
  const map = dictMaps.value[className]
  return map?.[String(value)] ?? String(value)
}

const categoryLabel = (v: string) => categoryMap.value[v] ?? v ?? '—'
const targetTypeLabel = (v: string) => targetTypeMap.value[v] ?? v ?? '—'
const reportFormLabel = (v: string) => reportFormMap[v] ?? v ?? '—'
const labelOf = (map: Record<string, string>, v: string) => map[v] ?? v ?? '—'
/** 多选列（逗号拼接）：逐段翻译后用顿号连接 */
const labelsOf = (map: Record<string, string>, v?: string | null): string =>
  String(v ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => map[part] ?? part)
    .join('、')


/** 详情里的被反映人：多人时每人一组 */
function targetGroups(row: Record<string, any>) {
  const group = (title: string, fields: Array<[string, any]>) => ({
    title,
    fields: fields.map(([label, value]) => ({ label, value: value == null ? '' : String(value) })),
  })
  const list: Array<Record<string, any>> =
    Array.isArray(row.Targets) && row.Targets.length ? row.Targets : [row]
  const many = list.length > 1
  return list.map((t, index) =>
    group(many ? `被反映人 ${index + 1}` : '被反映人', [
      ['类型', targetTypeLabel(t.TargetType)],
      ['姓名', t.TargetName],
      ['身份证号', t.IdCard],
      ['性别', dictLabel('性别', t.Gender)],
      ['出生年月', t.BirthDate],
      ['单位职务', t.TargetPost],
      ['职级', dictLabel('职位层级', t.TargetRank)],
      ['政治面貌', dictLabel('政治面貌', t.PoliticalStatus)],
      ['单位名称', t.OrganizationName],
      ['法人姓名', t.LegalPerson],
      ['工作经历', t.WorkExperience],
    ]),
  )
}

function buildGroups(row: Record<string, any>) {
  const group = (title: string, fields: Array<[string, any]>) => ({
    title,
    fields: fields.map(([label, value]) => ({ label, value: value == null ? '' : String(value) })),
  })
  return [
    group('编号信息', [
      ['原始编号', row.OriginalCode],
      ['信访编号', row.CategoryCode],
      ...(isClueCategory(row.Category) ? ([['线索编号', row.NewCode]] as Array<[string, any]>) : []),
    ]),
    group('基本信息', [
      ['类别', categoryLabel(row.Category)],
      ...(isClueCategory(row.Category) ? [] : ([['所属线索', row.ParentCode]] as Array<[string, any]>)),
      ['线索来源', dictLabel('线索来源', row.ClueSource)],
      ['接收时间', shortTime(row.ReceiveTime)],
    ]),
    ...targetGroups(row),
    group('信访内容', [
      ['举报形式', reportFormLabel(row.ReportForm)],
      ['举报人姓名', row.ReportName],
      ['联系电话', row.ReportPhone],
      ['反映问题摘要', row.ProblemSummary],
    ]),
    group('分办信息', [
      ['分办时间', row.AssignTime],
      ['分办部室', row.AssignDept],
      ['承办形式', dictLabel('承办形式', row.UndertakeForm)],
      ['承办部室', row.UndertakeDept],
    ]),
    group('处置信息', [
      ['处置时间', row.DisposeTime],
      ['问题类型', row.ProblemType],
      ['处置方式', dictLabel('处置方式', row.DisposeMethod)],
      ['目前处置状态', dictLabel('处置方式', row.DisposeStatus)],
      ['应办结时间', row.Deadline],
      ['处置进度情况', row.DisposeProgress],
      ['办理情况', row.HandleStatus],
    ]),
    group('处置（核实）结果', [
      ['处置形态', labelsOf(disposeLabelMap.value, row.DisposeForm)],
      ['处置结果', dictLabel('处置（核实）结果', row.DisposeResult)],
      ['是否办结', isCompleted(row.IsCompleted) ? '是' : '否'],
      ['办结时间', row.CompleteTime],
    ]),
    group('超期信息', [
      ['是否超期', isOverdue(row.IsOverdue) ? '是' : '否'],
      ['超期办结', row.IsLateCompleted === '是' ? '是' : '否'],
      ['超期原因', row.OverdueReason],
    ]),
    group('办案人员', [
      ['主办人', row.MainHandler],
      ['协办人', row.AssistantHandler],
      ['审核人', row.AuditHandler],
    ]),
    group('签批信息', [
      ['领导签批', dictLabel('领导签批', row.LeaderApproval)],
      ['签批情况', dictLabel('签批情况', row.ApprovalStatus)],
    ]),
    group('其他信息', [
      ['实名举报反馈情况', row.RealNameReport],
      ['备注', row.Remark],
    ]),
  ]
}

const detailGroups = computed(() => buildGroups(detail.value ?? {}))
const linkedGroups = computed(() => buildGroups(linked.value ?? {}))

async function load(): Promise<void> {
  loading.value = true
  try {
    await fetchRows()
  } finally {
    loading.value = false
  }
}

async function fetchRows(): Promise<void> {
  const res = await window.api.complaints.list({
    ...filter,
    category: isClue.value ? '0' : '1',
    page: page.value,
    pageSize: pageSize.value,
  })
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '加载失败')
    return
  }
  rows.value = res.data.rows
  total.value = res.data.total
  tabs.value = res.data.tabs
  childCounts.value = res.data.childCounts ?? {}
  // 数据/分页变化会改变行数与滚动条状态，列宽需要重新分配一次
  await nextTick()
  const wrapEl = tableWrap.value?.querySelector('.el-table__body-wrapper .el-scrollbar__wrap') as HTMLElement | null
  if (wrapEl) wrapEl.scrollTop = 0
  relayout()
  window.setTimeout(relayout, 280)
}

function reload(): void {
  page.value = 1
  load()
}

/** 回车立即查询：跳过 350ms 防抖 */
function searchNow(): void {
  window.clearTimeout(keywordTimer)
  reload()
}

/** 关键词即输即查（350ms 防抖），不用再按「搜索」 */
let keywordTimer: number | undefined
/** 程序化清空关键词时置 true，跳过本次防抖查询（调用方自己会 load） */
let skipKeywordReload = false
watch(
  () => filter.keyword,
  () => {
    window.clearTimeout(keywordTimer)
    if (skipKeywordReload) {
      skipKeywordReload = false
      return
    }
    keywordTimer = window.setTimeout(() => reload(), 350)
  }
)

/** 清空检索条件（只清筛选栏，路由 query 决定的条件由 applyRouteFilter 处理） */
function clearFilters(): void {
  window.clearTimeout(keywordTimer)
  filter.tab = 'all'
  filter.disposeForm = ''
  filter.late = ''
  filter.reportForm = ''
  filter.isCompleted = ''
  if (filter.keyword) {
    skipKeywordReload = true
    filter.keyword = ''
  }
  page.value = 1
}

function reset(): void {
  clearFilters()
  filter.parent = convertView.value ? 'any' : ''
  filter.convertedOnly = convertView.value
  load()
}

function onSelectionChange(list: Row[]): void {
  selection.value = list
}

/** 清空勾选（表格内部 reserve-selection 的缓存也要清） */
function clearSelection(): void {
  tableRef.value?.clearSelection()
  selection.value = []
}

function openNew(): void {
  const base = isClue.value ? '/clues/new' : '/complaints/new'
  router.push(filter.clue && !isClue.value ? `${base}?clue=${encodeURIComponent(filter.clue)}` : base)
}

function openEdit(row: Row): void {
  if (!row) return
  const base = isClue.value ? '/clues' : '/complaints'
  router.push(`${base}/${encodeURIComponent(row.OriginalCode)}/edit`)
}

function focusLetters(clueCode: string): void {
  router.push({ path: '/complaints', query: { clue: clueCode } })
}

function focusClue(clueCode: string): void {
  router.push({ path: '/clues', query: { code: clueCode } })
}

function clearCodeScope(): void {
  filter.code = ''
  const query = { ...route.query }
  delete query.code
  router.replace({ path: route.path, query })
}

function clearClueScope(): void {
  filter.clue = ''
  router.replace('/complaints')
  reload()
}

function onPageCommand(command: string): void {
  if (command === 'import') return void importExcel()
  if (command === 'template') return void downloadTemplate()
  if (command === 'print') return void printList()
  if (command === 'recycle') return void toggleRecycle()
}

/** 下载 Excel 导入模板（表头 + 个人/单位示例 + 填写说明） */
async function downloadTemplate(): Promise<void> {
  const res = await window.api.complaints.importTemplate()
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '生成导入模板失败')
    return
  }
  const name = String(res.data ?? '').split('/').pop()
  ElMessage.success(`模板已生成：${name}（下载文件夹）`)
}

/** 取消信访件与线索的关联（是否允许由系统设置控制） */
async function unlinkRow(row: Row): Promise<void> {
  const code = String(row.OriginalCode)
  try {
    await ElMessageBox.confirm(
      `取消信访件 ${code} 与线索 ${row.ParentCode} 的关联？信访件本身会保留。`,
      '取消关联',
      { confirmButtonText: '取消关联', cancelButtonText: '再想想', type: 'warning' },
    )
  } catch {
    return
  }
  const res = await window.api.complaints.assign({ codes: [code], clueCode: null })
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '取消关联失败')
    return
  }
  ElMessage.success('已取消关联')
  await load()
}

/** 取消转线索：只解除信访件与线索的关联，信访件与已生成的线索都保留 */
async function cancelConvert(row: Row): Promise<void> {
  const code = String(row.OriginalCode)
  const clue = String(row.ParentCode ?? '')
  try {
    await ElMessageBox.confirm(
      `取消信访件 ${code} 的转线索关联？信访件会回到信访列表，已生成的线索 ${clue || '—'} 仍保留，可在线索列表继续处理或删除。`,
      '取消转线索',
      { confirmButtonText: '取消转线索', cancelButtonText: '再想想', type: 'warning' },
    )
  } catch {
    return
  }
  const res = await window.api.complaints.cancelConvert(code)
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '取消转线索失败')
    return
  }
  ElMessage.success('已取消转线索，信访件已回到信访列表')
  await load()
}

async function openAssign(row: Row): Promise<void> {
  assignCodes.value = row ? [String(row.OriginalCode)] : selection.value.map((item) => String(item.OriginalCode))
  if (!assignCodes.value.length) return
  assignExisting.value = (row?.ParentCode as string) ?? ''
  assignClue.value = assignExisting.value
  // 每次打开都回到「最近 10 条」，再补上已关联的那条（可能更早，不在默认列表里）
  await resetClueChoices()
  if (assignExisting.value) await ensureClueChoice(assignExisting.value)
  assignVisible.value = true
}

async function confirmAssign(): Promise<void> {
  // 传 IPC 前必须转成普通数组：Vue 的响应式代理无法结构化克隆，会抛 "An object could not be cloned"
  const res = await window.api.complaints.assign({ codes: [...assignCodes.value], clueCode: assignClue.value || null })
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '关联失败')
    return
  }
  ElMessage.success(`已关联 ${res.data} 件信访件`)
  assignVisible.value = false
  load()
}

async function detachAssign(): Promise<void> {
  const res = await window.api.complaints.assign({ codes: [...assignCodes.value], clueCode: null })
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '移出失败')
    return
  }
  ElMessage.success(`已移出 ${res.data} 件信访件`)
  assignVisible.value = false
  load()
}

function nowText(): string {
  const d = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** 独立「办理」：只改办理/处置/办结这一组字段，不必进整张表单 */
async function openHandle(row: Row): Promise<void> {
  const res = await window.api.complaints.get(row.OriginalCode)
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '加载失败')
    return
  }
  const d = res.data as Row
  handleRow.value = d
  handleForm.value = {
    DisposeTime: d.DisposeTime ?? '',
    ProblemType: d.ProblemType ?? '',
    DisposeMethod: d.DisposeMethod ?? '',
    DisposeStatus: d.DisposeStatus ?? '',
    Deadline: d.Deadline ?? '',
    DisposeProgress: d.DisposeProgress ?? '',
    HandleStatus: d.HandleStatus ?? '',
    DisposeResult: d.DisposeResult ?? '',
    IsCompleted: d.IsCompleted || '否',
    CompleteTime: d.CompleteTime ?? '',
    IsOverdue: d.IsOverdue || '否',
    OverdueReason: d.OverdueReason ?? '',
    MainHandler: d.MainHandler ?? '',
    AssistantHandler: d.AssistantHandler ?? '',
    AuditHandler: d.AuditHandler ?? '',
    LeaderApproval: d.LeaderApproval ?? '',
    ApprovalStatus: d.ApprovalStatus ?? '',
    RealNameReport: d.RealNameReport ?? '',
  }
  handleForms.value = String(d.DisposeForm ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  handleVisible.value = true
}

function handleFromDetail(): void {
  const row = detail.value
  if (!row) return
  detailVisible.value = false
  void openHandle(row)
}

/** 选「是」自动带出办结时间，改回「否」清空 */
function syncHandleComplete(): void {
  const f = handleForm.value
  if (f.IsCompleted === '是') {
    if (!f.CompleteTime) f.CompleteTime = nowText()
  } else {
    f.CompleteTime = ''
  }
}

async function saveHandle(): Promise<void> {
  const row = handleRow.value
  if (!row || handleSaving.value) return
  const f = handleForm.value
  if (f.IsCompleted === '是' && !f.CompleteTime) {
    ElMessage.error('已办结的记录请填写办结时间')
    return
  }
  if (overdueAuto.value === '是' && !String(f.OverdueReason ?? '').trim()) {
    ElMessage.error('已超期的记录请填写超期原因')
    return
  }
  handleSaving.value = true
  try {
    const payload: Record<string, unknown> = {
      OriginalCode: row.OriginalCode,
      Category: row.Category,
      TargetName: row.TargetName ?? null,
      CreateTime: row.CreateTime ?? undefined,
      DisposeTime: f.DisposeTime || null,
      ProblemType: f.ProblemType || null,
      DisposeMethod: f.DisposeMethod || null,
      DisposeStatus: f.DisposeStatus || null,
      Deadline: f.Deadline || null,
      DisposeForm: handleForms.value.join(',') || null,
      DisposeProgress: f.DisposeProgress || null,
      HandleStatus: f.HandleStatus || null,
      DisposeResult: f.DisposeResult || null,
      IsCompleted: f.IsCompleted,
      CompleteTime: f.IsCompleted === '是' ? f.CompleteTime : null,
      OverdueReason: f.IsOverdue === '是' ? f.OverdueReason || null : null,
      MainHandler: f.MainHandler || null,
      AssistantHandler: f.AssistantHandler || null,
      AuditHandler: f.AuditHandler || null,
      LeaderApproval: f.LeaderApproval || null,
      ApprovalStatus: f.ApprovalStatus || null,
      RealNameReport: f.RealNameReport || null,
    }
    const res = await window.api.complaints.handle(payload)
    if (!res?.ok) {
      ElMessage.error(res?.error ?? '保存失败')
      return
    }
    ElMessage.success(f.IsCompleted === '是' ? '已保存，并标记为已办结' : '办理情况已保存')
    handleVisible.value = false
    await load()
  } finally {
    handleSaving.value = false
  }
}

/** 从详情直接进入编辑，少一次「关抽屉 → 找行 → 点编辑」 */
function editFromDetail(): void {
  const row = detail.value
  if (!row) return
  detailVisible.value = false
  openEdit(row)
}

/** 单击行看详情；操作列/勾选/行内按钮不触发 */
function onRowClick(row: Row, column: unknown, event?: MouseEvent): void {
  // 只有编号列可以点开详情，其余列点击不触发
  const prop = (column as { property?: string } | null)?.property
  if (prop !== 'OriginalCode') return
  const el = event?.target as HTMLElement | null
  if (el?.closest('.cell-actions, .el-checkbox, .el-button, .el-dropdown, .code-link')) return
  void openDetail(row)
}

async function openDetail(row: Row): Promise<void> {
  const res = await window.api.complaints.get(row.OriginalCode)
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '加载详情失败')
    return
  }
  detail.value = res.data
  related.value = []
  detailVisible.value = true
  if (isClue.value) await loadRelated(res.data.OriginalCode)
}

/** 状态只显示一个，按优先级取最高：超期 > 临期（30 天内到期）> 已办结 > 办理中 */
/** 期限与预警天数来自系统设置，改完设置刷新即可生效 */
const letterSlaDays = ref(60)
const clueSlaDays = ref(60)
const soonDays = ref(30)

function deadlineOf(row: Record<string, any>): number | null {
  if (row.Deadline) {
    const t = new Date(String(row.Deadline)).getTime()
    return Number.isNaN(t) ? null : t
  }
  const received = row.ReceiveTime ? new Date(String(row.ReceiveTime)).getTime() : NaN
  if (Number.isNaN(received)) return null
  const days = isClueCategory(row.Category) ? clueSlaDays.value : letterSlaDays.value
  return received + days * 86400000
}

/** 时限列的文案：超期 N 天 / 剩 N 天 / — */
function slaText(row: Record<string, any>): string {
  if (isCompleted(row.IsCompleted)) return '—'
  const deadline = deadlineOf(row)
  if (deadline === null) return '—'
  const left = Math.ceil((deadline - Date.now()) / 86400000)
  return left < 0 ? `已超 ${-left} 天` : `剩 ${left} 天`
}

function slaClass(row: Record<string, any>): string {
  if (isCompleted(row.IsCompleted)) return 'sla-done'
  const deadline = deadlineOf(row)
  if (deadline === null) return 'sla-done'
  const left = (deadline - Date.now()) / 86400000
  if (left < 0) return 'sla-over'
  if (left <= soonDays.value) return 'sla-soon'
  return 'sla-done'
}

function statusOf(row: Record<string, any>): { label: string; tone: 'overdue' | 'soon' | 'done' | 'doing' } {
  const done = isCompleted(row.IsCompleted)
  if (isOverdue(row.IsOverdue)) return { label: '超期', tone: 'overdue' }
  if (!done) {
    const deadline = deadlineOf(row)
    if (deadline !== null) {
      const left = (deadline - Date.now()) / 86400000
      if (left < 0) return { label: '超期', tone: 'overdue' }
      if (left <= soonDays.value) return { label: '临期', tone: 'soon' }
    }
  }
  return done ? { label: '已办结', tone: 'done' } : { label: '办理中', tone: 'doing' }
}

/**
 * 问题摘要的悬浮预览：压平换行、截到 120 字，避免一整段长文本把 tooltip 撑成半屏。
 * 完整内容在「查看」抽屉里看。
 */
const TIP_CHARS = 120
function tipOf(text?: string | null): string {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!flat) return '（未填写）'
  return flat.length > TIP_CHARS ? `${flat.slice(0, TIP_CHARS)}…` : flat
}

/** 底色按状态整行铺开（row-class-name 下发到 <tr>） */
/** 「超期办结」的说明：应办结 / 实际办结 */
/** 毫秒时间戳 → YYYY-MM-DD（本地时区，不掺 UTC 偏移） */
function dayOf(ms: number): string {
  const d = new Date(ms)
  const p2 = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
}

function lateTip(row: Record<string, any>): string {
  const due = deadlineOf(row)
  const dueText = due === null ? '—' : dayOf(due)
  const done = String(row.CompleteTime ?? '').slice(0, 16)
  return `超期办结：应办结 ${dueText}，实际办结 ${done}`
}

function rowClass({ row }: { row: Record<string, any> }): string {
  return `row-tone-${statusOf(row).tone}`
}

async function loadRelated(code: string): Promise<void> {
  const letters = await window.api.complaints.letters(code)
  related.value = letters?.ok ? letters.data : []
}

async function openLinked(code: string, kind: 'clue' | 'letter'): Promise<void> {
  const res = await window.api.complaints.get(code)
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '加载失败')
    return
  }
  linkedKind.value = kind
  linked.value = res.data
  related.value = []
  linkedVisible.value = true
  if (kind === 'clue') await loadRelated(code)
}

async function importExcel(): Promise<void> {
  // 文件选择框关掉前不显示遮罩，否则会挡住系统对话框
  const res = await window.api.complaints.importExcel()
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '导入失败')
    return
  }
  const data = res.data as { imported: number; skipped: number; failed: number; canceled: boolean; errors?: string[] }
  if (data.canceled) return
  const errors = data.errors ?? []
  // 错误明细最多列 3 条，避免 toast 撑成一屏
  if (errors.length) {
    const head = errors.slice(0, 3).join('；')
    ElMessage.warning(errors.length > 3 ? `${head}；等 ${errors.length} 条问题` : head)
  }
  ElMessage.success(`导入完成：新增 ${data.imported} 条，跳过重复 ${data.skipped} 条，失败 ${data.failed} 条`)
  await load()
}

async function printList(): Promise<void> {
  const codes = selection.value.map((row) => String(row.OriginalCode))
  // 打印范围必须跟当前列表一致：带上类别，否则信访台账会把线索一起打出来
  const base = { ...filter, category: isClue.value ? '0' : '1' }
  const res = await window.api.complaints.printList(codes.length ? { ...base, codes } : base)
  if (!res?.ok) ElMessage.error(res?.error ?? '无法打开打印预览')
}

async function convertToClue(mode: 'basic' | 'full', targetCode?: string) {
  const code = targetCode ?? detail.value?.OriginalCode
  if (!code) return
  const label = mode === 'full' ? '连同办理结果一起复制' : '只复制登记信息，办理字段留空'
  try {
    await ElMessageBox.confirm(
      `将信访件 ${code} 转为一条新的问题线索（${label}）。原信访件会保留，并挂到新线索下。`,
      '转为线索',
      { confirmButtonText: '确定转化', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  const res = await window.api.complaints.convert(code, mode)
  if (!res?.ok) {
    ElMessage.error(res?.error || '转化失败')
    return
  }
  ElMessage.success(`已生成线索 ${res.data}`)
  await load()
  // 从列表行直接转化时留在原页看状态变化；从详情抽屉转化才跳过去看新线索
  if (!targetCode) openLinked(res.data, 'clue')
}

async function printOne(): Promise<void> {
  if (!detail.value) return
  const res = await window.api.complaints.print(String(detail.value.OriginalCode))
  if (!res?.ok) ElMessage.error(res?.error ?? '无法打开打印预览')
}

const exportVisible = ref(false)
const allColumns = ref<string[]>([])
const columnGroups = ref<Array<{ title: string; columns: string[] }>>([])
const pickedColumns = ref<string[]>([])
const exportScope = ref<'filter' | 'selected'>('filter')
const colKeyword = ref('')
const EXPORT_COLUMN_KEY = 'ui.exportColumns'

/** 搜索时只保留命中列的分组，空分组不显示 */
const filteredGroups = computed(() =>
  columnGroups.value
    .map((group) => ({
      title: group.title,
      columns: group.columns.filter((name) =>
        colKeyword.value.trim() ? name.includes(colKeyword.value.trim()) : true,
      ),
    }))
    .filter((group) => group.columns.length),
)

const exportRowCount = computed(() =>
  exportScope.value === 'selected' ? selection.value.length : total.value,
)

const exportSummary = computed(() => {
  const base = `将导出 ${exportRowCount.value} 条记录 × ${pickedColumns.value.length} 列`
  return previewTotal.value > exportRowCount.value ? `${base} · 展开 ${previewTotal.value} 行` : base
})

const previewTitle = ref('')
const previewRows = ref<Array<Record<string, string>>>([])
const previewTotal = ref(0)
const previewColumns = computed(() =>
  allColumns.value.filter((name) => pickedColumns.value.includes(name)),
)

/** 预览：只取前 5 行，列在本地按勾选顺序裁剪，改勾选不用重新请求 */
async function loadPreview(): Promise<void> {
  const useSelection = exportScope.value === 'selected' && selection.value.length > 0
  const payload = useSelection
    ? { codes: selection.value.map((row) => String(row.OriginalCode)), category: isClue.value ? '0' : '1' }
    : { filter: { ...filter, page: undefined, pageSize: undefined }, category: isClue.value ? '0' : '1' }
  const res = await window.api.exports.preview(payload)
  if (res?.ok && res.data) {
    previewTitle.value = res.data.title
    previewRows.value = res.data.rows
    previewTotal.value = res.data.total ?? res.data.rows.length
  }
}

async function openExport(): Promise<void> {
  if (!allColumns.value.length) {
    const res = await window.api.exports.columns()
    const data = res?.ok ? res.data : null
    allColumns.value = data?.columns ?? []
    columnGroups.value = data?.groups ?? []
  }
  const saved = localStorage.getItem(EXPORT_COLUMN_KEY)
  const restored = saved ? (JSON.parse(saved) as string[]).filter((name) => allColumns.value.includes(name)) : []
  // 没有记录时默认全选；有记录（含空数组=用户主动清空）就按记录来
  pickedColumns.value = saved ? restored : [...allColumns.value]
  colKeyword.value = ''
  // 有勾选时默认导勾选行，否则导当前筛选
  exportScope.value = selection.value.length ? 'selected' : 'filter'
  exportVisible.value = true
  previewTitle.value = ''
  previewRows.value = []
  previewTotal.value = 0
  void loadPreview()
}

watch(exportScope, () => {
  if (exportVisible.value) void loadPreview()
})

/** 抽屉关掉就记住这次的列选择，下次打开直接是上次的勾法（哪怕只勾了 1 列） */
watch(exportVisible, (open) => {
  if (open) return
  if (!pickedColumns.value.length) return
  localStorage.setItem(EXPORT_COLUMN_KEY, JSON.stringify(pickedColumns.value))
})

function pickAllColumns(): void {
  pickedColumns.value = [...allColumns.value]
}

async function doExport(): Promise<void> {
  if (!pickedColumns.value.length || exporting.value) return
  exporting.value = true
  localStorage.setItem(EXPORT_COLUMN_KEY, JSON.stringify(pickedColumns.value))
  const useSelection = exportScope.value === 'selected' && selection.value.length > 0
  const category = isClue.value ? '0' : '1'
  const columns = [...pickedColumns.value]
  // 过滤条件来自响应式对象，含 Proxy/函数时 IPC 结构化克隆会抛「could not be cloned」，先转成纯数据
  const plainFilter = JSON.parse(JSON.stringify({ ...filter })) as Record<string, unknown>
  delete plainFilter.page
  delete plainFilter.pageSize
  const payload = useSelection
    ? { codes: selection.value.map((row) => String(row.OriginalCode)), columns, category }
    : { filter: plainFilter, columns, category }
  try {
    const res = await window.api.exports.complaints(payload)
    notifyExport(res)
    if (res?.ok) exportVisible.value = false
  } catch (error) {
    ElMessage.error(`导出失败：${(error as Error)?.message ?? error}`)
  } finally {
    exporting.value = false
  }
}

/** 表头右键 → 导出这一列：表头文字映射到 Excel 的中文列名（操作/勾选列不参与） */
const HEADER_COLUMNS: Record<string, string[]> = {
  原始编号: ['原始编号'],
  所属线索: ['线索编号'],
  被反映对象: ['姓名', '单位名称'],
  问题摘要: ['反映问题摘要'],
  线索来源: ['线索来源'],
  信访件: ['信访编号'],
  主办人: ['主办人'],
  状态: ['是否办结', '是否超期', '应办结时间'],
  接收时间: ['接收时间']
}

const headerMenu = ref<{ x: number; y: number; label: string; columns: string[] } | null>(null)

function openHeaderMenu(column: { label?: string }, event: MouseEvent): void {
  const columns = column?.label ? HEADER_COLUMNS[column.label] : undefined
  if (!columns?.length) return
  event.preventDefault()
  const x = Math.min(event.clientX, window.innerWidth - 12.5 * 16)
  const y = Math.min(event.clientY, window.innerHeight - 6.5 * 16)
  headerMenu.value = { x, y, label: column.label as string, columns }
  // 键盘用户：菜单一出现就把焦点放到第一项，Esc 可关
  void nextTick(() => colMenuFirst.value?.focus())
}

function closeHeaderMenu(): void {
  headerMenu.value = null
}

/** Esc 关闭表头菜单，并把焦点还给当前表头 */
function onHeaderMenuKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  event.stopPropagation()
  closeHeaderMenu()
}

async function exportHeaderColumn(): Promise<void> {
  const menu = headerMenu.value
  headerMenu.value = null
  if (!menu) return
  const category = isClue.value ? '0' : '1'
  const columns = [...menu.columns]
  const plainFilter = JSON.parse(JSON.stringify({ ...filter })) as Record<string, unknown>
  delete plainFilter.page
  delete plainFilter.pageSize
  const payload = selection.value.length
    ? { codes: selection.value.map((row) => String(row.OriginalCode)), columns, category }
    : { filter: plainFilter, columns, category }
  notifyExport(await window.api.exports.complaints(payload))
}

function exportWholeTable(): void {
  headerMenu.value = null
  openExport()
}

function notifyExport(res: { ok: boolean; data?: string | null; error?: string }): void {
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '导出失败')
    return
  }
  const name = res.data ? String(res.data).split('/').pop() : ''
  if (res.data) {
    const entry = { file: String(name), time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) }
    lastExport.value = entry
    try {
      localStorage.setItem(EXPORT_COLUMN_KEY.replace('Columns', 'LastExport'), JSON.stringify(entry))
    } catch {
      /* 忽略存储失败 */
    }
  }
  ElMessage.success(res.data ? `已导出：${name}（下载文件夹）` : '已取消导出')
}

function toggleRecycle(): void {
  const query: Record<string, string> = { ...(route.query as Record<string, string>) }
  if (filter.deleted) delete query.deleted
  else query.deleted = '1'
  clearSelection()
  page.value = 1
  void router.replace({ path: route.path, query })
}

async function restoreSelected(): Promise<void> {
  const codes = selection.value.map((row) => row.OriginalCode)
  try {
    await ElMessageBox.confirm(`恢复 ${codes.length} 条记录到列表？`, '从回收站恢复', {
      type: 'info',
      confirmButtonText: `恢复 ${codes.length} 条`,
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  const res = await window.api.complaints.restore(codes)
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '恢复失败')
    return
  }
  ElMessage.success(`已恢复 ${res.data} 条`)
  clearSelection()
  load()
}

async function restoreRow(row: { OriginalCode: string }): Promise<void> {
  const res = await window.api.complaints.restore([row.OriginalCode])
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '恢复失败')
    return
  }
  ElMessage.success('已恢复')
  load()
}

async function removeRow(row: Row): Promise<void> {
  try {
    await ElMessageBox.confirm(`确定删除 ${row.OriginalCode} 吗？删除后可在回收站恢复。`, '确认删除', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  const res = await window.api.complaints.remove([row.OriginalCode])
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '删除失败')
    return
  }
  ElMessage.success('已删除，可在回收站恢复')
  load()
}

async function removeSelected(): Promise<void> {
  const codes = selection.value.map((row) => row.OriginalCode as string)
  if (!codes.length) return
  try {
    await ElMessageBox.confirm(`确定删除选中的 ${codes.length} 条记录吗？删除后可在回收站恢复。`, '确认删除', {
      type: 'warning',
      confirmButtonText: `删除 ${codes.length} 条`,
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  const res = await window.api.complaints.remove(codes)
  if (!res?.ok) {
    ElMessage.error(res?.error ?? '删除失败')
    return
  }
  ElMessage.success(`已删除 ${res.data} 条，可在回收站恢复`)
  clearSelection()
  load()
}

function shortTime(value: string | null): string {
  if (!value) return '—'
  return String(value).slice(0, 19)
}

/**
 * 导航入口通过 query 带条件：parent=any（信访转线索，展示全部信访件）、completed=否/是（未完结/已完结）。
 *
 * 信访（/complaints）与线索（/clues）指向同一个列表组件，路由切换时 Vue 会复用组件实例，
 * 组件里的 filter / 分页 / 勾选都是同一份状态。切模块时必须整体清空，否则信访里的
 * 关键词、处置形态、办结时效会被带进线索列表。
 */
let activeKind: 'letter' | 'clue' | null = null

function applyRouteFilter(): void {
  const kind = isClue.value ? 'clue' : 'letter'
  if (activeKind && activeKind !== kind) {
    clearFilters()
    clearSelection()
    // reserve-selection 的缓存只能靠重建表格清掉
    tableKey.value += 1
  }
  activeKind = kind
  filter.deleted = route.query.deleted === '1'
  filter.clue = typeof route.query.clue === 'string' ? route.query.clue : ''
  filter.code = typeof route.query.code === 'string' ? route.query.code : ''
  convertView.value = route.query.parent === 'any'
  // 信访转线索页只展示「从信访点转线索」生成关联的记录（不含手工关联）
  filter.parent = convertView.value ? 'any' : typeof route.query.parent === 'string' ? route.query.parent : ''
  filter.convertedOnly = convertView.value
  filter.isCompleted = typeof route.query.completed === 'string' ? route.query.completed : ''
  filter.disposeMethod = typeof route.query.method === 'string' ? route.query.method : ''
  if (typeof route.query.disposeForm === 'string') filter.disposeForm = route.query.disposeForm
  const state = typeof route.query.state === 'string' ? route.query.state : ''
  filter.state = ['doing', 'hold', 'idle', 'done'].includes(state) ? state : ''
  filter.receivedFrom = ''
  filter.receivedTo = ''
  const period = typeof route.query.period === 'string' ? route.query.period : ''
  if (/^\d{4}$/.test(period)) {
    filter.receivedFrom = `${period}-01-01`
    filter.receivedTo = `${Number(period) + 1}-01-01`
  } else if (/^\d{4}-\d{2}$/.test(period)) {
    const [y, m] = period.split('-').map(Number)
    filter.receivedFrom = `${period}-01`
    filter.receivedTo = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
  }
  loadColWidths()
  loadRatios()
  nextTick(() => relayout())
}

watch(
  () => route.fullPath,
  () => {
    applyRouteFilter()
    filter.tab = 'all'
    page.value = 1
    load()
  },
)

onMounted(async () => {
  const settings = await window.api.settings.get()
  if (settings?.ok) {
    letterSlaDays.value = settings.data?.letterSlaDays ?? 60
    clueSlaDays.value = settings.data?.clueSlaDays ?? 60
    soonDays.value = settings.data?.soonDays ?? 30
    allowUnlink.value = settings.data?.allowUnlinkClue !== false
  }
  const classes = ['线索来源', '职位层级', '政治面貌', '性别', '承办形式', '处置方式', '处置（核实）结果', '领导签批', '签批情况', '分办部室或片区', '承办部室或片区']
  const [dispose, disposeLabels, category, categoryLabels, targetTypes, clueLabels, ...labelSets] = await Promise.all([
    window.api.dict.options('处置形态'),
    window.api.dict.labels('处置形态'),
    window.api.dict.options('信访类别'),
    window.api.dict.labels('信访类别'),
    window.api.dict.labels('被反映人类型'),
    window.api.dict.labels('线索来源'),
    ...classes.map((name) => window.api.dict.labels(name)),
  ])
  const maps: Record<string, Record<string, string>> = {}
  classes.forEach((name, index) => {
    const res = labelSets[index]
    if (res?.ok) maps[name] = res.data
  })
  dictMaps.value = maps
  if (dispose?.ok) disposeOptions.value = dispose.data
  if (disposeLabels?.ok) disposeLabelMap.value = disposeLabels.data
  if (category?.ok) categoryOptions.value = category.data
  if (categoryLabels?.ok && Object.keys(categoryLabels.data).length) categoryMap.value = categoryLabels.data
  if (targetTypes?.ok && Object.keys(targetTypes.data).length) targetTypeMap.value = targetTypes.data
  if (clueLabels?.ok) clueLabelMap.value = clueLabels.data
  const handleNames = ['处置方式', '是否办结', '是否超期', '领导签批', '签批情况', '处置（核实）结果']
  const handleRes = await Promise.all(handleNames.map((name) => window.api.dict.options(name)))
  handleNames.forEach((name, index) => {
    if (handleRes[index]?.ok) handleOptions.value[name] = handleRes[index].data
  })
  applyRouteFilter()
  load()
})
</script>

<style scoped>
.cell-date {
  white-space: nowrap;
}

.ex-sec-preview {
  flex: none;
  min-height: 0;
}

.ex-preview {
  border: 1px solid var(--rule);
  border-radius: var(--r-sm);
  overflow: hidden;
  background: var(--surface);
}

.ex-preview-title {
  margin: 0;
  padding: 0.5rem 0.625rem;
  font-size: 0.8125rem;
  font-weight: 600;
  text-align: center;
  color: var(--ink);
  border-bottom: 1px solid var(--rule);
}

.ex-preview-scroll {
  max-height: 10.5rem;
  overflow: auto;
}

.ex-preview table {
  border-collapse: collapse;
  font-size: 0.6875rem;
  white-space: nowrap;
}

.ex-preview th {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 0.25rem 0.375rem;
  font-weight: 600;
  text-align: left;
  color: var(--ink-2);
  background: var(--page);
  border-bottom: 1px solid var(--rule);
  border-right: 1px solid var(--rule);
}

.ex-preview td {
  max-width: 9rem;
  overflow: hidden;
  text-overflow: ellipsis;
  padding: 0.25rem 0.375rem;
  color: var(--ink-2);
  border-bottom: 1px solid var(--rule);
  border-right: 1px solid var(--rule);
}

.ex-preview tr:last-child td {
  border-bottom: 0;
}

.ex-preview-empty {
  padding: 1rem 0.625rem;
  text-align: center;
  color: var(--ink-3);
}


.linked {
  border-bottom: 1px solid var(--rule);
  padding-bottom: 0.75rem;
}

.linked-row {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.linked-hint {
  margin: 0.25rem 0 0;
  font-size: 0.75rem;
  color: var(--ink-3);
}

.related-table {
  margin-top: 0.5rem;
}

.page {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 3.25rem);
  box-sizing: border-box;
  gap: 0.625rem;
  padding-top: 1rem;
  padding-bottom: 1rem;
}

/* 表格在卡片内滚动（表头常驻），分页条固定在卡片下方 */
.table-wrap {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.drilldown-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.5rem;
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--rule);
  border-radius: var(--r-sm);
  background: var(--surface-alt);
  font-size: 0.75rem;
  color: var(--ink-2);
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.filter-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  flex: 1 1 auto;
  min-width: 0;
}

.search-input {
  flex: 0 1 260px;
  width: 260px;
}

.filters .el-button {
  padding-left: 0.625rem;
  padding-right: 0.625rem;
}

/* 动作组统一贴内容右缘：搜索/重置 与 新增/导出/更多 同一行 */
.head-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-left: auto;
}

.head-actions > .el-button + .el-button {
  margin-left: 0;
}

.w-130 { width: 8.125rem; }
.w-140 { width: 8.75rem; }
.w-132 { width: 8.25rem; }
.w-112 { width: 7rem; }
.w-160 { width: 10rem; }
.w-260 { width: 16.25rem; }

.tabs {
  margin-bottom: 0;
}

/* 页签与动作同一行：左侧看板切换，右侧操作，去掉多余的空栏 */
.list-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  border-bottom: 1px solid var(--rule);
}

.list-bar .el-tabs__header {
  margin: 0;
}

.list-bar .el-tabs__nav-wrap::after {
  content: none;
}

.list-bar .el-tabs {
  min-width: 0;
}

.pager {
  display: flex;
  justify-content: flex-end;
  padding-top: 0.25rem;
}

.empty {
  color: var(--ink-3);
  font-size: 0.875rem;
  padding: 1rem 0;
}

.muted {
  color: var(--ink-3);
}

.detail {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.detail h3 {
  margin: 0 0 0.5rem;
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--ink);
  border-left: 2px solid var(--harbor);
  padding-left: 0.5rem;
}

.detail dl {
  margin: 0;
  display: grid;
  grid-template-columns: 6.5rem minmax(0, 1fr);
  gap: 0.375rem 0.75rem;
  font-size: 0.875rem;
}

.detail dt {
  color: var(--ink-3);
}

.detail dd {
  margin: 0;
  color: var(--ink);
  word-break: break-word;
}

.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-right: 1rem;
}

.handle {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.hblock {
  border: 1px solid var(--rule);
  border-radius: var(--r-md);
  padding: 0.75rem 0.875rem 0.25rem;
}

.hblock-title {
  margin: 0 0 0.5rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ink-2);
  padding-left: 0.5rem;
  border-left: 2px solid var(--harbor);
}

.hgrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 1rem;
}

.hspan2 {
  grid-column: 1 / -1;
}

.hform :deep(.el-form-item) {
  margin-bottom: 0.75rem;
}

.hform :deep(.el-form-item__label) {
  font-size: 0.8125rem;
  line-height: 1.35;
  color: var(--ink-2);
  padding: 0 0 0.25rem;
  min-height: 0;
}

.hfoot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.hfoot-hint {
  font-size: 0.75rem;
  color: var(--ink-3);
  line-height: 1.4;
}

.hfoot-acts {
  display: flex;
  gap: 0.5rem;
  flex: none;
}

.drawer-actions .act {
  width: auto;
  justify-content: center;
  padding-left: 0.55rem;
  padding-right: 0.55rem;
}

.drawer-actions {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.375rem;
}

.drawer-title {
  flex: none;
  white-space: nowrap;
  font-size: 1rem;
  font-weight: 600;
  color: var(--ink);
}

/* 只留纵向列线，去掉行与行之间的横线 */
:deep(.complaints-table.el-table--border .el-table__body td.el-table__cell) {
  border-bottom: 0;
}
.scope-chip {
  margin-left: 0.5rem;
  padding: 0.0625rem 0.375rem;
  border: 1px solid var(--rule-2);
  border-radius: 0.25rem;
  font-family: var(--mono);
  font-size: 0.75rem;
  color: var(--ink-2);
}

.assign-hint {
  margin: 0 0 0.75rem;
  font-size: 0.8125rem;
  color: var(--ink-3);
}

.assign-select {
  width: 100%;
}

.assign-footer {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.assign-spacer {
  flex: 1;
}

.assign-opt {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-width: 0;
  padding: 0.125rem 0;
}

.assign-opt-top {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  min-width: 0;
}

.assign-code {
  flex: none;
  font-size: 0.75rem;
  color: var(--ink-2);
}

.assign-name {
  min-width: 0;
  overflow: hidden;
  font-size: 0.8125rem;
  color: var(--ink);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assign-summary {
  overflow: hidden;
  font-size: 0.75rem;
  color: var(--ink-3);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-more { margin-left: 0.5rem; }

.more-btn { font-size: 0.8125rem; }

.more-icon { margin-left: 0.125rem; font-size: 0.75rem; }

.conv-cell {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  white-space: nowrap;
}

.cell-sub {
  margin-left: 0.375rem;
  font-size: 0.6875rem;
  color: var(--ink-3);
  white-space: nowrap;
}

:deep(.cell-actions .cell) {
  white-space: nowrap;
}

:deep(.el-table__row .cell) {
  line-height: 1.4;
}

/* 编号类列用更小的等宽字号，13 位编号也能塞进 124px */
.el-table .cell-mono .cell {
  font-size: 0.75rem;
}

.el-table .cell-target .cell {
  white-space: normal;
}

.el-table .cell-nowrap {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.status-cell {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  white-space: nowrap;
}
.late-hint {
  font-size: 0.6875rem;
  color: #9a2f27;
}
.late-badge {
  padding: 0 0.25rem;
  border: 1px solid #e3b0ac;
  border-radius: 0.1875rem;
  color: #9a2f27;
  background: #fdf1ef;
  font-size: 0.6875rem;
  line-height: 1.35;
  white-space: nowrap;
}

.code-sub {
  display: block;
  margin-top: 0.0625rem;
  font-size: 0.625rem;
  line-height: 1.3;
  color: var(--ink-3);
  white-space: nowrap;
}
.code-sub .el-button {
  font-size: 0.625rem;
  vertical-align: baseline;
}
.code-cell {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
}
.code-link {
  height: auto;
  padding: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.75rem;
  line-height: 1.35;
}
.real-tag {
  flex: none;
  height: 1rem;
  padding: 0 0.25rem;
  font-size: 0.625rem;
  line-height: 1;
}
.target-main {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  font-size: 0.8125rem;
  color: var(--ink);
  line-height: 1.35;
}
.target-sub {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 0.6875rem;
  color: var(--ink-3);
  line-height: 1.35;
}
.summary-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.18rem;
  min-width: 0;
}
.type-tag {
  max-width: 100%;
  height: auto;
  padding: 0 0.3rem;
  font-size: 0.6875rem;
  line-height: 1.35;
  white-space: nowrap;
  flex: none;
  height: 1.1rem;
  padding: 0 0.3rem;
  font-size: 0.625rem;
  line-height: 1.1rem;
}
.summary-cell .cell-summary {
  min-width: 0;
}
.cell-sub2 {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 0.6875rem;
  color: var(--ink-3);
  line-height: 1.35;
}
.handler-main {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 0.8125rem;
  color: var(--ink);
  line-height: 1.35;
}
.cell-summary {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
  line-height: 1.45;
  font-size: 0.8125rem;
}
.src-text {
  font-size: 0.75rem;
  color: var(--ink-3);
}
.status-stack {
  display: inline-flex;
  flex-direction: column;
  gap: 0.0625rem;
  line-height: 1.25;
}
.status-pill {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: 0 0.375rem;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 0.6875rem;
  line-height: 1.5;
}
.tone-overdue { color: #9a2f27; background: #fdf1ef; border-color: #e8b4b0; }
.tone-soon { color: #8a5a00; background: #fff7e6; border-color: #ecd39a; }
.tone-done { color: #1f6b4a; background: #eef7f1; border-color: #bfe0cd; }
.tone-doing { color: #175a93; background: #eef5fb; border-color: #cfe0f0; }
.sla { font-size: 0.6875rem; color: var(--ink-3); }
.sla-over { color: #9a2f27; font-weight: 600; }
.sla-soon { color: #b45309; }
.sla-done { color: var(--ink-3); }
:deep(.complaints-table td.cell-actions .cell) { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 0.0625rem; padding-left: 0.75rem; padding-right: 0.25rem; overflow: hidden; box-shadow: inset 1px 0 0 var(--rule); }
:deep(.complaints-table td.cell-actions .el-button) { margin-left: 0; font-size: 0.75rem; }

.list-meta {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding-right: 0.25rem;
  font-size: 0.75rem;
  color: var(--ink-3);
  white-space: nowrap;
}
.meta-sep {
  width: 1px;
  height: 0.75rem;
  background: var(--rule-2);
}
.meta-over {
  color: #9a2f27;
}
:deep(.complaints-table .el-table__body td.el-table__cell) {
  padding-top: 0.4375rem;
  padding-bottom: 0.4375rem;
}
:deep(.complaints-table .el-table__body .cell) {
  padding-top: 0;
  padding-bottom: 0;
}

.act-line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  white-space: nowrap;
}
.act-line .el-button {
  margin-left: 0;
}
</style>
