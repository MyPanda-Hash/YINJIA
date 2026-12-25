<template>
  <!-- 采购订单打印弹窗(2026-11-07)—— 用户口径:
       「采购订单的打印(两个报表一个有金额,一个没有金额),需要能够在打印报表的时候编辑
        (像打印材料码的编辑一样),要可以勾选打印和填写数量」+「弹窗有对已经打印的做记录吗」
       ⇒ 选「像材料码那样」:每次打印落一份快照,弹窗底部列「已打印记录」,可重打 / 作废。

       与「打印材料码」弹窗同一套交互语言:上面单据信息、中间勾选表格、下面合计 + 已打印记录。
       差别:报表打印**不占用订单量**(没有预约),所以作废只作废这张纸,不释放任何余量。 -->
  <el-dialog
    :model-value="modelValue"
    :title="title"
    :width="dlgWidth"
    :top="'3vh'"
    append-to-body
    destroy-on-close
    @update:model-value="(v) => emit('update:modelValue', v)"
    @open="onOpen"
  >
    <div v-loading="loading" class="pup">
      <div class="pup-bar">
        <span class="pup-chip">{{ tt('供应商') }}：{{ head['供应商'] || head['供应商编码'] || '—' }}</span>
        <span class="pup-chip">{{ tt('单据日期') }}：{{ head['单据日期'] || '—' }}</span>
        <span class="pup-chip pup-fmt">
          {{ tt('打印版式') }}：
          <el-radio-group v-model="fmt" size="small" @change="onFormatChange">
            <el-radio-button value="amount">{{ tt('有金额') }}</el-radio-button>
            <el-radio-button value="noamount">{{ tt('无金额') }}</el-radio-button>
          </el-radio-group>
        </span>
        <PrintPaperSelect v-model="paper" class="pup-chip" />
      </div>
      <DeliveryHeaderFields v-if="!showAmount" v-model="delivery" />
      <!-- 这句话是口径本身,别删:用户最容易误解的就是"是不是改了订单数量";
           末句是 2026-11-17 客户口径(未勾选的行置灰且不可填)的说明 -->
      <div class="pup-tip">
        {{ tt('勾选要打印的明细行，并填写本次打印数量；只影响这张报表，不改动订单数据') }}
        · {{ tt('未勾选的明细行置灰、不能填写') }}
        · {{ tt('双击行添加备注') }}
        <!-- 赠品行只有无金额(送货单)有:这一句只在那个版式下挂出来 -->
        <template v-if="!showAmount"> · {{ tt('赠品在纸上单独占一行') }}</template>
      </div>
      <!-- 2026-12-07 用户口径「采购订单有金额和无金额的打印不要有打印额度限制」:
           已送/已打印/剩余可打只作参考列,不再卡打印数量。
           2026-12-22:供应商打印不允许超送 —— 送货单(无金额)对所有账号封顶到订单数量
           (已送/已退回/已打印滚动扣减);有金额版式仍不设上限;赠品数量保留、不占该上限。 -->
      <div v-if="printLimited" class="pup-quota-tip">
        {{ limitTip }}
      </div>
      <div v-else class="pup-quota-tip">
        {{ tt('打印数量不设上限（已送 / 已打印 / 剩余可打仅作参考）') }}
      </div>

      <!-- 需方联系人 / 联系方式(2026-11-11 用户口径「还有需方的联系人和联系方式改为打印前先弹窗。
           下拉选择名字和联系方式。可以新增」):
           只在**有金额**版式出现 —— 送货单(无金额)下方不再印供方/需方框,选了也没人用。
           下拉选项来自系统参数 pu_order.buyer_contacts;选了不在名单里的人/电话,确认打印时自动加进名单。 -->
      <div v-if="showAmount" class="pup-buyer">
        <span class="pup-chip pup-buyer-item">
          {{ tt('需方联系人') }}：
          <el-select v-model="buyerName" size="small" filterable allow-create default-first-option clearable
            class="pup-buyer-sel" :placeholder="tt('选择或输入联系人')" @change="onBuyerChange">
            <el-option v-for="c in buyerContacts" :key="c['姓名'] + '|' + (c['联系方式'] || '')"
              :label="c['姓名']" :value="c['姓名']" />
          </el-select>
        </span>
        <span class="pup-chip pup-buyer-item">
          {{ tt('联系方式') }}：
          <el-select v-model="buyerPhone" size="small" filterable allow-create default-first-option clearable
            class="pup-buyer-tel" :placeholder="tt('选择或输入联系方式')">
            <el-option v-for="c in buyerContacts" :key="'t' + c['姓名'] + '|' + (c['联系方式'] || '')"
              :label="c['联系方式'] || c['姓名']" :value="c['联系方式']" />
          </el-select>
        </span>
        <span class="pup-tip pup-buyer-tip">
          <span class="pup-buyer-tip1">{{ tt('这两个会印在「需方」框里；填了名单里没有的名字或电话，打印时会自动存进下拉选项') }}</span>
          <span class="pup-buyer-tip2">{{ tt('不填（点「清空联系人」）则需方框不印联系人和联系方式') }}</span>
        </span>
        <!-- 清空(2026-11-16 用户口径「打印的这两个填写需要可以删除数据的」):
             ① 下拉悬停的 ⓧ 太小不好找 ⇒ 给一个显式的「清空联系人」按钮,一次清掉这两个;
                ⚠ 刻意**不复用** tt('清空'):词条 '清空' 在 biz 里出现多次,最后一条是修改记录的
                kind 值 '清空'→'Cleared' ⇒ 英文界面下所有 tt('清空') 按钮都显示成 "Cleared"(老问题);
                这里用自己的词条 '清空联系人'(en: Clear contact),按钮文字才对。
             ② 更关键是**清空后纸面必须真的空** —— 以前清空了出纸仍回落公司默认那组
                (孙郝聪/13718162430),看起来就是"删不掉"(见 buyerOf 注释)。 -->
        <el-button link type="primary" size="small" class="pup-buyer-clear"
          :disabled="!buyerName && !buyerPhone" @click="clearBuyer">{{ tt('清空联系人') }}</el-button>
        <!-- 名单管理入口(2026-11-11 用户口径「没有删除按钮吗,输错了怎么办」):
             只加不删的话,打错一次名字就一直留在下拉里,条数上限(12)满了会彻底卡死 -->
        <el-button link type="primary" size="small" class="pup-buyer-mgr" @click="openContactsMgr">
          {{ tt('管理名单') }}
        </el-button>
      </div>

      <!-- 未勾选的行置灰 + 行内不可填(2026-11-17 客户口径「没有勾选为灰色而且不能有输入」):
           灰类见 core/selection/pickRowStyle.js,样式在 styles/index.css -->
      <el-table ref="tableRef" :data="rows" row-key="__key" border size="small" :height="mainTableHeight"
        :row-class-name="rowClassOf" @selection-change="onPicked" @row-dblclick="onRowDblclick">
        <el-table-column type="selection" width="42" :selectable="rowSelectable" />
        <el-table-column prop="行号" :label="tt('行号')" width="64" />
        <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="120" show-overflow-tooltip />
        <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="140" show-overflow-tooltip />
        <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="110" show-overflow-tooltip />
        <el-table-column prop="单位" :label="tt('单位')" width="56" />
        <el-table-column prop="数量" :label="tt('订单数量')" width="90" align="right" />
        <!-- 2026-11-09 用户口径「和材料码一样,这些都要有」:已送/已打印/剩余可打三列与材料码弹窗同口径 -->
        <el-table-column :label="tt('已送')" width="76" align="right">
          <template #default="{ row }">{{ rowText(row, '已送数量') }}</template>
        </el-table-column>
        <el-table-column :label="tt('已打印')" width="80" align="right">
          <template #default="{ row }">{{ rowText(row, '已打印数量') }}</template>
        </el-table-column>
        <!-- 2026-12-22:打印送货单也要显示「占用数量 / 已完成」,并与生单/材料码同一口径 -->
        <el-table-column :label="tt('占用数量')" width="86" align="right">
          <template #default="{ row }">
            <span :class="{ 'pup-occ': occupiedQtyOf(row) > 0 }" :title="occupiedTip(row, tt)">
              {{ occupiedQtyText(row) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column :label="tt('状态')" width="92" align="center">
          <template #default="{ row }">
            <el-tag v-if="pendingOf(row).occupied" size="small" type="warning" :title="occupiedTip(row, tt)">
              {{ tt('全部占用') }}
            </el-tag>
            <el-tag v-else-if="pendingOf(row).done" size="small" type="info">{{ tt('已完成') }}</el-tag>
            <span v-else class="pup-state">{{ tt('可加入') }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="tt('剩余可打')" width="96" align="right">
          <template #default="{ row }">{{ rowText(row, '剩余可打') }}</template>
        </el-table-column>
        <el-table-column :label="tt('本次打印数量')" width="132">
          <template #default="{ row }">
            <el-input-number v-model="qtyOf[row.__key]" :min="0"
              :precision="precisionOf(row)" :controls="false" :disabled="pickRowLocked(pickedKeys, row.__key)"
              style="width: 112px" @change="onQtyChange(row)" />
          </template>
        </el-table-column>
        <!-- 赠品数量(2026-12-07 用户口径「送货单也需要考虑赠品数量」):只在**无金额(送货单)**版式出现;
             手填、不填 = 0,赠品不计价,只并入数量。有赠品时纸面自动多印一列(见 print-formats)。 -->
        <el-table-column v-if="!showAmount" :label="tt('赠品数量')" width="104">
          <template #default="{ row }">
            <el-input-number v-model="giftOf[row.__key]" :min="0" :precision="precisionOf(row)"
              :controls="false" :disabled="pickRowLocked(pickedKeys, row.__key)" style="width: 92px" />
          </template>
        </el-table-column>
        <!-- 单价/小计只属于"有金额"版式:无金额版纸面本来就没这两列,弹窗跟着收起,避免看成两张报表 -->
        <el-table-column v-if="showAmount" prop="单价" :label="tt('单价')" width="92" align="right" />
        <el-table-column v-if="showAmount" :label="tt('小计')" width="104" align="right">
          <template #default="{ row }">{{ amountText(row) }}</template>
        </el-table-column>
        <!-- 备注(2026-12-15 用户口径「直接打印无金额和打印合单生单有区别(缺少备注)」+
             同日第二轮「备注应该是双击增加的,有金额也需要。不是带入采购订单的行备注。
             和合单生单一样手动加」):
             **两个版式都有这一列**,默认空,只能**双击行手动填**;不再带出订单行备注
             (bl_pu_order.备注)—— 纸面只印这里填的东西,与合单送货单(MergedDeliveryNoteDialog)
             同一套交互与提示词。有金额的纸面(银嘉采购订单)本来也有「备注」列,所以两版都补齐。 -->
        <el-table-column :label="tt('备注')" min-width="150">
          <template #default="{ row }">
            <span class="pup-remark" :class="{ 'pup-remark-empty': !remarkOf[row.__key] }"
              :title="tt('双击行添加备注')">{{ remarkOf[row.__key] || tt('双击添加备注') }}</span>
          </template>
        </el-table-column>
        <!-- 交期要求(2026-12-16 用户口径「供应商打印无金额送货单的时候不要交期要求那一行,
             有金额那一行保持不变」):**只属于有金额版式** —— 送货单纸面已去掉这一列,
             弹窗跟着收起(与 单价/小计 同一处理),有金额(采购订单)照旧显示。 -->
        <el-table-column v-if="showAmount" :label="tt('交期要求')" width="104">
          <template #default="{ row }">{{ row['预计到货日期'] || head['交货日期'] || '' }}</template>
        </el-table-column>
        <template #empty>{{ tt('当前单据没有可打印的明细行') }}</template>
      </el-table>

      <div class="pup-foot">
        <span>
          {{ tt('已选') }} <b>{{ picked.length }}</b> / {{ rows.length }} {{ tt('行') }} ·
          {{ tt('数量合计') }}：<b>{{ qtyText(totalQty) }}</b>
          <span v-if="!showAmount"> · {{ tt('赠品合计') }}：<b>{{ qtyText(totalGift) }}</b></span>
          <span v-if="showAmount"> · {{ tt('金额合计') }}：<b>{{ moneyText(totalAmount) }}</b></span>
        </span>
      </div>

      <!-- 已打印记录(2026-11-07 用户口径「像材料码那样」):每次打印一份快照,可重打/作废;
           2026-11-09 用户口径「这一行我想要点击可以看到明细」⇒ 点整行打开记录明细;
           同日再收紧(用户口径):**两个版式不要混在一起、独立开来** ——
             上框 = 对方版式已打印(可"打印成"本版式;打过后显示"已打印成…",不能再打);
             下框 = 本版式已打印(可重打/作废;作废后对方那张又能重新"打印成"本版式)。 -->
      <div class="pup-rec">
        <div class="pup-rec-title">
          {{ tt('已打印记录（本订单）') }}
          <span class="pup-tip">{{ tt('两个版式各自一块、各自登记：已打印只统计本版式，重打只累加次数，作废只作废这张纸') }}</span>
          <span class="pup-tip">{{ tt('点击记录行可查看明细') }}</span>
        </div>
        <!-- 下面两块**可以收缩**(2026-11-09 用户口径:上面明细不能收缩要全列出来,下面两个可以设置收缩) -->
        <el-collapse v-model="openRecPanels" class="pup-rec-collapse">
          <!-- ① 对方版式已打印 → 可打印成本版式(打完置灰,不能重复) -->
          <el-collapse-item name="other">
            <template #title>
              <span class="pup-rec-boxtitle">
                <span>{{ tt('其它版式已打印') }}（{{ tt(otherFmt) }}）</span>
                <span class="pup-rec-count">{{ otherRows.length }}</span>
                <span class="pup-rec-cur">{{ tt('可打印成') }}{{ tt(fmtLabel()) }}</span>
              </span>
            </template>
            <el-table :data="otherRows" border size="small" max-height="220" @row-click="openRecordDetail">
              <el-table-column prop="单据编号" :label="tt('打印单号')" min-width="132" />
              <el-table-column prop="对应单号" :label="tt('对应单号')" min-width="132" />
              <el-table-column :label="tt('金额合计')" width="88" align="right">
                <template #default="{ row }">{{ row['金额合计'] == null ? '' : moneyText(row['金额合计']) }}</template>
              </el-table-column>
              <el-table-column prop="数量合计" :label="tt('数量合计')" width="84" align="right" />
              <el-table-column prop="打印时间" :label="tt('打印时间')" width="140" />
              <el-table-column :label="tt('操作')" width="170" align="center">
                <template #default="{ row }">
                  <!-- 已经对应打印成本版式 → 置灰,不能再打;作废本版式那张后会自动恢复可点 -->
                  <el-button link type="primary" :disabled="busy || row.__converted" @click.stop="doTwin(row)">
                    {{ row.__converted ? `${tt('已打印成')}${tt(fmtLabel())}` : `${tt('打印成')}${tt(fmtLabel())}` }}
                  </el-button>
                </template>
              </el-table-column>
              <template #empty>{{ tt('该版式还没有打印记录') }}</template>
            </el-table>
          </el-collapse-item>

          <!-- ② 本版式已打印 → 重打 / 作废 -->
          <el-collapse-item name="own" class="pup-rec-own">
            <template #title>
              <span class="pup-rec-boxtitle">
                <span>{{ tt('本版式已打印') }}（{{ tt(fmtLabel()) }}）</span>
                <span class="pup-rec-count">{{ ownRows.length }}</span>
                <span class="pup-rec-cur">{{ tt('当前版式') }}</span>
              </span>
            </template>
            <el-table :data="ownRows" border size="small" max-height="220" @row-click="openRecordDetail">
              <el-table-column prop="单据编号" :label="tt('打印单号')" min-width="132" />
              <el-table-column v-if="!showAmount" prop="送货日期" :label="tt('送货日期')" width="104" />
              <el-table-column v-if="!showAmount" prop="送货地址" :label="tt('送货地址')" min-width="180" show-overflow-tooltip />
              <el-table-column prop="对应单号" :label="tt('对应单号')" min-width="132" />
              <el-table-column :label="tt('金额合计')" width="88" align="right">
                <template #default="{ row }">{{ row['金额合计'] == null ? '' : moneyText(row['金额合计']) }}</template>
              </el-table-column>
              <el-table-column prop="数量合计" :label="tt('数量合计')" width="84" align="right" />
              <el-table-column prop="打印时间" :label="tt('打印时间')" width="140" />
              <el-table-column :label="tt('操作')" width="140" align="center">
                <template #default="{ row }">
                  <!-- 重打 = 同一张记录原样再打一遍(纸卡了/打歪了):只累加打印次数,不新增记录 -->
                  <el-button link type="primary" :disabled="busy" @click.stop="doReprint(row)">{{ tt('重打') }}</el-button>
                  <!-- 作废 = 这张纸作废;对方那张的「对应单号」会被清掉 ⇒ 对方又能打印成本版式 -->
                  <el-button link type="danger" :disabled="busy" @click.stop="doVoid(row)">{{ tt('作废') }}</el-button>
                </template>
              </el-table-column>
              <template #empty>{{ tt('该版式还没有打印记录') }}</template>
            </el-table>
          </el-collapse-item>
        </el-collapse>
      </div>
    </div>
    <template #footer>
      <el-button @click="fillOrderQty">{{ tt('按订单数量填充') }}</el-button>
      <el-button @click="selectAll">{{ tt('全选') }}</el-button>
      <el-button @click="clearAll">{{ tt('清空') }}</el-button>
      <el-button type="primary" :loading="busy" @click="confirm">{{ tt('确定并打印') }}</el-button>
    </template>
  </el-dialog>

  <!-- 打印记录明细(2026-11-09 用户口径「这一行我想要点击可以看到明细」):
       点「已打印记录」任一行打开,看这次打印具体打了哪几行、每行多少;只读,不改打印次数 -->
  <el-dialog v-model="recDetailVisible" :title="detailTitle" :width="'min(1150px, 96vw)'" :top="'6vh'" append-to-body>
    <div v-loading="recDetailLoading" class="pup-detail">
      <div class="pup-bar">
        <span class="pup-chip">{{ tt('采购订单号') }}：{{ recDetail['采购订单号'] || '—' }}</span>
        <span class="pup-chip">{{ tt('打印版式') }}：{{ recDetail['打印版式'] ? tt(recDetail['打印版式']) : '—' }}</span>
        <span class="pup-chip">{{ tt('打印人') }}：{{ recDetail['打印人'] || '—' }}</span>
        <span class="pup-chip">{{ tt('打印时间') }}：{{ recDetail['打印时间'] || '—' }}</span>
        <span class="pup-chip">{{ tt('打印次数') }}：{{ recDetail['打印次数'] ?? 0 }}</span>
        <span class="pup-chip">{{ tt('行数') }}：{{ recDetail['行数'] ?? 0 }}</span>
        <span class="pup-chip">{{ tt('数量合计') }}：{{ qtyText(recDetail['数量合计']) }}</span>
        <span v-if="recDetail['金额合计'] != null" class="pup-chip">
          {{ tt('金额合计') }}：{{ moneyText(recDetail['金额合计']) }}
        </span>
      </div>
      <el-table :data="recDetail.lines || []" border size="small" max-height="400">
        <el-table-column prop="行号" :label="tt('行号')" width="64" />
        <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="120" show-overflow-tooltip />
        <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="140" show-overflow-tooltip />
        <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="110" show-overflow-tooltip />
        <el-table-column prop="单位" :label="tt('单位')" width="64" />
        <el-table-column prop="订单数量" :label="tt('订单数量')" width="96" align="right" />
        <el-table-column :label="tt('打印数量')" width="96" align="right">
          <template #default="{ row }">{{ qtyText(row['数量']) }}</template>
        </el-table-column>
        <el-table-column v-if="detailHasAmount" prop="单价" :label="tt('单价')" width="92" align="right" />
        <el-table-column v-if="detailHasAmount" :label="tt('小计')" width="104" align="right">
          <template #default="{ row }">{{ row['金额'] == null ? '' : moneyText(row['金额']) }}</template>
        </el-table-column>
        <el-table-column :label="tt('交期要求')" width="104">
          <template #default="{ row }">{{ row['预计到货日期'] || '' }}</template>
        </el-table-column>
        <el-table-column prop="备注" :label="tt('备注')" min-width="100" show-overflow-tooltip />
        <template #empty>{{ tt('该记录没有明细行') }}</template>
      </el-table>
    </div>
    <template #footer>
      <el-button @click="recDetailVisible = false">{{ tt('关闭') }}</el-button>
    </template>
  </el-dialog>

  <!-- 需方联系人名单管理(2026-11-11 用户口径「没有删除按钮吗,输错了怎么办」):
       名字/电话打错了在这里改掉或删掉;删掉的不再出现在打印下拉里(系统参数整份覆盖) -->
  <el-dialog v-model="mgrVisible" :title="tt('需方联系人名单')" width="min(560px, 94vw)" append-to-body>
    <div class="pup-mgr">
      <div class="pup-tip">{{ tt('名字或电话输错了，在这里改掉或删掉；删掉的不再出现在打印下拉里') }}</div>
      <div class="pup-mgr-head">
        <span>{{ tt('姓名') }}</span>
        <span>{{ tt('联系方式') }}</span>
        <span />
      </div>
      <div v-for="(c, i) in mgrRows" :key="i" class="pup-mgr-row">
        <el-input v-model="c['姓名']" size="small" maxlength="20" :placeholder="tt('姓名')" />
        <el-input v-model="c['联系方式']" size="small" maxlength="30" :placeholder="tt('联系方式')" />
        <el-button link type="danger" :disabled="mgrBusy" @click="mgrRows.splice(i, 1)">{{ tt('删除') }}</el-button>
      </div>
      <div class="pup-mgr-add">
        <el-button link type="primary" :disabled="mgrBusy" @click="mgrRows.push({ 姓名: '', 联系方式: '' })">
          ＋ {{ tt('新增一行') }}
        </el-button>
      </div>
    </div>
    <template #footer>
      <el-button @click="mgrVisible = false">{{ tt('取消') }}</el-button>
      <el-button type="primary" :loading="mgrBusy" @click="saveContactsMgr">{{ tt('保存名单') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * PurchaseOrderPrintDialog — 采购订单「打印时编辑 + 打印记录」弹窗(2026-11-07)
 *
 * 需求(用户原话):「采购订单的打印(两个报表一个有金额,一个没有金额),需要能够在打印报表的时候编辑
 * (像打印材料码的编辑一样),要可以勾选打印和填写数量」;追问「弹窗有对已经打印的做记录吗」后
 * 选「像材料码那样」⇒ 本弹窗增加「已打印记录」:每次打印落一份快照,可重打 / 作废。
 *
 * 口径:
 *   · **先落库、再出纸**:纸面内容 = 服务端返回的落纸行(数量/小计/交期由服务端按订单行重算),
 *     保证「记录 = 纸」永远同源;打印层挂不上时把刚落的记录作废掉,不留"有记录没纸";
 *   · 勾选决定哪些行落纸;每行「本次打印数量」默认=订单数量,改过的行小计=单价×数量,
 *     没改的行沿用订单原金额(折扣/分摊不会被打印抹掉);
 *   · 重打只累加打印次数、不新增记录;作废只软删这张记录(报表打印不占用订单量,没有余量要释放);
 *   · 与材料码弹窗的区别:材料码打印会**预约**订单余量,报表打印不会。
 *
 * 取数同「打印采购订单」既有口径:`engine.getFormDescriptor`(已保存的最新行,不读编辑中的草稿)。
 * 出纸复用 business/print-formats 的两个版式,经面板 runtime 下发(core 不直接 import business)。
 */
import { computed, nextTick, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
import { sumKeepScale } from '@core/panel/sumTotals'
import { puOrderLineAmount } from '@core/panel/puPrintAmount'
// 打印纸型/方向(2026-12-09):「自动」= 不改纸型、跟随打印机默认;其余显式钉死横竖。
// 选择按**本机**记忆(同一台电脑的同一台打印机),换机器/换纸时改一次即可。
import { loadPaperPref } from '@core/panel/printProfile'
import PrintPaperSelect from './PrintPaperSelect.vue'
import DeliveryHeaderFields from './DeliveryHeaderFields.vue'
import { newDeliveryHeader, printDocument } from '../panel/deliveryHeader.js'
// 未勾选的行置灰 + 不可填(2026-11-17 客户口径;四个打印/生单弹窗共用同一份,见该模块头注释)
import { pickRowClass, pickRowLocked } from '@core/selection/pickRowStyle'
// 2026-12-22:「占用数量 / 已完成」与生单弹窗同一份判定(金蝶未入库 − 在途占用)
import { pendingOf, occupiedQtyOf, occupiedQtyText, occupiedTip } from '@core/selection/orderPending'

const engine = usePanelRuntime()

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 面板编码:采购订单 PU_ORDER / 供应商采购打印 SUPPLIER_PU_ORDER(同一张单、同一份取数) */
  panelCode: { type: String, default: 'PU_ORDER' },
  /** 单据编号 */
  docNo: { type: String, default: '' },
  /** 打开时默认的版式:true=有金额(打印采购订单),false=无金额(打印订单无金额) */
  withAmount: { type: Boolean, default: true },
})
const emit = defineEmits(['update:modelValue', 'printed'])

const loading = ref(false)
const busy = ref(false)
const doc = ref({})
const head = computed(() => doc.value || {})
/** 明细行(原始数据;勾选/数量只存在本弹窗的局部状态里) */
const lines = ref([])
/** 版式:amount=有金额,noamount=无金额(两个报表同一张弹窗) */
const fmt = ref('amount')
const showAmount = computed(() => fmt.value === 'amount')
/** 纸型/方向(2026-12-09):默认 `auto` = 跟随打印机;改了即记本机,下次自动回填 */
const paper = ref('auto')
const delivery = ref(newDeliveryHeader())
/** 宽表(带金额 13 列,含 已送/已打印/剩余可打)按 1460px 排;小屏退回 96vw */
const dlgWidth = 'min(1460px, 96vw)'
const tableRef = ref(null)
const picked = ref([])
/** 下面两个「已打印记录」框的展开状态(可收缩;默认只展开本版式那块) */
const openRecPanels = ref(['own'])
/** 行键 → 本次打印数量(键由 keyOf 生成) */
const qtyOf = reactive({})
/** 行键 → 赠品数量(2026-12-07:只在无金额/送货单版式手填,不填 = 0) */
const giftOf = reactive({})
/** 行键 → 备注(2026-12-15:只在无金额/送货单版式可填;默认 = 订单行备注,双击行修改) */
const remarkOf = reactive({})
/** 采购订单行id → { 可打印上限, 小数位数 }(2026-11-09:打印数量按订单数量+单位精度封顶;2026-12-22 起不允许超送) */
const quotaOf = ref({})
/** 打印限额状态(2026-12-15):后端 /puPrint/quotas 的 限额;无金额版式对所有账号限额(上限=订单数量,不超送) */
const quotaMeta = ref({ limit: false, ratio: 0 })
const printLimited = computed(() => quotaMeta.value.limit === true)
const limitTip = computed(() => `${tt('送货单打印数量不能超过订单数量（不超送，赠品数量照常填写）')}；${tt('已完成或被占用的明细不能打印（可查看）')}`)
/** 本订单的打印记录(服务端落库快照;弹窗底部两个独立框) */
const records = ref([])
/**
 * 记录区(2026-11-09 用户口径):
 *   「有金额的,下面有一个框可以显示无金额的已打印,然后可以对这个无金额的已打印,打印成有金额的,
 *     然后就显示已经对应打印成有金额的,不能再打印了;再下面有一个框显示有金额的,可以重打或者作废,
 *     作废后可以重新打印已经记录的无金额的;有金额和无金额不要混在一起,独立开来」
 * ⇒ 上框 = 对方版式已打印(可打印成本版式),下框 = 本版式已打印(重打/作废)。
 */
const otherFmt = computed(() => (showAmount.value ? '无金额' : '有金额'))
/** 存活记录单号集合:判断"对方那张是否已经打印成本版式" */
const liveNos = computed(() => new Set(records.value.map((r) => String(r['单据编号']))))
const otherRows = computed(() => records.value
  .filter((r) => String(r['打印版式']) === otherFmt.value)
  .map((r) => ({ ...r, __converted: !!r['对应单号'] && liveNos.value.has(String(r['对应单号'])) })))
const ownRows = computed(() => records.value.filter((r) => String(r['打印版式']) === fmtLabel()))

/** 打印记录明细(2026-11-09 用户口径「这一行我想要点击可以看到明细」):点记录行打开,只读 */
const recDetailVisible = ref(false)
const recDetailLoading = ref(false)
const recDetail = ref({})
const detailHasAmount = computed(() => recDetail.value['打印版式'] !== '无金额')
const detailTitle = computed(() => {
  const no = recDetail.value['单据编号']
  return no ? `${tt('打印记录明细')} · ${no}` : tt('打印记录明细')
})

/** 行键:优先数据库 id,其次行号,最后下标 */
const keyOf = (row, i) => String(row?.id ?? row?.['行号'] ?? i)
/** 表格行:原始行 + 额度/占用状态(2026-12-22) + 稳定行键(__key),不改原始字段 */
const rows = computed(() => lines.value.map((l, i) => {
  const q = quotaOf.value[String(l.id)] || {}
  return { ...l, ...q, __key: keyOf(l, i) }
}))
/** 行是否已完成(金蝶收满 或 余量被生单在途占用吃光;与生单弹窗同一口径) */
function rowDone(row) {
  return pendingOf(row).done
}
/**
 * 明细表高度(2026-11-09 用户口径「要根据打印材料码的弹窗设计来」「要全列出来」):
 * 随行数自适应 —— 行少时刚好铺满(不出内滚动条),行多到超过 480 才滚动;
 * 这样 10 行的订单也不会只露 5 行。
 */
const mainTableHeight = computed(() => Math.min(42 + rows.value.length * 42, 480))
const pickedKeys = computed(() => new Set(picked.value.map((r) => r.__key)))
/** 未勾选的行置灰(2026-11-17 客户口径):行键是 __key(数据库 id / 行号派生的稳定键),与 row-key 同源 */
const rowClassOf = computed(() => pickRowClass(pickedKeys.value, (r) => r.__key))
const title = computed(() => {
  const base = showAmount.value ? tt('打印采购订单') : tt('打印订单无金额')
  return props.docNo ? `${base} · ${props.docNo}` : base
})

const qtyText = (v) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return ''
  return String(Math.round(n * 10000) / 10000)
}
const moneyText = (v) => {
  const n = Number(v)
  if (v == null || v === '' || Number.isNaN(n)) return ''
  return String(Math.round(n * 10000) / 10000)
}
/** 纸面小计(与落库口径同一个纯函数:没改数量就是原金额,改了才 单价×数量) */
function amountOf(row) {
  return puOrderLineAmount(row, qtyOf[row.__key])
}
/** 当前打印版式(服务端口径:有金额/无金额) */
const fmtLabel = () => (showAmount.value ? '有金额' : '无金额')

/* ── 需方联系人 / 联系方式(2026-11-11 用户口径:打印前弹窗下拉选,可新增) ───────────────── */
/** 候选名单([{姓名, 联系方式}]),来自系统参数 pu_order.buyer_contacts */
const buyerContacts = ref([])
const buyerName = ref('')
const buyerPhone = ref('')
/** 拉候选名单 + 默认选第一条(取不到不影响打印,只是下拉空着) */
async function loadBuyerContacts() {
  try {
    const list = await engine.puPrintBuyerContacts()
    buyerContacts.value = Array.isArray(list) ? list : []
  } catch (e) {
    console.warn('[pu-print] 需方联系人加载失败:', e?.message || e)
    buyerContacts.value = []
  }
  if (!buyerName.value && buyerContacts.value.length) {
    buyerName.value = String(buyerContacts.value[0]['姓名'] || '')
    buyerPhone.value = String(buyerContacts.value[0]['联系方式'] || '')
  }
}
/** 选名字 → 自动带出该名字对应的联系方式(名字是新的就保持用户手填的电话) */
function onBuyerChange(name) {
  const hit = buyerContacts.value.find((c) => String(c['姓名']) === String(name))
  if (hit) buyerPhone.value = String(hit['联系方式'] || '')
}
/**
 * 把这次用的「姓名 + 联系方式」记进候选名单(用户口径「可以新增」)。
 * 名单里已有同一对就不发请求;没有「修改」权的账号保存会失败 —— 静默跳过,不挡打印。
 */
async function rememberBuyerContact() {
  const nm = String(buyerName.value || '').trim()
  const ph = String(buyerPhone.value || '').trim()
  if (!nm) return
  const exists = buyerContacts.value.some(
    (c) => String(c['姓名']) === nm && String(c['联系方式'] || '') === ph)
  if (exists) return
  try {
    const list = await engine.puPrintBuyerContactAdd({ 姓名: nm, 联系方式: ph })
    if (Array.isArray(list)) buyerContacts.value = list
  } catch (e) {
    console.warn('[pu-print] 需方联系人保存失败(不影响打印):', e?.message || e)
  }
}
/** 清空需方联系人 + 联系方式(2026-11-16 用户口径「打印的这两个填写需要可以删除数据的」) */
function clearBuyer() {
  buyerName.value = ''
  buyerPhone.value = ''
}
/**
 * 传给出纸的需方信息(送货单不用,所以只在有金额时给)。
 * ⚠ 2026-11-16 用户口径「这两个填写需要可以删除数据的」—— 以前两者都空时返回 null,
 * 出纸函数 `puSignHtml` 会把 null 当成"没传"回落到公司默认那组(孙郝聪/13718162430),
 * 于是用户把两个框清空、点打印,纸面上的需方联系人又出现了 = 看起来"删不掉"。
 * ⇒ 只要是有金额版,就**原样**把当前两个值传下去(空就是空),回落只留给压根没传 buyer 的老调用。
 */
function buyerOf() {
  if (!showAmount.value) return null
  return {
    联系人: String(buyerName.value || '').trim(),
    联系方式: String(buyerPhone.value || '').trim(),
  }
}

/* ── 候选名单管理(2026-11-11 用户口径「没有删除按钮吗,输错了怎么办」) ─────────────────────
   原来是"只能加、不能改不能删":打错一次名字就一直留在下拉里,攒满 12 条更彻底没法用。
   这里给一份可编辑的名单(改/删/加),保存时整份覆盖系统参数 pu_order.buyer_contacts。 */
const mgrVisible = ref(false)
const mgrBusy = ref(false)
/** 管理弹窗里的编辑副本(改完点保存才落库;取消不影响下拉里的原名单) */
const mgrRows = ref([])

function openContactsMgr() {
  // 深拷贝:弹窗里改了又取消,不能动 buyerContacts 本身
  mgrRows.value = buyerContacts.value.map((c) => ({
    姓名: String(c['姓名'] || ''),
    联系方式: String(c['联系方式'] || ''),
  }))
  if (!mgrRows.value.length) mgrRows.value.push({ 姓名: '', 联系方式: '' })
  mgrVisible.value = true
}

/** 保存整份名单:空行忽略、姓名必填;成功后就地刷新下拉候选 */
async function saveContactsMgr() {
  const clean = mgrRows.value
    .map((c) => ({ 姓名: String(c['姓名'] || '').trim(), 联系方式: String(c['联系方式'] || '').trim() }))
    .filter((c) => c.姓名)
  if (!clean.length) return ElMessage.warning(tt('请先填写联系人姓名'))
  mgrBusy.value = true
  try {
    const list = await engine.puPrintBuyerContactSave(clean)
    if (Array.isArray(list)) buyerContacts.value = list
    // 当前选中的名字被删掉(或改了名)⇒ 落到新名单第一条,别让下拉里挂着一个名单里没有的名字
    const nm = String(buyerName.value || '').trim()
    if (nm && !buyerContacts.value.some((c) => String(c['姓名']) === nm)) {
      buyerName.value = String(buyerContacts.value[0]?.['姓名'] || '')
      buyerPhone.value = String(buyerContacts.value[0]?.['联系方式'] || '')
    }
    ElMessage.success(tt('名单已保存'))
    mgrVisible.value = false
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('名单保存失败'))
  } finally {
    mgrBusy.value = false
  }
}
/** 额度列文字(已送/已打印/剩余可打):按服务端给的数显示,取不到留空 */
function rowText(row, field) {
  const q = quotaOf.value[String(row?.id)]
  if (!q || q[field] === undefined || q[field] === null) return ''
  return qtyText(q[field])
}
/** 打印数量上限 = 订单数量(不允许超送);已送/已退回/已打印滚动扣减,赠品数量不占该上限 */
/** 该行数量输入精度 = 单位小数位数(个/卷=0、kg/米=3) */
function precisionOf(row) {
  const q = quotaOf.value[String(row?.id)]
  const n = Number(q?.['小数位数'])
  return Number.isFinite(n) ? Math.max(0, Math.min(4, Math.trunc(n))) : 2
}
/** 限额下该行最多可打(= 服务端给的剩余可打);不限额版式返回 Infinity */
function limitMaxOf(row) {
  if (!printLimited.value) return Infinity
  if (rowDone(row)) return 0
  const q = quotaOf.value[String(row?.id)]
  const n = Number(q?.['剩余可打'])
  return Number.isFinite(n) ? Math.max(0, n) : 0
}
/** 本次打印数量默认值:不限额版式(有金额) = 订单数量;送货单限额 = min(订单数量, 剩余可打) */
function defaultQtyOf(row) {
  const v = Number(row?.['数量'])
  if (!Number.isFinite(v)) return undefined
  if (!printLimited.value) return v
  if (rowDone(row)) return 0
  return Math.min(v, limitMaxOf(row))
}
/** 该行能不能勾:无金额送货单不能打印已完成/被占用满或已无余量的行(仍可在表里查看) */
function rowSelectable(row) {
  if (!row) return false
  if (!printLimited.value) return true
  return !rowDone(row) && limitMaxOf(row) > 0
}
/** 数量改完:按单位精度向下取整;限额版式再夹到「剩余可打」上限 */
function onQtyChange(row) {
  const key = row?.__key
  const v = Number(qtyOf[key])
  if (!Number.isFinite(v)) return
  if (printLimited.value && rowDone(row)) { qtyOf[key] = 0; return }
  const nd = precisionOf(row)
  const p = Math.pow(10, nd)
  let f = Math.floor(v * p + 1e-9) / p
  if (printLimited.value) {
    const m = limitMaxOf(row)
    if (Number.isFinite(m) && f > m) f = m
  }
  if (f !== v) qtyOf[key] = f
}
function amountText(row) {
  return moneyText(amountOf(row))
}
/**
 * 双击行添加备注(2026-12-15:与合单送货单 MergedDeliveryNoteDialog 同一套交互)。
 * **两个版式都能填**(2026-12-15 第二轮用户口径「有金额也需要」);默认空、只认手动填的值。
 * @param {object} row   表格行(带 __key)
 * @param {object} column 列(未用)
 * @param {Event}  event  双击事件:点在输入框/勾选框上不弹窗(与合单同一条守卫)
 */
async function onRowDblclick(row, column, event) {
  if (!row) return
  const t = event?.target
  if (t && typeof t.closest === 'function'
      && t.closest('input,button,textarea,.el-input,.el-checkbox,.el-select')) return
  try {
    // 说明文字用中性口径:本弹窗既出送货单(无金额)也出采购订单(有金额),两边都有「备注」列
    const { value } = await ElMessageBox.prompt(tt('备注会印在这张单据该行'), tt('添加备注'), {
      inputValue: remarkOf[row.__key] || '',
      confirmButtonText: tt('确定'),
      cancelButtonText: tt('取消'),
      inputPlaceholder: tt('可选，最多 200 字'),
      inputValidator: (v) => String(v || '').length <= 200 || tt('最多 200 字'),
    })
    remarkOf[row.__key] = String(value || '').trim()
  } catch { /* 取消 */ }
}
const totalQty = computed(() => {
  const vals = []
  for (const r of rows.value) if (pickedKeys.value.has(r.__key)) vals.push(qtyOf[r.__key])
  return sumKeepScale(vals) ?? 0
})
/** 赠品合计(2026-12-15:与合单送货单弹窗同口径 —— 只合计**勾选行**的赠品数量) */
const totalGift = computed(() => {
  const vals = []
  for (const r of rows.value) if (pickedKeys.value.has(r.__key)) vals.push(giftOf[r.__key])
  return sumKeepScale(vals) ?? 0
})
const totalAmount = computed(() => {
  const vals = []
  for (const r of rows.value) if (pickedKeys.value.has(r.__key)) vals.push(amountOf(r))
  return sumKeepScale(vals) ?? 0
})

/** 开窗:版式回到「入口动作」的默认值,再取数 */
async function onOpen() {
  delivery.value = newDeliveryHeader()
  paper.value = loadPaperPref() // 合单弹窗可能刚改过本机纸型
  fmt.value = props.withAmount ? 'amount' : 'noamount'
  await load()
}

async function load() {
  if (!props.docNo) return
  loading.value = true
  picked.value = []
  // 每次开窗先清空:上一次的单据/明细/记录不能残留(取数失败时宁可空表)
  doc.value = {}
  lines.value = []
  records.value = []
  quotaOf.value = {}
  Object.keys(qtyOf).forEach((k) => delete qtyOf[k])
  Object.keys(giftOf).forEach((k) => delete giftOf[k])
  Object.keys(remarkOf).forEach((k) => delete remarkOf[k])
  // 需方联系人:候选名单每次开窗重取(别人刚加过的人这里也能看到);默认选第一条
  loadBuyerContacts()
  try {
    // 额度与单据**并发**取,但额度先落地再渲染明细:
    // el-input-number 的 precision 只在首渲染时定形,若先渲染(精度缺省 2)再改 prop,
    // 计件单位会一直显示 3000.00(实测)。
    const [res, quota] = await Promise.all([
      engine.getFormDescriptor({ panelCode: props.panelCode, code: props.docNo }),
      engine.puPrintQuotas(props.docNo, fmtLabel()).catch((e) => {
        console.warn('[pu-print] 打印额度加载失败:', e?.message || e)
        return null
      }),
    ])
    quotaMeta.value = {
      limit: !!quota?.['限额'],
      ratio: Number(quota?.['超送比例'] ?? 0),
    }
    if (quota) {
      const m = {}
      for (const r of quota['lines'] || []) m[String(r['采购订单行id'])] = r
      quotaOf.value = m
    }
    doc.value = res?.data || {}
    if (!doc.value['单据编号'] && !doc.value['单号'] && !doc.value['编号']) {
      ElMessage.warning(tt('未取到单据数据'))
      return
    }
    // 明细 = 首页签(与"打印采购订单"既有取数完全一致)
    lines.value = (Object.values(res?.detailData || {})[0] || [])
      .filter((l) => l && (l['物料编码'] || l['物料名称']))
    if (!lines.value.length) return ElMessage.warning(tt('当前单据没有可打印的明细行'))
    lines.value.forEach((l, i) => {
      // 2026-12-07 用户口径「打印不要有额度限制」:默认按**订单数量**填,不再用「剩余可打」;
      // 已送/已打印/剩余可打仍显示,仅供参考。
      // 2026-12-15:送货单(限额=true)按 min(订单数量, 剩余可打) 预填;有金额版式仍按订单数量。
      const v = defaultQtyOf(l)
      qtyOf[keyOf(l, i)] = Number.isFinite(v) ? v : undefined
      // 赠品数量默认 0(只在无金额版式可填;留空/0 = 没有赠品)
      giftOf[keyOf(l, i)] = 0
      // 备注默认空(2026-12-15 第二轮用户口径:不是带入订单行备注,和合单生单一样手动加;双击行可补)
      remarkOf[keyOf(l, i)] = ''
    })
    // 打印额度已在上面的 Promise.all 里取到并先行落地(见注释:precision 要赶在首渲染前)
    // 默认全选(与材料码弹窗同款便利):大部分打印就是整单打,勾选仍是权威
    await nextTick()
    selectAll()
    await loadRecords()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('打印失败'))
  } finally {
    loading.value = false
  }
}

/**
 * 切换打印版式(2026-11-09 用户口径「有金额和无金额切换打印同一个不一样,不要有版本限制」):
 * 两个版式是两张不同的纸,额度**各打各的** —— 切过去重取该版式的剩余可打,并把本次打印数量复位成它,
 * 这样同一张订单可以先打有金额、再打无金额,互不吃额度。
 */
async function onFormatChange() {
  if (!props.docNo) return
  try {
    const q = await engine.puPrintQuotas(props.docNo, fmtLabel())
    const m = {}
    for (const r of q?.['lines'] || []) m[String(r['采购订单行id'])] = r
    quotaOf.value = m
    quotaMeta.value = {
      limit: !!q?.['限额'],
      ratio: Number(q?.['超送比例'] ?? 0),
    }
    for (const r of rows.value) {
      const v = defaultQtyOf(r)
      qtyOf[r.__key] = Number.isFinite(v) ? v : undefined
      if (giftOf[r.__key] === undefined) giftOf[r.__key] = 0
    }
    if (printLimited.value) syncPick(picked.value.map((r) => r.__key))
  } catch (e) {
    console.warn('[pu-print] 切换版式后额度加载失败:', e?.message || e)
  }
}

/** 只刷新「已打印记录」(不动勾选/数量);失败不挡住打印主体 */
async function loadRecords() {
  if (!props.docNo) return
  try {
    records.value = (await engine.puPrintRecords(props.docNo)) || []
  } catch (e) {
    records.value = []
    console.warn('[pu-print] 打印记录加载失败:', e?.message || e)
  }
}

function syncPick(keys) {
  const set = new Set(keys)
  tableRef.value?.clearSelection()
  picked.value = []
  for (const r of rows.value) {
    if (!set.has(r.__key) || !rowSelectable(r)) continue
    tableRef.value?.toggleRowSelection(r, true)
  }
  picked.value = rows.value.filter((r) => set.has(r.__key) && rowSelectable(r))
}
function onPicked(list) {
  picked.value = (list || []).filter((r) => rowSelectable(r))
}
function selectAll() {
  syncPick(rows.value.map((r) => r.__key))
}
function clearAll() {
  syncPick([])
}
/** 数量回填成「剩余可打」**并全选**(复位动作;取不到额度时退回订单数量) */
function fillOrderQty() {
  for (const r of rows.value) {
    const v = defaultQtyOf(r)
    qtyOf[r.__key] = Number.isFinite(v) ? v : undefined
  }
  selectAll()
}

/**
 * 确定并打印 = **先落库、再出纸**:
 *   ① 服务端按订单行重算并落一份快照,返回落纸行;
 *   ② 用返回行出纸(纸面与记录同源);
 *   ③ 打印层挂不上(浏览器拒绝)⇒ 把刚落的记录作废,避免"有记录没纸";
 *   ④ 打印结束(afterprint)后再刷新记录,不在打印对话框开着时重绘(2026-10-29 卡顿口径)。
 */
async function confirm() {
  if (!picked.value.length) return ElMessage.warning(tt('请至少勾选一行明细'))
  // 2026-12-22:已完成/被占用满的明细不可打印(可查看;前端已禁选,这里兜一层)
  if (printLimited.value) {
    const blocked = picked.value.find((r) => rowDone(r))
    if (blocked) {
      return ElMessage.warning(`${tt('已完成或被占用的明细不能打印（可查看）')} · ${tt('行号')} ${blocked['行号']}`)
    }
  }
  const bad = picked.value.filter((r) => !(Number(qtyOf[r.__key]) > 0))
  if (bad.length) {
    return ElMessage.warning(tt('本次打印数量必须大于 0（不打印的行请取消勾选）'))
  }
  // 2026-12-22:送货单(无金额)不允许超送,上限 = 订单数量(按 剩余可打 滚动扣减);有金额版式不设额度。
  if (printLimited.value) {
    const over = picked.value.find((r) => Number(qtyOf[r.__key]) > limitMaxOf(r) + 1e-6)
    if (over) {
      return ElMessage.warning(`${tt('本次数量超出该行可打印余量')} · ${tt('行号')} ${over['行号']}`)
    }
  }
  // 2026-12-07 用户口径「采购订单有金额和无金额的打印不要有打印额度限制」:
  // 不再校验「剩余可打」上限,后端也已去掉同一道闸门;数量只要求 > 0。
  // (2026-12-22 起无金额版式后端再按订单数量校验一遍:不允许超送,所有账号都限额)
  const picks = picked.value.map((r) => ({
    采购订单行id: Number(r.id),
    打印数量: Number(qtyOf[r.__key]),
    // 赠品数量(2026-12-07):只在无金额版式有意义;有金额时不带,后端按 0 处理
    赠品数量: showAmount.value ? 0 : Number(giftOf[r.__key] || 0),
    // 备注(2026-12-15 第二轮用户口径「有金额也需要…和合单生单一样手动加」):
    // 两个版式都带,**空串也显式传** —— 后端只有 remarkIn == null 时才回落订单行备注,
    // 传 '' 才算"本行没备注"(否则会偷偷把订单行备注印上去)。
    备注: String(remarkOf[r.__key] || ''),
  }))
  busy.value = true
  try {
    // 先把这次的需方联系人记进候选名单(用户口径「可以新增」;失败不挡打印)
    await rememberBuyerContact()
    const res = await engine.puPrintSave({
      orderNo: props.docNo,
      format: showAmount.value ? '有金额' : '无金额',
      ...(showAmount.value ? {} : delivery.value),
      lines: picks,
    })
    const printRows = res?.['lines'] || []
    if (!res?.['单据编号'] || !printRows.length) throw new Error('打印记录未返回落纸行')
    const printFn = res['打印版式'] === '无金额' ? engine.printPuOrderNoAmount : engine.printPuOrder
    let afterPrint = null
    let printDone = false   // onDone 可能比下面的赋值先到(打印被拒/层摘得快)
    const ok = await printFn(printDocument(doc.value, res), printRows, {
      // 需方联系人/联系方式 = 弹窗里选的那一组(2026-11-11);无金额(送货单)不印签章框,给了也不用
      buyer: buyerOf(),
      paper: paper.value,
      onDone: () => { printDone = true; if (afterPrint) afterPrint() },
    })
    if (!ok) {
      // 打印层没挂上:撤掉刚落的记录(否则"记录说打过、纸上什么都没有")
      try { await engine.puPrintVoid(res['单据编号']) } catch { /* 撤销失败也不改主流程提示 */ }
      ElMessage.error(tt('打印失败'))
      return
    }
    ElMessage.success(`${tt('已登记打印记录')} ${res['单据编号']}`)
    emit('printed', { docNo: props.docNo, printNo: res['单据编号'], format: res['打印版式'] })
    afterPrint = () => { load() }
    if (printDone || !document.getElementById('yj-print-host')) afterPrint()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('打印登记失败'))
  } finally {
    busy.value = false
  }
}

/**
 * 点「已打印记录」一行 → 看这次打印的明细(2026-11-09 用户口径)。
 * 只读:取该记录的快照行,不改打印次数(重打是单独一颗按钮)。
 */
async function openRecordDetail(row) {
  const no = row?.['单据编号']
  if (!no) return
  // 先拿列表里的汇总填满(弹窗立刻有内容),再拉明细行
  recDetail.value = { ...row, lines: [] }
  recDetailVisible.value = true
  recDetailLoading.value = true
  try {
    const res = await engine.puPrintDetail(no)
    if (res) recDetail.value = res
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('打印记录明细加载失败'))
  } finally {
    recDetailLoading.value = false
  }
}

/** 重打/补打:同一张记录原样再打 copies 份(2026-12-22 图三可补打印几张;只累加打印次数,不新增记录) */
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
    const res = await engine.puPrintReprint(row['单据编号'], copies)
    if (!res || !res['单据编号']) throw new Error(tt('打印记录不存在或已作废'))
    const printRows = res['lines'] || []
    const printFn = res['打印版式'] === '无金额' ? engine.printPuOrderNoAmount : engine.printPuOrder
    let afterPrint = null
    let printDone = false
    const ok = await printFn(printDocument(doc.value, res), printRows, {
      buyer: buyerOf(),   // 重打也用当前选中的需方联系人(2026-11-11)
      paper: paper.value,
      copies,             // 一次出一叠(多份同内容),不是反复弹打印对话框
      onDone: () => { printDone = true; if (afterPrint) afterPrint() },
    })
    if (!ok) return ElMessage.error(tt('重打失败'))
    ElMessage.success(`${tt('已重打 {n} 份（第 {t} 次）').replace('{n}', String(copies)).replace('{t}', res['打印次数'] ?? '')} ${res['单据编号']}`)
    afterPrint = () => { loadRecords() }
    if (printDone || !document.getElementById('yj-print-host')) afterPrint()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('重打失败'))
  } finally {
    busy.value = false
  }
}

/**
 * 对着另一版式打印(2026-11-09 用户口径「可以相互对着打印」):
 * 按这张记录的行/数量,让服务端用**另一个版式**落一张新记录(额度按目标版式自己的剩余可打校验),
 * 两张纸的「对应单号」互相写上;这里负责把返回的纸打出来。
 */
async function doTwin(row) {
  busy.value = true
  try {
    await rememberBuyerContact()
    const res = await engine.puPrintTwin(row['单据编号'], showAmount.value ? {} : delivery.value)
    if (!res || !res['单据编号']) throw new Error(tt('打印记录不存在或已作废'))
    const printRows = res['lines'] || []
    const printFn = res['打印版式'] === '无金额' ? engine.printPuOrderNoAmount : engine.printPuOrder
    let afterPrint = null
    let printDone = false
    const ok = await printFn(printDocument(doc.value, res), printRows, {
      buyer: buyerOf(),
      paper: paper.value,
      onDone: () => { printDone = true; if (afterPrint) afterPrint() },
    })
    if (!ok) {
      try { await engine.puPrintVoid(res['单据编号']) } catch { /* 撤销失败不改主流程提示 */ }
      ElMessage.error(tt('打印失败'))
      return
    }
    ElMessage.success(`${tt('已对着打印')} ${res['单据编号']}（${tt(res['打印版式'])}）`)
    afterPrint = () => { loadRecords(); onFormatChange() }
    if (printDone || !document.getElementById('yj-print-host')) afterPrint()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('对着打印失败'))
  } finally {
    busy.value = false
  }
}

/** 作废打印记录(只作废这张纸;报表打印不占用订单量,没有余量要释放) */
async function doVoid(row) {
  try {
    await ElMessageBox.confirm(
      `${tt('作废后这张打印记录不再显示（报表打印不占用订单量，没有余量要释放），确定继续吗？')}\n${tt('打印单号')} ${row['单据编号']} / ${tt('打印次数')} ${row['打印次数'] ?? 0}`,
      tt('作废打印记录'), { type: 'warning' })
  } catch { return }
  busy.value = true
  try {
    await engine.puPrintVoid(row['单据编号'])
    ElMessage.success(tt('已作废打印记录'))
    await loadRecords()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('作废失败'))
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
/* 弹窗内容(勾选表 + 已打印记录)比原来高:矮屏(768/1080 笔记本)上会把底部按钮顶出视口。
   让**内容区自己滚动**、标题与底部按钮固定可见(2026-11-09 实测 707px 高时按钮被挡在视口外)。 */
.pup { display: block; max-height: 82vh; overflow-y: auto; padding-right: 4px; }
/* 明细表是定高组件,不能被外层 flex 压缩(否则 10 行只露 4 行);用相邻 margin 代替 gap */
.pup > * + * { margin-top: 8px; }
.pup :deep(.el-table) { flex: none; }
.pup-bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; font-size: 12.5px; color: #46586e; }
.pup-chip { background: #f2f6fa; border: 1px solid #e1e8f0; border-radius: 4px; padding: 2px 8px; }
.pup-fmt { display: inline-flex; align-items: center; gap: 6px; }
.pup-tip { font-size: 12.5px; color: #8a6d3b; background: #fdf6e3; border: 1px solid #f5e3b3; border-radius: 4px; padding: 3px 8px; }
.pup-quota-tip { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #8a6d3b; background: #fdf6e3; border: 1px dashed #f5e3b3; border-radius: 4px; padding: 3px 8px; }
/* 备注格(2026-12-15):与合单送货单同款 —— 有值正常色,空值灰斜体提示「双击添加备注」 */
.pup-remark { display: block; min-height: 18px; color: #46586e; cursor: text; }
.pup-remark-empty { color: #a8b3bf; font-style: italic; }
/* 需方联系人/联系方式(2026-11-11):与上方单据信息同排,窄屏自动换行 */
.pup-buyer { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; font-size: 12.5px; color: #46586e; }
.pup-buyer-item { display: inline-flex; align-items: center; gap: 4px; }
.pup-buyer-sel { width: 150px; }
.pup-buyer-tel { width: 170px; }
/* 说明文字随宽度自己折行(2026-11-16 加了「不填则需方框不印…」后半句):
   不给 flex 基宽的话这行会被撑到 800px,把后面的「清空 / 管理名单」挤到第二行 */
.pup-buyer-tip { flex: 1 1 300px; min-width: 200px; display: flex; flex-direction: column; gap: 1px; }
/* 第二句(清空的作用)另起一行,别跟第一句挤成一条长行(窄屏会只剩一个字掉到下一行) */
.pup-buyer-tip2 { color: #a5762f; }
.pup-ratio { color: #1f6f4a; font-weight: 600; }
.pup-foot { display: flex; justify-content: flex-end; align-items: center; font-size: 12.5px; color: #46586e; }
/* 已打印记录:与上方勾选表隔一道浅线,说明用途 */
.pup-rec { margin-top: 4px; padding-top: 6px; border-top: 1px dashed #dde5ee; display: flex; flex-direction: column; gap: 4px; }
/* 两个版式上下两块、可收缩(2026-11-09):上=对方版式(可打成本版式),下=本版式(重打/作废) */
.pup-rec-collapse { border-top: none; border-bottom: none; }
.pup-rec-collapse :deep(.el-collapse-item__header) { height: 34px; line-height: 34px; padding-left: 6px; border-bottom: 1px solid #e3e9f0; }
.pup-rec-collapse :deep(.el-collapse-item__content) { padding: 6px 0 8px; }
.pup-rec-collapse .pup-rec-own :deep(.el-collapse-item__header) { color: #1f6f4a; font-weight: 600; }
.pup-rec-boxtitle { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: inherit; }
.pup-rec-count { min-width: 18px; padding: 0 5px; border-radius: 9px; background: #eef3f8; color: #5b6b7f; font-size: 11.5px; line-height: 18px; text-align: center; }
.pup-rec-cur { color: #1f6f4a; font-size: 11.5px; font-weight: 600; }
.pup-rec-collapse :deep(.el-table__row) { cursor: pointer; }
.pup-rec-collapse :deep(.el-table__row:hover > td) { background: #eef6ff !important; }
.pup-rec-title { font-size: 12.5px; color: #46586e; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
.pup-rec-title .pup-tip { background: none; border: none; padding: 0; }
/* 记录行可点击看明细:鼠标手型 + 悬停高亮提示(行内的重打/作废按钮已 @click.stop) */
.pup-rec-table :deep(.el-table__row) { cursor: pointer; }
.pup-rec-table :deep(.el-table__row:hover > td) { background: #eef6ff !important; }
/* 记录明细弹窗 */
.pup-detail { display: flex; flex-direction: column; gap: 8px; }
/* 需方联系人名单管理(2026-11-11):一行 = 姓名 + 联系方式 + 删除,与打印弹窗同一套 12.5px 字号 */
.pup-mgr { display: flex; flex-direction: column; gap: 8px; font-size: 12.5px; color: #46586e; }
.pup-mgr-head, .pup-mgr-row { display: grid; grid-template-columns: 1fr 1fr 44px; gap: 8px; align-items: center; }
.pup-mgr-head { color: #8b9bb0; font-size: 12px; }
.pup-mgr-row :deep(.el-button) { justify-self: center; }
.pup-mgr-add { padding-top: 2px; }
.pup-buyer-mgr { margin-left: 2px; }
/* 2026-12-22:占用数量 >0 描红;状态列文字 */
.pup-occ { color: #c45656; font-weight: 600; }
.pup-state { color: #6b7c8f; }
</style>
