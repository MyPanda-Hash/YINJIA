<!--
  MixRecordList.vue — 混料记录 · **单据式列表**(2026-12-02 用户口径)

  【用户口径(原话)】
  「混料记录修改一下,改成单据的记录形式,和合单生单的界面一样。单据作为父行号,每个物料单独为子行。
   主要是对投料数量做记录。」

  【改了什么(改造前 → 改造后)】
  · 改造前:混料记录(WO_MIXING_LIST)是通用报表面板(flat + 报表),一行一条 `wo_mixing_list` 记录
    —— 同一张混料单的 5 个物料散成 5 个互不相干的平表行,单据编号重复 5 次,看不出"这是一张单、
    这张单投了哪些料"。
  · 改造后(本页):**一张单占一组行**,单据编号 / 状态 / 日期 / 工单 / 产品 / 行数 / 应投合计 /
    投料合计 用合并单元格纵向盖住整组(el-table `span-method`,与「合单生单 · 选单」弹窗
    `MergePickDocsDialog.vue` 同一个形态),组内**一行一个物料**,每行带
    行号 / 物料编号 / 物料名称 / 规格型号 / 单位 / 应投数量 / **投料数量** / 差异 / 物料批次。
    「投料数量」= `wo_mixing_list.实际用量`(手机扫码混料时电子秤自动取数),就是用户说的
    "主要是对投料数量做记录"的那一列 —— 加粗,并在它旁边给出「差异(投料 − 应投)」。

  【为什么换掉通用报表面板,而不是给它加个开关】
  1. 通用报表是**按物料行分页**的:一张单的物料会被页边界劈成两半,第二页开头冒出半组没有抬头的行;
     本页要按**单据**分页(服务端 `/px/mix/records` 先分页再取整张单的全部物料,见 MixScanService#recordDocs)。
  2. 合并单元格要 `span-method`,通用报表的表格还挂着列过滤/排序/页脚合计/导出报表那一整套
     (见 PanelxList 的 report 分支)—— 在一张 17k 行的公共文件里为一个面板加分支,不符合
     「代码规范与防臃肿」A/B 分层。仓库里同类改造先例:`MoldProcPanel.vue` / `MobilePickList.vue`
     都是**静态路由 + 专用页面**,菜单路径不变。
  3. 权限不改:仍挂 `yj_panel` 的 `WO_MIXING_LIST`(角色授权早就按它发过),后端
     `requirePanelView('WO_MIXING_LIST')` 兜底,管理员的「导出」按钮走 `canPanelDo(…,'export')`。

  【未保存的单为什么也在列表里】
  手机扫码混料没提交时(`标记='N'`)没有单号,那些行就是"扫了一半的作业";它们按
  「工单号 + 工单行号」自成一组、状态标「未保存」(与扫码混料列表页的「未完成」组同一批数据)。
  藏起来的话,现场会以为料没记上。

  【纯逻辑不在本文件】
  行展开(父行 → N 个子行)、合并列判据、数量/差异文案、页脚合计、导出列序,全在
  `business/mixRecordRows.js`(有 `mixRecordRows.test.js` 钉边界)。本文件只做取数、交互、样式。
-->
<template>
  <div class="mr-page">
    <!-- ===== ① 工具条:标题 + 查询条件 + 导出 ===== -->
    <div class="mr-toolbar">
      <div class="mr-head">
        <span class="mr-title">{{ tt('混料记录') }}</span>
        <span class="mr-sub">{{ tt('一张单据一组行，每个物料单独一行；投料数量 = 电子秤实际用量') }}</span>
      </div>
      <div class="mr-controls">
        <el-input v-model="keyword" size="small" clearable class="mr-kw"
                  :placeholder="tt('单据编号 / 工单号 / 产品 / 物料')"
                  @keyup.enter="search" @clear="search" />
        <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD" size="small" class="mr-range"
                        :range-separator="tt('至')" :start-placeholder="tt('开始日期')"
                        :end-placeholder="tt('结束日期')" @change="search" />
        <el-button size="small" type="primary" :loading="loading" @click="search">
          <el-icon><Search /></el-icon>
          <span>{{ tt('查询') }}</span>
        </el-button>
        <el-button size="small" :disabled="loading" @click="reset">{{ tt('重置') }}</el-button>
        <el-button v-if="canExport" size="small" type="success" plain
                   :disabled="loading || !flatRows.length" class="mr-export" @click="exportExcel">
          <el-icon><Download /></el-icon>
          <span>{{ tt('导出 Excel') }}</span>
        </el-button>
        <span class="mr-total">{{ tt('共') }} <b>{{ totalSize }}</b> {{ tt('张单据') }}</span>
      </div>
    </div>

    <el-alert v-if="error" class="mr-alert" type="error" :closable="false" show-icon
              :title="`${tt('加载失败')}：${error}`" />

    <!-- ===== ② 单据式明细表:单据级列纵向合并,组内一行一个物料 ===== -->
    <div class="mr-body">
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="flatRows"
        row-key="__key"
        border
        stripe
        size="small"
        class="mr-table"
        max-height="calc(100vh - 236px)"
        :span-method="spanMethod"
        :empty-text="tt('没有符合条件的混料记录')"
        :row-class-name="rowClassName"
      >
        <el-table-column
          v-for="col in RECORD_COLUMNS"
          :key="col.key"
          :label="tt(col.key)"
          :width="col.width"
          :min-width="col.minWidth"
          :align="col.align || 'left'"
          :show-overflow-tooltip="!!col.tooltip"
        >
          <template #default="{ row }">
            <!-- 单据编号:草稿(还没提交)明确标「未保存」,悬浮看创建/保存/打印/操作人 -->
            <span v-if="col.key === '单据编号'" class="mr-docno" :title="docTip(row)">
              <template v-if="row.__doc['单据编号']">{{ row.__doc['单据编号'] }}</template>
              <span v-else class="mr-draft">{{ tt('（未保存）') }}</span>
            </span>
            <!-- 状态:已保存 / 未保存 -->
            <el-tag v-else-if="col.key === '单据状态'" size="small"
                    :type="row.__doc['单据状态'] === '已保存' ? 'success' : 'warning'">
              {{ tt(row.__doc['单据状态']) }}
            </el-tag>
            <!-- 差异:正=多投(橙) 负=少投(红) 0=刚好(灰) —— 数字本身不改,只着色 -->
            <span v-else-if="col.key === '差异'" :class="`mr-diff is-${diffOf(row.__line?.['应投数量'], row.__line?.['投料数量']).kind}`">
              {{ cellText(row, col) }}
            </span>
            <!-- 投料数量(用户口径"主要是对投料数量做记录"):加粗,与应投数量一眼分开 -->
            <span v-else-if="col.key === '投料数量'" class="mr-actual">{{ cellText(row, col) }}</span>
            <span v-else>{{ cellText(row, col) }}</span>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- ===== ③ 页脚:本页合计(单据数 / 物料行 / 应投 / 投料)+ 按单据翻页 ===== -->
    <div class="mr-footer">
      <span class="mr-sum">
        {{ tt('本页') }} <b>{{ sums.docs }}</b> {{ tt('张单据') }} ·
        <b>{{ sums.lines }}</b> {{ tt('个物料行') }} ·
        {{ tt('应投合计') }} <b>{{ qtyText(sums.应投合计) }}</b> ·
        {{ tt('投料合计') }} <b>{{ qtyText(sums.投料合计) }}</b>
      </span>
      <el-pagination
        v-model:current-page="pageNo"
        size="small"
        background
        :page-size="PAGE_SIZE"
        :total="totalSize"
        :pager-count="7"
        layout="prev, pager, next, jumper"
        :disabled="loading"
        @current-change="load"
      />
    </div>
  </div>
</template>

<script setup>
/**
 * 混料记录(WO_MIXING_LIST)—— 单据式只读列表。
 *
 * 取数:`GET /px/mix/records`(**按单据分页**,服务端先定本页单据、再取这几张单的全部物料行)。
 * 权限:面板 view(`WO_MIXING_LIST`,后端 requirePanelView)+ 导出词(`export`)。
 */
import { computed, onActivated, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Download, Search } from '@element-plus/icons-vue'
import request from '@core/request'
import { canPanelDo, canViewPanel } from '@core/auth/panelAccess'
// 账号信息走应用外壳注入的上下文(core 层不许直接 import stores —— 见 core/request.js 的分层注释;
// 与 PanelxList.vue 的 `const { user } = useAppContext()` 同一写法)
import { useAppContext } from '@core/panel-runtime'
import { tt } from '@/i18n'
import {
  RECORD_COLUMNS, cellText, diffOf, pageSums, qtyText, recordAoa, spanMethod, toRecordRows,
} from '@/business/mixRecordRows'

/** 面板码 = 混料记录(yj_panel 行;权限沿用它的 view/export) */
const PANEL = 'WO_MIXING_LIST'
/** 每页**单据**数(不是物料行数):按单据翻页,一张单的物料永远在同一页 */
const PAGE_SIZE = 20

const { user } = useAppContext()
const tableRef = ref(null)
const loading = ref(false)
const error = ref('')
const keyword = ref('')
const range = ref([])
const pageNo = ref(1)
/** 服务端的候选总**单据**数(分页条的总数) */
const totalSize = ref(0)
/** 本页的单据(每张含 明细) */
const docs = ref([])

/** 只看不改:没有该面板查看权限就别发请求(后端也会拦,这里只是别让它白屏) */
const canView = computed(() => canViewPanel({ isAdmin: user.isAdmin, visiblePanels: user.visiblePanels }, PANEL))
const canExport = computed(() => canPanelDo({ isAdmin: user.isAdmin, panelPerms: user.panelPerms }, PANEL, 'export'))

/** 表格行 = 一张单拆成 N 行(组内首行带 `__span`),合并逻辑见 business/mixRecordRows.js */
const flatRows = computed(() => toRecordRows(docs.value))
/** 页脚合计(只算本页:整段合计的口径是"共 N 张单据",两个数各司其职) */
const sums = computed(() => pageSums(docs.value))

/** 未保存的草稿单整组淡显(一眼看出这不是正式单据) */
function rowClassName({ row }) {
  return row?.__doc?.['单据状态'] === '未保存' ? 'mr-draft-row' : ''
}

/**
 * 单据编号格的悬浮提示:表格里没占列的/次要的单据信息(产品编码、物料行数、创建/保存时间、
 * 打印次数、操作人、生产线)全塞这里 —— 窄屏 16 列的取舍见 business/mixRecordRows.js 的列契约注释。
 */
function docTip(row) {
  const d = row?.__doc || {}
  return [
    `${tt('单据状态')}：${tt(d['单据状态'] || '')}`,
    d['产品编码'] ? `${tt('产品编码')}：${d['产品编码']}` : '',
    d['行数'] ? `${tt('行数')}：${Number(d['行数'] || 0)}` : '',
    d['创建时间'] ? `${tt('创建时间')}：${d['创建时间']}` : '',
    d['保存时间'] ? `${tt('保存时间')}：${d['保存时间']}` : '',
    d['操作人'] ? `${tt('操作人')}：${d['操作人']}` : '',
    d['生产线'] ? `${tt('生产线')}：${d['生产线']}` : '',
    `${tt('打印次数')}：${Number(d['打印次数'] || 0)}`,
  ].filter(Boolean).join('\n')
}

/** 取一页(页码即服务端页码) */
async function load(page = 1) {
  pageNo.value = Math.max(1, Number(page) || 1)
  if (!canView.value) { error.value = tt('没有该面板的查看权限'); docs.value = []; totalSize.value = 0; return }
  loading.value = true
  error.value = ''
  const [from, to] = Array.isArray(range.value) && range.value.length === 2 ? range.value : ['', '']
  try {
    const res = await request.get('/px/mix/records', {
      params: {
        keyword: String(keyword.value || '').trim() || undefined,
        dateFrom: from || undefined,
        dateTo: to || undefined,
        pageNo: pageNo.value,
        pageSize: PAGE_SIZE,
      },
    })
    const body = res?.data && typeof res.data === 'object' ? res.data : res || {}
    docs.value = Array.isArray(body.list) ? body.list : []
    totalSize.value = Number(body.totalSize) || 0
    // 翻到最后一页之后(删/改数据后页数变少)自动退回有内容的那一页,别停在空白页
    if (!docs.value.length && totalSize.value > 0 && pageNo.value > 1) {
      const last = Math.max(1, Math.ceil(totalSize.value / PAGE_SIZE))
      if (pageNo.value > last) return load(last)
    }
  } catch (e) {
    docs.value = []
    totalSize.value = 0
    error.value = e?.response?.data?.message || e?.message || tt('查询失败')
  } finally {
    loading.value = false
  }
}

function search() { load(1) }
function reset() {
  keyword.value = ''
  range.value = []
  load(1)
}

/**
 * 导出 Excel(.xlsx,单 sheet)。
 *
 * 口径:**明细表**(一个物料一行,单据级列逐行重复)—— 页面上合并单元格是为了好看,
 * 导出是为了能继续筛选/透视(见 business/mixRecordRows.js 的 recordAoa 注释)。
 * 前端 xlsx 现生成(与测试申请汇总/自制料查询同一套,不为它加后端 POI 端点)。
 */
async function exportExcel() {
  if (!flatRows.value.length) return
  const tip = ElMessage({ message: tt('正在生成 Excel…'), duration: 0 })
  try {
    const XLSX = await import('xlsx')
    const aoa = recordAoa(docs.value, (k) => tt(k))
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!cols'] = RECORD_COLUMNS.map((c) => ({ wch: c.key === '物料名称' || c.key === '产品名称' ? 30 : 14 }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '混料记录')
    const [from, to] = Array.isArray(range.value) && range.value.length === 2 ? range.value : ['', '']
    const stamp = `${(from || 'all').replace(/-/g, '')}-${(to || 'all').replace(/-/g, '')}`
    XLSX.writeFile(wb, `混料记录_${stamp}.xlsx`)
    ElMessage.success(tt('已导出'))
  } catch (e) {
    ElMessage.error(e?.message || tt('导出失败'))
  } finally {
    tip.close()
  }
}

onMounted(() => load(1))

/**
 * keep-alive 下切回本页签时**重拉当前页**(与手机扫码混料列表页的 onActivated 同一条理由):
 * 组件实例被缓存 ⇒ onMounted 只跑一次,不重拉就会一直显示上次进来时的数据
 * (2026-12-02 实测:改了后端取数口径后复验,页面还挂着旧数据,差点被当成"没生效")。
 * 首次激活紧接 onMounted,跳过以免重复请求。
 */
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  load(pageNo.value)
})
</script>

<style scoped>
.mr-page {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 14px;
  min-height: 100%;
  background: #f5f7fa;
  box-sizing: border-box;
}
.mr-toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 6px;
  padding: 10px 14px;
}
.mr-head { display: flex; align-items: baseline; gap: 12px; }
.mr-title { font-size: 15px; font-weight: 600; color: #303133; }
.mr-sub { font-size: 12px; color: #8b9893; }
.mr-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.mr-kw { width: 240px; }
.mr-range { width: 248px; flex: none; }
.mr-total { margin-left: auto; font-size: 12.5px; color: #46586e; }
.mr-total b { color: #1e6fb8; }
.mr-alert :deep(.el-alert__title) { font-size: 12.5px; }
.mr-body {
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 6px;
  padding: 4px;
  min-height: 320px;
}
.mr-docno { font-weight: 600; color: #1f2d3d; letter-spacing: 0.2px; }
.mr-draft { font-weight: 500; color: #b88230; font-style: italic; }
/* 投料数量 = 本页的主角(用户口径"主要是对投料数量做记录"):加粗 + 深色 */
.mr-actual { font-weight: 700; color: #1f2d3d; }
/* 差异:多投(橙)/ 少投(红)/ 刚好(灰) —— 与 AGENTS「金蝶未入库」标黄同一套语义色 */
.mr-diff.is-over { color: #b88230; }
.mr-diff.is-under { color: #c45656; }
.mr-diff.is-ok { color: #9aa4b0; }
.mr-footer {
  display: flex;
  align-items: center;
  gap: 12px;
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 6px;
  padding: 8px 14px;
}
.mr-sum { font-size: 12.5px; color: #46586e; }
.mr-sum b { color: #1f2d3d; }
/* 未保存(草稿)整组淡显:与「合单生单」里已加入的行同一种表达 */
.mr-table :deep(.mr-draft-row > td.el-table__cell) { background: #fffdf5; }
</style>
