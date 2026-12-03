/**
 * prodFixes20261203.test.js —— 2026-12-03 四项需求的护栏
 *
 * ① 工单排产:未完成数量进表格底部合计框(见 workOrderBoardUnfinished.test.js);
 * ② 工序报工电脑端建单没有产品编码/名称 ⇒ 填工单号+工单行号即带入,保存时后端落库,
 *    报工记录补「产品名称」列;
 * ③ 生产工单状态筛选:平铺单选收进一个按钮,新增「排产状态」(已排产/未排产);
 * ④ 工艺路线(ROUTE)左侧单据选择栏。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const read = (path) => readFileSync(resolve(root, path), 'utf8')

const list = read('frontend/src/views/modules/plan/WorkOrderList.vue')
const form = read('frontend/src/core/views/PanelxForm.vue')
const panelList = read('frontend/src/core/views/PanelxList.vue')
const rail = read('frontend/src/core/views/DocSelectRail.vue')
const woService = read('backend/src/main/java/com/yinjia/mes/service/WoReportService.java')
const buttonService = read('backend/src/main/java/com/yinjia/mes/service/ButtonService.java')
const controller = read('backend/src/main/java/com/yinjia/mes/controller/WorkReportController.java')
const sql = read('tools/migrate-wo-report-product-cols-20261203.sql')
const en = read('frontend/src/i18n/locales/en.js')

test('② 工序报工明细:填工单号+行号带入产品编码/名称/规格,保存时后端补镜像', () => {
  assert.match(form, /panelCode\.value === 'WO_REPORT'/, 'PanelxForm 要按 WO_REPORT 挂明细联动')
  assert.match(form, /fillWoReportProduct/, '要有带入函数')
  assert.match(form, /\/px\/workReport\/lineInfo/, '带入走工单行产品信息接口')
  assert.match(form, /row\['产品编码'\] = ''/, '换工单时先清旧产品,避免串行')
  assert.match(form, /dr\.dataType === '小数' \|\| dr\.dataType === '整数'[\s\S]{0,400}@change="onDetailChange/, '工单行号(整数)变化要触发联动')
  assert.match(controller, /@GetMapping\("\/lineInfo"\)/, '后端要有 lineInfo 接口')
  assert.match(controller, /AS 产品编码/, '接口返回产品编码')
  assert.match(woService, /public void stampProductInfo/, '保存钩子 stampProductInfo')
  assert.match(woService, /ISNULL\(s\.wzdm,N''\)=N'' THEN x\.dm/, '只补空值,不覆盖已有产品')
  assert.match(buttonService, /woReport\.stampProductInfo/, 'save 要调用 stampProductInfo')
  assert.match(sql, /panel_code = N'WO_REPORT_LIST'/, '报工记录要补产品名称列')
  assert.match(sql, /N'产品名称', 39, 160, N'query,detail'/, '产品名称列登记在报工记录')
  assert.ok(read('tools/db-migrations.txt').includes('migrate-wo-report-product-cols-20261203.sql'), '迁移必须登记进链')
})

test('③ 生产工单筛选:一个按钮内两组条件,新增排产状态', () => {
  assert.match(list, /<el-popover[\s\S]{0,600}popper-class="wol-filter-pop"/, '筛选用一个弹层按钮承载')
  assert.doesNotMatch(list, /<span class="wol-lb" style="margin-left: auto">\{\{ tt\('筛选'\) \}\}:<\/span>/, '不再平铺「筛选:」标签')
  assert.match(list, /v-model="stateFilter"/, '保留工单状态一组')
  assert.match(list, /v-model="schedFilter"/, '新增排产状态一组')
  assert.match(list, /const schedFilter = ref\(''\)/, '排产状态要有状态')
  assert.match(list, /schedFilter\.value === '未排产' && r\.生产状态 !== '未排产'/, '未排产判据 = 生产状态未排产')
  assert.match(list, /schedFilter\.value === '已排产' && r\.生产状态 === '未排产'/, '已排产判据 = 非未排产')
  assert.match(list, /function clearFilter\(\)/, '要有清空筛选')
  assert.match(list, /\{\{ tt\('排产状态'\) \}\}/, '按钮内要有排产状态标题')
  assert.ok(en.includes("'排产状态'"), 'en.js 缺译名:排产状态')
})

test('④ 工艺路线:注册左栏 + 单号/日期/状态候选键认工艺路线字段', () => {
  assert.match(panelList, /ROUTE: \['工艺路线名称'\]/, 'ROUTE 必须登记进 DOC_RAIL_PANELS')
  assert.match(panelList, /'工艺路线编码'/, '左栏单号候选键要认工艺路线编码')
  assert.match(panelList, /'生效日期'/, '左栏日期候选键要认生效日期')
  assert.match(panelList, /keys: \['单据状态', '审核状态'\]/, '左栏状态列要认审核状态')
  assert.match(panelList, /c\['工艺路线编码'\]/, '当前单号要高亮工艺路线行')
  assert.match(rail, /row\['工艺路线编码'\]/, 'DocSelectRail 取行号要认工艺路线编码')
})
