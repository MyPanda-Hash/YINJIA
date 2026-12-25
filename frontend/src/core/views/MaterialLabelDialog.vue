<template>
  <!-- 打印材料码(2026-10-04 用户口径「在打印材料的时候弹出一个弹窗,可以填写打印的批次号(按之前的格式预填)
       与勾选需要打印的行号和他的数量」):
        批次号(2026-12-09 用户口径「一张送货单就算一个批次号,跟采购订单无关」+「整单一个号、预填可改」)
        = **整张单共用一个** `yyyyMMdd-NN`:顶部预填(后端 prefBatchNo,按单内首个物料、打印当天取下一个号;
        只预告不占号)、**必填可改**,确定时整单所有常规行都用这个号 ⇒ 与「送货单打印材料码」同一口径;
        勾行 + 填本次打印数量(上限 = 该行头寸 − 其它打印记录已预约的量);
        ⚠ 一次可以勾**多行**、每行各出一张打印单(作废因此不连坐),但**号是整单一个**(不是一行一个);
        确定后**先落库登记**再出纸 —— 这张纸上的批次号从此成为该订单上批次号的权威值,
        生单对话框里它会是**独立的一行**（数量已从原行切走），勾它即按这个号生单。
       底部「已打印记录」是反查入口(用户不要新加面板,故放在这张弹窗里),可就地**作废**或**重打**。 -->
  <el-dialog
    :model-value="modelValue"
    :title="tt('打印材料码') + (orderNo ? ' · ' + orderNo : '')"
    :width="dlgWidth"
    top="3vh"
    class="mlq-dlg"
    append-to-body
    destroy-on-close
    @update:model-value="(v) => emit('update:modelValue', v)"
    @open="load"
  >
    <div v-loading="loading" class="mlq">
      <LabelPaperSelect v-model="paper" :disabled="busy" />
      <div class="mlq-bar">
        <span class="mlq-chip">{{ tt('供应商') }}: {{ head['供应商'] || head['供应商编码'] || '—' }}</span>
        <!-- 批次号(2026-12-09 用户口径「一张送货单就算一个批次号,跟采购订单无关」+「整单一个号、
             预填可改」):**整张单共用一个号**,与「送货单打印材料码」同一口径 ——
             预填值 = 后端 `prefBatchNo`(按该单首个物料、打印当天取下一个 `yyyyMMdd-NN`,只预告不占号),
             **必填、可改**;改了所有行都按这个号打(行上没有输入框,只有一列显示)。
             ⚠ 2026-12-09 之前的「行上逐行取号」已下线:一张单=一次送货=一个批次号 -->
        <span class="mlq-chip mlq-batch-note mlq-batch">
          {{ tt('批次号') }}<i class="mlq-star">*</i>:
          <el-input v-model="batchNo" size="small" class="mlq-batch-inp" clearable
            placeholder="yyyyMMdd-NN" />
        </span>
        <span class="mlq-chip mlq-tip mlq-batch-hint">
          {{ tt('批次号按物料自动取号,整张单统一一个;改了所有行都按这个号打') }}
        </span>
        <!-- 生产日期(2026-10-23 用户口径「在批次号后面加个生产日期,进行填写,填写后可以打印的材料码会加上生产日期」):
             紧跟在批次号右边;填了就会登记到这张打印单上,出纸时印到材料码「生产日期」栏(不填则该栏留空白手填) -->
        <span class="mlq-chip mlq-batch">
          {{ tt('生产日期') }}:
          <el-date-picker v-model="prodDate" type="date" size="small" class="mlq-prod-inp" clearable
            value-format="YYYY-MM-DD" :placeholder="tt('选择日期')" />
        </span>
        <span class="mlq-chip mlq-tip">{{ tt('打印上限 = 订单数量 − 已送 + 已退回 − 已打印未生单（不允许超送，按计量单位精度取整）') }}；{{ tt('已完成或被生单占用的明细不能打印（可查看）') }}</span>
        <!-- 2026-12-22 用户口径「供应商打印不能设置超送,必须等于订单数量,赠品保留」:
             「最高超额比例」显示撤掉,材料码上限固定 = 订单数量(不再给任何超送比例)。 -->
      </div>

      <!-- 一次可以勾**多行**,但服务端会**每行各出一张打印单**(用户口径「作废不希望连坐」+
           追加「一次是可以打印多行的」)—— 多行并进一张单会让作废连坐,所以粒度落在单上,不在弹窗上 -->
      <div class="mlq-oneline">{{ tt('可一次勾选多行；每行各自出一张打印单（作废只影响对应那一行）') }} · {{ tt('未勾选的明细行置灰、不能填写') }}</div>
      <!-- 每箱数量(2026-11-11 用户口径「材料码多加一个每箱数量打印,每箱数量才等于标识卡上的数量」;
           同日追加「打印份数还是通过 打印数量/每箱数量 计算出来,零头箱也根据计算带出」):
           卡面「数量」印每箱数量,张数 = ⌈本次打印数量 ÷ 每箱数量⌉,最后一箱不足则单独一张印零头。
           ⚠ 原来这里有一条「打几张卡在打印预览里设份数」的提示 —— 用户明确不要,已撤掉。 -->
      <!-- 按采购订单打印记录带入后:**本次打印数量与行**锁定(2026-11-09 用户口径),
           「每箱数量」**不锁**(2026-11-13 用户口径「只锁定本次打印数量就行,每箱数量可以填」——
           带入的只是纸上的数量,一箱装多少是打码时现场定的,锁掉就等于没法打);
           「取消带入」放在记录表的操作列(用户口径:取消按钮直接在操作那里) -->
      <div v-if="supplierMode && !sourcePrintNo" class="mlq-lock">
        {{ tt('供应商打印材料码必须按送货单打印：请先在下方选择一张已打印的送货单（没有送货单请先打印订单无金额）') }}
      </div>
      <div v-if="lockedBySource" class="mlq-lock">
        {{ supplierMode
          ? tt('已按送货单带入：本次打印数量和行已锁定；「每箱数量」仍可填，也能改上面的批次号和生产日期')
          : tt('已按采购订单打印记录带入：本次打印数量和行已锁定；「每箱数量」仍可填，也能改上面的生产日期') }}
        <span class="mlq-lock-no">{{ sourcePrintNo }}</span>
      </div>

      <!-- 未勾选的行置灰 + 行内不可填(2026-11-17 客户口径「没有勾选为灰色而且不能有输入」):
           灰类见 core/selection/pickRowStyle.js,样式在 styles/index.css -->
      <el-table ref="tableRef" :data="rows" row-key="id" border size="small" :height="tableHeight"
                :row-class-name="rowClassMain" @selection-change="onPicked">
        <el-table-column type="selection" width="42" :selectable="rowSelectable" />
        <el-table-column prop="行号" :label="tt('行号')" width="70" />
        <!-- 批次号:整单一个号(跟着上面那个输入框走,改一处全表都变);补登行才各有各的号,见下层那两张表 -->
        <el-table-column :label="tt('批次号')" min-width="110" show-overflow-tooltip>
          <template #default>{{ batchNo || '—' }}</template>
        </el-table-column>
        <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="130" show-overflow-tooltip />
        <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="130" show-overflow-tooltip />
        <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="110" show-overflow-tooltip />
        <el-table-column prop="数量" :label="tt('订单数量')" width="95" align="right" />
        <el-table-column prop="已送数量" :label="tt('已送')" width="80" align="right" />
        <el-table-column prop="已打印数量" :label="tt('已打印')" width="85" align="right" />
        <!-- 2026-12-22:占用数量 / 已完成状态(与打印送货单对齐;已完成明细只可查看不可打印) -->
        <el-table-column :label="tt('占用数量')" width="86" align="right">
          <template #default="{ row }">
            <span :class="{ 'mlq-occ': occupiedQtyOf(row) > 0 }" :title="occupiedTip(row, tt)">
              {{ occupiedQtyText(row) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column :label="tt('状态')" width="90" align="center">
          <template #default="{ row }">
            <el-tag v-if="pendingOf(row).occupied" size="small" type="warning" :title="occupiedTip(row, tt)">
              {{ tt('全部占用') }}
            </el-tag>
            <el-tag v-else-if="pendingOf(row).done" size="small" type="info">{{ tt('已完成') }}</el-tag>
            <span v-else class="mlq-tip">{{ tt('可加入') }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="剩余可打" :label="tt('剩余可打')" width="90" align="right" />
        <el-table-column :label="tt('本次打印数量')" width="150">
          <template #default="{ row }">
            <el-input-number v-model="qtyOf[row.id]" :min="0" :max="inputMaxOf(row)" :controls="false"
              :disabled="lockedBySource || !(inputMaxOf(row) > 0) || pickRowLocked(pickedKeys, row.id)"
              :precision="precisionOf(row)" style="width: 130px" />
          </template>
        </el-table-column>
        <!-- 每箱数量(2026-11-11):**必填**(用户口径「这个设计为必填」) —— 卡面「数量」印它,
             张数 = ⌈本次打印数量 ÷ 每箱数量⌉;0/空直接拦在确定打印那一步。
             ⚠ 2026-11-13 用户口径「打印材料码带入后,每箱数量填不了,只锁定本次打印数量就行」:
               它**不吃 lockedBySource**(带入后仍要能填),只按"本行有没有本次打印数量"决定可否输入。 -->
        <el-table-column width="150">
          <template #header><span class="mlq-req">{{ tt('每箱数量') }}</span></template>
          <template #default="{ row }">
            <el-input-number v-model="boxOf[row.id]" :min="0" :max="Number(qtyOf[row.id] || 0)" :controls="false"
              :disabled="!(Number(qtyOf[row.id] || 0) > 0) || pickRowLocked(pickedKeys, row.id)"
              :precision="precisionOf(row)"
              :placeholder="tt('必填')" style="width: 130px" />
          </template>
        </el-table-column>
        <el-table-column prop="计量单位" :label="tt('计量单位')" width="85" />
      </el-table>

      <div class="mlq-foot">
        <span>{{ tt('已选') }} <b>{{ picked.length }}</b> {{ tt('行') }} · {{ tt('本次合计') }}: <b>{{ totalQty }}</b>
          <span v-if="picked.length > 1" class="mlq-tip">（{{ tt('将生成') }} {{ picked.length }} {{ tt('张打印单') }}）</span>
        </span>
      </div>

      <!-- 整箱 / 零头箱提示(2026-11-11 用户口径「按每箱数量打印,并且给他提示零头箱数量不足每箱,
           可以单独打印零头箱相关数量」):只提示,不拦打印 —— 卡面仍按每箱数量出,零头由用户自己再打一张 -->
      <div v-if="boxHints.length" class="mlq-box-hint">
        <span v-for="(h, i) in boxHints" :key="i" class="mlq-box-line">{{ h }}</span>
      </div>

      <!-- 下层三块(2026-11-09 用户口径「下方会出现 3 个框,要求这 3 个框可以收缩,不要太冗杂」):
           ① 已生单可补打 ② 材料码已打印记录 ③ 采购订单打印记录(可据此打材料码)。
           默认全部收起,标题带条数,点开才展开;表格都留在 DOM 里(选行/ref 不受收缩影响)。 -->
      <el-collapse v-model="openPanels" class="mlq-collapse">
        <el-collapse-item v-if="!supplierMode && suppRows.length" name="supp">
          <template #title>
            <span class="mlq-coll-title">{{ tt('已生单可补打（已经收了的量还没打码）') }}</span>
            <span class="mlq-coll-count">{{ suppRows.length }}</span>
          </template>
          <div class="mlq-tip mlq-coll-tip">
            {{ tt('补打只为留痕：不占用余量、不会在生单弹窗里多出一行；批次号取该批货单据上的号，不可改') }}
          </div>
          <el-table ref="suppRef" :data="suppRows" row-key="suppKey" border size="small" max-height="200"
            :row-class-name="rowClassSupp" @selection-change="onSuppPicked">
            <el-table-column type="selection" width="42" :selectable="suppSelectable" />
            <el-table-column prop="批次号" :label="tt('批次号')" min-width="150" show-overflow-tooltip />
            <el-table-column prop="行号" :label="tt('行号')" width="60" />
            <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="120" show-overflow-tooltip />
            <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="120" show-overflow-tooltip />
            <el-table-column prop="去向单据" :label="tt('去向单据')" min-width="140" show-overflow-tooltip />
            <el-table-column prop="已收数量" :label="tt('已收')" width="85" align="right" />
            <el-table-column prop="已补登数量" :label="tt('已补打')" width="85" align="right" />
            <el-table-column prop="可补登数量" :label="tt('可补打')" width="90" align="right" />
            <el-table-column :label="tt('本次打印数量')" width="150">
              <template #default="{ row }">
                <el-input-number v-model="suppQty[row.suppKey]" :min="0" :max="Number(row['可补登数量'] || 0)"
                  :controls="false"
                  :disabled="lockedBySource || !(Number(row['可补登数量'] || 0) > 0) || pickRowLocked(suppKeys, row.suppKey)"
                  :precision="precisionOf(row)" style="width: 130px" />
              </template>
            </el-table-column>
            <!-- 补登行同样要印卡(2026-11-11):每箱数量同样**必填**,张数按 打印数量÷每箱数量 拆;
                 2026-11-13 与主表同口径:不吃 lockedBySource(带入后仍可填,只按本行数量决定可否输入) -->
            <el-table-column width="150">
              <template #header><span class="mlq-req">{{ tt('每箱数量') }}</span></template>
              <template #default="{ row }">
                <el-input-number v-model="suppBox[row.suppKey]" :min="0" :max="Number(suppQty[row.suppKey] || 0)"
                  :controls="false"
                  :disabled="!(Number(suppQty[row.suppKey] || 0) > 0) || pickRowLocked(suppKeys, row.suppKey)"
                  :precision="precisionOf(row)" :placeholder="tt('必填')" style="width: 130px" />
              </template>
            </el-table-column>
          </el-table>
        </el-collapse-item>

        <el-collapse-item name="records">
          <template #title>
            <span class="mlq-coll-title">{{ tt('已打印记录（本订单）') }}</span>
            <span class="mlq-coll-count">{{ (data.records || []).length }}</span>
          </template>
          <el-table :data="data.records || []" border size="small" max-height="200">
            <el-table-column prop="批次号" :label="tt('批次号')" min-width="160" />
            <el-table-column prop="生产日期" :label="tt('生产日期')" width="110" />
            <el-table-column prop="单据编号" :label="tt('打印单号')" min-width="150" />
            <el-table-column :label="tt('用途')" width="110" align="center">
              <template #default="{ row }">
                <el-tag :type="row['补登'] ? 'info' : 'success'" size="small">
                  {{ tt(row['补登'] ? '已生单补登' : '待生单') }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="打印量合计" :label="tt('打印量')" width="90" align="right" />
            <el-table-column prop="已生单合计" :label="tt('已生单')" width="90" align="right" />
            <el-table-column prop="未生单合计" :label="tt('未生单')" width="90" align="right" />
            <!-- 标签张数 + 零头箱标记(2026-11-11 用户口径「还要记录的打印里面对零头箱做标记」):
                 张数 = Σ⌈打印量 ÷ 每箱数量⌉(零头单独一张);零头箱一列给数量标签,没有就留横线 -->
            <el-table-column prop="标签张数" :label="tt('标签张数')" width="90" align="right" />
            <el-table-column :label="tt('零头箱')" width="110" align="center">
              <template #default="{ row }">
                <el-tag v-if="Number(row['零头箱']) > 0" type="warning" size="small" effect="dark">
                  {{ row['零头箱'] }}
                </el-tag>
                <span v-else class="mlq-tip">—</span>
              </template>
            </el-table-column>
            <el-table-column prop="行数" :label="tt('行数')" width="70" align="right" />
            <el-table-column prop="打印时间" :label="tt('打印时间')" width="150" />
            <el-table-column prop="打印次数" :label="tt('打印次数')" width="85" align="right" />
            <el-table-column :label="tt('操作')" width="130" align="center">
              <template #default="{ row }">
                <el-button link type="primary" :disabled="busy" @click="doReprint(row)">{{ tt('重打') }}</el-button>
                <el-button link type="danger" :disabled="busy" @click="doVoid(row)">{{ tt('作废') }}</el-button>
              </template>
            </el-table-column>
            <template #empty>{{ tt('该订单还没有打印过材料码') }}</template>
          </el-table>
        </el-collapse-item>

        <!-- 2026-11-09 用户口径「在打印材料码那里要可以看见对相关打印采购订单,也可以针对已经打印的采购订单打印材料码」 -->
        <el-collapse-item name="poPrints">
          <template #title>
            <span class="mlq-coll-title">{{ supplierMode
              ? tt('已打印送货单（可据此打材料码）')
              : tt('打印采购订单记录（可据此打材料码）') }}</span>
            <span class="mlq-coll-count">{{ poPrints.length }}</span>
          </template>
          <div class="mlq-tip mlq-coll-tip">
            {{ supplierMode
              ? tt('点「按这张送货单打码」把送货单上的数量带入上面各行；本次打印数量/行锁定，只可改批次号、生产日期、每箱数量')
              : tt('点「按这次打印打码」把这次采购订单纸上的数量带入上面各行的本次打印数量（取该版式的剩余可打封顶）') }}
          </div>
          <el-table :data="poPrints" border size="small" max-height="200" row-key="单据编号">
            <el-table-column prop="单据编号" :label="tt('打印单号')" min-width="150" />
            <el-table-column :label="tt('打印版式')" width="96" align="center">
              <template #default="{ row }">{{ tt(row['打印版式']) }}</template>
            </el-table-column>
            <el-table-column prop="行数" :label="tt('行数')" width="70" align="right" />
            <el-table-column prop="数量合计" :label="tt('数量合计')" width="96" align="right" />
            <el-table-column prop="金额合计" :label="tt('金额合计')" width="96" align="right" />
            <el-table-column prop="打印人" :label="tt('打印人')" width="96" />
            <el-table-column prop="打印时间" :label="tt('打印时间')" width="150" />
            <el-table-column prop="打印次数" :label="tt('打印次数')" width="85" align="right" />
            <el-table-column :label="tt('操作')" width="150" align="center">
              <template #default="{ row }">
                <!-- 已带入的那张记录:操作列直接变「取消带入」(2026-11-09 用户口径:取消按钮直接在操作那里) -->
                <el-button v-if="sourcePrintNo === String(row['单据编号'])" link type="danger" :disabled="busy"
                  @click="cancelSource">{{ tt('取消带入') }}</el-button>
                <!-- 2026-11-09 用户口径:按这张记录打过一次后按钮置灰,不能重复打 -->
                <el-button v-else link type="primary" :disabled="busy || lockedBySource || isUsedSrc(row['单据编号'])"
                  @click="applyPoPrint(row)">
                  {{ isUsedSrc(row['单据编号']) ? tt('已打码') : (supplierMode ? tt('按这张送货单打码') : tt('按这次打印打码')) }}
                </el-button>
              </template>
            </el-table-column>
            <template #empty>{{ supplierMode ? tt('该订单还没有打印过送货单') : tt('该订单还没有打印过采购订单') }}</template>
          </el-table>
        </el-collapse-item>
      </el-collapse>
    </div>
    <template #footer>
      <el-button :disabled="lockedBySource || (supplierMode && !sourcePrintNo)" @click="fillRemaining">{{ tt('按剩余量填充') }}</el-button>
      <el-button :disabled="lockedBySource" @click="clearAll">{{ tt('清空') }}</el-button>
      <el-button type="primary" :loading="busy" @click="confirm">{{ tt('确定并打印') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * MaterialLabelDialog — 采购订单「打印材料码」弹窗(2026-10-04)
 *
 * 为什么有这个弹窗:供应商自己打码时,标签上必须印批次号,而批次号原本要到**生单那一刻**才有。
 * 本弹窗把批次号前移:打印时**按该行物料取号**({@code yyyyMMdd-NN},2026-12-15 口径),
 * 确认后**先落库**(bd_pu_label/bl_pu_label)再出纸。
 * 打印记录即该行批次号的权威登记处,并**预约**该行数量(未生单的预约量从余量里扣减);
 * 生单对话框里它是**独立的一行**（数量已从原行切走），勾它即按这个号生单,不再按公式重算。
 *
 * ⚠ **一次可以勾多行,但每行各自出一张打印单**(用户口径:先「不能多行否则作废就全部作废了」,
 * 再追加「一次是可以打印多行的」⇒ 粒度落在**单**上而不是弹窗上):
 * 勾 3 行 ⇒ 落 3 张 bd_pu_label(同一个批次号、3 个单号),作废其中一张只影响它自己那一行。
 * 方案:docs/plans/2026-10-04-采购订单材料码批次号方案.md
 *
 * 出纸复用 printProductCards(75×100mm 产品标识卡),这次把「批次」传真值 ——
 * 纸面不再留横线,二维码也随之带上批号段(公司代码@物料编码@批次号,与采购入库单标识卡同口径)。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
// 未勾选的行置灰 + 不可填(2026-11-17 客户口径;四个打印/生单弹窗共用同一份,见该模块头注释)
import { pickRowClass, pickRowLocked } from '@core/selection/pickRowStyle'
// 2026-12-22:占用数量 / 已完成(与打印送货单/生单弹窗同一份判定:金蝶未入库 − 在途占用)
import { pendingOf, occupiedQtyOf, occupiedQtyText, occupiedTip } from '@core/selection/orderPending'
import { fullBoxes, remainderQty, cardsOfQty } from '@/business/materialCardSplit'
// 2026-12-22 供应商打印材料码改为**按送货单打**(走供应商门户的送货单打码接口:数量取送货单行,不信前端)
import { printDeliveryLabels } from '@/business/supplierDeliveryNoteApi'

import LabelPaperSelect from './LabelPaperSelect.vue'

const paper = ref('100x75')
const engine = usePanelRuntime()
/** 纸质单据打印(与其让本组件直接依赖 atom print-formats,不如统一<｜hy_place▁holder▁no▁813｜>面板 runtime 下发) */
const printProductCards = (rows, opts) => engine.printProductCards(rows, { ...opts, paper: paper.value })

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 采购订单号(当前单据) */
  orderNo: { type: String, default: '' },
  /** 面板编码:供应商采购打印 SUPPLIER_PU_ORDER 必须按送货单打印材料码(2026-12-22) */
  panelCode: { type: String, default: 'PU_ORDER' },
})
const emit = defineEmits(['update:modelValue', 'printed'])
/** 供应商采购打印(送货单制):材料码只能基于已打印的送货单(无金额) */
const supplierMode = computed(() => props.panelCode === 'SUPPLIER_PU_ORDER')

/**
 * 弹窗尺寸(2026-11-11 用户口径「弹窗需要尽量大,减少左右横拉」):
 * 原来写死 1000px,而这张表已经有 11 列(加「每箱数量」后 12 列)⇒ 首屏就出横向滚动条。
 * 改成**跟屏幕走**:宽度 min(1560px, 96vw),表格高度随窗口高算(减去弹窗头/工具栏/提示/页脚),
 * 大屏一次看全,小屏也留得住纵向滚动,不再左右横拉。
 */
const dlgWidth = 'min(1560px, 96vw)'
/**
 * 明细表高度:① 窗口高 − 弹窗占位(3vh 顶距 + 标题 + 工具栏 2 行 + 表头 + 合计/提示 + 折叠标题 + 页脚);
 * ② 再按行数收口 —— 只有 1 行时不要留一大片空白(与采购订单打印弹窗同款自适应)。
 */
const winH = ref(typeof window !== 'undefined' ? window.innerHeight : 900)
const tableHeight = computed(() => {
  const capacity = Math.max(220, Math.min(620, (winH.value || 900) - 380))
  const needed = 42 + rows.value.length * 42
  return Math.max(120, Math.min(capacity, needed))
})
const onWinResize = () => { winH.value = window.innerHeight || 900 }
onMounted(() => {
  onWinResize()
  window.addEventListener('resize', onWinResize)
})
onBeforeUnmount(() => window.removeEventListener('resize', onWinResize))

const loading = ref(false)
const busy = ref(false)
const data = ref({})
/** 材料码上限:2026-12-22 起不允许超送,固定 = 订单数量(所有账号都限额;后端仍下 限额/overRatio 仅兼容旧前端) */
const head = computed(() => data.value || {})
const rows = computed(() => data.value.lines || [])
// 批次号(2026-12-09 用户口径「一张送货单就算一个批次号,跟采购订单无关」):**整单共用一个号**,
// 弹窗顶部预填(后端 prefBatchNo)、**可改**;离开弹窗前都以它为准(出纸取落库后的真号)
const batchNo = ref('')
/** 生产日期(2026-10-23):批次号旁边填,`YYYY-MM-DD`(**不是** Date 对象,el-date-picker 用 value-format 直接给串);
 *  默认空 —— 生产日期是事实,系统不猜;空则卡面该栏留空白手填线(与原行为一致) */
const prodDate = ref('')
const tableRef = ref(null)
/** **多选**:本次要打的行(勾选是权威;服务端会按**每行一张单**落库) */
const picked = ref([])
const qtyOf = reactive({})
/**
 * 行键 → 每箱数量(2026-11-11 用户口径「每箱数量才等于标识卡上的数量」)。
 * 0 / 空 = 未填 ⇒ 卡面「数量」回退印本次打印数量(与旧版一致,历史行也会落在这一支)。
 */
const boxOf = reactive({})
/** 下层三块(已生单可补打 / 材料码已打印记录 / 打印采购订单记录)默认全收起 —— 2026-11-09 用户口径「可收缩,不要太冗杂」 */
const openPanels = ref([])
/** 本订单的来源打印记录:供应商面板=已打印送货单(无金额),内部采购订单=有金额打印记录 */
const poPrints = ref([])
/** 本次是从哪张打印记录带出来的(空=不是按记录打);供应商面板恒为无金额送货单 */
const sourcePrintNo = ref('')
/** 来源记录的打印版式(有金额/无金额),决定确认时走哪条打码接口 */
const sourceFormat = ref('')
/** 已打过材料码的打印记录(服务端下发;界面据此置灰,不能重复打) */
const usedSrcSet = computed(() => new Set((data.value['已打码打印单'] || []).map(String)))
/**
 * 本窗口里刚打完的来源记录(2026-11-09「只可以对应打印一次」):服务端已落库,
 * 但重载是异步的 —— 先在本地算已用,按钮立刻置灰,不给"连点两次"的窗口。
 */
const usedLocal = ref([])
const isUsedSrc = (no) => usedSrcSet.value.has(String(no)) || usedLocal.value.includes(String(no))
/**
 * 是否已按「采购订单打印记录」带入(2026-11-09 用户口径:
 * 点击按这次打印打码后,不能改变数量和行号,只可以写上面的批次号和生产日期) ⇒ 锁定表格。
 */
const lockedBySource = computed(() => !!sourcePrintNo.value)
/** 取消带入:解除锁定(数量/行恢复可改),来源清空,已勾选与数量保持当前值由用户自行调整 */
function cancelSource() {
  sourcePrintNo.value = ''
  sourceFormat.value = ''
}

const pickedKeys = computed(() => new Set(picked.value.map((r) => r.id)))
/** 未勾选的行置灰(2026-11-17 客户口径):主表行键 = 采购订单行 id(与 el-table 的 row-key="id" 同源)
 *  ⚠ 行键必须与表格 row-key 一致 —— 传错就会整表都灰(这种错只会在界面上看得出来,单测抓不到)。 */
const rowClassMain = computed(() => pickRowClass(pickedKeys.value, (r) => r.id))
const totalQty = computed(() => {
  let s = 0
  for (const r of rows.value) if (pickedKeys.value.has(r.id)) s += Number(qtyOf[r.id] || 0) || 0
  return Math.round(s * 100) / 100
})
/** 该行本次最多能打多少(服务端算好的「剩余可打」;前端只做即时约束,后端还会重算一遍) */
function capOf(row) {
  return Math.max(0, Number(row?.剩余可打 || 0))
}
/** 供应商按送货单打印时,本次打印数量上限=送货单带入的数量本身(不按订单剩余可打收口/夹 0);
 *  内部采购订单仍是订单行剩余可打 */
function inputMaxOf(row) {
  if (supplierMode.value) return Math.max(0, Number(qtyOf[row.id] || 0) || 0)
  return capOf(row)
}
/** 行号(给零头箱提示定位用;补登行也按采购订单行id 反查同一张表的行号) */
function lineNoOf(lineId) {
  const hit = rows.value.find((r) => Number(r.id) === Number(lineId))
  return hit ? hit['行号'] : ''
}
/* 张数/零头口径(2026-12-15 抽出):fullBoxes / remainderQty / cardsOfQty 统一在
   business/materialCardSplit.js —— 「打印材料码」与「历史送货单打印」共用同一份,别再各写一遍 */
/**
 * 弹窗底部提示:逐行给「每箱 X ⇒ 全箱 N 张 + 零头箱 M(单独一张)」。
 * 2026-11-11 第二轮:零头箱不再是"让用户自己再打一张",而是**由张数计算自动带出**一张零头卡
 * (用户口径「零头箱也根据计算带出」),所以这里改说"自动出零头卡"。
 */
function boxHintText(lineNo, qty, box) {
  const { full, rem, cards } = cardsOfQty(qty, box)
  const head = `${tt('行号')} ${lineNo ?? ''}：${tt('每箱')} ${box} ⇒ ${tt('共 {n} 张').replace('{n}', String(cards))}`
  // 有零头时:零头那张卡已按计算自动带出,这里只把"整箱几箱 + 零头多少"说清楚
  return rem > 0
    ? `${head}（${tt('整箱')} ${full} + ${tt('零头箱')} ${rem}，${tt('零头不足一箱，已自动出卡')}）`
    : `${head}（${tt('整箱')} ${full}）`
}
/** 当前勾选行的整箱/零头提示(没填每箱数量的行不提示) */
const boxHints = computed(() => {
  const out = []
  for (const r of rows.value) {
    if (!pickedKeys.value.has(r.id)) continue
    const qty = Number(qtyOf[r.id] || 0) || 0
    const box = Number(boxOf[r.id] || 0) || 0
    if (qty > 0 && box > 0) out.push(boxHintText(r['行号'], qty, box))
  }
  for (const r of suppPicked.value) {
    const qty = Number(suppQty[r.suppKey] || 0) || 0
    const box = Number(suppBox[r.suppKey] || 0) || 0
    if (qty > 0 && box > 0) out.push(boxHintText(r['行号'], qty, box))
  }
  return out
})
/** 该行输入框精度 = 单位小数位数(2026-11-09:计件单位 0 位、kg/米 3 位;服务端逐行下发) */
function precisionOf(row) {
  const n = Number(row?.小数位数)
  return Number.isFinite(n) ? Math.max(0, Math.min(4, Math.trunc(n))) : 2
}
/** 已完成(金蝶收满 或 被生单在途占用吃光)的行只可查看,不可勾选打印 */
function rowDone(row) {
  return pendingOf(row).done
}
/** 有可打量且未完成才让勾;按打印记录带入后**行锁定**,一律不许改勾选 */
function rowSelectable(row) {
  return !lockedBySource.value && capOf(row) > 0 && !rowDone(row)
}

/* ── 下层「已生单可补打」:已收但还没打码的量(按 订单行 × 已生单批次号 一行) ── */
const suppRef = ref(null)
const suppPicked = ref([])
const suppQty = reactive({})
/** 补登行的每箱数量(键同上):补登也要印卡,卡面数量同样取每箱数量 */
const suppBox = reactive({})
/** 补登行的唯一键(行id + 批次号;批次号里可能有特殊字符,故用 \u0001 拼) */
const suppKeyOf = (row) => `${row['采购订单行id']}\u0001${row['批次号']}`
const suppRows = computed(() => (data.value['补登行'] || []).map((r) => ({ ...r, suppKey: suppKeyOf(r) })))
/** 补登表的勾选键 + 未勾选行置灰(2026-11-17 客户口径):补登行必须显式勾,未勾的同样灰且不可填。
 *  行键 = suppKey(与 el-table 的 row-key="suppKey" 同源),不能拿 id —— 补登表里同一行 id 会出现多次。 */
const suppKeys = computed(() => new Set(suppPicked.value.map((r) => r.suppKey)))
const rowClassSupp = computed(() => pickRowClass(suppKeys.value, (r) => r.suppKey))
function suppSelectable(row) {
  // 按打印记录带入后,补登行也不许再勾(数量/行都锁定)
  return !lockedBySource.value && Number(row['可补登数量'] || 0) > 0
}
function onSuppPicked(list) {
  suppPicked.value = list || []
  for (const r of suppPicked.value) {
    if (!(Number(suppQty[r.suppKey] || 0) > 0)) suppQty[r.suppKey] = Number(r['可补登数量'] || 0)
  }
}

async function load() {
  if (!props.orderNo) return
  loading.value = true
  try {
    data.value = await engine.puLabelDialog(props.orderNo)
    // 服务端已回「已打码打印单」⇒ 本地临时标记清空(作废后可重新用,以服务端为准)
    usedLocal.value = []
    // 生产日期:取服务端回的可选预填(目前恒空,不猜),每次开窗重置,避免沿用上次的值
    prodDate.value = String(data.value?.['生产日期'] || '')
    // 批次号(整单一个):预填服务端按物料预告的号,可改;老接口没有 prefBatchNo 时退回行上的号
    batchNo.value = String(data.value?.['prefBatchNo'] || (data.value?.lines || [])[0]?.['批次号'] || '')
    Object.keys(qtyOf).forEach((k) => delete qtyOf[k])
    Object.keys(boxOf).forEach((k) => delete boxOf[k])
    for (const r of rows.value) {
      // 供应商打印(2026-12-22):必须按送货单打材料码 ⇒ 未选送货单前数量置 0,不让按订单余量直接打
      qtyOf[r.id] = supplierMode.value ? 0 : (capOf(r) > 0 ? capOf(r) : 0)
      // 每箱数量:服务端回的是"该行最近一次打印填过的值"(0=从没填过 ⇒ 留空(null 才显示占位词),
      // 出纸回退本次打印数量)
      boxOf[r.id] = Number(r['每箱数量'] || 0) > 0 ? Number(r['每箱数量']) : null
    }
    // 下层补登:数量与勾选每次都清空(默认不勾 —— 补登是"事后补打",必须显式选)
    Object.keys(suppQty).forEach((k) => delete suppQty[k])
    Object.keys(suppBox).forEach((k) => delete suppBox[k])
    suppPicked.value = []
    for (const r of suppRows.value) {
      suppQty[r.suppKey] = 0
      suppBox[r.suppKey] = Number(r['每箱数量'] || 0) > 0 ? Number(r['每箱数量']) : null
    }
    // 默认勾上**所有有可打量**的行(内部采购订单老口径);供应商面板不默认勾,等选中送货单后由 applyPoPrint 勾
    await Promise.resolve()
    syncPick(supplierMode.value ? [] : rows.value.filter((r) => capOf(r) > 0 && !rowDone(r)).map((r) => r.id))
    await nextTick()
    suppRef.value?.clearSelection()
    // 来源打印记录:内部采购订单=有金额记录(老口径);供应商采购打印=已打印送货单(无金额,2026-12-22)
    try {
      const list = await engine.puPrintRecords(props.orderNo)
      poPrints.value = (list || []).filter((r) => String(r['打印版式']) === (supplierMode.value ? '无金额' : '有金额'))
      sourcePrintNo.value = ''
      sourceFormat.value = ''
      // 供应商面板:自动带入最近一张还没打过材料码的送货单,打开弹窗就能看到送货单数量
      if (supplierMode.value && poPrints.value.length) {
        const candidate = poPrints.value.find((r) => !isUsedSrc(r['单据编号']))
        if (candidate) await applyPoPrint(candidate, true)
      }
    } catch (e) {
      poPrints.value = []
    }
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('材料码数据加载失败'))
  } finally {
    loading.value = false
  }
}

/** 勾选集合 → 表格勾选态(并同步 picked,避免依赖 selection-change 的时序) */
function syncPick(ids) {
  const set = new Set(ids)
  tableRef.value?.clearSelection()
  picked.value = []
  for (const r of rows.value) if (set.has(r.id)) tableRef.value?.toggleRowSelection(r, true)
  picked.value = rows.value.filter((r) => set.has(r.id))
  prefill()
}
function onPicked(list) {
  picked.value = list || []
  prefill()
}
/** 新勾上的行按剩余可打量预填(已填过的不覆盖:取消勾选不吞已填数量,重勾还能用) */
function prefill() {
  for (const r of picked.value) if (!(Number(qtyOf[r.id] || 0) > 0)) qtyOf[r.id] = capOf(r)
}
function fillRemaining() {
  for (const r of rows.value) qtyOf[r.id] = capOf(r)
  syncPick(rows.value.filter((r) => capOf(r) > 0).map((r) => r.id))
}
function clearAll() {
  // 清空数量时「每箱数量」一并归零(否则 max=0 的输入框会留着上次的残值,看着像没清干净)
  for (const r of rows.value) {
    qtyOf[r.id] = 0
    boxOf[r.id] = null
  }
  syncPick([])
}

/**
 * 按某次打印记录打材料码:
 *  - 内部采购订单(有金额记录,2026-11-09):把那次纸上的每行打印数量带入并勾上,封顶取该行剩余可打;
 *  - 供应商采购打印(2026-12-22):必须按送货单(无金额)打,数量直接取送货单行(不再按订单余量重算),
 *    带入后本次打印数量/行锁定,只留批次号/生产日期/每箱数量可改。
 */
async function applyPoPrint(row, silent = false) {
  const no = row?.['单据编号']
  if (!no) return
  busy.value = true
  try {
    const res = await engine.puPrintDetail(no)
    const byLine = new Map()
    for (const l of res?.lines || []) {
      const id = Number(l['采购订单行id'])
      // 打印记录明细里这一列叫「数量」(= 打印数量,见服务端 detail());兼容旧键
      if (id) byLine.set(id, Number(l['数量'] ?? l['打印数量']) || 0)
    }
    const ids = []
    for (const r of rows.value) {
      const q = byLine.get(Number(r.id))
      if (q == null) continue
      if (rowDone(r)) { qtyOf[r.id] = 0; continue }
      const cap = capOf(r)
      // 2026-12-22:供应商也按可用余量(金蝶未入库 − 生单占用 − 已预约)封顶,不再无条件取送货单数量;
      // 已完成/被占用满的行不可打印(可查看)。内部采购订单仍按剩余可打收口。
      const v = cap > 0 ? Math.min(q, cap) : 0
      qtyOf[r.id] = v
      if (v > 0) ids.push(r.id)
    }
    if (!ids.length) {
      if (!silent) ElMessage.warning(tt(supplierMode.value
        ? '这张送货单的明细在这张订单里没有可打的量'
        : '这次打印的明细在这张订单里没有可打的量'))
      return
    }
    syncPick(ids)
    sourcePrintNo.value = no     // 记下来源:打印时带给服务端,打过一次就不能再用这张记录
    sourceFormat.value = String(row['打印版式'] || '')
    // 带入后**数量/行**锁定(2026-11-09):补登区一并清空并锁住,只留批次号/生产日期/每箱数量可改
    // (2026-11-13 用户口径:每箱数量不跟着锁 —— 带入的是纸上的数量,一箱装多少由打码时现场填)
    suppPicked.value = []
    for (const k of Object.keys(suppQty)) suppQty[k] = 0
    suppRef.value?.clearSelection()
    const clamped = !supplierMode.value && rows.value.some((r) => {
      const q = byLine.get(Number(r.id))
      return q != null && q > capOf(r)
    })
    if (!silent) {
      ElMessage.success(`${supplierMode.value ? tt('已按送货单') : tt('已按')} ${no} ${tt('带入打印数量')}${clamped ? tt('（超出剩余可打的已按上限收口）') : ''}`)
    }
  } catch (e) {
    if (!silent) ElMessage.error(engine.errMsg(e) || tt('打印记录明细加载失败'))
  } finally {
    busy.value = false
  }
}

/** 出纸:纸上的号 = 库里的号(先落库再打印);生产日期取**服务端回读的单头值**(不取输入框 ——
 *  人工填了又没落库的话,纸上印的就是"系统里没有的日期",返查对不上)
 *
 *  **卡面「数量」= 每箱数量;张数 = ⌈本次打印数量 ÷ 每箱数量⌉**(2026-11-11 用户口径
 *  「每箱数量才等于标识卡上的数量」+ 同日追加「打印份数还是通过 打印数量/每箱数量 计算出来,
 *  零头箱也根据计算带出」):
 *    本次 2450 / 每箱 200 ⇒ 12 张整箱卡(各印 200)+ 1 张零头卡(印 50)= 13 张;
 *    正好整除时不出零头卡。没填每箱数量(0/NULL,仅历史单会出现)才回退「一张卡印整批」的旧行为。 */
function cardsOf(res) {
  const date = res['生产日期'] || ''
  const out = []
  for (const l of res?.lines || []) {
    const box = Number(l['每箱数量'] || 0) || 0
    const qty = Number(l['打印数量'] || 0) || 0
    const base = {
      编码: l['物料编码'],
      规格: l['规格型号'] || '',
      // 批次号(2026-12-09):**逐行取真号** —— 整单一个号时 top 与 line 相同;补登/混合场景各行不同,
      //   只取单头会印出空白批次(多行打印时单头号为空)⇒ 卡面与二维码都丢批号段
      批次: l['批次号'] || res['批次号'] || '',
      订单编号: props.orderNo,
      供应商名称: head.value['供应商'] || '',
      生产日期: date,
      // 每箱数量(2026-11-24 用户口径「标识卡的二维码要带每箱数量」):二维码多加第 4 段
      //   公司代码@物料编码@批号@每箱数量(print-formats.productCardQrText);0=历史单未填 ⇒ 码不加这一段
      每箱数量: box,
    }
    if (!(box > 0)) { out.push({ ...base, 数量: qty }); continue }
    const { full, rem } = cardsOfQty(qty, box)
    for (let i = 0; i < full; i++) out.push({ ...base, 数量: box })     // 整箱:每张印每箱数量
    if (rem > 0) out.push({ ...base, 数量: rem })                       // 零头箱:单独一张,印零头数量
  }
  return out
}

/** 张数上限:每箱数量填错(比如填 1)会瞬间出上千张纸 —— 超出就先拦下来让人核对 */
const MAX_CARDS = 1000

async function confirm() {
  const useDeliveryNote = supplierMode.value || sourceFormat.value === '无金额'
  // 供应商打印材料码必须按已打印的送货单打(2026-12-22):没选送货单不许出纸
  if (supplierMode.value && !sourcePrintNo.value) {
    ElMessage.warning(tt('请先在下方选择一张已打印的送货单，再按送货单打印材料码'))
    return
  }
  const lines = rows.value
    .filter((r) => pickedKeys.value.has(r.id) && Number(qtyOf[r.id] || 0) > 0)
    .map((r) => ({
      采购订单行id: r.id, 打印数量: Number(qtyOf[r.id]),
      每箱数量: Number(boxOf[r.id] || 0) || 0,
    }))
  // 下层补登行:各自带自己的批次号(该批货单据上的号),标记 补登=true
  // 供应商面板按送货单打印时不带补登行(补登是内部「已生单可补打」口径)
  const supLines = supplierMode.value ? [] : suppPicked.value
    .filter((r) => Number(suppQty[r.suppKey] || 0) > 0)
    .map((r) => {
      const box = Number(suppBox[r.suppKey] || 0) || 0
      return {
        采购订单行id: r['采购订单行id'], 打印数量: Number(suppQty[r.suppKey]),
        批次号: String(r['批次号'] || ''), 补登: true, 每箱数量: box,
      }
    })
  const all = [...lines, ...supLines]
  if (!all.length) { ElMessage.warning(tt('请至少勾选一行并填写本次打印数量')); return }
  // 2026-12-22:已完成/被占用满的明细不可打印(可查看;前端已禁选,这里再兜一层)
  if (rows.value.some((r) => pickedKeys.value.has(r.id) && rowDone(r))) {
    ElMessage.warning(tt('已完成或被占用的明细不能打印（可查看）'))
    return
  }
  const overCap = rows.value.find((r) => pickedKeys.value.has(r.id) && Number(qtyOf[r.id] || 0) > capOf(r) + 1e-6)
  if (overCap) {
    ElMessage.warning(`${tt('本次数量超出该行可打印余量')} · ${tt('行号')} ${overCap['行号']}`)
    return
  }
  // 每箱数量**必填**(2026-11-11 第二轮用户口径「这个设计为必填」):张数靠它算,空着就算不出纸
  const missing = all.filter((l) => !(Number(l['每箱数量']) > 0))
  if (missing.length) {
    ElMessage.warning(`${tt('请填写每箱数量（必填）')} —— ${missing.map((l) => `${tt('行号')} ${lineNoOf(l['采购订单行id'])}`).join('；')}`)
    return
  }
  // 批次号(2026-12-09 用户口径「一张送货单就算一个批次号」):整单一个号、必填、可改
  const batch = String(batchNo.value || '').trim()
  if (!batch) { ElMessage.warning(tt('请填写批次号(必填)')); return }
  // 张数守卫(每箱数量填错会出上千张纸)
  const totalCards = all.reduce((n, l) => n + cardsOfQty(Number(l['打印数量']) || 0, Number(l['每箱数量']) || 0).cards, 0)
  if (totalCards > MAX_CARDS) {
    ElMessage.warning(`${tt('按每箱数量算出的标签张数过多（{n} 张），请核对每箱数量').replace('{n}', String(totalCards))}`)
    return
  }
  // 零头箱提醒(2026-11-11 用户口径「还要给出有零头箱的提示」):**只提示不拦** ——
  // 零头那一张已按计算自动带出,这里只是让人知道"最后一张印的是零头数量"
  const odd = all
    .map((l) => ({ lineNo: lineNoOf(l['采购订单行id']), qty: Number(l['打印数量']) || 0, box: Number(l['每箱数量']) || 0 }))
    .filter((x) => x.box > 0 && remainderQty(x.qty, x.box) > 0)
  if (odd.length) {
    ElMessage({
      type: 'warning',
      duration: 6000,
      message: `${tt('有零头箱：整批不是每箱数量的整数倍，零头箱会单独出一张卡（卡面印零头数量）')} —— `
        + odd.map((x) => `${tt('行号')} ${x.lineNo}：${tt('零头箱')} ${remainderQty(x.qty, x.box)}`).join('；'),
    })
  }
  busy.value = true
  try {
    // 供应商面板(2026-12-22):按送货单打码 —— 数量由服务端取送货单行(不信前端),
    // 每行一张材料码打印单;作废/补打仍走同一套记录。内部采购订单仍走原 /px/puLabel/print。
    const res = useDeliveryNote
      ? await printDeliveryLabels({
        docNos: [sourcePrintNo.value],
        prodDate: String(prodDate.value || '').trim(),
        lines: all.map((l) => ({
          送货单号: sourcePrintNo.value,
          采购订单行id: l['采购订单行id'],
          每箱数量: l['每箱数量'],
          批次号: batch,
        })),
      })
      // 可以一次勾多行:服务端**每行各出一张打印单**(作废因此只影响对应那一行)
      : await engine.puLabelPrint({
        orderNo: props.orderNo, batchNo: batch,   // 整单一个号(预填可改;服务端只在为空时才按物料现取)
        // 生产日期(2026-10-23):与批次号一起登记在单头,出纸时印到卡面「生产日期」栏;空串 = 不登记
        prodDate: String(prodDate.value || '').trim(), lines: all,
        // 来源打印记录(2026-11-09):按「有金额」采购订单打印记录打码时带上,服务端防重复 + 界面置灰
        ...(sourcePrintNo.value ? { sourcePrintNo: sourcePrintNo.value } : {}),
      })
    // ⚠ 打印层挂上后 window.print() 是**异步**返回的(打印对话框还开着)。
    //   原来这里紧接着 load() 刷新弹窗 ⇒ 打印对话框期间又发请求又重绘,界面像卡死(2026-10-29)。
    //   现在把刷新放到 onDone(打印层摘掉 / afterprint)之后。
    let afterPrint = null
    let printDone = false      // onDone 可能比下面的赋值先到(打印被浏览器拒/层摘得快)
    let refreshed = false      // 只刷新一次(onDone 与兜底定时器都可能触发)
    const refreshOnce = () => { if (refreshed) return; refreshed = true; load() }
    const sent = await printProductCards(cardsOf(res), { onDone: () => { printDone = true; if (afterPrint) afterPrint() } })
    const docs = res['单据编号列表'] || [res['单据编号']]
    // 批次号(2026-12-09):整单一个号 —— 顶层给的就是真号;批次号列表仍保留(服务端逐行下发,兜底用)
    const nos = [...new Set((Array.isArray(res['批次号列表']) ? res['批次号列表'] : []).filter(Boolean))]
    const batchTxt = res['批次号'] ? String(res['批次号']) : nos.join('、')
    const tail = `（${tt('批次号')} ${batchTxt}${res['生产日期'] ? ` · ${tt('生产日期')} ${res['生产日期']}` : ''}）`
    if (sent) ElMessage.success(docs.length > 1
      ? `${tt('已登记并打印 {n} 张打印单').replace('{n}', docs.length)}${docs.join('、')}${tail}`
      : `${tt('已登记并打印')} ${res['单据编号']}${tail}`)
    // 同一物料重复使用旧批次号:后端只提示、不拦截 —— 这里把提示亮出来,纸照常打
    const batchTips = Array.isArray(res?.['提示']) ? res['提示'].filter(Boolean) : []
    if (batchTips.length) ElMessage({ type: 'warning', duration: 8000, message: batchTips.join('；') })
    emit('printed', {
      orderNo: props.orderNo, docNo: res['单据编号'], batchNo: res['批次号'] || nos[0] || '', count: docs.length,
      fromDelivery: useDeliveryNote,
    })
    // 本地立刻标记来源已用(按钮马上置灰,不等异步重载),再按 1.5s 兜底刷新
    if (sourcePrintNo.value && !usedLocal.value.includes(sourcePrintNo.value)) {
      usedLocal.value = [...usedLocal.value, sourcePrintNo.value]
    }
    // 刷新"剩余可打/已打印/已打码状态":打印对话框可能还开着 → 先挂起,onDone 里再执行。
    // 2026-11-09 用户反馈「要重新进入才会更新已打印状态」⇒ 加 1.5s 兜底定时器:
    // 浏览器不派发 afterprint / 打印层被系统摘掉时,也能自己刷新,不必关窗重进。
    afterPrint = refreshOnce
    setTimeout(refreshOnce, 1500)
    // onDone 已来过 / 打印层已摘(打印被浏览器拒)⇒ 立即刷新,别傻等
    if (printDone || !document.getElementById('yj-print-host')) afterPrint()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('打印登记失败'))
  } finally {
    busy.value = false
  }
}

/** 重打/补打(2026-12-22):同一张材料码打印单原样再打 copies 份;尾箱仍按每箱数量单独出卡 */
async function doReprint(row) {
  let copies = 1
  try {
    const { value } = await ElMessageBox.prompt(
      tt('请输入要补打的份数（1~50）'),
      `${tt('重打/补打')} · ${row['单据编号'] || ''}`,
      {
        inputValue: '1',
        confirmButtonText: tt('确定'),
        cancelButtonText: tt('取消'),
        inputPattern: /^\d+$/,
        inputErrorMessage: tt('请输入 1~50 的整数'),
      })
    copies = Number(value)
    if (!Number.isInteger(copies) || copies < 1 || copies > 50) {
      return ElMessage.warning(tt('补打份数应在 1~50 之间'))
    }
  } catch { return }
  busy.value = true
  try {
    const res = await engine.puLabelReprint(row['单据编号'], copies)
    // res 可能是"未抛错但没数据"(老实现回 undefined)⇒ 明确报错,别再弹「第 undefined 次」
    if (!res || !res['单据编号']) throw new Error('重打未返回打印单数据(权限或服务异常)')
    // 与「确认打印」同一口径:刷新放到打印层摘掉之后(2026-10-29 卡顿修复)
    let afterPrint = null
    let printDone = false
    const baseCards = cardsOf(res)   // 内含尾箱卡(数量低于每箱数量);不是每张都等于每箱数量
    if (baseCards.length * copies > MAX_CARDS) {
      ElMessage.warning(`${tt('按每箱数量算出的标签张数过多（{n} 张），请核对每箱数量').replace('{n}', String(baseCards.length * copies))}`)
      return
    }
    const cards = Array.from({ length: copies }, () => baseCards).flat()
    const sent = await printProductCards(cards, { onDone: () => { printDone = true; if (afterPrint) afterPrint() } })
    if (sent) ElMessage.success(`${tt('已重打 {n} 份（第 {t} 次）').replace('{n}', String(copies)).replace('{t}', res['打印次数'] ?? '')} ${res['单据编号']}`)
    afterPrint = () => { load() }
    if (printDone || !document.getElementById('yj-print-host')) afterPrint()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('重打失败'))
  } finally {
    busy.value = false
  }
}

async function doVoid(row) {
  try {
    await ElMessageBox.confirm(
      `${tt('作废后该批次的预约量立即释放回余量（已打印的纸仍在供应商手里，请自行作废）。')}\n${tt('打印单号')} ${row['单据编号']} / ${tt('批次号')} ${row['批次号']}`,
      tt('作废打印记录'), { type: 'warning' })
  } catch { return }
  busy.value = true
  try {
    await engine.puLabelVoid(row['单据编号'])
    ElMessage.success(tt('已作废，预约量已释放'))
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('作废失败'))
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.mlq { display: flex; flex-direction: column; gap: 8px; }
.mlq-bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; font-size: 12.5px; color: #46586e; }
.mlq-chip { background: #f2f6fa; border: 1px solid #e1e8f0; border-radius: 4px; padding: 2px 8px; }
.mlq-batch { display: inline-flex; align-items: center; gap: 4px; }
.mlq-batch-inp { width: 190px; }
/* 批次号必填星 + 整单统一提示(2026-12-09:整单一个号、可改) */
.mlq-star { color: #f56c6c; font-style: normal; margin: 0 2px 0 1px; }
.mlq-batch-hint { color: #8b9893; }
/* 生产日期日期框:与批次号框同高同宽,保证两枚 chip 并排不跳行 */
.mlq-prod-inp { width: 150px; }
.mlq-tip { color: #8b9893; }
/* 2026-12-22:占用数量 >0 描红 */
.mlq-occ { color: #c45656; font-weight: 600; }
/* 多行提示条(浅黄底,说明"每行各出一张打印单;作废只影响对应那一行") */
.mlq-oneline { font-size: 12.5px; color: #8a6d3b; background: #fdf6e3; border: 1px solid #f5e3b3; border-radius: 4px; padding: 3px 8px; }
/* 按打印记录带入后的锁定提示(数量/行锁定,只能改批次号与生产日期) */
.mlq-lock { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #1f6f4a; background: #eef7f1; border: 1px dashed #9fd3b6; border-radius: 4px; padding: 3px 8px; }
.mlq-lock-no { font-weight: 600; }
.mlq-foot { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: #46586e; }
.mlq-records { margin-top: 4px; }
.mlq-rec-title { font-size: 12.5px; color: #46586e; margin-bottom: 4px; }
/* 下层「已生单可补打」:与上层隔一道浅线,说明它不是"待生单的预约" */
.mlq-supp { margin-top: 6px; padding-top: 6px; border-top: 1px dashed #dde5ee; display: flex; flex-direction: column; gap: 4px; }
.mlq-supp-title { font-size: 12.5px; color: #46586e; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
/* 下层三块可收缩(2026-11-09):默认收起,标题给条数,展开才看到表格 */
.mlq-collapse { margin-top: 6px; border-top: 1px dashed #dde5ee; }
.mlq-collapse :deep(.el-collapse-item__header) { height: 34px; line-height: 34px; font-size: 12.5px; color: #46586e; }
.mlq-collapse :deep(.el-collapse-item__content) { padding-bottom: 8px; }
.mlq-coll-title { margin-right: 8px; }
.mlq-coll-count { display: inline-block; min-width: 18px; padding: 0 5px; border-radius: 9px; background: #eef3f8; color: #5b6b7f; font-size: 11.5px; line-height: 18px; text-align: center; }
.mlq-coll-tip { margin-bottom: 6px; font-size: 12px; }
/* 整箱/零头箱提示(2026-11-11):琥珀底色、逐行列出;零头会单独出卡,这里只是让人心里有数 */
.mlq-box-hint { display: flex; flex-direction: column; gap: 2px; font-size: 12.5px; color: #8a6d3b;
  background: #fdf6e3; border: 1px solid #f5e3b3; border-radius: 4px; padding: 4px 8px; }
.mlq-box-line { white-space: normal; }
/* 必填列表头:红色星号(每箱数量必填,2026-11-11 用户口径「这个设计为必填」) */
.mlq-req::before { content: '*'; color: #f56c6c; margin-right: 2px; }
</style>

<style>
/* 弹窗放大(2026-11-11 用户口径「弹窗需要尽量大,减少左右横拉」):
   宽度由 :width="min(1560px, 96vw)" 给,这里只兜住**纵向** —— 内容超过视口时在弹窗内部滚动,
   不把整页顶出滚动条;页脚按钮始终可见。 */
.mlq-dlg.el-dialog { max-height: 94vh; display: flex; flex-direction: column; }
.mlq-dlg .el-dialog__body { overflow: auto; }
</style>
