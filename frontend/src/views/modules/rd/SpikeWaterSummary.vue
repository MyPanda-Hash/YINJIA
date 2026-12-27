<template>
  <div class="tas-page">
    <div class="tas-toolbar">
      <div class="tas-head">
        <span class="tas-title">{{ tt('加标水配置记录汇总表') }}</span>
        <span class="tas-datatime">{{ tt('数据时间') }}<em>{{ dataTime || '—' }}</em></span>
      </div>
      <div class="tas-controls">
        <el-radio-group v-model="quick" size="small" @change="quickChange">
          <el-radio-button v-for="(label, key) in presets" :key="key" :value="key">{{ tt(label) }}</el-radio-button>
        </el-radio-group>
        <el-date-picker v-model="range" type="daterange" size="small" value-format="YYYY-MM-DD"
                        style="width: 272px; flex: none" :range-separator="tt('至')"
                        :start-placeholder="tt('开始日期')" :end-placeholder="tt('结束日期')"
                        @change="quick = range?.length ? 'custom' : 'all'" />
        <el-select v-model="project" filterable clearable size="small" class="tas-kw" :placeholder="tt('测试项目')">
          <el-option v-for="name in projects" :key="name" :label="name" :value="name" />
        </el-select>
        <el-input v-model="owner" clearable size="small" class="tas-kw" :placeholder="tt('负责人')" />
        <el-select v-model="status" size="small" class="tas-status" :aria-label="tt('单据状态')">
          <el-option v-for="name in statuses" :key="name" :label="tt(name)" :value="name" />
        </el-select>
        <el-input v-model="keyword" clearable size="small" class="tas-kw" :placeholder="tt('单号 / 项目 / 备注')"
                  @keyup.enter="load" />
        <el-button size="small" type="primary" :loading="loading" :icon="Search" @click="load">{{ tt('查询') }}</el-button>
        <el-button size="small" :disabled="loading" @click="reset">{{ tt('重置') }}</el-button>
        <el-button v-if="selected.length" size="small" link type="primary" @click="clearSelection">
          {{ tt('清除选择') }} ({{ selected.length }})
        </el-button>
        <el-button v-if="canExport" class="tas-export" size="small" type="success" plain :icon="Download"
                   :disabled="loading || !rows.length" :loading="exporting" @click="exportExcel">
          {{ selected.length ? tt('导出所选 Excel') : tt('导出 Excel') }}
        </el-button>
      </div>
    </div>
    <div class="tas-stats">
      <span v-for="(style, key) in stats" :key="key" class="tas-stat" :class="style">
        <em>{{ tt(key) }}</em><b>{{ stat[key] }}</b>
      </span>
      <span v-if="stat.未计入配水量" class="tas-stat is-wait">
        <em>{{ tt('配水量格式不符，未计入合计') }}</em><b>{{ stat.未计入配水量 }}</b>
      </span>
      <span class="tas-tip">{{ tt('按测试日期统计，未填时使用单据日期。默认排除已作废和已中止单据。') }}</span>
    </div>
    <el-alert v-if="error" type="error" show-icon :closable="false" :title="error" />
    <section class="tas-body" v-loading="loading">
      <el-tabs v-model="tab" class="tas-tabs" @tab-change="clearSelection">
        <el-tab-pane name="detail" :label="tt('配置明细') + ' (' + rows.length + ')'">
          <el-table ref="table" :data="pageRows" row-key="记录id" border stripe size="small"
                    :empty-text="tt('暂无数据')" scrollbar-always-on max-height="64vh"
                    @selection-change="selected = $event">
            <el-table-column v-if="canExport" type="selection" width="40" reserve-selection />
            <el-table-column v-for="col in columns" :key="col.key" :label="tt(col.label)"
                             :min-width="widthOf(col)" show-overflow-tooltip>
              <template #default="{ row }">
                <el-link v-if="col.key === '单据编号'" type="primary" :underline="false" @click="openDoc(row)">
                  {{ row.单据编号 }}
                </el-link>
                <el-link v-else-if="col.key === '数据记录单号' && row.数据记录单号" type="primary" :underline="false"
                         :title="tt(recordPanelName(row.数据记录面板))" @click="openRecord(row)">
                  {{ row.数据记录单号 }}
                </el-link>
                <el-tag v-else-if="col.key === '单据状态'" size="small" :type="statusTag(row.单据状态)">
                  {{ tt(row.单据状态) }}
                </el-tag>
                <span v-else>{{ spikeCell(row, col) }}</span>
              </template>
            </el-table-column>
          </el-table>
          <el-pagination v-if="rows.length > pageSize" v-model:current-page="page" :page-size="pageSize"
                         :total="rows.length" layout="total, prev, pager, next, jumper" background small />
        </el-tab-pane>
        <el-tab-pane name="project" :label="tt('按测试项目') + ' (' + groups.length + ')'">
          <el-table :data="groups" border stripe size="small" :empty-text="tt('暂无数据')">
            <el-table-column v-for="key in PROJECT_COLUMNS" :key="key" :prop="key" :label="tt(key)"
                             :min-width="key === '测试项目' ? 200 : 125" sortable>
              <template #default="{ row }">
                <el-link v-if="key === '测试项目' && row.测试项目" type="primary" :underline="false"
                         @click="project = row.测试项目; tab = 'detail'">{{ row.测试项目 }}</el-link>
                <span v-else>{{ row[key] ?? '—' }}</span>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Download, Search } from '@element-plus/icons-vue'
import { canPanelDo, canViewPanel } from '@core/auth/panelAccess'
import { recordPanelCodes, recordPanelName } from '@core/sheet/recordBasics.js'
import { queryFormDataList } from '@/business/engine'
import { SPIKE_WATER_CODE, TEMPLATE_LIB } from '@/business/labMobile'
import { listStdLib } from '@/business/labMobileApi'
import { useUserStore } from '@/stores/user'
import { useUnsavedStore } from '@/stores/unsaved'
import { tt } from '@/i18n'
import { rangeOf, statusTag } from './labSummary.js'
import {
  PROJECT_COLUMNS, filterSpikeRows, loadSpikeDocs, spikeCell, spikeColumns,
  spikeExportTables, spikeGroups, spikeRows, spikeStats,
} from './spikeWaterSummary.js'

const router = useRouter()
const user = useUserStore()
const unsaved = useUnsavedStore()
const canExport = computed(() => canPanelDo(user, SPIKE_WATER_CODE, 'export'))
const presets = { today: '今天', week: '本周', month: '本月', lastMonth: '上月', all: '全部', custom: '自定义' }
const stats = { 记录条数: '', 单据数: '', 测试项目数: 'is-item', 负责人数: '', '配水量合计（L）': 'is-done' }
const quick = ref('week')
const range = ref(rangeOf('week'))
const status = ref('全部')
const project = ref('')
const owner = ref('')
const keyword = ref('')
const tab = ref('detail')
const loading = ref(false)
const error = ref('')
const dataTime = ref('')
const records = shallowRef([])
const projects = computed(() => [...new Set(records.value.map((r) => r.测试项目).filter(Boolean))])
const statuses = computed(() => [...new Set(['全部', '草稿', '审批中', '已审核', ...records.value.map((r) => r.单据状态).filter(Boolean)])])
const rows = computed(() => filterSpikeRows(records.value, {
  range: range.value, status: status.value, project: project.value, owner: owner.value, keyword: keyword.value,
}))
const stat = computed(() => spikeStats(rows.value))
const groups = computed(() => spikeGroups(rows.value))
const columns = computed(() => spikeColumns(rows.value))
const pageSize = 100
const page = ref(1)
const pageRows = computed(() => rows.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const table = ref()
const selected = shallowRef([])
const exporting = ref(false)

function widthOf(col) {
  if (['单据编号', '数据记录单号', '测试项目', '项目名称'].includes(col.key)) return 166
  return col.metric ? 165 : 115
}

function clearSelection() {
  table.value?.clearSelection()
  selected.value = []
}

watch(rows, () => {
  clearSelection()
  page.value = 1
})

function quickChange(key) {
  if (key !== 'custom') range.value = rangeOf(key)
}

function reset() {
  quick.value = 'week'
  range.value = rangeOf('week')
  project.value = owner.value = keyword.value = ''
  status.value = '全部'
  tab.value = 'detail'
  load()
}

async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const [docs, templates] = await Promise.all([loadSpikeDocs(queryFormDataList), listStdLib(TEMPLATE_LIB)])
    if (!docs) throw new Error(tt('未取全单据，无法汇总，请重新查询'))
    records.value = spikeRows(docs, templates)
    dataTime.value = new Date().toLocaleString()
  } catch (e) {
    error.value = e?.response?.data?.message || e?.message || tt('加载失败')
    records.value = []
    dataTime.value = ''
  } finally {
    loading.value = false
  }
}

function openDoc(row) {
  if (!canViewPanel(user, SPIKE_WATER_CODE)) return ElMessage.warning(tt('无查看该面板的权限'))
  router.push({ path: '/panelx/list/' + SPIKE_WATER_CODE, query: { docNo: row.单据编号 } })
}

function openRecord(row) {
  const panel = row.数据记录面板
  if (!recordPanelCodes.includes(panel) || !row.数据记录单号) return ElMessage.warning(tt('未找到该单据（可能已作废或没有查看权限）'))
  if (!canViewPanel(user, panel)) return ElMessage.warning(tt('没有查看该面板的权限'))
  const path = '/panelx/list/' + panel
  if (unsaved.apiOf(path)?.hasUnsaved?.()) return ElMessage.info(tt('目标页有未保存的修改，请保存后再打开关联单据'))
  router.push({ path, query: { docNo: row.数据记录单号 } })
}

async function exportExcel() {
  if (!canExport.value || !rows.value.length || exporting.value) return
  exporting.value = true
  try {
    const ids = new Set(selected.value.map((r) => r.记录id))
    const list = ids.size ? rows.value.filter((r) => ids.has(r.记录id)) : rows.value
    const title = tt('加标水配置记录汇总表') + '_' + (range.value?.join('_') || tt('全部'))
    const XLSX = await import('xlsx')
    const wb = XLSX.utils.book_new()
    for (const [name, data] of spikeExportTables(list, tt)) {
      const sheet = XLSX.utils.aoa_to_sheet(data)
      sheet['!cols'] = data[0].map((label) => ({ wch: Math.max(18, label.length * 2) }))
      sheet['!autofilter'] = { ref: sheet['!ref'] }
      XLSX.utils.book_append_sheet(wb, sheet, name)
    }
    XLSX.writeFile(wb, title + '.xlsx')
    ElMessage.success(tt('已导出'))
  } catch (e) {
    ElMessage.error(e?.message || tt('导出失败'))
  } finally {
    exporting.value = false
  }
}

onMounted(load)
</script>

<style scoped src="./labSummary.css"></style>
<style scoped>
.el-pagination { justify-content: flex-end; margin-top: 12px; }
</style>
