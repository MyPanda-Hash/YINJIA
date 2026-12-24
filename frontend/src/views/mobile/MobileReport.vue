<template>
  <div class="mp">
    <div class="mp-top">
      <div class="mp-head">
        <span class="mp-title">{{ tt('工序报工') }}</span>
        <span v-if="baseUrl" class="mp-base" :title="baseUrl">{{ baseUrl }}</span>
      </div>
      <span class="mp-sub">{{ tt('扫工单或灌料框标 → 选工序 → 填数量 → 提交') }}</span>
    </div>

    <div v-if="errText" class="mp-err mp-err-top">{{ errText }}</div>

    <div class="mp-body">
      <div class="mp-left">
        <!-- ① 工单 -->
        <section class="mp-card">
          <div class="mp-sec">
            <span>{{ tt('生产工单') }}</span>
            <span v-if="wo" class="mp-tag">{{ tt('已选') }}</span>
          </div>
          <div class="mp-row">
            <el-input
              ref="woInput"
              v-model="woText"
              :disabled="busy"
              :placeholder="tt('工单号或灌料框标')"
              size="large"
              clearable
              @clear="applyScan('')"
              @keyup.enter="applyScan(woText)"
            />
            <el-button size="large" :disabled="busy" :loading="woLoading" @click="applyScan(woText)">{{ tt('查询') }}</el-button>
            <el-button v-if="nativeScan" size="large" :disabled="busy" @click="scanInto">{{ tt('扫码') }}</el-button>
          </div>

          <div v-if="scanPending" class="mp-warn">{{ tt('扫码内容已更改，请先查询') }}</div>
          <div v-if="wo" class="mp-wo">
            <div class="mp-wo-no">
              {{ wo.工单号 }}<span class="mp-tag">#{{ wo.工单行号 }}</span>
            </div>
            <div v-if="selection.frameQr" class="mp-binding" role="status">
              <strong>{{ tt('已绑定碳棒批次') }} {{ selection.碳棒批次 }}</strong>
              <div>{{ tt('配料批次号') }} {{ selection.配料批次号 }}</div>
              <div>{{ tt('扫新框标换批，扫工单码解除绑定') }}</div>
            </div>
            <div class="mp-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ wo.物料编码 || '—' }}</b></div>
            <div class="mp-kv"><span>{{ tt('产品') }}</span><b>{{ wo.产品名称 || '—' }}</b></div>
            <div class="mp-kv"><span>{{ tt('规格') }}</span><b>{{ wo.规格型号 || '—' }}</b></div>
            <div class="mp-kv"><span>{{ tt('生产线') }}</span><b>{{ wo.生产线 || '—' }}</b></div>
            <!-- 工艺路线:工序不是固定的三道,而是由这张工单的路线决定(不同产品可绑不同路线) -->
            <div class="mp-kv">
              <span>{{ tt('工艺路线') }}</span>
              <b>{{ wo.工艺路线 || tt('默认路线') }} · {{ ops.length }} {{ tt('道工序') }}</b>
            </div>
            <div class="mp-kv"><span>{{ tt('排产数量') }}</span><b class="num">{{ fmt(wo.排产数量) }}</b></div>
            <!-- 当前工序 / 完工状态:报工提交后由后端推进,这里读的是工单行的实时值 -->
            <div class="mp-kv">
              <span>{{ tt('当前工序') }}</span>
              <b class="mp-cur">{{ wo.当前工序 ? tt(wo.当前工序) : '—' }}</b>
            </div>
            <div class="mp-kv"><span>{{ tt('完工状态') }}</span><b>{{ tt(wo.完工状态 || '—') }}</b></div>
            <div class="mp-kv"><span>{{ tt('报工人') }}</span><b>{{ reporterName || '—' }}</b></div>
          </div>
          <!-- 品质提示(2026-12-04 用户口径):出货检验判不合格后**只告知、不阻断** ——
               扫码/查完工单时弹窗问「是否继续生产」,页面里常驻这条提示;不良品按不合格品处理单处理。 -->
          <div v-if="wo && ngItems.length" class="mp-ng">
            <div class="mp-ng-head">{{ tt('品质提示') }}：{{ tt('已被判定为不合格') }}</div>
            <div v-for="(n, i) in ngItems" :key="i" class="mp-ng-line">
              <b>{{ tt(n.label) }}</b> {{ n.docNo }}
              <template v-if="Number(n.ngQty) > 0"> · {{ tt('不合格数量') }} <b>{{ fmt(n.ngQty) }}</b></template>
              <template v-if="n.disposeNo"> · {{ tt('不合格品处理单') }} {{ n.disposeNo }}<template v-if="n.disposeStatus">（{{ tt(n.disposeStatus) }}）</template></template>
            </div>
            <div class="mp-ng-tip">{{ tt('系统不阻断报工：确认继续生产后照常提交，不良品按不合格品处理单处理。') }}</div>
          </div>
          <div v-if="!wo" class="mp-hint">{{ tt('扫灌料框标可自动关联工单行和碳棒批次') }}</div>
        </section>

        <!-- ② 工序 + 数量 -->
        <section v-if="wo" class="mp-card">
          <div class="mp-sec">
            {{ tt('报工') }}
            <span v-if="pickedOp" class="mp-tag">{{ tt(opLabel(pickedOp)) }}</span>
          </div>

          <div v-if="selection.frameQr" class="mp-scope">{{ tt('工序数量按工单行合计，请填写本批实际数量') }}</div>
          <div class="mp-ops" :class="{ 'mp-ops--many': ops.length > 3 }">
            <button
              v-for="op in ops"
              :key="op.工序"
              type="button"
              :aria-pressed="pickedOp === op.工序"
              :disabled="busy"
              class="mp-op"
              :class="{ 'is-active': pickedOp === op.工序, 'is-done': Number(op.已报工) >= Number(op.计划数量) && Number(op.计划数量) > 0 }"
              @click="pickOp(op)"
            >
              <span class="mp-op-name">{{ tt(opLabel(op.工序)) }}</span>
              <span class="mp-op-label">{{ tt('已报工') }}</span>
              <b class="mp-op-done">{{ fmt(op.已报工) }}</b>
              <span class="mp-op-bar"><i :style="{ width: pct(op) + '%' }"></i></span>
              <span class="mp-op-flow"><span class="mp-op-lb">{{ tt('计划量') }}</span> <span>{{ fmt(op.计划数量) }}</span></span>
              <span class="mp-op-flow"><span class="mp-op-lb">{{ tt('可报') }}</span> <span>{{ fmt(leftOf(op)) }}</span></span>
              <span v-if="Number(op.待审核) > 0" class="mp-op-pending">{{ tt('待审') }} {{ fmt(op.待审核) }}</span>
            </button>
            <!-- 台账为空 = 该工单行还没预排产(工序任务由「快速排产 → 预排全程线」按工艺路线生成),
                 不是"固定三道"。这里要说清下一步去哪,而不是丢一句"没有台账"。 -->
            <div v-if="!ops.length" class="mp-empty">
              <div>{{ tt('该工单行还没有工序台账(没预排产)') }}</div>
              <div class="mp-empty-sub">{{ tt('请先到「快速排产」把该工单行排入产线:系统会按产品的工艺路线生成工序') }}</div>
            </div>
          </div>

          <div v-if="selectedCap && !selectedCap.isFirst" class="mp-upstream">
            <span>{{ tt('上道已报工') }} · {{ tt(opLabel(selectedCap.prevOp)) }}</span>
            <b>{{ fmt(selectedCap.prevReported) }}</b>
          </div>

          <div class="mp-row mp-qty">
            <span class="mp-qty-label">{{ tt('完工数量') }}</span>
            <el-input-number v-model="qty" :disabled="busy" :min="0" :precision="4" :step="1" size="large"
              controls-position="right" @click="resetReportQty" />
            <span class="mp-qty-unit">{{ wo ? wo.计量单位 : '' }}</span>
          </div>

          <div v-if="picked?.报工上限 != null" class="mp-hint">
            {{ tt('可加工量') }} {{ fmt(picked.可加工量) }} ·
            {{ tt('允许超产比例') }} {{ fmt(picked.允许超产比例) }}% ·
            {{ tt('累计报工上限') }} {{ fmt(picked.报工上限) }} ·
            {{ tt('本次最多可报') }} {{ fmt(leftOf(picked)) }}
          </div>

          <!-- 组装物料(2026-11-01 用户口径):只有「组装」工序有 BOM —— 选中组装时才显示
               当前工单产品对应的组装物料清单;其它工序与此无关,不显示。 -->
          <div v-if="showAsmBom" class="mp-bom">
            <div class="mp-bom-head">
              <span class="mp-bom-title">{{ tt('组装物料') }}</span>
              <span v-if="asmBom && asmBom.BOM编号" class="mp-bom-doc">
                {{ asmBom.BOM编号 }}<template v-if="asmBom.版本号"> · {{ asmBom.版本号 }}</template>
              </span>
            </div>
            <div v-if="!bomRows.length" class="mp-empty">{{ tt('该产品还没有维护组装BOM') }}</div>
            <table v-else class="mp-bom-tbl">
              <thead>
                <tr>
                  <th>{{ tt('子件编码') }}</th>
                  <th>{{ tt('子件名称') }}</th>
                  <th class="num">{{ tt('标准用量') }}</th>
                  <th class="num">{{ tt('本次需求') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(r, i) in bomRows" :key="i">
                  <td class="mono">{{ r.子件编码 }}</td>
                  <td>
                    {{ r.子件名称 || '—' }}
                    <span v-if="r.子件规格" class="mp-bom-spec">{{ r.子件规格 }}</span>
                  </td>
                  <td class="num">{{ fmt(r.标准用量) }}<span v-if="r.计量单位" class="mp-bom-uom">{{ r.计量单位 }}</span></td>
                  <td class="num">{{ fmt(r.本次需求) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-if="selection.frameQr" class="mp-bound-batch">{{ tt('碳棒批次') }} {{ selection.碳棒批次 }}</div>
          <div class="mp-row mp-submit">
            <el-button type="primary" size="large" :disabled="!canSubmit" :loading="saving" @click="submit">
              {{ tt('提交报工') }}
            </el-button>
          </div>
          <!-- 提交按钮下方提示(2026-11-13):不再只在"不能提交"时出现 —— 填超了也立刻提示
               「本次最多可报 X」,让人先看到;真点提交才弹窗讲算式(弹窗见文件尾)。 -->
          <div v-if="picked && submitHint" class="mp-warn">{{ submitHint }}</div>
        </section>
      </div>

      <div v-if="mayReport" class="mp-right">
        <!-- ③ 未选单看今日全员，选单后按当前工单行和所选工序显示逐笔明细。 -->
        <section class="mp-card">
          <div class="mp-sec">
            <span>
              {{ personalOnly ? tt('我的今日报工') : wo ? tt('工单报工记录') : tt('今日全员报工') }}
              <template v-if="wo && pickedOp"> · {{ tt(opLabel(pickedOp)) }}</template>
            </span>
            <span class="mp-sec-num">{{ visibleReports.length }}</span>
            <el-button class="mp-refresh" link type="primary" :loading="reportsLoading"
                       :disabled="busy || scanPending" @click="refreshReports">{{ tt('刷新') }}</el-button>
          </div>
          <div v-if="reportsError" class="mp-empty" role="alert">{{ tt('未能加载报工记录，请刷新') }}</div>
          <div v-else-if="!visibleReports.length && !reportsLoading && !woLoading" class="mp-empty">
            <template v-if="wo && pickedOp">{{ personalOnly ? tt('今天我还没有在本工序报工') : tt('本工序还没有报工记录') }}</template>
            <template v-else>{{ wo && !personalOnly ? tt('该工单行还没有报工记录') : tt('今天还没有报工记录') }}</template>
          </div>
          <div v-for="group in reportGroups" :key="group.key" class="mp-group">
            <div class="mp-group-head">
              <b>{{ group.wo }} #{{ group.line }}</b>
              <el-button v-if="!wo" link type="primary" :disabled="busy" @click="openGroup(group)">{{ tt('查看工单') }}</el-button>
            </div>
            <div v-if="!wo && group.totals.length" class="mp-totals">
              <span>{{ tt('已报工') }}</span>
              <span v-for="item in group.totals" :key="item.key">{{ tt(opLabel(item.op)) }} <b>{{ fmt(item.qty) }}</b> {{ item.unit }}</span>
            </div>
            <div v-for="r in group.rows" :key="r.id" class="mp-line">
              <div class="mp-line-main">
                <div class="mp-line-name">
                  <strong>{{ r.报工人 || '—' }}</strong>
                  <span>{{ tt(opLabel(r.工序)) }}</span>
                  <span><b>{{ fmt(r.报工数量) }}</b> {{ r.计量单位 || wo?.计量单位 }}</span>
                </div>
                <div v-if="r.报工单号" class="mp-line-meta">{{ r.报工单号 }}</div>
                <div v-if="r.碳棒批次" class="mp-line-meta">{{ tt('碳棒批次') }} {{ r.碳棒批次 }}</div>
                <div class="mp-line-meta mp-line-time">
                  <span v-if="wo && r.单据日期">{{ r.单据日期.slice(0, 10) }}</span>
                  <span v-if="r.报工时间">{{ r.报工时间 }}</span>
                  <span>{{ r.完工状态 === 'Y' ? tt('已审核') : tt('待审核') }}</span>
                </div>
              </div>
              <el-button v-if="mayReport && r.requestId" type="danger" plain :disabled="busy || scanPending"
                         @click="withdrawRow = r">{{ tt('撤回') }}</el-button>
            </div>
          </div>
        </section>
      </div>
    </div>

    <el-dialog :model-value="!!withdrawRow" :title="tt('撤回这笔报工？')" class="mp-cap-dlg mp-withdraw"
               width="92%" align-center append-to-body :close-on-click-modal="false"
               :show-close="!withdrawing" :close-on-press-escape="!withdrawing" @close="closeWithdrawal">
      <div v-if="withdrawRow" class="mp-cap">
        <div class="mp-cap-line">{{ withdrawRow.工单号 }} #{{ withdrawRow.工单行号 }}</div>
        <div class="mp-cap-line">{{ withdrawRow.报工单号 }} · {{ withdrawRow.报工时间 }}</div>
        <div v-if="withdrawRow.碳棒批次" class="mp-cap-line">{{ tt('碳棒批次') }} {{ withdrawRow.碳棒批次 }}</div>
        <div class="mp-cap-big">
          {{ tt(opLabel(withdrawRow.工序)) }}
          <b class="mp-cap-max mp-cap-over">{{ fmt(withdrawRow.报工数量) }}</b>
          {{ withdrawRow.计量单位 }}
        </div>
        <div v-if="withdrawError" role="alert" class="mp-cap-line mp-cap-over">{{ withdrawError }}</div>
        <div v-else class="mp-cap-line">{{ tt('撤回后将扣回这笔完工数量，需重新报工。') }}</div>
        <div v-if="needsBatchChange(selection, withdrawRow)" class="mp-cap-line mp-cap-over">
          {{ tt('撤回不会切换批次，重报前请扫原框标或工单码') }}
        </div>
      </div>
      <template #footer>
        <div class="mp-cap-actions">
          <el-button size="large" :disabled="withdrawing" @click="closeWithdrawal">{{ withdrawError ? tt('知道了') : tt('取消') }}</el-button>
          <el-button v-if="!withdrawError" size="large" type="danger" :loading="withdrawing"
                     @click="withdraw">{{ tt('确认撤回') }}</el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 报工超量弹窗(2026-11-13 用户口径:「当前这个报工提示不明确,实现一个弹窗提示;手机端适配手机比例;
         文案简洁明了;指出当前工序的可报工数量依赖于上一个工序,不能超出当前的值」)───────────────
         口径:用户填超了**不直接提交**,弹窗把三件事讲完就够 ——
           ① 本次最多可报 X(大数字);
           ② 你填了 Y(超出 Z);
           ③ 显示累计上限和已报数量，后道同时显示上道流入量。
         手机适配:弹窗宽度 92% / 最大 420px、大字号大按钮;样式放在下方**非 scoped** 的 .mp-cap-dlg 里
         (el-dialog 是 append-to-body,scoped 样式够不到)。 -->
    <el-dialog v-model="cap.visible" :title="tt('报工数量超出可报上限')" class="mp-cap-dlg" width="92%"
               align-center :close-on-click-modal="false" append-to-body>
      <div class="mp-cap">
        <div class="mp-cap-big">
          <span class="mp-cap-lb">{{ tt('本次最多可报') }}</span>
          <b class="mp-cap-max">{{ fmt(cap.max) }}</b>
          <span class="mp-cap-unit">{{ wo ? wo.计量单位 : '' }}</span>
        </div>
        <div class="mp-cap-line">
          {{ tt('你填了') }} <b>{{ fmt(cap.qty) }}</b>（{{ tt('超出') }} <b class="mp-cap-over">{{ fmt(cap.overBy) }}</b>）
        </div>
        <div class="mp-cap-formula">
          {{ tt('累计报工上限') }} {{ fmt(cap.limit) }} · {{ tt('本道已报') }} {{ fmt(cap.reported) }}
        </div>
        <div v-if="!cap.isFirst" class="mp-cap-tip">
          {{ tt('上道折算流入量') }} {{ fmt(cap.avail) }}（{{ tt(opLabel(cap.prevOp)) }}）
        </div>
      </div>
      <template #footer>
        <div class="mp-cap-actions">
          <el-button size="large" @click="cap.visible = false">{{ tt('知道了') }}</el-button>
          <el-button size="large" type="primary" @click="applyCapMax">
            {{ tt('改为') }} {{ fmt(cap.max) }}
          </el-button>
        </div>
      </template>
    </el-dialog>

    <!-- 其它提交失败:一句人话(不再把后端一长串原文挂到页面顶部) -->
    <el-dialog v-model="errDlg.visible" :title="tt('报工未提交成功')" class="mp-cap-dlg" width="92%"
               align-center append-to-body>
      <div class="mp-cap">
        <div class="mp-cap-line mp-cap-reason">{{ errDlg.text }}</div>
        <div class="mp-cap-tip">{{ tt('请稍后重试;仍不行就到「工序报工单」手工开单。') }}</div>
      </div>
      <template #footer>
        <div class="mp-cap-actions">
          <el-button size="large" type="primary" @click="errDlg.visible = false">{{ tt('知道了') }}</el-button>
        </div>
      </template>
    </el-dialog>
    <!-- 品质不合格弹窗(2026-12-04 用户口径):「扫码准备报工的时候出现弹窗提示被出货检验（功能）
         判定为不合格,是否继续生产？」⇒ **只提示不阻断**:点「继续报工」照常选工序/填数量/提交;
         点「先不报」只是关掉弹窗,页面仍可操作。同一工单行只在本次页面里弹一次。 -->
    <el-dialog v-model="ngDlg.visible" :title="tt('品质提示：出货检验判定不合格')" class="mp-cap-dlg mp-ng-dlg"
               width="92%" align-center :close-on-click-modal="false" append-to-body>
      <div class="mp-cap">
        <div class="mp-cap-line">{{ tt('该生产工单行已被检验判定为不合格：') }}</div>
        <div v-for="(n, i) in ngItems" :key="i" class="mp-ng-dlg-row">
          <b>「{{ tt(n.label) }}」{{ n.docNo }}</b>
          <div class="mp-ng-dlg-sub">
            <template v-if="Number(n.ngQty) > 0">{{ tt('不合格数量') }} {{ fmt(n.ngQty) }} · </template>{{ n.date }}
            <template v-if="n.disposeNo"><br>{{ tt('不合格品处理单') }} {{ n.disposeNo }}<template v-if="n.disposeStatus">（{{ tt(n.disposeStatus) }}）</template></template>
          </div>
        </div>
        <div class="mp-cap-tip">{{ tt('是否继续生产？系统不阻断报工；不良品请按不合格品处理单处理。') }}</div>
      </div>
      <template #footer>
        <div class="mp-cap-actions">
          <el-button size="large" @click="ngDlg.visible = false">{{ tt('先不报，返回查看') }}</el-button>
          <el-button size="large" type="primary" @click="continueAfterNg">{{ tt('继续报工') }}</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, nextTick, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { forgetWithdrawnReport, reportRetry } from '@/business/workReportRetry'
import { canDo } from '@/core/auth/panelAccess'
import request from '@core/request'
import { tt } from '@/i18n'
import { reportScan, reportSelection, needsBatchChange } from './mobileReportScan'
import { focusScanNow } from '@/business/scanFocus'
import { leftOf, defaultReportQty, reportCapInfo, isOverCapMessage, conciseReportError } from '@/business/reportCap'
import { useUserStore } from '@/stores/user'
import { groupReports, reportsForSelection } from './mobileReportGroups'

const userStore = useUserStore()
/** 报工人 = 登录扫码人(与生产领料的「领用人」同一口径) */
const reporterName = computed(() => String(userStore.realName || '').trim())

const woInput = ref(null)
const woText = ref('')
const wo = ref(null)
const selection = ref(null)
const scanPending = computed(() => !!selection.value && woText.value.trim() !== selection.value.input)
const woLoading = ref(false)
const ops = ref([])
const reports = ref([])
const personalOnly = ref(false)
const pickedOp = ref('')
const visibleReports = computed(() => reportsForSelection(reports.value, wo.value, pickedOp.value))
const reportGroups = computed(() => groupReports(visibleReports.value))
const qty = ref(0)
function resetReportQty({ target }) {
  if (!(target instanceof HTMLInputElement) || target.disabled) return
  // 同步清掉数字控件未失焦的编辑值，连续点按也能直接重输。
  target.value = '0'
  target.dispatchEvent(new Event('change', { bubbles: true }))
  nextTick(() => target.select())
}
const saving = ref(false)
const mayReport = computed(() => canDo(userStore, 'MOBILE_REPORT', 'report'))
const reportsLoading = ref(false)
const reportsError = ref(false)
const withdrawRow = ref(null)
const withdrawing = ref(false)
const withdrawError = ref('')
const busy = computed(() => woLoading.value || saving.value || !!withdrawRow.value || withdrawing.value)
const errText = ref('')
/** 报工超量弹窗(2026-11-13 用户口径「提示不明确 ⇒ 弹窗 + 手机适配 + 文案简洁」):
 *  字段全部来自纯函数 business/reportCap.js 的 reportCapInfo,组件只负责显示。 */
const cap = ref({ visible: false, op: '', prevOp: '', isFirst: true, plan: 0, avail: 0, reported: 0, max: 0, qty: 0, over: false, overBy: 0 })
/** 其它提交失败弹窗(一句人话;不再把后端长原文挂横幅) */
const errDlg = ref({ visible: false, text: '' })
/** 品质提示(2026-12-04 用户口径):后端 /workReport/context 下发的「质检不合格」——
 *  该工单行的出货检验(功能/表观)或首件已判**不合格**时,扫码报工先弹窗问「是否继续生产」。
 *  **只提示不阻断**:报工闸门不看这个字段,点「继续报工」照常提交;不良品按不合格品处理单处理。 */
const ngItems = ref([])
const ngDlg = ref({ visible: false })
/** 同一次扫码(工单号#行号)只弹一次;报工后刷新同一行不再重复打扰 */
const ngWarned = new Set()
/** 组装物料清单(2026-11-01):后端 /workReport/context 按工单行产品下发的 bs_asm_bom 内容;
 *  只有「组装」工序才有 BOM,其它工序与此无关 ⇒ 仅当选中的工序=组装 时才展示。 */
const asmBom = ref(null)

const fmt = (n) => {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000)
}
const pct = (op) => {
  const plan = Number(op.计划数量) || 0
  const done = Number(op.已报工) || 0
  if (plan <= 0) return 0
  return Math.min(100, Math.round((done / plan) * 100))
}
/** 工序中文名(库里就是「成型/切炭/组装」;切炭不要写成"切碳") */
function opLabel(name) {
  return String(name || '').trim() || '—'
}

const picked = computed(() => ops.value.find((o) => o.工序 === pickedOp.value) || null)
/** 只有选中「组装」工序才显示组装物料清单(其它工序的 BOM 与组装无关 —— 用户口径 2026-11-01) */
const showAsmBom = computed(() => !!wo.value && String(pickedOp.value || '').trim() === '组装')
/** 组装物料行 + 本次需求 = 标准用量 × 完工数量(随数量输入实时联动) */
const bomRows = computed(() => {
  const rows = Array.isArray(asmBom.value?.行) ? asmBom.value.行 : []
  const q = Number(qty.value) || 0
  return rows.map((r) => ({
    ...r,
    本次需求: Math.round((Number(r.标准用量) || 0) * q * 10000) / 10000,
  }))
})
const canSubmit = computed(() => mayReport.value && !!wo.value && !!picked.value && Number(qty.value) > 0
  && !busy.value && !scanPending.value && !(selection.value.frameQr && reportsError.value))
const selectedCap = computed(() => reportCapInfo(ops.value, pickedOp.value, qty.value))
const submitHint = computed(() => {
  const info = selectedCap.value
  if (!info) return tt('请先选择工序')
  if (info.max <= 0 || info.over) return tt('本次最多可报') + ' ' + fmt(info.max)
  return info.qty > 0 ? '' : tt('请填写完工数量')
})

/** 「改为 X」:把完工数量改成可报上限(不自动提交,让人自己再确认一次) */
function applyCapMax() {
  qty.value = Math.round((Number(cap.value.max) || 0) * 10000) / 10000
  cap.value.visible = false
}
/** 其它提交失败:弹窗给一句人话 */
function openErrorDialog(text) {
  errDlg.value = { visible: true, text: String(text || '').trim() || tt('提交报工失败') }
}

// 只翻译固定错误提示，保留包含业务单号等动态内容的原始消息。
function frameError(msg) {
  return ['请扫描有效的灌料框标', '灌料框标无效或工单行已变更，请重新扫码', '灌料框标与报工工单行不符，请重新扫码']
    .includes(msg) ? tt(msg) : msg
}

/** 扫码桥:两个安卓壳都注入 window.YjNative(自研 ZXing),网页版没有 */
const nativeScan = typeof window !== 'undefined' && !!(window.YjNative && window.YjNative.scan)
const baseUrl = (() => {
  try { return (window.YjNative && window.YjNative.getBaseUrl && window.YjNative.getBaseUrl()) || '' } catch { return '' }
})()
function applyScan(code) {
  if (busy.value) return
  const input = String(code ?? '').trim()
  const target = reportScan(input)
  return loadWo({ ...target, input })
}

function scanInto() {
  if (window.YjNative && typeof window.YjNative.scan === 'function') {
    try {
      window.YjNative.scan()
    } catch (e) {
      errText.value = tt('调不起相机,请改用输入框扫码枪或手工输入')
    }
  }
}

onMounted(() => {
  loadToday()
  nextTick(() => woInput.value?.focus?.())
  window.__yjScanResult = (code, ok) => {
    if (ok && code) applyScan(code)
  }
})

onBeforeUnmount(() => {
  try { delete window.__yjScanResult } catch (e) { /* ignore */ }
})

let queryVersion = 0
async function loadToday() {
  if (!mayReport.value) return
  const version = ++queryVersion
  reportsLoading.value = true
  reportsError.value = false
  try {
    let legacy = false
    const res = await request.get('/px/workReport/today').catch(e => {
      // 热更新前端连接旧版服务时，仍须标明只看到了本人记录。
      if (e.response?.status !== 404) throw e
      legacy = true
      return request.get('/px/workReport/mine')
    })
    if (res.code !== 200 || !Array.isArray(res.data)) throw new Error()
    if (version === queryVersion) {
      personalOnly.value = legacy
      reports.value = res.data
    }
  } catch {
    if (version === queryVersion) reportsError.value = true
  } finally {
    if (version === queryVersion) reportsLoading.value = false
  }
}

function openGroup(group) {
  loadWo({ woNo: group.wo, line: group.line })
}

function refreshReports() {
  if (!wo.value) return loadToday()
  return loadWo(selection.value, '', true)
}

function closeWithdrawal() {
  if (withdrawing.value) return
  withdrawRow.value = null
  withdrawError.value = ''
}

async function withdraw() {
  const row = withdrawRow.value
  if (!mayReport.value || !row || withdrawing.value || withdrawError.value) return
  withdrawing.value = true
  try {
    const { requestId, id, 报工单号 } = row
    const res = await request.post('/px/workReport/withdraw', { requestId, id, 报工单号 })
    if (res.code !== 200) throw new Error(res.message)
    forgetWithdrawnReport(requestId)
    withdrawRow.value = null
    reports.value = reports.value.filter(r => r.id !== id)
    // 同一工单行会列出多个批次。撤回别批记录不替换扫码绑定，也不预填重报工序或数量。
    if (needsBatchChange(selection.value, row)) {
      ElMessage.success(tt('已撤回，重报前请扫原框标或工单码'))
      qty.value = 0
      await refreshReports()
    } else {
      ElMessage.success(tt('报工已撤回，请填写正确数量重新报工'))
      await loadWo(selection.value || { woNo: row.工单号, line: row.工单行号 }, row.工序)
    }
  } catch (e) {
    const msg = e?.response?.data?.message || e?.message || ''
    if (msg.includes('超过可加工量')) withdrawError.value = tt('后道工序已使用这笔数量，请先撤回后道报工。')
    else if (msg.includes('入库')) withdrawError.value = tt('这笔报工已关联入库，请先联系仓库核对入库单。')
    else if (msg.includes('检验')) withdrawError.value = tt('关联检验单已生效，请先联系品质人员核对。')
    else if (msg.includes('已结案')) withdrawError.value = tt('工单已结案，请先联系生产主管。')
    else withdrawError.value = tt('未能确认撤回，请刷新核对报工记录。')
  } finally {
    withdrawing.value = false
  }
}

async function loadWo(target, correctionOp = '', refresh = false) {
  if (woLoading.value || withdrawRow.value) return
  ++queryVersion
  reportsLoading.value = refresh
  reportsError.value = false
  const { woNo, line, frameQr, input = woNo } = target
  errText.value = ''
  if (!refresh) {
    woText.value = input
    wo.value = null
    selection.value = null
    ops.value = []
    reports.value = []
    pickedOp.value = ''
    qty.value = 0
    asmBom.value = null
    ngItems.value = []
  }
  if (!woNo && !frameQr) {
    if (input) errText.value = tt('这个码里没有工单号')
    loadToday()
    return
  }
  woLoading.value = true
  try {
    const res = frameQr
      ? await request.get('/px/workReport/frameContext', { params: { frameQr } })
      : await request.get('/px/workReport/context', { params: { woNo, line: Number(line) || 0 } })
    const data = res.data?.data || res.data || {}
    if (res.code !== 200 || !data.工单) throw new Error(res.message || tt('查询工单失败'))
    const selected = reportSelection(target, data)
    if (!selected) throw new Error(frameQr ? tt('灌料框标无效或工单行已变更，请重新扫码') : tt('工单行已变更或作废，请重新查询'))
    selection.value = { ...selected, input }
    wo.value = data.工单
    ops.value = Array.isArray(data.工序台账) ? data.工序台账 : []
    personalOnly.value = !Array.isArray(data.报工记录)
    reports.value = personalOnly.value ? (data.今日报工 || []) : data.报工记录
    // 组装物料(2026-11-01):后端按工单行产品编码下发;只有选中「组装」工序时才展示
    asmBom.value = data.组装物料 || null
    // 品质提示(2026-12-04):该工单行有已审核的「不合格」检验单 ⇒ 弹一次「是否继续生产」
    ngItems.value = Array.isArray(data.质检不合格) ? data.质检不合格 : []
    // 原行刷新时保留已输入的数量；路线已改、所选工序消失时不把输入带给另一道。
    const cur = String(wo.value?.当前工序 || '').trim()
    const kept = refresh && ops.value.find((o) => o.工序 === pickedOp.value)
    const hit = kept || ops.value.find((o) => o.工序 === (correctionOp || cur))
      || ops.value.find((o) => defaultReportQty(o) > 0)
      || ops.value.find((o) => leftOf(o) > 0)
      || ops.value[0]
    if (!kept) {
      pickedOp.value = hit?.工序 || ''
      qty.value = correctionOp || refresh || frameQr || !hit ? 0 : defaultReportQty(hit)
    }
    // 品质提示(2026-12-04):扫码/查完工单即弹「是否继续生产」;同一工单行只弹一次,不阻断
    const wkey = `${wo.value?.工单号 || ''}#${wo.value?.工单行号 || 0}`
    if (ngItems.value.length && wo.value && !ngWarned.has(wkey)) {
      ngWarned.add(wkey)
      ngDlg.value.visible = true
    }
  } catch (e) {
    errText.value = frameError(e?.response?.data?.message || e?.message) || tt('查询工单失败')
    if (refresh) reportsError.value = true
    else loadToday()
  } finally {
    woLoading.value = false
    if (refresh) reportsLoading.value = false
    // PDA 连扫(2026-11-16):扫完/查完把光标放回工单扫码框,好接着扫下一张
    if (!correctionOp && !refresh) focusScanNow(() => woInput.value, { delay: 120 })
  }
}

function pickOp(op) {
  pickedOp.value = op.工序
  qty.value = selection.value.frameQr ? 0 : defaultReportQty(op)
}

/** 品质弹窗「继续报工」:只关弹窗 —— 系统本就不阻断,照常选工序/填数量/提交 */
function continueAfterNg() {
  ngDlg.value.visible = false
  nextTick(() => focusScanNow(() => woInput.value, { delay: 120 }))
}

async function submit() {
  if (!canSubmit.value) return
  // ① 前端先拦:超量不必等后端 409 —— 弹窗直接讲清"最多能报多少 + 为什么"(2026-11-13 用户口径)
  const info = selectedCap.value
  if (info?.over) { cap.value = { ...info, visible: true }; return }
  saving.value = true
  errText.value = ''
  try {
    const payload = {
      woNo: wo.value.工单号,
      工单行号: wo.value.工单行号,
      工序: pickedOp.value,
      数量: Number(qty.value),
      报工人: reporterName.value,
      批次号: wo.value.批号 || '',
      生产线: wo.value.生产线 || '',
      ...(selection.value.frameQr ? { frameQr: selection.value.frameQr } : {}),
    }
    const submission = reportRetry(userStore, payload)
    const res = await request.post('/px/workReport/submit', { ...payload, requestId: submission.requestId })
    if (res.code !== 200) throw new Error(res.message || tt('提交报工失败'))
    submission.done()
    const no = res.data?.报工单号 || ''
    ElMessage.success(tt('报工已提交并生效') + (no ? ':' + no : ''))
    const previousStep = wo.value.当前工序
    await loadWo(selection.value, payload.frameQr ? payload.工序 : '')
    // 工单未推进且刚报的工序仍有计划内余量时，保留该工序以便核对逐笔记录。
    if (!payload.frameQr && wo.value && wo.value.当前工序 === previousStep) {
      const submitted = ops.value.find(o => o.工序 === payload.工序)
      if (submitted && defaultReportQty(submitted) > 0) pickOp(submitted)
    }
  } catch (e) {
    // ② 后端兜底(并发/别人先报了):超量类错误同样走弹窗;其它错误只弹一句人话,不挂长横幅
    const msg = e?.response?.data?.message || e?.message || ''
    if (isOverCapMessage(msg)) {
      // 其他人可能刚刚报工，重新核对原工单行，避免按过期余量建议再次提交。
      await loadWo(selection.value, info.op)
      if (pickedOp.value === info.op) qty.value = info.qty
      if (selectedCap.value?.over) cap.value = { ...selectedCap.value, visible: true }
      else openErrorDialog(conciseReportError(msg, tt('提交报工失败')))
    } else {
      openErrorDialog(frameError(conciseReportError(msg, tt('提交报工失败'))))
    }
  } finally {
    saving.value = false
    // 提交完光标回扫码框(下一张工单直接扫)
    focusScanNow(() => woInput.value, { delay: 200 })
  }
}
</script>

<style scoped>
/* 手机 375 宽为基准:不横向滚动;命中区 ≥44px;数字等宽。 */
.mp {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-height: 100%;
  background: var(--el-bg-color-page);
}
.mp-top {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  padding: 12px 14px;
  background: #fff;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.mp-head { display: flex; align-items: baseline; gap: 8px; }
.mp-base { font-size: 11px; color: var(--el-text-color-placeholder); }
.mp-title { font-size: 16px; font-weight: 600; }
.mp-sub { font-size: 12px; color: var(--el-text-color-secondary); }

.mp-err-top {
  margin: 10px 14px 0;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
  font-size: 13px;
}

.mp-body { display: flex; flex-direction: column; gap: 10px; padding: 10px 14px 16px; }
.mp-card {
  padding: 12px;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
}
.mp-left { display: flex; flex-direction: column; gap: 10px; }
.mp-sec {
  display: flex; align-items: center; gap: 8px;
  margin-bottom: 10px; font-size: 14px; font-weight: 600;
}
.mp-sec-num {
  padding: 0 6px; border-radius: 9px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary); font-size: 12px; font-weight: 500;
}
.mp-row { display: flex; align-items: center; gap: 8px; }
.mp-row .el-input { flex: 1; min-width: 0; }
.mp-row :deep(.el-button) { flex: none; margin-left: 0; }
.mp-binding {
  padding: 8px 10px; margin-bottom: 6px; border-radius: 6px;
  color: #175344; background: #e9f8f2; font-size: 12px; line-height: 1.6; overflow-wrap: anywhere;
}
.mp-binding strong, .mp-bound-batch { color: #096149; font-size: 14px; font-weight: 600; }
.mp-bound-batch { margin-top: 12px; text-align: center; }
.mp-scope { margin-bottom: 8px; color: var(--el-text-color-regular); font-size: 12px; }
@media (max-width: 420px) {
  .mp-row :deep(.el-button) { padding-inline: 10px; }
}

.mp-hint { margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary); }
.mp-empty { padding: 18px 0; text-align: center; font-size: 13px; color: var(--el-text-color-placeholder); }
.mp-empty-sub { margin-top: 6px; font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.5; }
.mp-warn { margin-top: 8px; font-size: 12px; color: var(--el-color-warning); }

.mp-wo { margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--el-border-color-lighter); }
.mp-wo-no { margin-bottom: 6px; font-size: 15px; font-weight: 600; }
.mp-tag {
  margin-left: 6px; padding: 0 5px; border-radius: 3px;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary);
  font-size: 11px; font-weight: 500;
}
.mp-kv {
  display: flex; gap: 8px; padding: 2px 0;
  font-size: 13px; color: var(--el-text-color-regular);
}
.mp-kv > span { flex: none; width: 72px; color: var(--el-text-color-secondary); }
.mp-kv > b { flex: 1; min-width: 0; font-weight: 500; word-break: break-all; }
.mp-cur { color: var(--el-color-primary); font-weight: 600; }
/* 工单卡里的数值左对齐(2026-10-21 截图发现「排产数量」被 .num 的右对齐推到卡右侧,读起来像另一个字段) */
.mp-kv > b.num { text-align: left; }
.mp-kv > b { text-align: left; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.mono { font-family: ui-monospace, Menlo, Consolas, monospace; }

/* 工序卡:三道横排(窄屏换行),进度条用已报/计划 */
.mp-ops { display: flex; flex-wrap: wrap; gap: 8px; }
/* 四道及以上每行两列，三道在常用手机宽度并排。 */
.mp-ops--many .mp-op { flex: 1 1 calc(50% - 4px); min-width: 0; }
.mp-op {
  flex: 1 1 96px; min-width: 96px;
  box-sizing: border-box; display: flex; flex-direction: column;
  font: inherit; font-variant-numeric: tabular-nums; line-height: 1.35;
  text-align: left; color: inherit; background: #fff; overflow-wrap: anywhere;
  padding: 8px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  cursor: pointer;
}
.mp-op.is-done { border-color: var(--el-color-success-light-5); }
.mp-op.is-active { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.mp-op-name { font-size: 14px; font-weight: 600; margin-bottom: 5px; }
.mp-op-label { font-size: 12px; color: var(--el-text-color-regular); }
.mp-op-done { font-size: 22px; line-height: 1.25; color: var(--el-color-primary); }
.mp-op-pending { margin-top: 4px; font-size: 12px; color: var(--el-color-warning-dark-2); }
.mp-op-flow {
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: 1px 3px;
  margin-top: 3px; font-size: 12px; color: var(--el-text-color-regular);
}
.mp-op-lb { word-break: keep-all; }
.mp-op-bar { height: 4px; margin: 6px 0 3px; border-radius: 2px; background: var(--el-fill-color); overflow: hidden; }
.mp-op-bar i { display: block; height: 100%; background: var(--el-color-primary); }
.mp-upstream {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 10px; padding: 8px 10px; border-radius: 6px;
  font-size: 14px; font-weight: 500; background: var(--el-color-primary-light-9);
  color: var(--el-color-primary); overflow-wrap: anywhere;
}
.mp-upstream b { font-size: 20px; font-variant-numeric: tabular-nums; }

.mp-qty { margin-top: 12px; flex-wrap: wrap; }
.mp-qty-label { flex: none; font-size: 13px; color: var(--el-text-color-regular); }
.mp-qty :deep(.el-input-number) { flex: 1 1 140px; max-width: 180px; }
.mp-qty-unit { min-width: 24px; font-size: 13px; color: var(--el-text-color-secondary); overflow-wrap: anywhere; }
/* 组装物料(2026-11-01):仅选中「组装」工序时出现;窄屏用表格,列少(编码/名称/标准用量/本次需求) */
.mp-bom { margin-top: 12px; padding-top: 10px; border-top: 1px dashed var(--el-border-color-lighter); }
.mp-bom-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; margin-bottom: 6px; }
.mp-bom-title { font-size: 13px; font-weight: 600; }
.mp-bom-doc { font-size: 11px; color: var(--el-text-color-secondary); word-break: break-all; }
.mp-bom-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.mp-bom-tbl th,
.mp-bom-tbl td { padding: 4px 6px; border-bottom: 1px solid var(--el-border-color-lighter); text-align: left; vertical-align: top; }
.mp-bom-tbl th { color: var(--el-text-color-secondary); font-weight: 500; }
.mp-bom-tbl .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.mp-bom-spec { display: block; font-size: 11px; color: var(--el-text-color-secondary); word-break: break-all; }
.mp-bom-uom { margin-left: 2px; font-size: 11px; color: var(--el-text-color-secondary); }
.mp-submit { margin-top: 12px; }
.mp-submit :deep(.el-button) { flex: 1; }

.mp-refresh { margin-left: auto; min-height: 36px; }
.mp-group + .mp-group { margin-top: 10px; }
.mp-group-head, .mp-totals {
  display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; padding: 8px;
  background: var(--el-fill-color-light); font-size: 13px; overflow-wrap: anywhere;
}
.mp-group-head { justify-content: space-between; border-radius: 6px 6px 0 0; }
.mp-group-head :deep(.el-button) { min-height: 32px; }
.mp-totals { padding-top: 0; color: var(--el-text-color-regular); }
.mp-totals b { color: var(--el-color-primary); }
.mp-line { display: flex; align-items: center; gap: 10px; padding: 12px 0; border-top: 1px solid var(--el-border-color-lighter); }
.mp-line-main { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.mp-line-name { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; font-size: 14px; }
.mp-line-name strong { font-size: 15px; }
.mp-line-name b { color: var(--el-color-primary); font-size: 17px; font-variant-numeric: tabular-nums; }
.mp-line-meta { margin-top: 3px; font-size: 12px; color: var(--el-text-color-regular); }
.mp-line-time { display: flex; flex-wrap: wrap; gap: 2px 6px; }
.mp-line :deep(.el-button) { min-height: 44px; }

/* 品质提示(2026-12-04):出货检验判不合格的常驻提示条 —— 橙色告知,不阻断报工 */
.mp-ng { margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: #fff6e8; border: 1px solid #f3c07a; }
.mp-ng-head { margin-bottom: 4px; font-size: 13px; font-weight: 600; color: #b45309; }
.mp-ng-line { font-size: 13px; line-height: 1.55; color: #7c4a03; word-break: break-all; }
.mp-ng-tip { margin-top: 6px; font-size: 11px; line-height: 1.5; color: #9a6a2a; }

/* ≥900px 双栏(电脑端同一份组件) */
@media (min-width: 900px) {
  .mp-body { flex-direction: row; align-items: flex-start; }
  .mp-left { flex: 1.6; min-width: 0; }
  .mp-right { flex: 1; min-width: 0; }
}
</style>

<!-- 报工提示弹窗(2026-11-13):el-dialog append-to-body,scoped 样式够不到 ⇒ 单独一块非 scoped,
     类名统一 .mp-cap-dlg 前缀,不污染全局。手机适配:宽度 92%(由组件 width 属性给)、最大 420px,
     窄屏按钮撑满/极窄屏竖排;字号按手机阅读放大(主数字 34px)。 -->
<style>
.mp-cap-dlg { max-width: 420px; border-radius: 12px; }
.mp-cap-dlg .el-dialog__header { padding: 16px 16px 4px; }
.mp-cap-dlg .el-dialog__title { font-size: 16px; font-weight: 600; line-height: 1.4; }
.mp-cap-dlg .el-dialog__body { padding: 6px 16px 4px; }
.mp-cap-dlg .el-dialog__footer { padding: 10px 16px 16px; }
.mp-cap { font-size: 14px; line-height: 1.5; color: var(--el-text-color-regular); }
.mp-cap-big { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.mp-cap-lb { font-size: 14px; color: var(--el-text-color-regular); }
.mp-cap-max { font-size: 34px; font-weight: 700; line-height: 1.1; color: var(--el-color-primary); font-variant-numeric: tabular-nums; }
.mp-cap-unit { font-size: 13px; color: var(--el-text-color-secondary); }
.mp-cap-line { margin-top: 6px; font-size: 14px; }
.mp-cap-line b { font-weight: 600; }
.mp-cap-over { color: var(--el-color-danger); }
.mp-cap-formula {
  margin-top: 12px; padding: 8px 10px; border-radius: 8px;
  background: var(--el-fill-color-lighter);
  font-size: 12px; line-height: 1.6; color: var(--el-text-color-regular); word-break: break-word;
}
.mp-cap-tip { margin-top: 10px; font-size: 12px; line-height: 1.6; color: var(--el-color-warning-dark-2); }
.mp-cap-reason { font-size: 15px; line-height: 1.6; word-break: break-word; }
.mp-cap-actions { display: flex; gap: 10px; }
.mp-cap-actions .el-button { flex: 1; margin-left: 0; }
.mp-withdraw .mp-cap { overflow-wrap: anywhere; }
.mp-withdraw .mp-cap-big { margin: 14px 0; font-size: 17px; }
.mp-withdraw .el-button { min-height: 44px; }
/* 品质不合格弹窗(2026-12-04):每张判不合格的单一行,处理单号/状态另起一行,手机窄屏也能读全 */
.mp-ng-dlg .mp-ng-dlg-row { margin-top: 8px; font-size: 15px; line-height: 1.5; }
.mp-ng-dlg .mp-ng-dlg-sub {
  margin-top: 2px; font-size: 13px; line-height: 1.6;
  color: var(--el-text-color-secondary); word-break: break-all;
}
/* 极窄屏(iPhone SE 320 等):两个按钮竖排,主按钮在上(拇指够得到) */
@media (max-width: 360px) {
  .mp-cap-actions { flex-direction: column-reverse; }
  .mp-cap-max { font-size: 30px; }
}
</style>
