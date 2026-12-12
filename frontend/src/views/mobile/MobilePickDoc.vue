<!-- 一张领料台账可分轮提交。退料按工单行跳转独立生产退料页。 -->
<template>
  <div class="mp" :class="{ 'is-readonly': readOnly }">
    <div class="mp-top">
      <span class="mp-back" @click="goBack">‹</span>
      <div class="mp-head">
        <span class="mp-title">{{ doc.领料单号 || tt('领料单据') }}</span>
        <span class="mp-sub2">{{ doc.工单号 }}<i v-if="doc.工单行号"> #{{ doc.工单行号 }}</i></span>
      </div>
      <span class="mp-state" :class="{ done: isDone }">{{ tt(!isDone && doc.已领数量合计 > 0 ? '部分领取' : doc.状态 || '未完成') }}</span>
      <!-- 刷新(2026-11-01):仓管审批、别处退料之后,这张单的状态要靠它拉最新 -->
      <el-button class="mp-refresh" size="small" :loading="loading" @click="refreshDoc">
        {{ tt('刷新') }}
      </el-button>
    </div>

    <div v-if="errText" class="mp-err mp-err-top">{{ errText }}</div>
    <div v-if="okText" class="mp-ok mp-err-top">{{ okText }}</div>

    <!-- 只读提示(2026-10-30:从开单工作台点进来,只能看不能操作) -->
    <div v-if="readOnly" class="mp-ro">
      {{ tt('只读查看:领料与退料请到「生产领料」里操作') }}
    </div>

    <!-- 抬头 -->
    <!-- 🔴 2026-11-04 用户口径:「生产领料和生成工单领料这两个面板的**主物料**都没有标明
         物料编码和规格型号和计量单位,信息不完全」。
         ⇒ 抬头里的产品 = 这张单的主物料,编码/规格型号/计量单位三件套必须和明细行同一口径
           (原来只有「规格」且名称不统一、编码与单位压根没显示)。 -->
    <section class="mp-card">
      <div class="mp-kv"><span>{{ tt('工单号') }}</span><b>{{ doc.工单号 }}<i v-if="doc.工单行号"> #{{ doc.工单行号 }}</i></b></div>
      <div class="mp-kv"><span>{{ tt('产品') }}</span><b>{{ doc.产品名称 || wo.产品名称 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ doc.产品编号 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('规格型号') }}</span><b>{{ wo.规格型号 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('计量单位') }}</span><b>{{ wo.计量单位 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('生产线') }}</span><b>{{ wo.生产线 || '—' }}</b></div>
      <div class="mp-kv"><span>{{ tt('领料单号') }}</span><b class="mono">{{ doc.领料单号 || '—' }}</b></div>
      <!-- 2026-12-11 分批(方案 §4.1):组装标「第 N 批」;混料标「已提交 N 次」+ 每轮单号 -->
      <div class="mp-kv">
        <span>{{ tt('已提交') }}</span>
        <b class="num">{{ tt('已提交{n}次').replace('{n}', String(rounds.length ? rounds.filter((r) => !r.作废).length : 0)) }}</b>
      </div>
      <div v-if="!isMix" class="mp-kv">
        <span>{{ tt('批次号') }}</span>
        <b class="num">
          {{ doc.批次号 || 1 }}
          <span v-if="doc.历史批次" class="mp-flag">{{ tt('历史批次') }}</span>
        </b>
      </div>
      <div v-if="!isMix && doc.生产数量 != null" class="mp-kv">
        <span>{{ tt('本批计划数量') }}</span><b class="num">{{ fmtQty(doc.生产数量) }}</b>
      </div>
      <!-- 组装、混料每一轮的单号/时间/合计(方案 §3.3.1):点开能跳到那一轮的生产领料单 -->
      <div v-if="rounds.length" class="mp-rounds">
        <div
          v-for="r in rounds"
          :key="r.轮次"
          class="mp-round"
          :class="{ 'is-void': r.作废 }"
        >
          <span class="mp-round-seq">{{ tt('第{n}轮').replace('{n}', String(r.轮次 || 1)) }}</span>
          <span class="mono">{{ r.领料单号 }}</span>
          <span class="num">{{ fmtQty(r.数量合计) }}</span>
          <span class="mp-round-t">{{ r.提交时间 || '' }}</span>
          <span v-if="r.作废" class="mp-flag">{{ tt('已作废') }}</span>
          <span v-else>{{ tt(r.已审批 ? '已审核' : '待审核') }}</span>
        </div>
      </div>
      <!-- 领料部门(2026-11-24 用户口径「扫码填表关联领料部门,领料部门根据账号所属部门来填入」;
           2026-11-30 追加:「领料部门默认是账号的所在部门,**可以修改**,部门的下拉带入组织架构里面的部门就可以」)
           ⇒ 未完成的单给下拉(候选 = 组织架构 bs_dept,与「系统功能 → 组织架构 → 部门」同一份档案),
             选完立即落台账,纸面补打印与提交后的生产领料单头都跟着变;
             已完成/只读的单只显示名称。 -->
      <div class="mp-kv">
        <span>{{ tt('领料部门') }}</span>
        <el-select
          v-if="!readOnly && !isDone"
          v-model="deptSelId"
          class="mp-dept"
          size="small"
          filterable
          :loading="deptLoading"
          :placeholder="tt('请选择领料部门')"
          @change="changeDept"
        >
          <!-- ⚠ 选项的 value 用**部门 id**:组织架构(yj_dept)的同名/近名部门不少,
               用名称当下拉值会选错;id 唯一。 -->
          <el-option v-for="d in deptOptions" :key="d.id" :label="d.名称 || d.编码" :value="d.id" />
        </el-select>
        <b v-else>{{ doc.领料部门名称 || doc.领料部门 || '—' }}</b>
      </div>
      <!-- 退料标志(2026-10-30 第三轮):退过料就把退料单号列出来,一眼看到"这张含退料" -->
      <div class="mp-kv">
        <span>{{ tt('退料单号') }}</span>
        <b class="mono" :class="{ 'is-back': hasReturn }">
          {{ hasReturn ? doc.退料单号 : '—' }}
          <span v-if="hasReturn" class="mp-flag">{{ tt('含退料') }}</span>
        </b>
        <!-- 补打印生产退料单(2026-11-16):退过料就能补打那张纸;打印格式与生产领料单一致 -->
        <el-button
          v-if="hasReturn"
          text
          size="small"
          :loading="printingBack"
          class="mp-back-print"
          @click="reprintBackSlip"
        >{{ tt('补打印') }}</el-button>
      </div>
      <div class="mp-kv">
        <span>{{ tt('领料进度') }}</span>
        <!-- 2026-12-11:混料按**数量**给进度(项数 4/4 可能只领了 1/583 kg,项数完全失真) -->
        <b v-if="isMix && Number(doc.需求数量合计) > 0" class="num" :class="{ ok: mixDone }">
          {{ fmtQty(doc.已领数量合计) }} / {{ fmtQty(doc.需求数量合计) }}
          <span v-if="doc.超领" class="mp-flag">{{ tt('超领') }}</span>
        </b>
        <b v-else class="num">{{ tt('领满项数') }} {{ doc.领满项数 || 0 }} / {{ doc.需求项数 || doc.物料项数 || 0 }}</b>
      </div>
    </section>

    <section v-if="!readOnly && !isDone" class="mp-card">
      <div class="mp-sec">
        <span>{{ tt('扫物料码 · 领料') }}</span>
        <span v-if="cur" class="mp-sec-ok">{{ cur.编码 }}</span>
      </div>
        <div class="mp-row">
          <el-input
            ref="matInput"
            v-model="matText"
            :placeholder="tt('扫物料码或输入物料编码')"
            size="large"
            clearable
            @keyup.enter="scanMaterial"
          />
          <el-button size="large" :loading="matLoading" @click="scanMaterial">{{ tt('查询') }}</el-button>
          <el-button v-if="nativeScan" size="large" @click="scanInto">{{ tt('扫码') }}</el-button>
        </div>

        <div v-if="cur" class="mp-mat">
          <div class="mp-mat-main">
            <div class="mp-mat-name">{{ cur.名称 || cur.编码 }}</div>
            <div class="mp-mat-meta">
              {{ cur.编码 }} · {{ cur.规格 || '—' }} · {{ cur.单位 || '—' }}
              <template v-if="!returnMode && cur.BOM用量 > 0"> · {{ tt('需求') }} {{ fmtQty(cur.BOM用量) }}</template>
              <template v-if="returnMode"> · {{ tt('已领') }} {{ fmtQty(cur.已领数量) }} / {{ tt('已退') }} {{ fmtQty(cur.已退数量) }}</template>
            </div>
          </div>
          <div class="mp-mat-stock">
            <b class="num">{{ fmtQty(cur.上限) }}</b>
            <span>{{ returnMode ? tt('本次可退') : tt('可用总量') }}</span>
          </div>
        </div>

        <!-- 二维码里带的批次/数量 + 连带出来的仓库(2026-12-02 用户口径
             「物料码会带批次号和数量,要显示他们的信息,最好可以连带出仓库信息。但是不影响实际逻辑」)
             ⇒ 纯展示:领多少、扣哪几批仍由勾选 + 本次数量决定。 -->
        <ScanCodeInfo v-if="scanInfo" v-bind="scanInfo" />

        <!-- 解锁区(2026-10-30):扫到物料才出现;「写入」或「取消」后**重新锁定**回到扫码 -->
        <template v-if="cur">
          <div class="mp-hint" v-if="!returnMode">
            {{ tt('待领') }} {{ fmtQty(cur.待领数量) }} {{ cur.单位 }}
            <span v-if="curQty > cur.待领数量" class="mp-flag">{{ tt('超领') }} {{ fmtQty(round4(curQty - cur.待领数量)) }}</span>
          </div>
          <div class="mp-row mp-qty">
            <span class="mp-qty-label">{{ returnMode ? tt('退料数量') : tt('领用数量') }}</span>
            <el-input-number
              v-model="curQty"
              :min="0"
              :max="returnMode ? cur.上限 : Infinity"
              :step="1"
              size="large"
              controls-position="right"
              @change="onQtyChange"
            />
            <span class="mp-qty-unit">{{ cur.单位 || '' }}</span>
            <el-button type="primary" size="large" :loading="saving" :disabled="!(curQty > 0 || (!returnMode && cur.当前数量 > 0))" @click="saveQty">
              {{ tt('写入') }}
            </el-button>
            <el-button size="large" @click="cancelLock">{{ tt('取消') }}</el-button>
          </div>

          <!-- 批次勾选(2026-11-28 用户口径:「可勾选,按勾选的批次号再进行自动填入和排序,
               自动填入数量,按顺序扣批次号。并且把 PC0000 放在最上面」):
               · **只有勾上的批次参与本次出库**,数量由「本次」按顺序自动填(PC0000 → 日期在前);
               · 取消勾选就重算,勾选不够本次数量时提示「还差 X」,可再勾别的批次;
               · PC0000(金蝶不分批商品的默认批号)固定排最上面 —— 现场真正的货压在这一批上。 -->
          <div v-if="batchRows.length && !returnMode" class="mp-batches">
            <div class="mp-batches-head">
              <span class="mp-bh-lot">
                <el-checkbox
                  :model-value="batchAllOn === true"
                  :indeterminate="batchAllOn === 'indeterminate'"
                  :title="tt('全选')"
                  @change="onBatchCheckAll"
                />
                <span>{{ tt('批号') }}</span>
              </span>
              <span class="mp-bh-wh">{{ tt('仓库') }}</span>
              <span class="mp-bh-avail">{{ tt('可用') }}</span>
              <span class="mp-bh-qty">{{ tt('本次') }}</span>
            </div>
            <div
              v-for="(b, i) in batchRows"
              :key="i"
              class="mp-batch-row"
              :class="{
                'is-checked': b.checked,
                'is-scanned': b.scanned,
                'is-skip': skipScanned && b.scanned && round4(b.qty) <= 0,
              }"
            >
              <span class="mp-bh-lot">
                <el-checkbox :model-value="b.checked" @change="(v) => onBatchCheck(i, v)" />
                <span class="mp-batch-lot" :class="{ mono: !!b.lot }">{{ b.lot || tt('无批次') }}</span>
                <span v-if="isDefaultLot(b.lot)" class="mp-batch-default" :title="tt('默认批（金蝶不分批商品的批号）')">
                  {{ tt('默认批') }}
                </span>
                <span v-if="b.scanned" class="mp-batch-scan">{{ tt('扫到') }}</span>
              </span>
              <span class="mp-bh-wh">{{ b.warehouse || '—' }}</span>
              <span class="mp-bh-avail num">{{ fmtQty(b.avail) }}</span>
              <span class="mp-bh-qty num">{{ b.qty > 0 ? fmtQty(b.qty) : '—' }}</span>
            </div>
            <div v-if="shortage > 0" class="mp-warn">
              {{ tt('库存不够') }}:{{ tt('还差') }} {{ fmtQty(shortage) }} {{ cur.单位 }}
              · {{ tt('可再勾选别的批次') }}
            </div>
            <!-- 2026-12-02 用户口径「可以不领这项批次号的料,但是标黄」:
                 扫到的那一批这次没出库 ⇒ 标黄提醒(只提醒,不拦提交)。 -->
            <div v-else-if="skipScanned" class="mp-warn mp-warn-skip">
              {{ tt('扫到的这一批') }}{{ scannedLotText }}{{ tt('这次不领(可以这样:不影响提交,只是提醒)') }}
            </div>
            <div v-else-if="nonFifo" class="mp-warn">{{ tt('当前不是先进先出,已写进明细备注') }}</div>
          </div>
        </template>

      <div v-if="!cur" class="mp-hint">
        {{ isDone
          ? tt('扫物料码:只有这张单里有的物料才能退,数量按「已领 − 已退」限制')
          : tt('扫码后可分次领料。库存不足时，确认发料仓库后可继续。') }}
      </div>
    </section>

    <!-- 明细 -->
    <section class="mp-card">
      <div class="mp-sec">
        <span>{{ returnMode ? tt('选择要退的物料') : tt('领料明细') }}</span>
        <span class="mp-sec-num">{{ rows.length }}</span>
        <!-- 每行自己带「需求 / 已领」标签(见下方明细行),标题栏不再挂列头 ——
             原来那句「已领 / 需求」挂在标题栏上,离行太远、手机上还会换行,看不出哪个数字是需求。 -->
      </div>
      <div v-if="!rows.length" class="mp-empty">{{ tt('没有明细') }}</div>
      <div
        v-for="r in rows"
        :key="r.行号"
        class="mp-line"
        :class="{ 'is-cur': (cur && cur.编码 === r.编码) || (curRow && curRow.编码 === r.编码), 'is-ret': returnMode && qtyOf(r.编码) > 0, 'is-ro': rowLocked }"
        @click="!rowLocked && pickRow(r)"
      >
        <span class="mp-line-dot" :class="{ on: pickedShownQty(r) > 0 }"></span>
        <div class="mp-line-main">
          <div class="mp-line-name">
            {{ r.名称 || r.编码 }}
            <!-- 半成品(2026-11-16):编码含 **TB,本厂不入库 ⇒ 只显示、不领料、可跳过 -->
            <span v-if="r.半成品 && !returnMode" class="mp-semi">{{ tt('半成品·免领') }}</span>
          </div>
          <!-- 🔴 2026-11-04 用户口径:「表头是要带物料编码和规格型号和计量单位的,信息不完全」。
               原来是「编码 · 规格 · 批号」挤成一行小字,手机上一挤就看不全;改成三行标签对,
               编码/规格型号/单位各自成列,缺值显示 — (不省略行,避免看着像"没这个信息")。 -->
          <dl class="mp-line-fields">
            <div><dt>{{ tt('物料编码') }}</dt><dd>{{ r.编码 || '—' }}</dd></div>
            <div><dt>{{ tt('规格型号') }}</dt><dd>{{ r.规格 || '—' }}</dd></div>
            <div><dt>{{ tt('计量单位') }}</dt><dd>{{ r.单位 || '—' }}</dd></div>
            <template v-if="r.批号"><div><dt>{{ tt('批号') }}</dt><dd>{{ r.批号 }}</dd></div></template>
            <!-- 仓库(2026-11-24):明细已按 仓库+批号 分行,这一行到底从哪个仓出的必须看得见 -->
            <template v-if="r.仓库"><div><dt>{{ tt('仓库') }}</dt><dd>{{ r.仓库 }}</dd></div></template>
            <template v-if="returnMode"><div><dt>{{ tt('可退') }}</dt><dd>{{ fmtQty(canReturnOf(r)) }}</dd></div></template>
          </dl>
          <!-- 批次分摊(2026-11-24):这一料从哪几个 仓库/批号 出的、各多少。
               提交后生产领料单按这份分摊**逐批拆明细行**(不同批次号和仓库分开记录),
               所以页面上必须先让人看得见"这批多少、那仓多少"。 -->
          <div v-if="!returnMode && r.批次明细 && r.批次明细.length > 1" class="mp-line-batches">
            <span v-for="(b, i) in r.批次明细" :key="i" class="mp-line-batch">
              <i>{{ b.批号 || tt('无批次') }}</i>
              <em v-if="b.仓库"> · {{ b.仓库 }}</em>
              <b class="num">{{ fmtQty(b.数量) }}</b>
            </span>
          </div>
        </div>
        <!-- 退料:本次要退多少 -->
        <span v-if="returnMode" class="mp-line-qty num is-ret">
          {{ qtyOf(r.编码) > 0 ? '-' + fmtQty(qtyOf(r.编码)) : '—' }} <i>{{ r.单位 }}</i>
        </span>
        <!-- 领料:需求(BOM 用量)与已领**各带标签、各占一行**(2026-11-04)。
             原来只显示 "0/100" 两个裸数字:需求数量要靠外面的列头才猜得出来 —— 用户报障
             「需求数量在明细里面没有写清楚」。两行都写清"这一项该领多少、已经领了多少"。 -->
        <div v-else class="mp-line-qty">
          <div class="mp-q-row">
            <span class="mp-q-lab">{{ tt('需求') }}</span>
            <b class="num">{{ r.BOM用量 > 0 ? fmtQty(r.BOM用量) : '—' }}</b>
            <i>{{ r.单位 }}</i>
          </div>
          <!-- 半成品:不领料(2026-11-16),这里不给"已领"数字,免得看着像还没领 -->
          <div v-if="r.半成品" class="mp-q-row mp-q-semi">
            <span class="mp-q-lab">{{ tt('已领') }}</span>
            <b>{{ tt('免领') }}</b>
          </div>
          <template v-else>
            <div class="mp-q-row" :class="{ ok: remainingPick(r) === 0 }">
              <span class="mp-q-lab">{{ tt('累计已领') }}</span>
              <b class="num">{{ fmtQty(pickedShownQty(r)) }}</b><i>{{ r.单位 }}</i>
            </div>
            <div class="mp-q-row">
              <span class="mp-q-lab">{{ tt(pickedShownQty(r) > r.BOM用量 ? '超领' : '待领') }}</span>
              <b class="num">{{ fmtQty(Math.abs(round4(r.BOM用量 - pickedShownQty(r)))) }}</b><i>{{ r.单位 }}</i>
            </div>
            <div v-if="!isDone" class="mp-q-row" :class="{ zero: !r.数量 }">
              <span class="mp-q-lab">{{ tt('本次') }}</span>
              <b class="num">{{ fmtQty(r.数量) }}</b><i>{{ r.单位 }}</i>
            </div>
          </template>
        </div>
      </div>
    </section>

    <!-- 底栏(只读模式下不渲染:这里没有可操作的东西) -->
    <div v-if="!readOnly" class="mp-foot">
      <template v-if="doc.id">
        <el-button size="large" :loading="printing" @click="reprint">{{ tt('打印二维码') }}</el-button>
        <template v-if="!isDone">
          <el-button type="primary" size="large" :loading="submitting"
            :disabled="roundQty <= 0 || saving || closing" @click="submit">{{ tt('提交本次领料') }}</el-button>
          <el-button size="large" :loading="closing" :disabled="roundQty > 0 || submitting" @click="closeRound">{{ tt('结单') }}</el-button>
        </template>
        <el-button v-else-if="doc.可重开" :loading="closing" @click="reopenRound">{{ tt(doc.完成方式 === '结单' ? '撤销结单' : '继续领料') }}</el-button>
        <!-- 已完成单:生产领料单还没审批 ⇒ 还没扣库存,不能退(退了等于凭空把料退进仓库)。
             已审批 ⇒ 退料统一到「生产退料」面板做(2026-11-18 独立成面板,本页不再承担退料)。 -->
        <el-button v-if="isDone && !outAudited && !doc.可重开" type="info" size="large" disabled>
          {{ tt('待仓管审批生产领料单') }}
        </el-button>
        <el-button v-if="isDone && outAudited" type="primary" size="large" @click="goReturn">{{ tt('去生产退料') }}</el-button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@core/request'
import { tt } from '@/i18n'
import { parseMaterialCode } from '@/business/scanCode'
import { focusScanNow } from '@/business/scanFocus'
import { makeBatchRows, allocateScannedFirst, reallocate, pickedShownQty, remainingPick, suggestedPick, issueParts, fmtQty, round4, isNonFifo } from '@/business/mobilePick'
import { isDefaultLot, checkAll, allCheckedState, skippedScanned } from '@/business/batchAlloc'
import ScanCodeInfo from './ScanCodeInfo.vue'
import { printWoQr } from '@/business/print-formats'
import { printSlip } from '@/business/slipPrintFlow'
import { queueToPrintStation, PRINT_TYPE_PICK_SLIP } from '@/business/printStation'

const route = useRoute()
const router = useRouter()

/**
 * 去「生产退料」面板(2026-11-18 退料独立成页;2026-11-18 第四轮再拆出明细页)。
 *
 * <p>用户口径:「生产退料独立出来,就是已经领料且审核的领料单据,来扫码退料……
 * 让生产领料不用负责那么多功能」+「生产退料也要扫码到明细行再扫物料码退料,
 * 要和(扫码混料一样)对齐生产领料」。
 * ⇒ 直接翻到那张单的**退料明细页**(带 ?no=领料单号,那一页自己按单号反查台账 id),
 *   不再先落在列表页再让人找一遍。
 */
function goReturn() {
  router.push({ path: '/panelx/list/MOBILE_RETURN/doc', query: { id: docId.value } })
}

/**
 * 单据主键 —— ⚠ 必须是**响应式**的(2026-10-30 修)。
 *
 * <p>原来写成 `const docId = Number(route.query.id) || 0`,只在组件**首次挂载**时取一次值。
 * 而 vue-router 对**同一个路由页**复用同一个组件实例:从列表先点 C01、返回、再点 F01 时,
 * 组件不会重建、onMounted 不重跑 ⇒ 页面永远停在第一张单的数据上。
 *
 * <p>用户 2026-10-30 报障「已完成的单据点开还是未完成,扫码应该是其他入库才对」正是这个:
 * 之前打开过一张未完成的单,再点已完成的单,看到的还是那张未完成的
 * (状态显示未完成、0/3、扫码走的是领料分支)。
 *
 * <p>修法:改成 computed 跟随 route.query.id,并在下方 watch 它重新加载。
 */
const docId = computed(() => Number(route.query.id) || 0)

/**
 * 只读模式(2026-10-30 用户口径:「还有明细里面只能看不能操作」)。
 *
 * <p>从「生成工单领料/退料单」点进来时带 {@code readOnly=1} —— 那一页是**开单工作台**,
 * 它的职责到"生单"为止;点开明细只是**看一眼开了什么**,领料/退料要在「生产领料」里做。
 * 只读模式下:扫码区、数量输入、提交/退料按钮全部不渲染,只剩抬头 + 明细。
 *
 * <p>⚠ 这只是**界面层**的约束。真正的写权限仍由后端按 MOBILE_PICK 的 pick/submit 词判定,
 * 拿令牌直接调接口照样要被拦 —— 界面隐藏从来不是安全边界。
 */
const readOnly = computed(() => String(route.query.readOnly || '') === '1')

/**
 * 明细行是否不可点(2026-10-30 用户口径「明细里面只能看不能操作」+「已完成的进去是要生成生产退料单」)。
 *
 * <p>三种情况都不可点:
 *   ① 只读模式(从开单工作台点进来);
 *   ② 这张单**已完成** —— 领料明细已是过账历史,点一行就往扫码区装料是错的;
 *      已完成单要动就只能走「开始退料」(退料 → 生成生产退料单);
 *   ③ 正在退料模式里点的那一行仍可点(否则退料没法按行选)。
 */
const rowLocked = computed(() => readOnly.value || (isDone.value && !returnMode.value))
const doc = ref({})
const wo = ref({})
const pickRows = ref([])

const matInput = ref(null)
const matText = ref('')
const matLoading = ref(false)
/** 整页加载态(刷新按钮用) */
const loading = ref(false)
const cur = ref(null)
const curQty = ref(0)
/** 被点中的明细行(只用于高亮与提示,不解锁 —— 见 pickRow 注释) */
const curRow = ref(null)
const batchRows = ref([])
/**
 * 这次扫的物料码里带的信息(2026-12-02):批号 / 数量 / 连带出来的仓库与该批可用量。
 * **只做展示**(用户口径「不影响实际逻辑」)—— 扣哪几批仍由勾选 + 本次数量决定。
 */
const scanInfo = ref(null)
const saving = ref(false)
const submitting = ref(false)
const printing = ref(false)
/** 生产退料单出纸中(与上面「打印二维码」那颗按钮分开,两个动作互不抢 loading) */
const printingBack = ref(false)
const errText = ref('')
const okText = ref('')

/**
 * 退料模式(2026-10-30 第三轮)。
 * 只有**已完成**的单能进;进去后扫物料码走 /returnScan,写入的是"本次退多少",
 * 逐项累加到 {@link #returnQty}(不落库,提交时一次性生成退料单)。
 */
const returnMode = ref(false)
/** 本次要退的: { 物料编码: 数量 } */
const returnQty = ref({})
const submittingReturn = ref(false)

const nativeScan = typeof window !== 'undefined' && !!(window.YjNative && window.YjNative.scan)

/* ── 领料部门(2026-11-30 用户口径「默认必须=登录人在**组织结构**中所属的部门,
      之后才是通过部门下拉选择」)────────────────────────────────
   候选 = 后端 /px/mobilePick/depts(读**组织架构** yj_dept,和"账号所属部门"同一张表),
   不是另造的一份字典;下拉值用**部门 id**(组织架构里部门名称相近的不少,名称不唯一)。
   `deptSelId` 是当前选中的 id;单据加载后按名称回填(名称对不上再退到编码)。 */
const deptOptions = ref([])
const deptSelId = ref('')
const deptLoading = ref(false)

/** 按台账上的 名称/编码 找回下拉里的那一条(名称优先) */
function syncDeptSel() {
  const code = String(doc.value.领料部门 || '').trim()
  const name = String(doc.value.领料部门名称 || '').trim()
  const list = deptOptions.value || []
  const hit = (name && list.find((d) => String(d.名称 || '').trim() === name))
    || (code && list.find((d) => String(d.编码 || '') === code))
    || null
  deptSelId.value = hit ? hit.id : ''
}

/** 取组织架构部门(只取一次;失败不弹错 —— 部门不是必填,弱网下别挡住领料) */
async function loadDepts() {
  if (deptOptions.value.length) { syncDeptSel(); return }
  deptLoading.value = true
  try {
    const res = await request.get('/px/mobilePick/depts')
    const list = res.data?.data || res.data || []
    deptOptions.value = Array.isArray(list) ? list : []
  } catch (e) {
    deptOptions.value = []
  } finally {
    deptLoading.value = false
    syncDeptSel()
  }
}

/** 改领料部门 → 落台账(生成阶段还没建生产领料单,改的就是台账这一列) */
async function changeDept(id) {
  if (!docId.value) return
  const prev = deptSelId.value
  try {
    const res = await request.post('/px/mobilePick/dept', { id: docId.value, 部门id: id || 0 })
    const d = res.data?.data || res.data || {}
    doc.value = { ...doc.value, 领料部门: d.领料部门, 领料部门名称: d.领料部门名称 }
    okText.value = tt('领料部门已改为') + ':' + (d.领料部门名称 || d.领料部门 || '—')
    ElMessage.success(okText.value)
  } catch (e) {
    // 失败回滚下拉,别让界面显示一个没落库的部门(纸面会跟界面不一致)
    deptSelId.value = prev
    errText.value = errMsgOf(e) || tt('改领料部门失败')
    ElMessage.error(errText.value)
  }
}

const isDone = computed(() => String(doc.value.状态 || '') === '已完成')

/** 领料类型(2026-12-11):混料 = 一张单反复领;组装 = 每批一张、每张分轮领 */
const isMix = computed(() => String(doc.value.领料类型 || '') === '混料')
/** 领料轮次列表(每轮一张材料出库单;方案 §3.3.1) */
const rounds = computed(() => (Array.isArray(doc.value.轮次) ? doc.value.轮次 : []))
/** 本轮已填数量合计，已提交的轮次不参与 */
const roundQty = computed(() => round4(rows.value
  .filter((r) => !r.半成品)
  .reduce((s, r) => s + (Number(r.数量) || 0), 0)))
/** 混料是否已领满(按数量) */
const mixDone = computed(() => Number(doc.value.需求数量合计) > 0
  && Number(doc.value.可领数量合计) === 0)
/** 结单中(混料「结单」按钮的 loading,与「提交本批」分开) */
const closing = ref(false)

/**
 * 生产领料单是否已被仓管审批(2026-11-01)。
 *
 * 提交只生成**待审批**的生产领料单,库存要等仓管在「生产领料单」里审核才扣;
 * 未审批就退料 = 凭空把料退进仓库,所以这个状态决定底部给「开始退料」还是「待仓管审批」。
 * 后端同样有硬闸门(requireReturnable),这里只是别让人点了才被拒。
 */
const outAudited = computed(() => doc.value.出库已审批 === true)
/** 这张单是否含退料(抬头「退料单号」非空 = 退过料) */
/**
 * 这张单是否含退料(抬头「含退料」徽标 + 退料单号)。
 *
 * <p>🔴 2026-10-30 修正:**只有"已完成"的单才谈得上退料**。
 * 退料是提交过账**之后**的后续动作(见 submitReturn 的 requireReturnable 闸门);
 * 一张**未完成**的单不可能退过料。之前这里只看"退料单号非空",于是:
 * <ul>
 *   <li>第一版遗留的"生单时预建的空退料单"(OI-2026-10-0005)残留在台账上,
 *       让未完成的 LL-2026-10-0007 顶着「含退料」徽标 —— 用户 2026-10-30 截图报障的正是这个;</li>
 *   <li>已作废的退料单也可能还写着单号。</li>
 * </ul>
 * ⇒ 判据加上"必须已完成";遗留脏数据由 migrate-wo-pick-return-cleanup-20261030.sql 清理。
 */
const hasReturn = computed(() => isDone.value
  && !!(doc.value.退料单号 && String(doc.value.退料单号).trim()))
const rows = computed(() => pickRows.value)
const shortage = computed(() => round4((Number(curQty.value) || 0) - batchRows.value.reduce((s, b) => s + round4(b.qty), 0)))
/** 表头「全选批次」勾选框状态:全勾 true / 全不勾 false / 一半 indeterminate */
const batchAllOn = computed(() => allCheckedState(batchRows.value))
const nonFifo = computed(() => isNonFifo(batchRows.value))
/**
 * 扫到的那一批这次没出库(别的批次有量)⇒ 标黄提醒。
 * 纯展示,不参与提交判定(用户口径「可以不领这项批次号的料,但是标黄」)。
 */
const skipScanned = computed(() => skippedScanned(batchRows.value))
/** 被跳过的那一批批号(提示语里点名,空则只说"这一批") */
const scannedLotText = computed(() => {
  const hit = batchRows.value.find((b) => b.scanned)
  return hit && hit.lot ? `(${hit.lot})` : ''
})
/** 本次退料合计 */
const returnTotal = computed(() => round4(Object.values(returnQty.value).reduce((s, v) => s + (Number(v) || 0), 0)))

function qtyOf(code) { return round4(returnQty.value[code] || 0) }

/**
 * 该物料还能退多少 = 已领 − 已退(已退数量由后端按退料台账算过,存在行上的 已退数量)。
 * 未退过的行没有 已退数量 字段 ⇒ 按 0。
 */
function canReturnOf(r) {
  return round4(Math.max(0, (Number(r.数量) || 0) - (Number(r.已退数量) || 0)))
}

function clearMsg() { errText.value = ''; okText.value = '' }
function errMsgOf(e) { return e?.response?.data?.message || e?.message || '' }

function goBack() { router.push('/panelx/list/MOBILE_PICK') }

onMounted(() => {
  bindScan()
  loadDoc()
  nextTick(() => matInput.value?.focus?.())
})

/** 本页的扫码回调(具名,便于按引用撤销别人的绑定) */
function onScanResult(code, ok) { if (ok && code) applyScan(code) }

function bindScan() {
  if (typeof window !== 'undefined') window.__yjScanResult = onScanResult
}

/**
 * 回到本页时自动重拉(2026-11-01)。
 *
 * <p>keep-alive 会保留实例,从别处回来时 onMounted 不再执行;
 * 而"仓管批了没""别处退了多少"都是**外部**改的状态,不重拉就一直是旧的。
 * 首次挂载已由 mounted 加载,这里跳过以免开页面发两次请求。
 *
 * <p>🔴 2026-11-02:激活时**必须重新绑定本页的扫码回调**。全局只有一个
 * `window.__yjScanResult` 槽,三个手机页都会覆盖它;从明细返回列表时
 * 若是本页的回调还留在槽里,列表页扫工单码会被按"物料"找 ⇒ 报"找不到"。
 */
let activatedOnce = false
onActivated(() => {
  bindScan()
  if (!activatedOnce) { activatedOnce = true; return }
  loadDoc()
})

/**
 * 切换单据时重新加载(2026-10-30 修)。
 *
 * <p>vue-router 复用同一路由页的组件实例 ⇒ 只改 query.id 不会重跑 onMounted。
 * 不监听的话,从已完成单切到另一张单,页面还停在上一张的**状态与明细**上
 * (用户看到「已完成的点开还是未完成」就是它)。
 *
 * <p>切单时必须把**页面内临时状态**一起清掉:扫码框、解锁的数量框、批次、退料模式与待退数量、
 * 提示条 —— 否则会把这些属于"上一张单"的东西带进新单据,比数据没刷新更危险。
 */
watch(docId, () => {
  pendingToken = ''
  doc.value = {}
  wo.value = {}
  pickRows.value = []
  softReset()
  returnMode.value = false
  returnQty.value = {}
  loadDoc()
  nextTick(() => matInput.value?.focus?.())
})

/** 清掉扫码区与解锁态的临时状态(切单 / 提交后都用它) */
function softReset() {
  matText.value = ''
  cur.value = null
  curRow.value = null
  batchRows.value = []
  curQty.value = 0
  clearMsg()
}

onDeactivated(() => {
  try { if (window.__yjScanResult === onScanResult) delete window.__yjScanResult } catch { /* ignore */ }
})

onBeforeUnmount(() => {
  try { if (window.__yjScanResult === onScanResult) delete window.__yjScanResult } catch { /* ignore */ }
})

function scanInto() {
  if (!(window.YjNative && typeof window.YjNative.scan === 'function')) {
    errText.value = tt('调不起相机,请改用输入框扫码枪或手工输入')
    return
  }
  try { window.YjNative.scan() } catch { errText.value = tt('调不起相机,请改用输入框扫码枪或手工输入') }
}

function applyScan(code) {
  const raw = String(code == null ? '' : code).trim()
  const p = parseMaterialCode(raw)
  if (!p.ok) { errText.value = tt('这个码里没有物料编码'); return }
  matText.value = p.code
  // 🔴 2026-12-01 修:这里原来传的是 `p.batch` —— 把**批号当成原始码**再解析一遍,
  //   于是 code 变成 `20261130`,扫完直接报
  //   「物料 20261130 不在本单的领料明细里」(点「查询」把输入框里的编码再查一次才正常,
  //   但那样会丢掉码里带的批号)。正确做法是把**整串原始码**交给 scanMaterial,
  //   由它自己解析出 编码 / 批号 / 每箱数量。
  scanMaterial(raw)
}

/**
 * 刷新按钮:重拉这张单(状态、进度、明细、是否已审批全都更新)。
 *
 * <p>为什么需要(2026-11-01 用户口径「手机端应该有一个刷新按钮,不然会出现旧缓存没跟新状态问题」):
 * PortalLayout 用 keep-alive 缓存页面,从别处回到这张单时实例是旧的;
 * 而"生产领料单有没有被仓管审批"这种状态**是别人在另一台电脑上改的**,
 * 不主动重拉就永远看不到 —— 用户会以为"我明明审批了,手机还说没审批"。
 */
async function refreshDoc() {
  loading.value = true
  try {
    await loadDoc()
    if (!errText.value) {
      okText.value = tt('已刷新')
      setTimeout(() => { if (okText.value === tt('已刷新')) okText.value = '' }, 1500)
    }
  } finally {
    loading.value = false
  }
}

async function loadDoc() {
  if (!docId.value) { errText.value = tt('没有指定单据:请从生产领料列表点进来'); return }
  clearMsg()
  scanInfo.value = null
  try {
    const res = await request.get('/px/mobilePick/doc', { params: { id: docId.value } })
    const d = res.data?.data || res.data || {}
    doc.value = d
    cur.value = null
    batchRows.value = []
    curQty.value = 0
    wo.value = d.工单 || {}
    pickRows.value = (d.领料明细 || []).map(normalize)
    // 领料部门:单据上那份(生成时=账号部门,可能已被改过)+ 组织架构候选;
    // 下拉值按「编码+名称」在候选里回填,见 syncDeptSel / changeDept
    loadDepts()

    // 已完成单:进页面**直接就是退料模式**(2026-10-30 用户口径
    // 「已完成的进去扫码应该是其他入库才对」)。
    //   原来要先点一下「开始退料」才切模式,而完成态下扫码框默认走的是**领料**分支 ——
    //   用户直接扫就会调错接口(scanMaterial side='pick'),像是"还能领料"。
    //   领料只应发生在**未完成**的单上;已完成 = 已过账,之后只能退(生成生产退料单)。
    // 🔴 2026-11-18:退料**不再由本页承担** —— 生产领料只管领料。
    //   用户口径:「生产退料独立出来……让生产领料不用负责那么多功能,操作也方便。」
    //   ⇒ 本页永远不进退料模式;已完成的单在底部给一个「去生产退料」的跳转。
    //   (退料相关函数保留在文件里但已无入口,属于待清理的技术债,见代码规范 §E。)
    returnMode.value = false
    returnQty.value = {}
  } catch (e) {
    errText.value = errMsgOf(e) || tt('加载单据失败')
  }
}

function normalize(l) {
  const q = Number(l?.数量) || 0
  return {
    行号: String(l?.行号 ?? ''),
    明细id: l?.明细id ?? null,
    编码: String(l?.编码 ?? '').trim(),
    名称: String(l?.名称 ?? '').trim(),
    规格: String(l?.规格 ?? '').trim(),
    单位: String(l?.单位 ?? '').trim(),
    仓库: String(l?.仓库 ?? '').trim(),
    仓库编码: String(l?.仓库编码 ?? '').trim(),
    数量: round4(q),
    已提交数量: round4(l?.已提交数量 || 0),
    批号: String(l?.批号 ?? '').trim(),
    明细备注: String(l?.明细备注 ?? '').trim(),
    BOM用量: Number(l?.BOM用量) || 0,
    已退数量: round4(l?.已退数量 || 0),
    可退数量: round4(l?.可退数量 || 0),
    // 批次分摊(2026-11-24):本次这一料跨了哪些 仓库+批号、各多少 —— 提交后生产领料单
    // 就是按这份分摊**逐批拆明细行**的,所以页面上也要逐批显示
    批次明细: (Array.isArray(l?.批次明细) ? l['批次明细'] : []).map((b) => ({
      仓库: String(b?.仓库 ?? '').trim(),
      仓库编码: String(b?.仓库编码 ?? '').trim(),
      批号: String(b?.批号 ?? '').trim(),
      数量: round4(b?.数量 || 0),
    })),
    // 半成品(后端按编码含 **TB 判定,2026-11-16):只显示不领料、可跳过
    半成品: !!l?.['半成品'],
  }
}

/**
 * 点明细行 = **只做提示,不解锁**(2026-10-30 用户报障:
 * 「电脑端点击就可以添加领料了」—— 原来这里直接 `matText = 编码; scanMaterial()`,
 * 等于**点一下就把料"扫"进去了**,绕过了"必须扫物料码才解锁"的口径)。
 *
 * <p>现在:点一行只把它**高亮**(让人看清是哪个料),并提示"请扫物料码",
 * 解锁仍然只能靠扫物料码 / 扫码枪录码。手机上点行还有意义(看信息),
 * 电脑上点行不会误触发带料。
 */
function pickRow(r) {
  if (rowLocked.value) return
  // 半成品点了不进入扫码/填数(它不入库、不需要领料),只给一句说明
  if (r.半成品 && !returnMode.value) {
    errText.value = `${tt('这一行是半成品（编码含 **TB），本厂不入库、不需要领料，直接跳过即可')}：${r.编码}`
    return
  }
  curRow.value = r
  okText.value = `${tt('请扫物料码')}: ${r.编码}${r.名称 ? ' · ' + r.名称 : ''}`
}

/**
 * 扫物料码 / 手输编码 → 后端校验并回可用量(领料)。
 *
 * <p>2026-12-02:物料标识卡二维码现在是 `公司代码@物料编码[@批号[@每箱数量]]`
 * ⇒ 这里**先解析**:物料编码照旧送后端查库存;批号仍只用于"排序优先"(口径不变);
 * 批号与每箱数量**只做展示**({@link ScanCodeInfo} 信息条),用户口径「不影响实际逻辑」。
 *
 * @param {string} [rawArg] 原始码(相机扫/壳回传会给);不传、或不是字符串(如回车事件对象)就用输入框里的
 */
async function scanMaterial(rawArg) {
  const arg = typeof rawArg === 'string' ? rawArg.trim() : ''
  const raw = arg || String(matText.value || '').trim()
  const parsed = parseMaterialCode(raw)
  const code = parsed.ok ? parsed.code : raw
  const scanBatch = parsed.ok ? String(parsed.batch || '').trim() : ''
  // 码里的数量(每箱数量):老码没有 ⇒ 0,信息条里那一格不显示
  const scanQty = parsed.ok ? Number(parsed.boxQty) || 0 : 0
  clearMsg()
  cur.value = null
  batchRows.value = []
  scanInfo.value = null
  if (!code) { errText.value = tt('请先扫描或输入物料编码'); return }
  // 🔴 2026-11-01 用户报障「扫码…没有了」的修正:
  //   上一版把「已完成但生产领料单未审批」时的**扫码区整块隐藏**了 ——
  //   业务上没错(未审批不能退料),但现场看到的是"扫码框凭空消失",像是功能坏了。
  //   改成:扫码区**一直显示**,扫了再明确告诉他为什么现在不能退。
  if (isDone.value && !outAudited.value) {
    errText.value = tt('生产领料单还没审批,暂时不能退料:请先让仓管在「生产领料单」里审核通过')
    return
  }
  matLoading.value = true
  try {
    if (returnMode.value) {
      // ── 退料:问后端"这个料还能退多少"
      const res = await request.post('/px/mobilePick/returnScan', { id: docId.value, code })
      const d = res.data?.data || res.data || {}
      if (!(Number(d.可退数量) > 0)) {
        throw new Error(`${tt('这个物料已经退完了')}({{ already }} ${tt('已领')} ${fmtQty(d.已领数量)},${tt('已退')} ${fmtQty(d.已退数量)})`.replace('{{ already }}', ''))
      }
      cur.value = {
        编码: d.编码, 名称: d.名称, 规格: d.规格, 单位: d.单位,
        上限: Number(d.可退数量) || 0,
        已领数量: Number(d.已领数量) || 0,
        已退数量: Number(d.已退数量) || 0,
        BOM用量: 0,
      }
      // 默认填满可退数量(现场多半是整项退),用户可改
      curQty.value = cur.value.上限
      returnQty.value = { ...returnQty.value, [code]: curQty.value }
      return
    }

    // ── 领料:问库存与批次
    const res = await request.post('/px/mobilePick/scanMaterial', {
      id: docId.value, code, batch: scanBatch, side: 'pick',
    })
    const d = res.data?.data || res.data || {}
    cur.value = {
      编码: d.编码, 名称: d.名称, 规格: d.规格, 单位: d.单位,
      仓库: d.仓库, 仓库编码: d.仓库编码,
      待领数量: remainingPick(d),
      上限: Number(d.允许上限) || 0,
      BOM用量: Number(d.BOM用量) || 0,
      当前数量: Number(d.当前数量) || 0,
      已领数量: 0, 已退数量: 0,
    }
    batchRows.value = makeBatchRows(Array.isArray(d.批次) ? d.批次 : [], scanBatch)
    // 码里信息条(2026-12-02):批号/数量照实显示,并按「物料+批号」连带出那一批的仓库与可用量。
    //   码里没带批号 ⇒ 仓库/可用留空(不臆造),只显示物料编码。
    const hit = scanBatch ? batchRows.value.find((b) => b.lot === scanBatch) : null
    scanInfo.value = {
      code: String(cur.value.编码 || code),
      batch: scanBatch,
      qty: scanQty > 0 ? scanQty : null,
      warehouse: hit ? hit.warehouse : '',
      avail: hit ? hit.avail : null,
      unit: cur.value.单位 || '',
      notFound: !!scanBatch && !hit,
    }
    curQty.value = suggestedPick(d)
    // 扫完物料先按规则**默认勾选**(够本次数量为止;码里带批号 ⇒ 那一批最先),再按顺序填数量
    autoSelectBatches()
  } catch (e) {
    errText.value = errMsgOf(e) || tt('查询物料失败')
  } finally {
    matLoading.value = false
    // PDA 连扫(2026-11-16):扫完(命中/报错都算)光标回到物料扫码框;
    //   扫中后要填数量,「写入」成功后 saveQty / cancelLock 里各自再落一次
    focusScanNow(() => matInput.value, { delay: 120 })
  }
}

/**
 * 领料:数量变化 → **按当前勾选**重算拆批(2026-11-28)。
 *
 * <p>用户口径:「可勾选,按勾选的批次号再进行自动填入和排序,自动填入数量,按顺序扣批次号」。
 * 所以这里**不再自动改勾选**(自动勾选只在扫到物料那一刻做一次,见 {@link autoSelectBatches})——
 * 现场特意取消掉的批次不能在改数量时被自动勾回来。
 */
function onQtyChange(v) {
  if (returnMode.value) {
    // 退料:不拆批(按原领料批号回退),只更新本次退料表
    if (cur.value) {
      const q = round4(Math.min(Math.max(0, Number(v) || 0), cur.value.上限))
      returnQty.value = { ...returnQty.value, [cur.value.编码]: q }
      curQty.value = q
    }
    return
  }
  // 2026-12-02:一个批次都没勾时先按顺序自动勾(扫到物料那一刻默认 0/需求为 0 的情况,
  //   否则现场把数量清零再填,会卡在「库存不够:还差 X」且加不进去)
  if (!batchRows.value.some((b) => b.checked)) {
    autoSelectBatches()
    return
  }
  recalcBatches()
}

/**
 * 扫到物料后的**默认勾选**:按顺序勾到「够本次数量」为止(不够就有货的全勾)。
 * 码里带了批号 ⇒ 那一批排最前(用户扫的就是这一批)。
 */
function autoSelectBatches() {
  const r = allocateScannedFirst(batchRows.value, curQty.value)
  batchRows.value = r.rows
}

/** 勾选 / 数量变了 → 按顺序重算「本次」,勾选状态保持不变 */
function recalcBatches() {
  const firstLot = String((batchRows.value.find((b) => b.scanned) || {}).lot || '').trim()
  const r = reallocate(batchRows.value, round4(Number(curQty.value) || 0), { firstLot })
  batchRows.value = r.rows
}

/** 勾 / 取消勾某一批:整行参与或退出本次出库,数量随即重算 */
function onBatchCheck(i, on) {
  const next = batchRows.value.slice()
  if (!next[i]) return
  next[i] = { ...next[i], checked: !!on }
  batchRows.value = next
  recalcBatches()
}

/** 表头全选 / 全不选(批次多的物料不用一行行点) */
function onBatchCheckAll(on) {
  batchRows.value = checkAll(batchRows.value, !!on)
  recalcBatches()
}

/** 写入(领料:落库;退料:只是记在本次退料表里,提交时才落库) */
async function saveQty() {
  if (!cur.value || curQty.value == null || curQty.value < 0) return
  if (returnMode.value) {
    okText.value = `${tt('已记下')} ${cur.value.编码} · ${tt('退料')} ${fmtQty(curQty.value)} ${cur.value.单位}`
    matText.value = ''
    cur.value = null
    curQty.value = 0
    nextTick(() => matInput.value?.focus?.())
    return
  }
  saving.value = true
  clearMsg()
  try {
    const batches = issueParts(batchRows.value, curQty.value, cur.value)
    if (!batches) { errText.value = tt('请先选择发料仓库或批次'); return }
    if (shortage.value > 0) {
      const last = batches.at(-1)
      try {
        await ElMessageBox.confirm(
          tt('可用量不足，差额仍从以下仓库发出') + ' ' + last.仓库 + ' ' + last.批号 + ' · ' + fmtQty(last.数量),
          tt('库存不够'), { type: 'warning' })
      } catch { return }
    }
    const res = await request.post('/px/mobilePick/setQty', {
      id: docId.value, side: 'pick', code: cur.value.编码, qty: round4(curQty.value), batches,
    })
    const d = res.data?.data || res.data || {}
    pickRows.value = (d.领料明细 || []).map(normalize)
    doc.value = { ...doc.value, 物料项数: d.物料项数, 已领项数: d.已领项数 }
    pendingToken = ''
    okText.value = tt('已写入') + ' ' + cur.value.编码
    matText.value = ''
    cur.value = null
    batchRows.value = []
    curQty.value = 0
    nextTick(() => matInput.value?.focus?.())
  } catch (e) {
    errText.value = errMsgOf(e) || tt('写入数量失败')
  } finally {
    saving.value = false
  }
}

/**
 * 取消本次填写并**重新锁定**回到扫码状态(2026-10-30 用户口径
 * 「只有扫了对应物料的编码才能解锁填入,填入后要重新锁定」)。
 *
 * 与「写入」后的清空是同一套动作;写成一个函数,免得两处各写一遍后渐渐不一致。
 */
function cancelLock() {
  // ⚠ 先记下编码再清 cur —— 清空后就取不到了(第一次写这里时前后顺序反了)
  const code = cur.value ? cur.value.编码 : ''
  if (returnMode.value && code) {
    // 退料模式:本次记下的也一并撤掉(用户按"取消"就是不想要了)
    const next = { ...returnQty.value }
    delete next[code]
    returnQty.value = next
  }
  matText.value = ''
  cur.value = null
  batchRows.value = []
  // 码里信息条跟着一起清(2026-12-02):取消后不该还挂着上一张码的批号/数量
  scanInfo.value = null
  curQty.value = 0
  clearMsg()
  nextTick(() => matInput.value?.focus?.())
}

/**
 * 打一张**生产退料单**纸面报表(2026-11-16)。
 *
 * <p>用户口径:「其他领料,其他退料和生产退料。都要可以打印报表……打印格式和生产领料一样,只是名称不同」。
 * 生产退料与「其他退料」落同一张面板(MATERIAL_RET),区别只在标题与派单类型,
 * 所以这里显式给 kind = MAT_RET(见 business/slipPrint.js 的三种 kind)。
 *
 * <p>打印是次要动作:失败只提示,绝不影响已经入库的退料。
 */
async function printBackSlip(no) {
  const docNo = String(no || '').trim()
  if (!docNo) return
  printingBack.value = true
  try {
    const r = await printSlip({ kind: 'MAT_RET', docNo, source: 'mobilePick.return' })
    if (r.ok && r.mode === 'station') okText.value = `${tt('已发送到打印电脑')}：${docNo}`
    else if (r.ok) okText.value = `${tt('已调用本机打印')}：${docNo}`
    else errText.value = `${tt('打印失败')}：${docNo}${r.message ? ' · ' + r.message : ''}`
  } finally {
    printingBack.value = false
  }
}

/**
 * 补打印:抬头「退料单号」旁边那颗按钮。
 *
 * <p>多次退料时台账里的退料单号是**逗号分隔的一串**(见 MobilePickController.appendReturnNo),
 * 取最后一张 = 最近一次退料,与现场"刚退的那张要补打"的直觉一致。
 */
async function reprintBackSlip() {
  const raw = String(doc.value?.退料单号 || '')
  const no = raw.split(',').map((s) => s.trim()).filter(Boolean).pop() || ''
  if (!no) { errText.value = tt('这张单还没有退料单号'); return }
  clearMsg()
  await printBackSlip(no)
}

/** 打印工单二维码:优先发打印站点,没在线站点就用本机打印层 */
async function reprint() {  printing.value = true
  clearMsg()
  try {
    const res = await request.post('/px/mobilePick/reprint', { id: docId.value })
    const payload = (res.data?.data || res.data || {}).打印 || {}
    // 类型 = 生产领料单(2026-11-04):服务端按类型派单,只有勾了这个类型的电脑才会出纸
    const queued = await queueToPrintStation({ ...payload, 类型: PRINT_TYPE_PICK_SLIP, 来源: 'mobilePick.doc' })
    // 2026-11-16 打印缓存:服务端**收了**就算成功(代理掉线时单子进缓存,回来补打),
    //   所以判 queued 而不是 online —— 否则掉线时手机上再打一遍,现场就是两张纸。
    if (queued && queued.queued) { okText.value = queued.message || tt('已发送到打印电脑'); return }
    // 没有电脑订阅/开关关着 ⇒ 退回本机打印层(现场至少打得出来)
    if (queued && queued.message) errText.value = queued.message
    await printWoQr(payload)
  } catch (e) {
    errText.value = errMsgOf(e) || tt('打印失败')
  } finally {
    printing.value = false
  }
}

// 请求失败沿用轮次键，切单、改量或确认成功后再更换。
let pendingToken = ''
async function submit() {
  if (isDone.value || submitting.value || roundQty.value <= 0 || saving.value) return
  try {
    await ElMessageBox.confirm(
      tt('本次生成一张待审核的生产领料单，未领满可继续领料。确定提交？'),
      tt('提交本次领料'),
      { confirmButtonText: tt('确定提交'), cancelButtonText: tt('取消'), type: 'warning' },
    )
  } catch { return }
  submitting.value = true
  clearMsg()
  try {
    // 幂等键:同一轮连点两次 / 断网重发 ⇒ 后端返回已建的那一轮,不重复建单(方案 §3.3.2)
    const body = { id: docId.value }
    pendingToken ||= newRoundToken()
    body.roundToken = pendingToken
    const res = await request.post('/px/mobilePick/submit', body)
    const d = res.data?.data || res.data || {}
    doc.value = { ...doc.value, 状态: d.状态 || '已完成' }
    pendingToken = ''
    ElMessage.success(d.状态 !== '已完成' ? tt('本批已提交,可以接着领') : tt('已提交:生产领料单已生成'))
    await loadDoc()
    okText.value = tt('已提交') + ' ' + (d.领料单号 || '')
  } catch (e) {
    errText.value = errMsgOf(e) || tt('提交失败')
  } finally {
    submitting.value = false
  }
}

/**
 * 组装、混料手工「结单」:就是只领这些、不再领了 ⇒ 台账置已完成(完成方式=结单)。
 *
 * <p>为什么不希望它被自动重开:手工结单是现场的明确决定,出库单弃审时**不**自动回到未完成
 * (与「领满」自动完成区分开,靠 {@code 完成方式},方案 §2.4.2)。
 */
async function reopenRound() {
  if (closing.value) return
  try { await ElMessageBox.confirm(tt('重新打开后，未领部分将重新占用需求额度。'), tt('继续领料')) } catch { return }
  closing.value = true
  try {
    await request.post('/px/mobilePick/reopen', { id: docId.value })
    await loadDoc()
  } catch (e) { errText.value = errMsgOf(e) || tt('操作失败') }
  finally { closing.value = false }
}

async function closeRound() {
  if (isDone.value || closing.value) return
  try {
    await ElMessageBox.confirm(
      tt('结单后这张领料单不再继续领料(未领的部分视为不再领)。确定结单?'),
      tt('结单'),
      { confirmButtonText: tt('确定结单'), cancelButtonText: tt('取消'), type: 'warning' },
    )
  } catch { return }
  closing.value = true
  clearMsg()
  try {
    const res = await request.post('/px/mobilePick/close', { id: docId.value })
    const d = res.data?.data || res.data || {}
    okText.value = d.说明 || tt('已结单')
    ElMessage.success(tt('已结单'))
    await loadDoc()
  } catch (e) {
    errText.value = errMsgOf(e) || tt('结单失败')
  } finally {
    closing.value = false
  }
}

/**
 * 生成一个**轮次幂等键**(台账id + uuid)。
 *
 * <p>为什么放前端:后端每次请求都可能是"同一次点击的重发"(连点、断网重试),
 * 只有客户端知道"这是不是同一个动作"。后端用 `(台账id, 幂等键)` 的唯一索引兜底(方案 §3.3.2)。
 */
function newRoundToken() {
  const uuid = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  return `${docId.value}-${uuid}`
}
</script>

<style scoped src="./MobilePickDoc.css"></style>
