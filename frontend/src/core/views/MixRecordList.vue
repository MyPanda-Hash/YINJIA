<!--
  MixRecordList.vue — 混料记录 · **左侧单据选择 + 右侧纸面 17 列**(2026-12-06 改版)

  【用户口径(原话,2026-12-06)】
  「打印报表的信息要按照图1的要求来,还有扫码混料是否需要对应的做修改」
  「现在的混料记录面版的样式和打印报表是一样的」
  ⇒ 选①:面板改成跟纸质报表**完全一样的 17 列**,并且左边加「单据选择」。

  【版面 = 纸样《成型配料记录》YJ-QR-147】
    序号 | 车间 | 产品编号 | 配方版本号 | 物料编号 | 物料名 | 添加比例 | 应投重量 |
    实投重量 | 物料批次 | 开始时间 | 结束时间 | 转速 | 配料批次号 | 物料水分 | 配料人 | 确认人
  左四列 + 右七列在纸上是**整张单只有一格** ⇒ 页面上 rowspan 纵向合并;中间六列一个物料一行。
  列名/列序/合并口径与打印代理 `Send-MixSheetToPrinter` 逐字一致 —— 「屏幕上看到的就是打出来的那张纸」。

  【这一页取代了什么(2026-12-02 的「单据式列表」)】
  上一版是 16 列的单据父行 + 物料子行(el-table 合并单元格)。用户现在要的是**纸面本身**:
  看数、对账、拍照留档都对着纸样来,不再另造一套列序。取数没变:列表仍走
  `GET /px/mix/records`(按**单据**分页),选中一张单后取 `GET /px/mix/doc`(纸面抬头 + 明细)。

  【为什么选中才取纸面】
  纸面 17 列里有 11 列是单据级(车间/配方版本号/工艺参数/签字),这些只有 `/px/mix/doc` 才齐;
  左列表只要"单号 + 日期 + 产品 + 行数"就能选单。按需取一张,列表翻页不被 17 列拖慢。

  【出纸(2026-12-07)】
  用户口径:「混料记录不是要导出,而是要打印,打印的大小就是 A4 纸横过来」
  ⇒ 工具栏那颗按钮从「导出」换成「打印」:点了就把**当前这张纸**按 A4 横向印出来
  (`business/print-formats.js#mixSheetHtml`,与打印代理 `Send-MixSheetToPrinter` 同一张纸、
  同一个 `@page{size:297mm 210mm}`),Excel 导出随之删掉(不留僵尸分支,见代码规范 E1)。
  走的是**浏览器打印层**(`core/panel/printChannel.js`):电脑端点一下就在**本机**出纸;
  打印站点那套是手机端「提交即自动打印」的机台代打,电脑端点按钮却跑去车间出纸会和人对不上。

  【权限】
  面板仍是 `WO_MIXING_LIST`(角色授权早就按它发过):列表 `view`。
  纸面接口 `/px/mix/doc` 后端已放宽为 `WO_MIXING_LIST` 或 `MIX_SCAN` 任一可见
  (见 MixScanController#doc)—— 只有记录查看权的岗位不该因为缺扫码作业权而看不了纸面;
  同一条口径也给了「记一次打印」(`/px/mix/printed`),能看这张纸就能打、就能留痕。
-->
<template>
  <div class="mr-page" :class="{ 'is-side-wide': sideWide }">
    <!-- ===== ① 左侧:单据选择(搜索 + 日期 + 列表 + 分页;可展开加宽) ===== -->
    <aside class="mr-side" :class="{ 'is-wide': sideWide }">
      <div class="mr-side-head">
        <span class="mr-side-title">{{ tt('单据选择') }}</span>
        <span class="mr-side-count">{{ totalSize }} {{ tt('张') }}</span>
        <el-button class="mr-side-expand" size="small" text :title="sideWide ? tt('收起') : tt('展开')"
                   @click="toggleWide">
          <el-icon><component :is="sideWide ? Fold : Expand" /></el-icon>
          <span>{{ sideWide ? tt('收起') : tt('展开') }}</span>
        </el-button>
      </div>
      <div class="mr-side-filter">
        <!-- 搜索:单据编号 / 工单号 / 产品 / 物料(回车即查,清空自动回到全部) -->
        <el-input v-model="keyword" size="small" clearable :prefix-icon="Search"
                  :placeholder="tt('主单号 / 记录号 / 配料批次号 / 工单 / 产品')"
                  @keyup.enter="search" @clear="search" />
        <!-- 日期:两个单日期框(区间控件 350px 起步,塞不进 268px 的窄栏,会顶出栏外) -->
        <div class="mr-side-dates">
          <el-date-picker v-model="dateFrom" type="date" value-format="YYYY-MM-DD" size="small"
                          :placeholder="tt('开始日期')" @change="search" />
          <span class="mr-side-dash">{{ tt('至') }}</span>
          <el-date-picker v-model="dateTo" type="date" value-format="YYYY-MM-DD" size="small"
                          :placeholder="tt('结束日期')" @change="search" />
        </div>
        <div class="mr-side-btns">
          <el-button size="small" type="primary" :loading="loading" @click="search">{{ tt('查询') }}</el-button>
          <el-button size="small" :disabled="loading" @click="reset">{{ tt('重置') }}</el-button>
        </div>
      </div>

      <el-alert v-if="error" class="mr-side-alert" type="error" :closable="false" show-icon
                :title="`${tt('加载失败')}：${error}`" />

      <div v-loading="loading" class="mr-side-list">
        <div v-if="!docs.length" class="mr-side-empty">
          {{ tt('没有符合条件的混料记录') }}
          <p class="mr-side-hint">{{ tt('可按 单据编号 / 工单号 / 产品 / 物料 搜索,或清空条件看全部') }}</p>
        </div>
        <div v-for="d in docs" :key="d['分组键'] || d['单据编号']"
             class="mr-doc" :class="{ 'is-active': isActive(d) }" @click="selectDoc(d)">
          <div class="mr-doc-top">
            <!-- 2026-12-09:现场认「配料批次号」(年月日+流水),内部混料单号作副行 -->
            <span class="mr-doc-no">{{ d['配料批次号'] || d['单据编号'] || tt('（未保存）') }}</span>
            <span v-if="Number(d['混料批次']) > 0" class="mr-doc-batch">{{ tt('第') }} {{ d['混料批次'] }} {{ tt('锅') }}</span>
            <el-tag size="small" :type="d['单据状态'] === '已保存' ? 'success' : 'warning'">
              {{ tt(d['单据状态'] || '') }}
            </el-tag>
          </div>
          <div class="mr-doc-sub" v-if="d.混料主单号">{{ d.混料主单号 }} · {{ d.单据编号 }}</div>
          <div class="mr-doc-sub">{{ docSubtitle(d) }}</div>
          <div class="mr-doc-meta">
            <span>{{ d['单据日期'] || '—' }}</span>
            <span class="mr-doc-qty">{{ qtyText(d['投料合计']) }}</span>
          </div>
        </div>
      </div>

      <div class="mr-side-foot">
        <el-pagination v-model:current-page="pageNo" size="small" background
                       layout="prev, pager, next" :page-size="PAGE_SIZE"
                       :total="totalSize" :pager-count="5" :disabled="loading"
                       @current-change="load" />
      </div>
    </aside>

    <!-- ===== ② 右侧:纸面(标题 + 文件编码 + 17 列表格) ===== -->
    <section class="mr-main">
      <div class="mr-toolbar">
        <div class="mr-head">
          <span class="mr-title">{{ tt('混料记录') }}</span>
          <span class="mr-sub">{{ tt('版式与《成型配料记录》(YJ-QR-147)纸面一致：左四列与右七列整单合并，中间六列一行一个物料') }}</span>
        </div>
        <div class="mr-controls">
          <span v-if="sheet" class="mr-picked">
            {{ tt('配料批次号') }} <b>{{ sheet['配料批次号'] || sheet['单据编号'] }}</b>
            <i v-if="sheet['单据编号'] && sheet['配料批次号'] !== sheet['单据编号']" class="mr-picked-no">
              {{ sheet['单据编号'] }}</i>
            · {{ tt('打印次数') }} {{ Number(sheet['打印次数'] || 0) }}
          </span>
          <!-- 出纸:按《成型配料记录》**A4 横向**印当前这张纸(2026-12-07 用户口径:不是导出,是打印) -->
          <el-button size="small" type="primary" plain :disabled="!sheet || printing" :loading="printing"
                     :title="tt('A4 横向打印当前这张纸')" @click="printSheet">
            <el-icon><Printer /></el-icon>
            <span>{{ tt('打印') }}</span>
          </el-button>
        </div>
      </div>

      <el-alert v-if="sheetError" class="mr-alert" type="error" :closable="false" show-icon
                :title="`${tt('加载失败')}：${sheetError}`" />

      <!-- 老单据说明:转速/物料水分/物料批次 是 2026-12-06 才开始的字段(按 保存时间 判定),
           改造前保存的单这几格必然是空的 —— 不说明的话看着就像"没数据/坏了" -->
      <div v-if="legacyNote" class="mr-legacy">{{ legacyNote }}</div>

      <div v-loading="sheetLoading" class="mr-paper-wrap">
        <div v-if="!sheet && !sheetLoading" class="mr-paper-empty">
          {{ tt('在左侧选一张混料单，这里就是它的《成型配料记录》纸面') }}
        </div>
        <div v-else-if="sheet" class="mr-paper">
          <div v-if="sheet.混料主单号" class="mr-pots">
            <b>{{ tt('混料主单号') }} {{ sheet.混料主单号 }}</b>
            <el-button v-for="pot in sheet.同单锅次" :key="pot.混料记录号" size="small"
                       :type="pot.混料记录号 === sheet.单据编号 ? 'primary' : 'default'"
                       :disabled="sheetLoading" @click="selectDoc({ 单据编号: pot.混料记录号 })">
              {{ tt('第') }} {{ pot.锅次 }} {{ tt('锅') }} · {{ pot.混料记录号 }}
            </el-button>
          </div>
          <div class="mr-paper-head">
            <span class="mr-paper-title">{{ tt(view.title) }}</span>
            <span class="mr-paper-code">{{ tt('文件编码') }} {{ view.code }}</span>
          </div>
          <table class="mr-sheet">
            <colgroup>
              <!-- 百分比列宽:纸面永远铺满整宽、不横向滚动(定宽会把右侧工艺参数挤出屏幕) -->
              <col v-for="c in view.columns" :key="c.key" :style="{ width: c.pct + '%' }" />
            </colgroup>
            <thead>
              <tr>
                <th v-for="(h, i) in view.heads" :key="i" :class="{ 'is-doc': view.columns[i].doc }">{{ h }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(cells, ri) in view.rowCells" :key="ri">
                <!-- 按 17 列原序逐格渲染:单据级列只在第一行出格子(带 rowspan,左侧四列 + 右侧七列跨到底) -->
                <template v-for="(cell, ci) in cells" :key="ci">
                  <td v-if="cell && cell.doc"
                      :rowspan="cell.rowspan"
                      :class="['mr-doc-cell', 'align-' + cell.align]">{{ cell.text }}</td>
                  <td v-else-if="cell"
                      :class="['mr-line-cell', 'align-' + cell.align, cell.key === '实投重量' ? 'mr-actual' : '']">{{ cell.text }}</td>
                </template>
              </tr>
            </tbody>
          </table>
          <div v-if="sheet.明细?.some(row => row.称量明细?.length)" class="mr-weights">
            <div v-for="row in sheet.明细" :key="row.物料编号">
              <b>{{ row.物料名 }} · {{ row.物料编号 }}</b>
              <MixWeighHistory :items="row.称量明细" :unit="row.单位" />
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
/**
 * 混料记录(WO_MIXING_LIST)—— 左侧单据选择 + 右侧纸面 17 列。
 *
 * 取数:`GET /px/mix/records`(按单据分页)→ 选中后 `GET /px/mix/doc`(纸面抬头 + 明细)。
 * 出纸:工具栏「打印」→ `business/print-formats.js#mixSheetHtml`(A4 横向)。
 * 纯逻辑(列契约 / rowspan / 单元格取值)在 `business/mixRecordRows.js`。
 */
import { computed, onActivated, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Expand, Fold, Printer, Search } from '@element-plus/icons-vue'
import request from '@core/request'
import MixWeighHistory from '@core/components/MixWeighHistory.vue'
import { canViewPanel } from '@core/auth/panelAccess'
// 浏览器打印层(全系统唯一的出纸通道):把待打印 HTML 挂进页面隐藏层 + window.print,
// 打完自动摘层 —— 不弹子窗口(2026-10-18 现场「打印后整页卡死」的教训,见该文件注释)。
import { printInPage } from '@core/panel/printChannel'
// 账号信息走应用外壳注入的上下文(core 层不许直接 import stores —— 见 core/request.js 的分层注释;
// 与 PanelxList.vue 的 `const { user } = useAppContext()` 同一写法)
import { useAppContext } from '@core/panel-runtime'
import { tt } from '@/i18n'
// 纸面 17 列的视图模型(列契约 / rowspan / 单元格取值)在 business 层,页面只做交互与请求
import { docSubtitle, qtyText, toSheetView } from '@/business/mixRecordRows'
// 出纸:版式与打印代理 `Send-MixSheetToPrinter` 同一张纸(A4 横向 297×210mm,17 列)
import { mixSheetHtml } from '@/business/print-formats'
import { buildMixSlipPayload } from '@/business/mixScan'

/** 面板码 = 混料记录(yj_panel 行;权限沿用它的 view) */
const PANEL = 'WO_MIXING_LIST'
/** 每页**单据**数(左侧列表;选中后才取纸面,所以这里只管选单不必很大) */
const PAGE_SIZE = 20
/** 左栏加宽态的本地记忆键(现场习惯:看长单号时展开,选完单收起) */
const WIDE_KEY = 'mes_mixRecord_sideWide'

const { user } = useAppContext()
const loading = ref(false)
const error = ref('')
const keyword = ref('')
/** 日期过滤:两个**单日期**框(区间控件起步 350px,塞不进窄栏 —— 见模板注释) */
const dateFrom = ref('')
const dateTo = ref('')
const pageNo = ref(1)
/** 左栏「展开/收起」(展开 430px,长单号与产品名不再被省略号截断) */
const sideWide = ref(readWide())

function readWide() {
  try { return localStorage.getItem(WIDE_KEY) === '1' } catch { return false }
}
function toggleWide() {
  sideWide.value = !sideWide.value
  try { localStorage.setItem(WIDE_KEY, sideWide.value ? '1' : '0') } catch { /* 隐私模式忽略 */ }
}
/** 服务端的候选总**单据**数 */
const totalSize = ref(0)
/** 左侧列表:本页单据 */
const docs = ref([])
/** 右侧:选中的纸面(`GET /px/mix/doc`) */
const sheet = ref(null)
const sheetLoading = ref(false)
const sheetError = ref('')
/** 当前选中的分组键(草稿没有单号 ⇒ 用后端下发的 分组键) */
const pickedKey = ref('')

/** 只看不改:没有该面板查看权限就别发请求(后端也会拦,这里只是别让它白屏) */
const canView = computed(() => canViewPanel({ isAdmin: user.isAdmin, visiblePanels: user.visiblePanels }, PANEL))
/** 正在出纸(浏览器打印对话框打开期间);打印是同步阻塞的,用它按住按钮别连点两张 */
const printing = ref(false)

/** 纸面视图模型(表头 + 按 17 列原序排好的格子,单据级列只在第一行带 rowspan) */
const view = computed(() => toSheetView(sheet.value, (k) => tt(k)))

/**
 * 老单据说明:`保存时间` 早于 **2026-12-06** 的单 —— 那天之前 转速 / 物料水分 / 物料批次
 * 这些列还不存在(迁移才建),纸面那几格空是**历史数据**,不解释一句现场就像"数据丢了"。
 *
 * <p>⚠ 2026-12-07 起**不能再用「确认人为空」当判据**:提交本来就不写确认人了
 * (改由「混料完成确认」发现场人签名),那样每张新单都会被误判成老单。
 */
const legacyNote = computed(() => {
  const s = sheet.value
  if (!s) return ''
  const saved = String(s['保存时间'] || '').trim()
  // 有明确的保存时间且不早于 2026-12-06 ⇒ 新单,不提示
  if (saved && saved >= '2026-12-06') return ''
  return tt('这张单保存于 2026-12-06 之前:转速 / 物料水分 / 物料批次')
    + tt(' 是之后才开始采集的字段,空白属于历史数据;「配方版本号」取该产品《混料物料清单》的表头版本,清单未维护时为空。新提交的单会自动带上这些值。')
    + ' ' + tt('「确认人」自 2026-12-07 起由「混料完成确认」扫码签名后填入。')
})

/** 一条列表项是否当前选中 */
function isActive(d) {
  const key = String(d['分组键'] || d['单据编号'] || '')
  return !!key && key === pickedKey.value
}

/** 取左侧列表的一页(页码即服务端页码) */
async function load(page = 1) {
  pageNo.value = Math.max(1, Number(page) || 1)
  if (!canView.value) { error.value = tt('没有该面板的查看权限'); docs.value = []; totalSize.value = 0; return }
  loading.value = true
  error.value = ''
  const from = String(dateFrom.value || '').trim()
  const to = String(dateTo.value || '').trim()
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
    // 翻到最后一页之后自动退回有内容的那一页,别停在空白页
    if (!docs.value.length && totalSize.value > 0 && pageNo.value > 1) {
      const last = Math.max(1, Math.ceil(totalSize.value / PAGE_SIZE))
      if (pageNo.value > last) return load(last)
    }
    // 换页/换条件后,右侧仍显示刚才那张单;它若已不在本页也不再重取(只是不再高亮)
  } catch (e) {
    docs.value = []
    totalSize.value = 0
    pickedKey.value = ''
    sheet.value = null
    error.value = e?.response?.data?.message || e?.message || tt('查询失败')
  } finally {
    loading.value = false
  }
}

/** 选中一张单 → 取它的纸面 */
async function selectDoc(d) {
  const no = String(d['单据编号'] || '').trim()
  pickedKey.value = String(d['分组键'] || (no ? 'N|' + no : ''))
  sheetError.value = ''
  if (!no) {
    // 兜底:2026-12-04 起后端 `GET /px/mix/records` **只返回已提交单据**(草稿不进混料记录),
    // 正常走不到这一支;留着是防"某张单没有单据编号"的异常数据把页面点崩。
    // (文案沿用旧串,不新增未翻译文案 —— 这一支实际不可达。)
    sheet.value = null
    sheetError.value = tt('这张是还没提交的草稿（没有混料单号），提交后才能看纸面')
    return
  }
  sheetLoading.value = true
  try {
    const res = await request.get('/px/mix/doc', { params: { docNo: no } })
    sheet.value = res?.data?.data || res?.data || null
  } catch (e) {
    sheet.value = null
    sheetError.value = e?.response?.data?.message || e?.message || tt('加载失败')
  } finally {
    sheetLoading.value = false
  }
}

function search() { load(1) }
function reset() {
  keyword.value = ''
  dateFrom.value = ''
  dateTo.value = ''
  load(1)
}

/**
 * 出纸:把**当前这张纸**按《成型配料记录》(YJ-QR-147)**A4 横向**印出来。
 *
 * <p>用户口径(2026-12-07):「混料记录不是要导出,而是要打印,打印的大小就是 A4 纸横过来」。
 *
 * <p>为什么用 {@link mixSheetHtml} 而不是把屏幕上这张表直接 `window.print()`:
 * 屏幕上那张表是**给屏看的**(百分比列宽、11px 字、左侧还有单据选择栏),而这张纸有自己的
 * 纸张与字号(`@page{size:297mm 210mm}`、7pt、一页 8 个物料续页)。两者共用同一份 17 列契约,
 * 所以「屏幕上看到的就是打出来的那张纸」仍然成立,但出纸必须走纸面那套版式。
 * 同一份 HTML 也是**打印代理在线时那张纸**的浏览器兜底版(见 print-formats.js 注释)。
 */
async function printSheet() {
  const s = sheet.value
  if (!s || printing.value) return
  const no = String(s['单据编号'] || '').trim()
  printing.value = true
  try {
    const payload = buildMixSlipPayload({ docNo: no, data: s })
    // 打印期间的 document.title = 打印页眉/另存 PDF 的默认文件名,用「纸名_单号」
    const ok = printInPage(`${String(s['标题'] || '成型配料记录')}_${no}`, mixSheetHtml(payload, (key) => tt(key)))
    if (!ok) {
      ElMessage.error(`${tt('打印失败')}：${no}`)
      return
    }
    ElMessage.success(`${tt('已调用本机打印')}：${no}`)
    // 出纸成功才留痕(打不成/浏览器拒了不该算一次)
    recordPrinted(no)
  } finally {
    printing.value = false
  }
}

/**
 * 记一次打印(`asp_print + 1`,与手机端补打印同一个接口)。
 *
 * <p>**永不抛错**:留痕是次要动作,不许因为它把"纸已经出来了"变成一条红色报错;
 * 失败只让工具栏上的「打印次数」停在旧值。成功则用服务端回来的次数就地刷新,不再整单重取。
 *
 * @param {string} no 混料单号
 */
async function recordPrinted(no) {
  if (!no) return
  try {
    const res = await request.post('/px/mix/printed', { 单据编号: no })
    const body = res?.data?.data || res?.data || {}
    const n = Number(body['打印次数'])
    if (sheet.value && Number.isFinite(n)) sheet.value['打印次数'] = n
  } catch (e) {
    console.warn('[MixRecordList] 打印留痕失败(不影响出纸):', e?.message || e)
  }
}

onMounted(() => load(1))

/**
 * keep-alive 下切回本页签时**重拉当前页**(与手机端列表页 onActivated 同一条理由):
 * 组件实例被缓存 ⇒ onMounted 只跑一次,不重拉就会一直显示上次进来时的数据。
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
  gap: 10px;
  padding: 12px 14px 14px;
  min-height: 100%;
  background: #f5f7fa;
  box-sizing: border-box;
  align-items: stretch;
}
/* ── 左:单据选择 ─────────────────────────────────────────────── */
.mr-side {
  width: 268px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 6px;
  padding: 10px;
  max-height: calc(100vh - 150px);
  /* 栏内一切控件都不许顶出栏外(2026-12-04 现场:区间日期控件撑破左栏,压到纸面区) */
  overflow: hidden;
  box-sizing: border-box;
}
/* 展开态:长单号 / 产品名 / 工单不再被省略号截断(点标题右侧「展开」切换,记在本地) */
.mr-side.is-wide { width: 430px; }
.mr-side.is-wide .mr-doc-sub { white-space: normal; overflow: visible; text-overflow: clip; line-height: 1.5; }
.mr-side-head { display: flex; align-items: center; gap: 6px; }
.mr-side-title { font-size: 14px; font-weight: 600; color: #303133; }
.mr-side-count { margin-left: auto; font-size: 12px; color: #909399; }
.mr-side-expand { padding: 2px 4px; font-size: 12px; color: #5b6b7c; }
.mr-side-expand .el-icon { margin-right: 2px; }
.mr-side-filter { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
/* 两个单日期框平分一行:区间控件(el-date-editor--daterange)默认 350px 起步,这里用 2×单位置 */
.mr-side-dates { display: flex; align-items: center; gap: 4px; min-width: 0; }
.mr-side-dates :deep(.el-date-editor) { flex: 1 1 0; min-width: 0; width: auto; }
.mr-side-dates :deep(.el-input__wrapper) { padding-left: 4px; padding-right: 4px; }
.mr-side-dates :deep(.el-input__inner) { font-size: 12px; }
.mr-side-dash { flex: none; font-size: 11px; color: #9aa4b0; }
.mr-side-btns { display: flex; gap: 6px; }
.mr-side-btns .el-button { flex: 1; }
.mr-side-alert :deep(.el-alert__title) { font-size: 12px; }
.mr-side-list { flex: 1; min-height: 120px; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 6px; }
.mr-side-empty { font-size: 12.5px; color: #9aa4b0; text-align: center; padding: 24px 0; }
.mr-side-hint { margin: 6px 0 0; font-size: 11.5px; color: #b3bcc6; line-height: 1.5; }
.mr-doc {
  border: 1px solid #ebeef5;
  border-radius: 6px;
  padding: 7px 9px;
  cursor: pointer;
  /* 只补间颜色类属性(项目红线:hover 不许过渡会回流的布局属性) */
  transition: background-color .15s, border-color .15s, box-shadow .15s;
  background: #fcfdfe;
}
.mr-doc:hover { border-color: #b6cdE6; background: #f5f9ff; }
.mr-doc.is-active { border-color: #1e6fb8; background: #eef6ff; box-shadow: inset 3px 0 0 #1e6fb8; }
.mr-doc-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.mr-doc-no { font-size: 13px; font-weight: 600; color: #1f2d3d; letter-spacing: .2px; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mr-doc-sub { font-size: 12px; color: #5b6b7c; margin-top: 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 第几锅(2026-12-09 分锅混料):同一工单行有多张单时靠它分先后 */
.mr-doc-batch {
  flex: none; padding: 0 5px; border-radius: 4px; font-size: 11px;
  color: #1e6fb8; background: #e8f2fd; white-space: nowrap;
}
.mr-doc-meta { display: flex; justify-content: space-between; gap: 6px; font-size: 11.5px; color: #9aa4b0; margin-top: 3px; }
.mr-doc-qty { color: #1e6fb8; font-weight: 600; flex: none; }
.mr-side-foot { display: flex; justify-content: center; overflow-x: auto; }

/* ── 右:纸面 ─────────────────────────────────────────────────── */
.mr-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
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
.mr-controls { display: flex; align-items: center; gap: 10px; }
.mr-picked { font-size: 12.5px; color: #46586e; }
.mr-picked b { color: #1e6fb8; }
.mr-picked-no { margin-left: 4px; font-style: normal; font-size: 11.5px; color: #9aa4b0; }
.mr-controls .el-button { margin-left: auto; }
.mr-alert :deep(.el-alert__title) { font-size: 12.5px; }
/* 老单据说明条:淡黄底,提示"这几格空是历史数据,不是坏了" */
.mr-legacy {
  font-size: 12.5px;
  line-height: 1.6;
  color: #8a6d1f;
  background: #fdf6e3;
  border: 1px solid #f2e2b8;
  border-radius: 6px;
  padding: 7px 12px;
}
.mr-paper-wrap {
  flex: 1;
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 6px;
  padding: 14px 16px;
  overflow: auto;
  min-height: 360px;
}
.mr-paper-empty { font-size: 13px; color: #9aa4b0; text-align: center; padding: 60px 0; }
/* 左栏展开(430px)后纸面区只剩 ≈800px:这时不压缩 17 列(压到 47px/列会惨不忍睹),
   改成纸面保持可读宽度、在自己的容器里横向滚动 —— 收起左栏即恢复"一屏 17 列" */
.mr-page.is-side-wide .mr-paper { min-width: 980px; }
.mr-paper-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 8px; }
.mr-paper-title { font-size: 17px; font-weight: 700; color: #1f2d3d; letter-spacing: 1px; }
.mr-paper-code { font-size: 12px; color: #606266; }
/* 纸面表格:与打印代理同一套视觉(细黑框、表头浅灰、格子居中/数字右对齐) */
.mr-sheet {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  /* 17 列要塞进 ≈1000px:字号压到 11px、内边距 3px —— 单号(PL2612040001)与批号(10 位)才不会拦腰折断 */
  font-size: 11px;
  color: #1f2d3d;
  border: 1px solid #303133;
}
.mr-sheet th,
.mr-sheet td {
  border: 1px solid #303133;
  padding: 3px;
  /* 只在**词边界**折行(时间「2026-12-06 08:31」按空格折两行,别把 08:3 / 1 劈开) */
  word-break: normal;
  overflow-wrap: break-word;
  vertical-align: middle;
  height: 24px;
}
.mr-sheet th { background: #f2f4f7; font-weight: 600; font-size: 10.5px; text-align: center; }
.mr-pots, .mr-weights { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 13px; }
.mr-pots { margin-bottom: 16px; }
.mr-pots .el-button { margin: 0; }
.mr-weights { margin-top: 16px; align-items: start; gap: 16px; }
.mr-weights > div { flex: 1 1 180px; padding: 10px; background: var(--el-fill-color-light); }
.mr-sheet .align-right { text-align: right; white-space: pre-line; }
.mr-sheet .align-center { text-align: center; }
.mr-sheet .align-left { text-align: left; }
.mr-doc-cell { text-align: center; font-weight: 600; }
.mr-line-cell { text-align: left; }
/* 实投重量(电子秤读的那一格)是这张单的主角:加粗,与应投一眼分开 */
.mr-sheet .mr-actual { font-weight: 700; }
</style>
