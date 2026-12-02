<!--
  EquipUseSummary.vue — 「设备使用汇总表」(2026-12-02)

  用户口径(原话):「设备使用登记表也做一个汇总表」;确认口径 = 与「测试申请汇总表」同款。

  形态(照 `qc/TestApplySummary.vue`,同一套版式与交互):
    ① 顶部 KPI(设备使用单据数 / 涉及设备数 / 使用人数 / 使用记录条数 / 测试项目项次);
    ② 时间范围(今天/本月/本年/自定义)+ 设备 + 使用人 + 关键字;
    ③ 「按设备」「按单据」两个页签:按设备可展开列出该设备的单据,按单据可展开该单的使用明细;
    ④ 点单号 = 跳 `/panelx/list/RD_EQUIP_USE?docNo=<单号>` 定向打开那张登记表(无查看权只提示);
    ⑤ 导出 Excel(前端 xlsx 现生成,列序 = 页面列序 = 后端 SUMMARY_COLUMNS)。

  数据:GET /api/px/equipUseSummary(后端 EquipUseSummaryService,只读)。
    面板 RD_EQUIP_USE(设备使用登记表)是**记录表不是审批单**:没有审批状态列 ⇒
    本页不显示「单据状态」,统计卡里也没有时长类指标(行里没有起止时刻);
    头表 rd_equip_use_head × 行表 rd_equip_use_detail,表名与列名全部由后端从 yj_panel/yj_field 解析。
  权限:复用设备使用登记表的查看权(RD_EQUIP_USE),不新造页面级虚拟面板码 —— 能看到这张表的人才看得到汇总;
    导出按钮按该面板的 export 词显隐(canPanelDo)。
-->
<template>
  <div class="eus-page">
    <!-- ① 工具条 -->
    <div class="eus-toolbar">
      <div class="eus-head">
        <span class="eus-title">{{ tt('设备使用汇总表') }}</span>
        <span class="eus-datatime">{{ tt('数据时间') }}<em>{{ dataTime || '-' }}</em></span>
      </div>

      <div class="eus-controls">
        <el-radio-group v-model="quick" size="small" class="eus-quick" @change="onQuickChange">
          <el-radio-button value="today">{{ tt('今天') }}</el-radio-button>
          <el-radio-button value="month">{{ tt('本月') }}</el-radio-button>
          <el-radio-button value="year">{{ tt('本年') }}</el-radio-button>
          <el-radio-button value="custom">{{ tt('自定义') }}</el-radio-button>
        </el-radio-group>

        <!-- 日期区间:宽度只给两个日期 + 至 + 图标(与相邻汇总页同一处断点)。
             ⚠ 必须内联 width/flex:Element Plus 的 .el-range-editor 自带宽度,且工具条是 flex 行。 -->
        <el-date-picker
          v-model="range"
          type="daterange"
          value-format="YYYY-MM-DD"
          size="small"
          class="eus-range"
          style="width: 272px; flex: none"
          :range-separator="tt('至')"
          :start-placeholder="tt('开始日期')"
          :end-placeholder="tt('结束日期')"
          @change="onRangeChange"
        />

        <el-input v-model="device" size="small" clearable class="eus-kw" :placeholder="tt('设备')"
                  @keyup.enter="search" @clear="search" />
        <el-input v-model="userName" size="small" clearable class="eus-kw" :placeholder="tt('使用人')"
                  @keyup.enter="search" @clear="search" />
        <el-input v-model="keyword" size="small" clearable class="eus-kw2"
                  :placeholder="tt('关键字（单号 / 设备 / 使用人 / 测试项目）')"
                  @keyup.enter="search" @clear="search" />

        <el-button size="small" type="primary" :loading="loading" @click="search">
          <el-icon><Search /></el-icon>
          <span>{{ tt('查询') }}</span>
        </el-button>
        <el-button size="small" :disabled="loading" @click="reset">{{ tt('重置') }}</el-button>
        <el-button v-if="canExport" size="small" type="success" plain :disabled="loading || !hasData"
                   class="eus-export" @click="exportExcel">
          <el-icon><Download /></el-icon>
          <span>{{ tt('导出 Excel') }}</span>
        </el-button>
      </div>
    </div>

    <!-- ② 汇总条(只放能由现有列算出来的 5 项;本表没有起止时刻 ⇒ 不设时长类指标)。
         没权限时不显示这排 0:否则容易被读成"没数据"而不是"没权限" -->
    <div v-if="!denied" class="eus-stats">
      <span class="eus-stat"><em>{{ tt('设备使用单据数') }}</em><b>{{ stat['设备使用单据数'] ?? 0 }}</b></span>
      <span class="eus-stat is-device"><em>{{ tt('涉及设备数') }}</em><b>{{ stat['涉及设备数'] ?? 0 }}</b></span>
      <span class="eus-stat is-people"><em>{{ tt('使用人数') }}</em><b>{{ stat['使用人数'] ?? 0 }}</b></span>
      <span class="eus-stat is-lines"><em>{{ tt('使用记录条数') }}</em><b>{{ stat['使用记录条数'] ?? 0 }}</b></span>
      <span class="eus-stat is-item"><em>{{ tt('测试项目项次') }}</em><b>{{ stat['测试项目项次'] ?? 0 }}</b></span>
      <span class="eus-tip">{{ tt('统计口径：按设备使用登记表的「单据日期」统计；一行一单；已作废的登记不计；本表是记录表，没有审批状态；行里没有起止时刻，故不统计时长') }}</span>
    </div>

    <!-- 没有该面板查看权:只显示说明,不发请求(403 会被 request 拦截器当登录失效踢出去) -->
    <section v-if="denied" class="eus-card eus-denied">
      {{ tt('没有查看设备使用汇总的权限（需要「设备使用登记表」的查看权）') }}
    </section>

    <template v-else>
      <el-alert v-if="note && !error" class="eus-alert" type="info" :closable="false" show-icon :title="note" />
      <el-alert v-if="error && hasData" class="eus-alert" type="error" :closable="false" show-icon
                :title="`${tt('加载失败')}: ${error}`" />

      <!-- ③ 两个视角 -->
      <section class="eus-body">
        <el-tabs v-model="tab" class="eus-tabs">
          <el-tab-pane name="device">
            <template #label>
              <span>{{ tt('按设备') }}<em v-if="devices.length"> ({{ devices.length }})</em></span>
            </template>
            <el-table :data="devices" v-loading="loading" border stripe size="small" row-key="设备名称"
                      class="eus-table" :empty-text="emptyText">
              <el-table-column type="expand" width="56" :label="tt('展开')">
                <template #default="{ row }">
                  <div class="eus-expand">
                    <div class="eus-expand-title">{{ tt('该设备的使用登记单') }}</div>
                    <el-table :data="row['单据明细'] || []" border size="small" class="eus-subtable" row-key="单据编号">
                      <el-table-column v-for="c in DOC_COLUMNS" :key="'g' + c.prop" :prop="c.prop" :label="tt(c.label)"
                                       :width="c.width" :min-width="c.minWidth" :align="c.align || 'left'"
                                       :show-overflow-tooltip="!!c.overflow">
                        <template v-if="c.type" #default="{ row: d }">
                          <el-link v-if="c.type === 'docno'" type="primary" :underline="false"
                                   @click="openDoc(d['单据编号'])">{{ d['单据编号'] }}</el-link>
                          <span v-else>{{ d[c.prop] }}</span>
                        </template>
                      </el-table-column>
                    </el-table>
                  </div>
                </template>
              </el-table-column>
              <el-table-column prop="设备名称" :label="tt('设备名称')" min-width="160" fixed />
              <el-table-column prop="设备使用单据数" :label="tt('设备使用单据数')" width="130" align="right" sortable />
              <el-table-column prop="使用记录条数" :label="tt('使用记录条数')" width="120" align="right" sortable />
              <el-table-column prop="使用人数" :label="tt('使用人数')" width="100" align="right" sortable />
              <el-table-column prop="测试项目" :label="tt('测试项目')" min-width="260" show-overflow-tooltip />
              <el-table-column prop="最近使用日期" :label="tt('最近使用日期')" width="140" sortable />
            </el-table>
          </el-tab-pane>

          <el-tab-pane name="doc">
            <template #label>
              <span>{{ tt('按单据') }}<em v-if="docs.length"> ({{ docs.length }})</em></span>
            </template>
            <el-table :data="docs" v-loading="loading" border stripe size="small" row-key="单据编号"
                      class="eus-table" :empty-text="emptyText">
              <el-table-column type="expand" width="56" :label="tt('展开')">
                <template #default="{ row }">
                  <div class="eus-expand">
                    <div class="eus-expand-title">{{ tt('该单的使用明细') }}</div>
                    <el-table :data="row['明细'] || []" border size="small" class="eus-subtable">
                      <el-table-column v-for="c in LINE_COLUMNS" :key="c" :prop="c" :label="tt(c)"
                                       :min-width="110" show-overflow-tooltip />
                    </el-table>
                  </div>
                </template>
              </el-table-column>
              <el-table-column v-for="c in DOC_COLUMNS" :key="c.prop" :prop="c.prop" :label="tt(c.label)"
                               :width="c.width" :min-width="c.minWidth" :align="c.align || 'left'"
                               :sortable="!!c.sortable" :show-overflow-tooltip="!!c.overflow">
                <template v-if="c.type === 'docno'" #default="{ row }">
                  <el-link type="primary" :underline="false" @click="openDoc(row['单据编号'])">
                    {{ row['单据编号'] }}
                  </el-link>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Download, Search } from '@element-plus/icons-vue'
import request from '@core/request'
import { canPanelDo, canViewPanel } from '@core/auth/panelAccess'
import { useUserStore } from '@/stores/user'
import { tt } from '@/i18n'

defineOptions({ name: 'EquipUseSummary' })

/** 面板码:设备使用登记表(权限真源,也是点单号的跳转目标) */
const PANEL_CODE = 'RD_EQUIP_USE'
/** 只读汇总接口(契约见 PxController.equipUseSummary:GET,参数全可选,日期缺省=今天) */
const API_SUMMARY = '/px/equipUseSummary'

/**
 * 列契约:顺序必须与后端 EquipUseSummaryService.SUMMARY_COLUMNS 逐字同序
 * (页面 / 导出 Excel / node:test 三方同源)。
 */
const SUMMARY_COLUMNS = ['单据日期', '单据编号', '设备名称', '设备状态', '使用人', '使用记录数', '使用日期', '测试项目', '测试标准', '使用工位', '备注']

/** 每列的渲染参数:type 决定单元格形态(docno 可点跳转),其余交给表格默认渲染 */
const COL_META = {
  '单据日期': { width: 112, sortable: true },
  '单据编号': { width: 150, type: 'docno' },
  '设备名称': { minWidth: 150, overflow: true },
  '设备状态': { minWidth: 220, overflow: true },
  '使用人': { width: 120 },
  '使用记录数': { width: 110, align: 'right', sortable: true },
  '使用日期': { minWidth: 130, overflow: true },
  '测试项目': { minWidth: 220, overflow: true },
  '测试标准': { minWidth: 160, overflow: true },
  '使用工位': { width: 120 },
  '备注': { minWidth: 180, overflow: true },
}
const DOC_COLUMNS = SUMMARY_COLUMNS.map((label) => ({ prop: label, label, ...COL_META[label] }))

/** 单据展开区的使用明细列(与后端 LINE_COLUMNS 同序) */
const LINE_COLUMNS = ['使用日期', '使用人', '测试项目', '测试标准', '使用工位', '设备状态', '备注']

const router = useRouter()
const currentUser = useUserStore()

const quick = ref('month')
const range = ref([])
const device = ref('')
const userName = ref('')   // 使用人筛选(不能叫 user:与 useUserStore 的登录人撞名)
const keyword = ref('')
const tab = ref('device')
const loading = ref(false)
const denied = ref(false)   // 没有设备使用登记表查看权:只显示说明,不发请求
const error = ref('')
const note = ref('')
const dataTime = ref('')
const stat = ref({})
const devices = ref([])
const docs = ref([])

const hasData = computed(() => devices.value.length > 0 || docs.value.length > 0)
const emptyText = computed(() => {
  if (loading.value) return tt('加载中…')
  const [s, e] = range.value || []
  // 空态带上当前区间:用户看到 0 行时先能确认「查的是哪一段」(本地正式账套目前就是 0 行)
  return s && e ? `${tt('当前时间范围内没有设备使用记录')}（${s} ~ ${e}）` : tt('暂无数据')
})
const canExport = computed(() => canPanelDo(
  { isAdmin: currentUser.isAdmin, panelPerms: currentUser.panelPerms }, PANEL_CODE, 'export'))

/** 有没有设备使用登记表的查看权:与导航/路由守卫同一真源(canViewPanel) */
function canView() {
  return canViewPanel({ isAdmin: currentUser.isAdmin, visiblePanels: currentUser.visiblePanels }, PANEL_CODE)
}

function pad(n) {
  return String(n).padStart(2, '0')
}
function ymd(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
/** 快捷区间:今天 / 本月(1 号起) / 本年(1 月 1 日起) / 自定义 */
function rangeOf(kind, now = new Date()) {
  if (kind === 'today') return [ymd(now), ymd(now)]
  if (kind === 'year') return [`${now.getFullYear()}-01-01`, ymd(now)]
  // 默认(含本月)= 本月 1 号到今天
  return [`${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`, ymd(now)]
}

/** 快捷区间:点一下即设定并查询(自定义=保留用户自己选的日期,手点查询) */
function onQuickChange(v) {
  if (v === 'custom') return
  range.value = rangeOf(v)
  search()
}
function onRangeChange(v) {
  if (!v || v.length !== 2) return
  quick.value = 'custom'
}

async function load() {
  error.value = ''
  denied.value = false
  // 前端先把门:没有该面板查看权时只显示说明、不发请求。
  // request 拦截器把 403 当认证失效(登出 + 跳登录),白吃一次 403 会把整页踢出去。
  if (!canView()) {
    denied.value = true
    stat.value = {}
    devices.value = []
    docs.value = []
    dataTime.value = ''
    note.value = ''
    return
  }
  if (!range.value || range.value.length !== 2) range.value = rangeOf('month')
  loading.value = true
  try {
    const res = await request.get(API_SUMMARY, {
      params: {
        from: range.value[0],
        to: range.value[1],
        device: device.value.trim(),
        user: userName.value.trim(),
        keyword: keyword.value.trim(),
      },
    })
    if (!res || res.code !== 200) throw new Error(res?.message || tt('请求失败'))
    const data = res.data || {}
    stat.value = data['汇总'] || {}
    devices.value = Array.isArray(data['按设备']) ? data['按设备'] : []
    docs.value = Array.isArray(data['按单据']) ? data['按单据'] : []
    dataTime.value = data['数据时间'] || ''
    note.value = data['说明'] || ''
  } catch (e) {
    const msg = e?.response?.data?.message || e?.message || tt('请求失败')
    error.value = msg
    note.value = ''
    stat.value = {}
    devices.value = []
    docs.value = []
    ElMessage.error(msg)
  } finally {
    loading.value = false
  }
}

function search() {
  load()
}

function reset() {
  quick.value = 'month'
  range.value = rangeOf('month')
  device.value = ''
  userName.value = ''
  keyword.value = ''
  tab.value = 'device'
  load()
}

/** 点单号 = 跳设备使用登记表并定位那张单(没有该面板查看权时只提示,与相邻汇总页同口径) */
function openDoc(no) {
  const code = String(no || '').trim()
  if (!code) return
  if (!canView()) {
    ElMessage.warning(tt('无查看该面板的权限'))
    return
  }
  // 用 ?docNo= 定向打开(不是 focus 参数:那只在已加载的列表内按下标定位,跨页/被可见范围挡住就落空)
  router.push({ path: `/panelx/list/${PANEL_CODE}`, query: { docNo: code } })
}

/**
 * 导出 Excel(.xlsx,单 sheet):表头 = 列契约 SUMMARY_COLUMNS,与页面列序逐字一致;
 * 由前端 xlsx 现生成(本页没有需要 Excel 下拉/合并的纸面版式,不必为它加后端 POI 端点)。
 */
async function exportExcel() {
  if (!docs.value.length) return
  const tip = ElMessage({ message: tt('正在生成 Excel…'), duration: 0 })
  try {
    const XLSX = await import('xlsx')
    const header = SUMMARY_COLUMNS.map((c) => tt(c))
    const aoa = [header]
    for (const d of docs.value) {
      aoa.push(SUMMARY_COLUMNS.map((c) => {
        if (c === '使用记录数') return Number(d[c] || 0)
        return d[c] == null ? '' : String(d[c])
      }))
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!cols'] = SUMMARY_COLUMNS.map((c) => ({ wch: c === '测试项目' || c === '测试标准' || c === '设备状态' ? 30 : 16 }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '设备使用汇总表')
    const [s, e] = range.value || []
    XLSX.writeFile(wb, `设备使用汇总表_${(s || '').replace(/-/g, '')}-${(e || '').replace(/-/g, '')}.xlsx`)
    ElMessage.success(tt('已导出'))
  } catch (e) {
    ElMessage.error(e?.message || tt('导出失败'))
  } finally {
    tip.close()
  }
}

onMounted(() => {
  range.value = rangeOf('month')
  load()
})
</script>

<style scoped>
.eus-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px 18px;
  min-height: 100%;
  background: #f5f7fa;
  box-sizing: border-box;
}
.eus-toolbar,
.eus-stats,
.eus-body,
.eus-card {
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 6px;
}
.eus-toolbar {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
}
.eus-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
}
.eus-title {
  font-size: 16px;
  font-weight: 600;
  color: #303133;
}
.eus-datatime {
  font-size: 12px;
  color: #909399;
}
.eus-datatime em {
  font-style: normal;
  color: #606266;
  margin-left: 4px;
}
.eus-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.eus-kw {
  width: 150px;
}
.eus-kw2 {
  width: 260px;
}
.eus-export {
  margin-left: auto;
}
.eus-stats {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 18px;
  padding: 10px 14px;
}
.eus-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  font-size: 12px;
  color: #909399;
}
.eus-stat b {
  font-size: 18px;
  color: #303133;
  font-weight: 600;
}
.eus-stat.is-device b {
  color: #409eff;
}
.eus-stat.is-people b {
  color: #67c23a;
}
.eus-stat.is-lines b {
  color: #e6a23c;
}
.eus-stat.is-item b {
  color: #909399;
}
.eus-tip {
  margin-left: auto;
  font-size: 12px;
  color: #c0c4cc;
}
.eus-alert {
  margin: 0;
}
.eus-denied {
  padding: 32px;
  text-align: center;
  color: #8a97a5;
  font-size: 13px;
}
.eus-body {
  padding: 4px 14px 14px;
  flex: 1;
  min-height: 0;
}
.eus-tabs :deep(.el-tabs__header) {
  margin-bottom: 8px;
}
.eus-table {
  width: 100%;
}
/* 表头排序:文字与排序箭头必须同一行(与相邻汇总页同一处返工) */
.eus-table :deep(.el-table__header .cell) {
  white-space: nowrap;
}
.eus-table :deep(.el-table__header .caret-wrapper) {
  flex: none;
}
.eus-expand {
  padding: 8px 12px;
  background: #fafbfc;
}
.eus-expand-title {
  font-size: 12px;
  color: #606266;
  margin-bottom: 6px;
}
.eus-subtable {
  width: 100%;
}
</style>
