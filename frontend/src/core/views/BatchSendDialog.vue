<template>
  <!-- 分批送料对话框(2026-09-20 P0):采购订单 →「生成送料暂收单」不再整单一次性生成,
       而是**勾选要送的行** + 逐行填「本次送料数量」(勾选时默认=剩余量),可多次分批;
       超送受系统比例约束。
       勾选口径(2026-09-21 修复):**勾选是权威** —— 只生成"已勾选 且 本次送料数量 > 0"的行
       (此前只按数量过滤、勾选形同虚设 → 只勾一行也会全部生单)。
       批次号(2026-10-19 口径):**生单这一刻就定号** —— **纯日期 yyyyMMdd**(如 2026-10-19 ⇒ 20261019;
       用户口径「批次号改回采用日期的方式,不再是供应商+日期」),随后沿 暂收 → 检验 → 入库 逐站继承,
       不再有"入库审核取号回填";
       服务端 batchFlowLines 已按同一公式预告本批号(nextBatchNo),这里**预填并允许当场修改**
       (用户口径「在生单时批次号就可以修改」),确定后按输入框里的号落库。 -->
  <el-dialog
    :model-value="modelValue"
    :title="tt('分批送料') + ' · ' + sourceNo"
    width="96vw"
    top="1vh"
    append-to-body
    destroy-on-close
    @update:model-value="(v) => emit('update:modelValue', v)"
    @open="load"
  >
    <div v-loading="loading" class="bsd">
      <div class="bsd-bar">
        <span class="bsd-chip">{{ tt('采购订单') }}: {{ sourceNo }}</span>
        <!-- 批次号(2026-12-16 用户口径「先预填这次生单的批次号是多少,可以修改打印生单都一样」):
             **预填 + 可改**。预填 = 本次生单将得到的号(服务端按「物料 + 当天」预告,只预告不占号);
             改了就按改的号落库 —— 但它**只管未打印量**:勾了某物料的已打印行时,该物料的未打印量
             一律沿用**标签上的号**(用户口径「批次号是取已打印批次号」)。 -->
        <span class="bsd-chip bsd-batch-note">
          {{ tt('批次号') }}<i class="bsd-star">*</i>:
          <el-input v-model="batchNo" size="small" class="bsd-batch-inp" clearable
            placeholder="yyyyMMdd-NN" :disabled="!(hasUnprintedPicked)" />
        </span>
        <span class="bsd-chip bsd-batch-tip">{{ tt('预填本次生单的号，可改；已有已打印批次的物料仍用标签上的号') }}</span>
        <span class="bsd-chip bsd-ratio">
          {{ tt('超送比例') }}:
          <!-- 改完**自动保存**(用户 2026-10-04 口径):落 yj_app_setting.receive_over_ratio,
               下次打开按它预填,后端校验与材料码可打上限也按它算 —— 不用再单独点"保存" -->
          <el-input-number v-model="overRatioPct" :min="0" :max="50" :step="1" :precision="0" size="small"
            :controls="false" style="width: 62px" @change="onRatioChange" />
          %<span class="bsd-ratio-tip">{{ tt('（0 = 不允许；最高 50%，额度按订单数量算；改完自动保存为系统默认）') }}</span>
          <span v-if="ratioSaving" class="bsd-ratio-tip">{{ tt('保存中…') }}</span>
          <span v-else-if="ratioSaved" class="bsd-ratio-saved">{{ tt('已自动保存') }}</span>
        </span>
        <span v-if="(batches || []).length" class="bsd-chip">{{
          tt('已有批次') }}: {{ batches.map((b) => b.batchNo || tt('待编号')).join('、') }}</span>
        <!-- 2026-11-13 用户口径「也可以所有行带入第一个填入的仓库和仓位」 -->
        <el-button v-if="showWhBin" link type="primary" size="small"
                   :title="tt('把第一行填好的仓库与仓位套用到本单所有行')"
                   @click="applyWhBinToAll">{{ tt('仓库仓位应用到所有行') }}</el-button>
      </div>
      <!-- ① 上层:采购订单明细(原行)。「数量」= 订单数量 **已扣掉已打印量**(那部分被隔离到下层去了) -->
      <!-- 2026-11-13 用户口径「不要滚动，一次显示全部」:表不再固定高度(height/max-height 会出内层滚动条),
           全部行一次铺开;弹窗放到 96vw 宽。 -->
      <!-- 未勾选的行置灰 + 行内不可填(2026-11-17 客户口径「没有勾选为灰色而且不能有输入」;
           灰类见 core/selection/pickRowStyle.js,样式在 styles/index.css) -->
      <el-table ref="tableRef" :data="rows" row-key="lineKey" border size="small"
                :row-class-name="rowClassRows" @selection-change="onPicked"
                @cell-dblclick="onRowDblclick">
        <el-table-column type="selection" width="38" :selectable="rowSelectable" />
        <el-table-column prop="行号" :label="tt('行号')" width="44" />
        <!-- 批次号(2026-12-15):本行**将得到**的号(服务端按「物料 + 当天」预告,生单结果里回显真号)。
             上下两层都有这一列 —— 已打印层的号是材料码带来的(标签上的事实),上层是自动取号。 -->
        <el-table-column prop="批次号" :label="tt('批次号')" min-width="110" show-overflow-tooltip />
        <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="96" show-overflow-tooltip />
        <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="100" show-overflow-tooltip />
        <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="82" show-overflow-tooltip />
        <el-table-column prop="数量" :label="tt('数量')" width="74" align="right">
          <template #default="{ row }">
            <span :title="`${tt('订单数量')} ${row['订单数量']} − ${tt('已打印')} ${row['已打印数量']}`">{{ row['数量'] }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="计量单位" :label="tt('计量单位')" width="60" />
        <el-table-column prop="已送数量" :label="tt('已送')" width="62" align="right" />
        <el-table-column prop="已退回数量" :label="tt('已退回')" width="62" align="right" />
        <el-table-column prop="剩余数量" :label="tt('剩余')" width="62" align="right" />
        <!-- 金蝶行级执行量(2026-11-27 客户口径,与合单生单同一套):剩余 = 本系统还能送多少,
             金蝶未入库 = 金蝶还欠的货;别人在金蝶手工收过货时两者会差,差的时候照剩余送会超收。 -->
        <el-table-column v-if="hasKingdee" :label="tt('金蝶未入库')" width="84" align="right">
          <template #default="{ row }">
            <span :class="{ 'bsd-jd-short': jdShort(row) }"
                  :title="jdShort(row) ? tt('照「剩余」生单会超过金蝶未入库量（多出来的会超收）') : ''">
              {{ jdNum(row['金蝶未入库数量']) }}
            </span>
          </template>
        </el-table-column>
        <!-- 在途占用数量(2026-12-12 客户口径「要能看到这行的余量被谁压着」):
             金蝶未入库 − 占用数量 = 剩余可用;≤0 即「全部占用」,只拦生单、**不改可送上限**。
             有占用的行**双击**看是哪几张单(见 OccupiedDocsDialog),点单号直接跳那张单。 -->
        <el-table-column v-if="hasPending" :label="tt('占用数量')" width="80" align="right">
          <template #default="{ row }">
            <span :class="{ 'bsd-occ': occupiedQtyOf(row) > 0 }"
                  :title="occupiedTip(row, tt)">{{ occupiedQtyText(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="tt('可送上限')" width="76" align="right">
          <template #default="{ row }">{{ capOf(row) }}</template>
        </el-table-column>
        <!-- 仓库 / 仓位(2026-11-13 用户口径「从采购订单生单的时候就开始预填仓库仓位」):
             按行选、可以每行不一样;行头「仓库仓位应用到所有行」把第一行填好的套满本单。 -->
        <el-table-column v-if="showWhBin" :label="tt('仓库')" width="106">
          <template #default="{ row }">
            <el-select v-model="whOf[row.lineKey]" size="small" filterable clearable
                       :disabled="pickRowLocked(pickedKeys, row.lineKey)"
                       :placeholder="tt('选择仓库')" style="width: 96px" @change="onWhChange(row)">
              <el-option v-for="w in whSrc.warehouses" :key="w.code || w.name" :label="w.name" :value="w.name" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column v-if="showWhBin" :label="tt('仓位')" width="106">
          <template #default="{ row }">
            <el-select v-model="binOf[row.lineKey]" size="small" filterable clearable
                       :disabled="!whOf[row.lineKey] || pickRowLocked(pickedKeys, row.lineKey)"
                       :placeholder="whOf[row.lineKey] ? tt('选择仓位') : tt('先选仓库')" style="width: 120px">
              <el-option v-for="b in binsOfLine(row)" :key="b.code" :label="b.code" :value="b.code" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column :label="tt('本次送料数量')" width="116">
          <template #default="{ row }">
            <el-input-number v-model="qtyOf[row.lineKey]" :min="0" :max="capOf(row)" :controls="false"
              :disabled="!(capOf(row) > 0) || pickRowLocked(pickedKeys, row.lineKey)"
              :precision="precisionOf(row)" style="width: 96px" />
          </template>
        </el-table-column>
        <!-- 赠品数量(2026-12-04 用户口径「生单上加入赠品数量,批次号,仓位不变」):
             与本次送料数量并列的第二个量 —— 赠品不占可送上限(它本来就不计价),批次号/仓位与正常货共用;
             到暂收单由后端拆两行(赠品行 0 价 0 金额、采购订单行号 0)。合单生单页面已有同一列。 -->
        <!-- 【2026-12-05 修】这里原来写的是 `selectableRow`,**本组件没有这个函数**
             (真名是 `rowSelectable`,见下方定义;`selectableRow` 只是把两个词写反了)。
             后果不是"禁用判断失效",而是**整个单元格渲染抛 TypeError**:
               `_ctx.selectableRow is not a function  at BatchSendDialog.vue  → column.renderCell`
             ⇒ el-table 无法为「赠品数量」这一列生成 <td>(dev 下表体整块 0 行,生产包下表现为
               表头 17 th / 每行 16 td),状态格的内容就顶到赠品数量列下面、状态列空白
               —— 这正是用户看到的「赠品数量怎么是可加入/已完成」。
             取证:tools/archive/_bsd-gift-col-20261205/README.md -->
        <el-table-column v-if="giftEnabled" :label="tt('赠品数量')" width="104">
          <template #default="{ row }">
            <el-input-number v-model="giftOf[row.lineKey]" :min="0" :controls="false" :precision="2"
              :disabled="!rowSelectable(row) || pickRowLocked(pickedKeys, row.lineKey)"
              style="width: 92px" />
          </template>
        </el-table-column>
        <!-- 状态(2026-11-28):已完成 = 该采购订单行在金蝶已收满(未入库 0),不能再送 ——
             该分录关联关系已构建完,生单后转ERP 必被金蝶拒。放在最后一列(2026-12-04 用户口径:
             「状态是不是在错位置了」—— 它不该夹在赠品数量与计量单位之间) -->
        <el-table-column :label="tt('状态')" width="96" align="center">
          <template #default="{ row }">
            <el-tag v-if="pendingOf(row).occupied" size="small" type="warning"
                    :title="occupiedTip(row, tt)">{{ tt('全部占用') }}</el-tag>
            <el-tag v-else-if="row.已完成" size="small" type="info">{{ tt('已完成') }}</el-tag>
            <span v-else>{{ tt('可加入') }}</span>
          </template>
        </el-table-column>
      </el-table>
      <div class="bsd-foot">
        <span>{{ tt('已选') }} <b>{{ picked.length }}</b> {{ tt('行') }} · {{ tt('本次合计') }}: <b>{{ totalQty }}</b></span>
        <span class="bsd-tip">{{ tt('只生成已勾选的行；可送上限 = 订单数量 ×（1 + 超送比例）− 已送 + 已退回（超送最高 50%，超送量按计量单位取整）') }} · {{ tt('未勾选的明细行置灰、不能填写') }}</span>
      </div>

      <!-- ② 下层:已打印的隔离行(2026-10-04 用户口径「打印后的那一行是已经从原来数量隔离出来的,
           没有作废之前是不会与生单有关联的」)—— 这些量已从上层原行**切走**并**多出一行**放这里:
           批次号 = 材料码上的号、数量 = 打印数量、已送 = 已生单量、剩余 = 未生单量;
           用它生单后该行**仍留在列表里**但标「已生单」、剩余归 0、勾选框禁用。
           ⚠ 默认**不勾**它(隔离 ⇒ 要用户显式勾才与生单发生关系)。
           2026-12-16 口径(最终):**都是已打印** ⇒ 同一物料勾几个批号都行,按号**各出一条明细行**;
           但只要这些已打印里**混进这一行的未打印量**,同一物料多批号就**拒绝**(请先把已打印的送掉);
           **一个物料只有一个批号**时 ⇒ 未打印量**并入这一批**、号取标签号。 -->
      <div v-if="printedRows.length" class="bsd-printed">
        <div class="bsd-printed-title">
          {{ tt('已打印待生单') }}
          <span class="bsd-tip">{{ tt('勾选即按该行自己的批次号生单（标签上的号原样沿用；同一物料多批号可各出一行，但不能同时带未打印量）') }}</span>
          <span class="bsd-tip">{{ tt('同一行号已打印的批次已汇总，点击行号展开看明细') }}</span>
        </div>
        <!-- 已打印层(2026-12-17 用户口径「已打印的相同行号能不能先做个汇总,有个扩展点击可以看所有的详情」):
             同一个订单行(同一行号)打了多张材料码 ⇒ 默认只显示一行汇总,点行号上的箭头展开全部批次;
             单行组不折叠。展开态用 expandedPrintedKeys 记,重新加载数据时重置。 -->
        <el-table ref="printedRef" :data="printedViewRows" row-key="lineKey" border size="small"
          :row-class-name="rowClassPrinted" @selection-change="onPrintedPicked"
          @cell-dblclick="onRowDblclick">
          <!-- 勾选态跨折叠保留:先展开勾了几个批次再收起来,合计/生单仍认那几个批次 -->
          <el-table-column type="selection" width="38" :selectable="rowSelectable" reserve-selection />
          <el-table-column prop="行号" :label="tt('行号')" width="86">
            <template #default="{ row }">
              <el-button v-if="row.__group" link type="primary" size="small" class="bsd-group-toggle"
                :title="isPrintedGroupOpen(row) ? tt('收起批次明细') : tt('展开批次明细')"
                @click="togglePrintedGroup(row)">
                <el-icon class="bsd-group-caret" :class="{ 'is-open': isPrintedGroupOpen(row) }"><ArrowRight /></el-icon>
                <span>{{ row['行号'] }}</span>
              </el-button>
              <span v-else class="bsd-group-child">{{ row['行号'] }}</span>
            </template>
          </el-table-column>
          <!-- 已打印这一层只多「批次号」一列(2026-12-04 用户口径:「已打印的区别就是批次号是由供应商过来的,
               别的都要一样」)—— 它是材料码/供应商带过来的号,原行那层没有这个号。 -->
          <el-table-column prop="批次号" :label="tt('批次号')" min-width="110" show-overflow-tooltip>
            <template #default="{ row }">
              <span v-if="row.__group" :title="row.__batchNos.join('、')">{{ row.__count }} {{ tt('个批次') }}</span>
              <span v-else>{{ row['批次号'] }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="96" show-overflow-tooltip />
          <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="100" show-overflow-tooltip />
          <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="82" show-overflow-tooltip />
          <el-table-column prop="数量" :label="tt('数量')" width="74" align="right">
            <template #default="{ row }">
              <span :title="tt('打印数量（已从原行切走）')">{{ row['数量'] }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="计量单位" :label="tt('计量单位')" width="60" />
          <el-table-column prop="已送数量" :label="tt('已送')" width="62" align="right" />
          <el-table-column prop="已退回数量" :label="tt('已退回')" width="62" align="right" />
          <el-table-column prop="剩余数量" :label="tt('剩余')" width="62" align="right" />
          <el-table-column v-if="hasKingdee" :label="tt('金蝶未入库')" width="84" align="right">
            <template #default="{ row }">
              <span :class="{ 'bsd-jd-short': jdShort(row) }"
                    :title="jdShort(row) ? tt('照「剩余」生单会超过金蝶未入库量（多出来的会超收）') : ''">
                {{ jdNum(row['金蝶未入库数量']) }}
              </span>
            </template>
          </el-table-column>
          <!-- 在途占用数量:与上层同一列(已打印行也吃同一笔订单行占用 —— 后端按行号合计,不分层) -->
          <el-table-column v-if="hasPending" :label="tt('占用数量')" width="80" align="right">
            <template #default="{ row }">
              <span :class="{ 'bsd-occ': occupiedQtyOf(row) > 0 }"
                    :title="occupiedTip(row, tt)">{{ occupiedQtyText(row) }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="tt('可送上限')" width="76" align="right">
            <template #default="{ row }">{{ row.__group ? row['可送上限'] : capOf(row) }}</template>
          </el-table-column>
          <el-table-column v-if="showWhBin" :label="tt('仓库')" width="106">
            <template #default="{ row }">
              <span v-if="row.__group">{{ groupWhOf(row) || '—' }}</span>
              <el-select v-else v-model="whOf[row.lineKey]" size="small" filterable clearable
                         :disabled="pickRowLocked(printedKeys, row.lineKey)"
                         :placeholder="tt('选择仓库')" style="width: 96px" @change="onWhChange(row)">
                <el-option v-for="w in whSrc.warehouses" :key="w.code || w.name" :label="w.name" :value="w.name" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column v-if="showWhBin" :label="tt('仓位')" width="106">
            <template #default="{ row }">
              <span v-if="row.__group">{{ groupBinOf(row) || '—' }}</span>
              <el-select v-else v-model="binOf[row.lineKey]" size="small" filterable clearable
                         :disabled="!whOf[row.lineKey] || pickRowLocked(printedKeys, row.lineKey)"
                         :placeholder="whOf[row.lineKey] ? tt('选择仓位') : tt('先选仓库')" style="width: 120px">
                <el-option v-for="b in binsOfLine(row)" :key="b.code" :label="b.code" :value="b.code" />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column :label="tt('本次送料数量')" width="116">
            <template #default="{ row }">
              <span v-if="row.__group" class="bsd-group-sum">{{ sumRowsMap(row.__rows, qtyOf) }}</span>
              <el-input-number v-else v-model="qtyOf[row.lineKey]" :min="0" :max="capOf(row)" :controls="false"
                :disabled="!(capOf(row) > 0) || pickRowLocked(printedKeys, row.lineKey)"
                :precision="precisionOf(row)" style="width: 96px" />
            </template>
          </el-table-column>
          <el-table-column v-if="giftEnabled" :label="tt('赠品数量')" width="104">
            <template #default="{ row }">
              <span v-if="row.__group" class="bsd-group-sum">{{ sumRowsMap(row.__rows, giftOf, 2) }}</span>
              <el-input-number v-else v-model="giftOf[row.lineKey]" :min="0" :controls="false" :precision="2"
                :disabled="!(capOf(row) > 0) || pickRowLocked(printedKeys, row.lineKey)"
                style="width: 92px" />
            </template>
          </el-table-column>
          <!-- 状态(2026-12-04 用户口径「已打印也要有状态,已打印只是标识」):
               状态 = 这一行还能不能送(已完成 = 金蝶已收满);「已打印」只作为标识挂在前面,不占状态位。
               汇总行沿用同一套状态字段(全部完成/全部占用/仍有可送)。 -->
          <el-table-column :label="tt('状态')" width="120" align="center">
            <template #default="{ row }">
              <el-tag v-if="pendingOf(row).occupied" size="small" type="warning"
                      :title="occupiedTip(row, tt)">{{ tt('全部占用') }}</el-tag>
              <el-tag v-else-if="row.已完成" size="small" type="info">{{ tt('已完成') }}</el-tag>
              <template v-else>
                <el-tag size="small" type="warning" style="margin-right: 4px">{{ tt('已打印') }}</el-tag>
                <span>{{ tt('可加入') }}</span>
              </template>
            </template>
          </el-table-column>
          <el-table-column prop="打印单号" :label="tt('打印单号')" min-width="110" show-overflow-tooltip>
            <template #default="{ row }">
              <span v-if="row.__group" :title="row.__printDocs.join('、')">{{
                row.__printDocs.length ? `${row.__printDocs.length} ${tt('张打印单')}` : '—' }}</span>
              <span v-else>{{ row['打印单号'] }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="打印时间" :label="tt('打印时间')" width="130" show-overflow-tooltip>
            <template #default="{ row }">
              <span v-if="row.__group">{{ row.__latestPrintTime || '—' }}</span>
              <span v-else>{{ row['打印时间'] }}</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>
    <!-- 占用单据(双击行打开):列这一行被哪几张未转ERP 的入库单 / 未生入库的暂收单压着,点单号跳转。
         @jump ⇒ 本窗自己关掉:跳转后路由换面板,这个 append-to-body 的大窗不会跟着卸载,
         不关就会把目标单整个盖住(2026-12-12 实测)。 -->
    <OccupiedDocsDialog v-model="occOpen" :docs="occDocs" :subtitle="occSubtitle" @jump="closeSelf" />
    <template #footer>
      <el-button @click="fillRemaining">{{ tt('按剩余量填充') }}</el-button>
      <el-button @click="clearAll">{{ tt('清空') }}</el-button>
      <el-button type="primary" :loading="saving" @click="confirm">{{ tt('确定生单') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, onUnmounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowRight } from '@element-plus/icons-vue'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
// 生单行构造:勾选是权威(未勾选的行不生成)—— 纯函数,见 core/selection/batchSendLines.js
// 可送上限同源纯函数 overAllowance(2026-09-22 口径:按订单全部数量算,超送最高 50%)
import { buildBatchSendLines, defaultPickKeys, sumPickedQty, overAllowance } from '@core/selection/batchSendLines'
// 已打印层同一行号先汇总、点开看明细(2026-12-17):分组/求和/拍平都是纯函数,见 batchPrintedGroups.js
import { buildPrintedViewRows, groupPrintedRows, sumRowsMap } from '@core/selection/batchPrintedGroups'
// 金蝶行级执行量(2026-11-27 客户口径):与合单生单共用同一份纯函数(有单测)
// 生单时的「仓库 / 仓位」预填(2026-11-13 用户口径):取数/级联候选/提交键都在这一份纯函数里
import { binsOfWarehouse, defaultBinOf, loadWhBinSources, whBinPayload } from '@core/selection/genWhBin'
// 未勾选的行置灰 + 不可填(2026-11-17 客户口径;四个打印/生单弹窗共用同一份,见该模块头注释)
import { pickRowClass, pickRowLocked } from '@core/selection/pickRowStyle'
import { pendingOf, occupiedTip, occupiedQtyOf, occupiedQtyText, occupiedDocsOf } from '@core/selection/orderPending'
// 双击行 → 「占用单据」小弹窗(两个生单弹窗共用一份,不各写一套)
import OccupiedDocsDialog from '@core/selection/OccupiedDocsDialog.vue'
import { hasKingdeeQty, kingdeeShort } from '@core/selection/pushGenerateLines'

const engine = usePanelRuntime()

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  sourcePanel: { type: String, default: '' },
  targetPanel: { type: String, default: '' },
  sourceNo: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'generated'])

const loading = ref(false)
const saving = ref(false)
/** 服务端给的**全部**候选行(原行 + 已打印隔离行);下面按 rowKind 分成上下两层 */
const allRows = ref([])
const tableRef = ref(null)
const picked = ref([])         // 上层(原行)勾选 —— el-table 当前勾选的行(生单只认它,2026-09-21 修复"只勾一行却全送")
const overRatio = ref(0)       // 系统默认比例(0~1)
const overRatioPct = ref(5)    // 本次生效比例(%):可调,生单时随请求带给后端
const batches = ref([])
/**
 * 本次生单的批次号(2026-12-16 用户口径「先预填这次生单的批次号是多少,可以修改打印生单都一样」):
 * **预填 + 可改**。只对**未打印量**生效 —— 已打印行永远沿用标签上的号(纸上已经印了,系统只能服从),
 * 混着送也在后端被拦(见 confirm() 的混单校验与 PushGenerateHandler.assertNoMixedUnprinted)。
 */
const batchNo = ref('')
/** 两层共用一个「本次送料数量」映射:行键唯一(隔离行是 `...#行id@打印行id`),不会撞 */
const qtyOf = reactive({})
/** 赠品数量(2026-12-04 用户口径「生单上加入赠品数量」):与本次送料数量并列的第二个量。
 *  不填 = 0 ⇒ 后端按「没有赠品」走原路径(行为与改动前完全一致)。 */
const giftOf = reactive({})
/** 这一跳的目标面板是否吃赠品:只有「采购订单 → 送料暂收单」这一跳有赠品概念 */
const giftEnabled = computed(() => String(props.targetPanel || '') === 'QC_RECV')

/* ── 仓库 / 仓位按行预填(2026-11-13 用户口径「从采购订单生单的时候就开始预填仓库仓位」)──
   只在**采购订单 → 送料暂收单**这一跳出现(该对话框就是这条链路的单张生单入口);
   其它链路(生产工单→产成品入库单等)不进这个对话框,不受影响。 */
const showWhBin = computed(() => String(props.sourcePanel) === 'PU_ORDER')
const whSrc = reactive({ warehouses: [], bins: [] })
const whOf = reactive({})
const binOf = reactive({})

/** 某行可选的仓位(按本行仓库级联) */
function binsOfLine(row) {
  return binsOfWarehouse(whSrc.bins, whOf[row?.lineKey])
}

/** 换仓库:仓位候选随之收窄;已选仓位不在新仓里就清掉,空则按该仓默认仓位预填 */
function onWhChange(row) {
  const list = binsOfLine(row)
  const cur = String(binOf[row.lineKey] || '')
  if (cur && !list.some((b) => b.code === cur)) binOf[row.lineKey] = ''
  if (!binOf[row.lineKey]) binOf[row.lineKey] = defaultBinOf(whSrc.bins, whOf[row.lineKey])
}

/** 「所有行带入第一行填好的仓库与仓位」(用户口径原话) */
function applyWhBinToAll() {
  const first = allRows.value.find((r) => String(whOf[r.lineKey] || '').trim() !== '')
  if (!first) {
    ElMessage.warning(tt('请先在任意一行选好仓库，再套用到所有行'))
    return
  }
  const wh = whOf[first.lineKey]
  const bin = binOf[first.lineKey] || defaultBinOf(whSrc.bins, wh)
  for (const r of allRows.value) {
    whOf[r.lineKey] = wh
    binOf[r.lineKey] = bin
  }
}

/* ── 已打印隔离行(2026-10-04 材料码):上下两层 —— 上层原行、下层已打印行 ──
   用户口径「打印后的那一行是已经从原来数量隔离出来的,没有作废之前是不会与生单有关联的」:
   上层原行的「数量」已扣掉打印量,已打印的量在**下层**自成一行,只能显式勾它才会被生单;
   用它生单后该行仍在下层、标「已生单」(剩余=0)且勾选框禁用。 */
const printedRef = ref(null)
/** 上层:采购订单原行(数量已切走打印量) */
const rows = computed(() => allRows.value.filter((r) => r.rowKind !== 'printed'))
/** 下层:已打印的隔离行 */
const printedRows = computed(() => allRows.value.filter((r) => r.rowKind === 'printed'))
/**
 * 已打印层汇总(2026-12-17):同一个订单行(同一行号)打了多张材料码时,先按「订单行」汇总成一行,
 * 行号上的箭头展开全部批次明细;单行组原样出明细。展开态记在这里,每次重新加载数据清空(默认折叠)。
 */
const expandedPrintedKeys = ref(new Set())
const printedGroups = computed(() => groupPrintedRows(printedRows.value))
const printedViewRows = computed(() => buildPrintedViewRows(printedGroups.value, expandedPrintedKeys.value))
function isPrintedGroupOpen(row) {
  return !!(row?.__group && expandedPrintedKeys.value.has(row.__groupKey))
}
function togglePrintedGroup(row) {
  if (!row?.__group) return
  const next = new Set(expandedPrintedKeys.value)
  if (next.has(row.__groupKey)) next.delete(row.__groupKey)
  else next.add(row.__groupKey)
  expandedPrintedKeys.value = next
}
/** 汇总行上的仓库/仓位:组内都填的一样就显示它,不然显示「多个」(展开后可逐批改) */
function commonPickedText(row, map) {
  const vals = [...new Set((row?.__rows || []).map((r) => String(map[r.lineKey] || '').trim()).filter(Boolean))]
  if (!vals.length) return ''
  return vals.length === 1 ? vals[0] : tt('多个')
}
function groupWhOf(row) { return commonPickedText(row, whOf) }
function groupBinOf(row) { return commonPickedText(row, binOf) }
const printedPicked = ref([])
/** 已生单的隔离行(剩余=0)不允许再勾;汇总行也不可勾(展开后勾批次) */
function rowSelectable(row) {
  if (row?.__group) return false
  return capOf(row) > 0
}

const pickedKeys = computed(() => new Set(picked.value.map((r) => r.lineKey)))
/** 下层(已打印行)勾选的键 */
const printedKeys = computed(() => new Set(printedPicked.value.map((r) => r.lineKey)))
/**
 * 本次是否有**未打印量**要送(上层原行,勾了且数量 > 0)。
 * 只有这种情况才用得上顶部那个「批次号」输入框 —— 全是已打印行时号由标签决定(2026-12-16 口径)。
 */
const hasUnprintedPicked = computed(() => rows.value.some(
  (r) => pickedKeys.value.has(r.lineKey) && Number(qtyOf[r.lineKey] || 0) > 0,
))
/** 未勾选的行置灰(2026-11-17 客户口径):上下两层各按自己的勾选集合判定。
 *  置灰只解决"看着一样",禁填由模板里的 pickRowLocked() 负责 —— 两件事必须成对,缺一个就是本条反馈。 */
const rowClassRows = computed(() => pickRowClass(pickedKeys.value))
const rowClassPrintedBase = computed(() => pickRowClass(printedKeys.value))
/** 汇总行不参与「未勾选置灰」(它不是可勾的批次行),子行仍按未勾选置灰 */
function rowClassPrinted(arg = {}) {
  const row = arg?.row
  if (row?.__group) return 'bsd-group-row'
  return rowClassPrintedBase.value(arg)
}
/** 本次合计:只算**已勾选**的行(两层都算;未勾选行即使填了量也不送,合计必须与生单结果一致) */
const totalQty = computed(() =>
  sumPickedQty(rows.value, pickedKeys.value, qtyOf) + sumPickedQty(printedRows.value, printedKeys.value, qtyOf))

/* ── 金蝶行级执行量(2026-11-27 客户口径,与合单生单同一份行契约)─────────────
   数据来自后端 batchLines 的候选行(`金蝶已入库数量` / `金蝶未入库数量`);
   源面板没有这两个字段时 hasKingdeeQty=false,列不出现。 */
const hasKingdee = computed(() => allRows.value.some((r) => hasKingdeeQty(r)))
/** 有没有「在途占用」这一档(只有采购订单链路有;后端 apply 会给 `在途占用数量` 键) */
const hasPending = computed(() => allRows.value.some((r) => pendingOf(r).occ !== undefined))

/* ── 双击行 → 占用单据弹窗(2026-12-12 客户口径「双击能看是哪几张单占着」)────────────
   只读:列单号 + 该单属于哪个面板,点单号跳那张单。没有占用的行双击什么都不做(不弹空窗)。 */
const occOpen = ref(false)
const occDocs = ref([])
const occSubtitle = ref('')
function onRowDblclick(row) {
  const docs = occupiedDocsOf(row)
  if (!docs.length) return
  occDocs.value = docs
  occSubtitle.value = [
    `${tt('行号')} ${row?.行号 ?? ''}`.trim(),
    String(row?.物料编码 || ''),
    `${tt('占用数量')} ${occupiedQtyOf(row)}`,
  ].filter(Boolean).join(' · ')
  occOpen.value = true
}
/** 从「占用单据」跳走时把本窗也关掉(否则 append-to-body 的大窗盖住目标单) */
function closeSelf() {
  emit('update:modelValue', false)
}
const jdNum = (v) => (v === null || v === undefined || v === '' ? '-' : v)
/** 剩余 > 金蝶未入库 ⇒ 照剩余送料会超收(标黄 + 悬浮提示) */
const jdShort = (row) => kingdeeShort(row)
/** 本次生效超送比例(0~1;**最高 50%** —— 2026-09-22 用户口径,超出按 50 算) */
const ratio = computed(() => Math.max(0, Math.min(50, Number(overRatioPct.value) || 0)) / 100)
/** 行的可送上限 = 订单数量×(1+本次比例)−已送+已退回(按**全部数量**算;比例一改即时重算,后端同口径再校验) */
/**
 * 该行「本次送料数量」的上限。
 * · **隔离行**(rowKind='printed'):数量就是**印在标签实物上的定量**,不参与超送 ⇒ 直接用服务端给的
 *   可送上限(= 未生单量)。用本地 overAllowance 会算出 数量×(1+超送比例),比真实上限大,
 *   用户按它填就会被后端拒(实测 50 会显示成 52.5)。
 * · **原行**:数量已由服务端扣掉打印量,本地同公式 overAllowance 与后端逐字一致,
 *   保留本地算法是为了"超送比例输入框一改就即时重算"的预览体验。
 */
function capOf(row) {
  if (row?.__group) return 0   // 汇总行本身不可勾/不可填,展开后按批次行各自算
  // 已收满(金蝶未入库 ≤ 0 ⇒ 后端打「已完成」)⇒ 一律 0:后端已把 剩余/可送上限 归 0,
  // 这里不许再按 overAllowance 现算一遍把它算回来(否则界面上又出现可勾的虚数)。
  // 注:不再按「行关闭状态」拦 —— 该字段与"是否收满"100% 共线,分不出"关闭/没到货",见
  // docs/development/生单带入金蝶行关闭状态-20261205.md §七(撤回说明)。
  if (row?.已完成) return 0
  const raw = row?.rowKind === 'printed'
    ? Math.max(0, Number(row.可送上限 || 0))
    // 2026-11-09:超送量按该行单位精度取整(计件单位整数、kg/米 3 位);精度由服务端逐行下发
    : overAllowance(row.数量, row.已送数量, row.已退回数量, overRatioPct.value, row?.小数位数 ?? 2)
  // 2026-12-12:只判「全部占用/已完成」拦生单,**不改可送上限**(超送额度维持原口径)
  return raw
}
/** 该行输入框精度 = 单位小数位数(计件 0 位:不让填 0.5 个;kg/米 3 位) */
function precisionOf(row) {
  const n = Number(row?.小数位数)
  return Number.isFinite(n) ? Math.max(0, Math.min(4, Math.trunc(n))) : 2
}
function recompute() {
  // 比例调小后可能低于已填数量 → 收敛到新上限,避免提交时被后端拒
  for (const r of rows.value) {
    const cap = capOf(r)
    if (Number(qtyOf[r.lineKey] || 0) > cap) qtyOf[r.lineKey] = cap
  }
}

/* ── 超送比例**改完自动保存**(2026-10-04 用户口径「超送应该更改后会自动保存」)─────────────
   存的是**系统参数**(yj_app_setting.receive_over_ratio),所以下次打开按新比例预填、
   后端校验与材料码打印的可打上限也按新比例算 —— 不再是"每次打开都退回 5%"。
   防抖 600ms:数字框敲一下会连着触发几次 change,别把请求打成一串。 */
const ratioSaving = ref(false)
const ratioSaved = ref(false)
let ratioTimer = null
function onRatioChange() {
  recompute()
  ratioSaved.value = false
  clearTimeout(ratioTimer)
  ratioTimer = setTimeout(saveRatio, 600)
}
async function saveRatio() {
  ratioSaving.value = true
  try {
    const res = await engine.batchFlowSaveOverRatio(ratio.value)
    overRatio.value = Number(res?.overRatio ?? ratio.value)
    ratioSaved.value = true
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('超送比例保存失败'))
  } finally {
    ratioSaving.value = false
  }
}
onUnmounted(() => clearTimeout(ratioTimer))

async function load() {
  if (!props.sourceNo) return
  loading.value = true
  try {
    const res = await engine.batchFlowLines({
      sourcePanel: props.sourcePanel, targetPanel: props.targetPanel, sourceNo: props.sourceNo,
    })
    allRows.value = res?.lines || []
    expandedPrintedKeys.value = new Set()   // 已打印层默认折叠(先看汇总)
    overRatio.value = Number(res?.overRatio || 0)
    overRatioPct.value = Math.round(overRatio.value * 100)
    batches.value = res?.batches || []
    // 批次号预填(2026-12-16「先预填这次生单的批次号是多少,可以修改」):
    // 取**未打印量那一层**首行的服务端预告号(按「物料 + 当天」的下一个号,只预告不占号);全是已打印行则留空。
    const freeRow = allRows.value.find((r) => r.rowKind !== 'printed' && String(r['批次号'] || '').trim())
    batchNo.value = String(freeRow ? freeRow['批次号'] : '')
    Object.keys(qtyOf).forEach((k) => delete qtyOf[k])
    for (const r of allRows.value) qtyOf[r.lineKey] = Number(r.剩余数量) > 0 ? Number(r.剩余数量) : 0
    // 仓库/仓位档案(采购订单这一跳才需要):取一次,失败也不阻断生单
    Object.keys(whOf).forEach((k) => delete whOf[k])
    Object.keys(binOf).forEach((k) => delete binOf[k])
    if (showWhBin.value) {
      const src = await loadWhBinSources(engine)
      whSrc.warehouses = src.warehouses
      whSrc.bins = src.bins
      for (const r of allRows.value) {
        // 来源行本身带仓库/仓位就继承(采购订单行可以手工填过);有仓库没仓位按该仓默认仓位预填
        const wh = String(r['仓库'] || r['仓库编码'] || '').trim()
        if (wh) whOf[r.lineKey] = wh
        const bin = String(r['仓位'] || r['仓位编码'] || '').trim()
        binOf[r.lineKey] = bin || (wh ? defaultBinOf(whSrc.bins, wh) : '')
      }
    }
    // 默认勾选:上层**原行**里有剩余的(保留"打开即可全送"的便利);下层已打印行**默认不勾**
    // (用户口径「打印后的那一行…没有作废之前是不会与生单有关联的」⇒ 必须显式勾)
    await nextTick()
    syncPick(defaultSendKeys())
    printedRef.value?.clearSelection()
    printedPicked.value = []
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('分批送料数据加载失败'))
  } finally {
    loading.value = false
  }
}

/** 勾选集合 → **上层**表格勾选态(并同步 picked,避免依赖 selection-change 的时序) */
function syncPick(keys) {
  const set = new Set(keys)
  tableRef.value?.clearSelection()
  picked.value = []
  for (const r of rows.value) {
    if (!set.has(r.lineKey)) continue
    tableRef.value?.toggleRowSelection(r, true)
  }
  picked.value = rows.value.filter((r) => set.has(r.lineKey))
  prefillNewlyPicked()
}

/** 上层勾选变化:新勾上而"本次送料数量"还是 0 的行按剩余量预填;取消勾选**不吞**已填数量(重勾还能用)。
 *  未勾选期间该行置灰且输入框禁用(2026-11-17 客户口径),填过的数留着但改不动 —— 重勾即恢复可编辑。 */
function onPicked(list) {
  picked.value = list || []
  prefillNewlyPicked()
}
/** 下层(已打印行)勾选变化:同样按未生单量预填 */
function onPrintedPicked(list) {
  printedPicked.value = list || []
  for (const r of printedPicked.value) {
    if (Number(qtyOf[r.lineKey] || 0) > 0) continue
    qtyOf[r.lineKey] = Number(r.剩余数量) > 0 ? Number(r.剩余数量) : 0
  }
}
function prefillNewlyPicked() {
  for (const r of picked.value) {
    if (Number(qtyOf[r.lineKey] || 0) > 0) continue
    qtyOf[r.lineKey] = Number(r.剩余数量) > 0 ? Number(r.剩余数量) : 0
  }
}

/**
 * 默认勾选的行:**只勾上层原行**(有剩余的),不勾下层已打印行。
 * 用户口径「打印后的那一行…没有作废之前是不会与生单有关联的」⇒ 隔离行必须由用户**显式勾选**才会被生单,
 * 不能因为"打开对话框默认全选"就把已打印批次顺手送掉。
 */
function defaultSendKeys() {
  return defaultPickKeys(rows.value)
}

/** 全送:勾选所有有剩余的**原行** + 数量按剩余量填满(已打印行仍需单独勾) */
function fillRemaining() {
  for (const r of allRows.value) qtyOf[r.lineKey] = Number(r.剩余数量) > 0 ? Number(r.剩余数量) : 0
  syncPick(defaultSendKeys())
}
/** 全不送:两层都取消勾选 + 数量清零 */
function clearAll() {
  for (const r of allRows.value) qtyOf[r.lineKey] = 0
  syncPick([])
  printedRef.value?.clearSelection()
  printedPicked.value = []
}

async function confirm() {
  // 只有"已勾选 且 数量 > 0"的行才生单(2026-09-21 修复:此前只按数量过滤、勾选形同虚设)
  // **两层各自取勾选**:上层原行 + 下层已打印行;行键自带身份(`...#行id@打印行id` 就是隔离行)。
  // 批次号(2026-12-16):顶部那个号**只管未打印量**;勾了某物料的已打印行 ⇒ 该物料的未打印量沿用标签号
  // (后端 applyMaterialBatchGroups 统一处理);同一物料出现多个已打印号 ⇒ 后端直接拒。
  const lines = [
    ...buildBatchSendLines(rows.value, pickedKeys.value, qtyOf),
    ...buildBatchSendLines(printedRows.value, printedKeys.value, qtyOf),
  ]
  if (!lines.length) { ElMessage.warning(tt('请至少勾选一行并填写本次送料数量')); return }
  const manualBatch = String(batchNo.value || '').trim()
  if (hasUnprintedPicked.value && !manualBatch) {
    ElMessage.warning(tt('请填写批次号：这次送料的未打印数量要用它生单'))
    return
  }
  // 仓库 / 仓位随行提交(2026-11-13):空值不写键 —— 后端据此判"没选",走来源映射/默认仓位那套
  if (showWhBin.value) {
    for (const l of lines) {
      Object.assign(l, whBinPayload({
        warehouses: whSrc.warehouses, bins: whSrc.bins,
        warehouse: whOf[l.lineKey] || '', bin: binOf[l.lineKey] || '',
      }))
    }
  }
  // 赠品数量随行提交(2026-12-04):0 不写键 —— 后端据此判"没有赠品",老路径一字不变
  if (giftEnabled.value) {
    for (const l of lines) {
      const g = Number(giftOf[l.lineKey] || 0)
      if (g > 0) l.giftQty = g
    }
  }
  saving.value = true
  try {
    // 2026-12-16:batchNo = 顶部那个**预填可改**的号,后端只给未打印量用
    // (勾了某物料的已打印行 ⇒ 该物料用标签号;同一物料多个已打印号 ⇒ 后端拒)。
    const res = await engine.batchFlowGenerate({
      sourcePanel: props.sourcePanel, targetPanel: props.targetPanel, sourceNo: props.sourceNo,
      overRatio: ratio.value, lines,
      batchNo: manualBatch || undefined,
    })
    // 批次号已在生单这一刻定稿 —— 提示里回显**真号**:全单唯一一个号就报它,
    // 多物料单报"共 N 个号"(单头没有号,见后端 out.批次号列表)
    const nos = (Array.isArray(res?.['批次号列表']) ? res['批次号列表'] : []).filter(Boolean)
    const one = String(res?.['批次号'] || '')
    const tail = one ? `${tt('批次号')} ${one}`
      : (nos.length ? `${tt('批次号')} ${nos.length} ${tt('个')}：${nos.join('、')}` : '')
    ElMessage.success(`${tt('已生成')} ${res['编号']}${tail ? `（${tail}）` : ''}`)
    // 同一物料重复使用旧批次号:后端只提示、不拦截 —— 提示亮出来,生单照常完成
    const batchTips = Array.isArray(res?.['提示']) ? res['提示'].filter(Boolean) : []
    if (batchTips.length) ElMessage({ type: 'warning', duration: 8000, message: batchTips.join('；') })
    emit('generated', {
      panel: res?.gotoPanel || props.targetPanel,
      no: res?.['编号'],
      batchNo: one,
      count: 1,
      silent: true,      // 本对话框已把"生成了几张"说清了,列表页不用再说一遍
    })
    emit('update:modelValue', false)
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('生单失败'))
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.bsd { display: flex; flex-direction: column; gap: 8px; }
.bsd-bar { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12.5px; color: #46586e; }
.bsd-chip { background: #f2f6fa; border: 1px solid #e1e8f0; border-radius: 4px; padding: 2px 8px; }
/* 批次号(2026-12-15):整单不再有输入框 —— 号按物料逐行取,这里只作口径说明 */
.bsd-batch-note { color: #46586e; display: inline-flex; align-items: center; gap: 4px; }
.bsd-batch-note b { color: #1e6fb8; font-weight: 600; }
/* 批次号输入(2026-12-16):预填 + 可改,只管未打印量 */
.bsd-batch-inp { width: 132px; }
.bsd-star { color: #d9534f; font-style: normal; margin-left: 1px; }
.bsd-batch-tip { color: #8b9893; }
/* 上下两层:上层原行明细 / 下层已打印隔离行(2026-10-04) */
.bsd-printed { display: flex; flex-direction: column; gap: 4px; margin-top: 2px; }
.bsd-printed-title { font-size: 12.5px; color: #46586e; display: flex; gap: 8px; align-items: baseline; }
.bsd-ratio { display: inline-flex; align-items: center; gap: 4px; }
.bsd-ratio-tip { color: #8b9893; }
/* 超送比例"已自动保存"回执(改动落库后的即时反馈,免得用户以为没保存) */
.bsd-ratio-saved { color: #3f8f5b; }
.bsd-foot { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: #46586e; }
.bsd-tip { color: #8b9893; }
/* 金蝶未入库列(2026-11-27):与合单生单同色,提示"照剩余送会超收" */
.bsd-jd-short { color: #d46b08; font-weight: 600; border-bottom: 1px dashed #f0a020; cursor: help; }
/* 在途占用数量列(2026-12-12):>0 才描红加粗,0 显示成灰色「-」——一屏量多时重点才看得出来 */
.bsd-occ { color: #c45656; font-weight: 600; cursor: help; }
/* 已打印层汇总行(2026-12-17):行号上的箭头展开/收起批次明细 */
.bsd-group-toggle { padding: 0 2px; font-weight: 600; }
.bsd-group-caret { margin-right: 2px; transition: transform 0.15s; }
.bsd-group-caret.is-open { transform: rotate(90deg); }
.bsd-group-child { display: inline-block; padding-left: 18px; color: #46586e; }
.bsd-group-sum { font-weight: 600; color: #1f2d3d; }
/* tr 是 el-table 内部渲染的,scoped 样式要 :deep 才够得着 */
.bsd :deep(.bsd-group-row > td.el-table__cell) { background: #f3f8ff; }
.bsd :deep(.bsd-group-row:hover > td.el-table__cell) { background: #e8f2ff; }
</style>
