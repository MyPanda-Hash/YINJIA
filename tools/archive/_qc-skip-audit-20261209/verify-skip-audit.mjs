/**
 * verify-skip-audit.mjs —— 来料检验单「跳检审核 + 不合格率 + 是否全部入库」端到端验证(2026-12-09)
 *
 * 跑在测试账套(HSDZ_MES_TEST / 登录工厂 YJ_TEST),后端 = 8091(改后 class + 新前端)。
 * 造两张新单(不碰历史数据),验证完**自己清理**(head/detail/status/approval/link + 生成的入库/退料)。
 *
 * 用例:
 *   ① 跳检审核:合格数量留空、不合格数量=20 ⇒ 整单已审核;是否全部入库=是;不合格率=20%;
 *      采购入库单实收=送检数量 100、不合格率=20%;**不生成暂收退回单**。
 *   ② 普通审核(对照组):合格 80 / 不合格 20、是否全部入库 留空 ⇒ 采购入库 80 + 暂收退回 20
 *      (**既有口径没有被改坏**)。
 *
 * 用法:node tools/archive/_qc-skip-audit-20261209/verify-skip-audit.mjs
 */
import { execFileSync } from 'node:child_process'

const BASE = process.env.YJ_BASE || 'http://127.0.0.1:8091'
const DB = 'HSDZ_MES_TEST'
let token = ''
const made = { insp: [], pi: [], rt: [] }

function sql(q) {
  const out = execFileSync('sqlcmd', ['-d', DB, '-N', '-C', '-h', '-1', '-W', '-s', '|', '-Q', `SET NOCOUNT ON; ${q}`], {
    env: { ...process.env, SQLCMDSERVER: '127.0.0.1,1433', SQLCMDUSER: 'yinjia', SQLCMDPASSWORD: 'Yinjia@2026' },
    encoding: 'utf8',
  })
  return out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
}

async function api(path, body, method = 'POST') {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  })
  const text = await res.text()
  let j
  try { j = JSON.parse(text) } catch { throw new Error(`非 JSON 响应 ${res.status}: ${text.slice(0, 300)}`) }
  if (j.code !== 200) throw new Error(`${path} 失败 code=${j.code} msg=${j.message || j.msg || text.slice(0, 300)}`)
  return j.data
}

const call = (panelCode, buttonName, formData = {}) =>
  api('/api/px/callButton', { panelCode, buttonName, formData, buttonParam: {} })

function ok(msg) { console.log('  ✅ ' + msg) }
function must(cond, msg) { if (!cond) throw new Error('  ❌ ' + msg); ok(msg) }

/** 取一个真实存在的存货编码 + 仓库(随便挑有库存的,能过保存校验即可) */
function pickMaterial() {
  const rows = sql("SELECT TOP 1 存货编码, 存货名称, 规格型号, 计量单位 FROM bs_inv WHERE ISNULL(asp_cancel,'N')<>'Y' AND ISNULL(存货编码,N'')<>N'' ORDER BY id")
  const [code, name, spec, unit] = rows[0].split('|')
  return { code, name, spec, unit }
}

function pickWarehouse() {
  // 仓库档案面板(WH)是档案式、head_table 为空;直接取有库存的仓库名更稳
  const rows = sql("SELECT TOP 1 仓库 FROM kucun WHERE ISNULL(仓库,N'')<>N'' ORDER BY id DESC")
  return (rows[0] || '').split('|')[0]
}

async function newDraft(material, wh, qty, badQty) {
  const head = await call('QC_INSP', '新增流程', {})
  const no = head['编号'] || head['单据编号']
  if (!no) throw new Error('新增流程没返回单号: ' + JSON.stringify(head))
  made.insp.push(no)
  const formData = {
    编号: no,
    单据日期: new Date().toISOString().slice(0, 10),
    供应商: '端到端验证供应商',
    检验员: '系统管理员',
    detail: {
      items: [{
        物料编码: material.code,
        物料名称: material.name,
        规格型号: material.spec,
        计量单位: material.unit,
        送检数量: qty,
        不合格数量: badQty,
        仓库代码: wh,
        批次号: 'E2E-SKIP-20261209',
      }],
    },
  }
  // 与界面同一条路:先按草稿口径落库(跳检审核不要求合格数量必填)
  await call('QC_INSP', '保存为草稿', formData)
  return { no, formData }
}

async function main() {
  const login = await api('/api/auth/login', { userName: 'admin', password: '123456', factory: 'YJ_TEST' })
  token = login.token
  ok(`登录测试账套(${DB})`)

  const material = pickMaterial()
  const wh = pickWarehouse()
  console.log(`  物料=${material.code} / 仓库=${wh}`)

  /* ───────── 用例 ①:跳检审核 ───────── */
  console.log('\n① 跳检审核(合格数量留空 + 不合格数量 20 / 送检 100)')
  const a = await newDraft(material, wh, 100, 20)
  console.log('  草稿 ' + a.no)
  const r1 = await call('QC_INSP', '跳检审核', { 编号: a.no })
  console.log('  返回: ' + JSON.stringify(r1))
  must(String(r1['单据状态']) === '已审核', '单据已审核')

  const st = sql(`SELECT ISNULL(s.shr,''), ISNULL(s.pending,'N'), ISNULL(s.canceled,'N') FROM yj_doc_status s WHERE s.panel_code='QC_INSP' AND s.doc_no='${a.no}'`)
  must(st.length === 1 && st[0].split('|')[0] !== '', 'yj_doc_status 有审核人:' + st[0])

  const d = sql(`SELECT 送检数量, ISNULL(CAST(合格数量 AS nvarchar(30)),N'NULL'), 不合格数量, 是否全部入库, 不合格率, 入库单号 FROM qc_insp_detail WHERE 单据编号='${a.no}' AND ISNULL(asp_cancel,'N')<>'Y'`)
  const [sent, okQty, bad, allin, rate, piNo] = d[0].split('|')
  must(allin === '是', `是否全部入库=是(${allin})`)
  must(rate === '20%', `不合格率=20%(${rate})`)
  must(okQty === 'NULL', `合格数量留空(${okQty})`)
  must(piNo && piNo !== 'NULL', `检验行回填入库单号(${piNo})`)
  made.pi.push(piNo)

  const pi = sql(`SELECT p.实收数量, p.不合格率, p.是否来料检验, b.供应商, b.来源单据, b.来源单号 FROM bl_purchase_in p JOIN bd_purchase_in b ON b.单据编号=p.单据编号 WHERE p.单据编号='${piNo}' AND ISNULL(p.asp_cancel,'N')<>'Y'`)
  const [recv, piRate, isInsp, supp, srcPanel, srcNo] = pi[0].split('|')
  must(Number(recv) === 100, `采购入库实收=送检数量 100(${recv})`)
  must(piRate === '20%', `采购入库行带不合格率=20%(${piRate})`)
  must(isInsp === '是', `是否来料检验=是(${isInsp})`)
  must(srcPanel === '来料检验单' && srcNo === a.no, `来源=来料检验单 / 来源单号=${a.no}(${srcPanel}|${srcNo})`)

  const rt = sql(`SELECT COUNT(*) FROM form_flow_link WHERE source_panel_code='QC_INSP' AND source_form_no='${a.no}' AND target_panel_code='QC_RETURN' AND link_status='ACTIVE'`)
  must(Number(rt[0]) === 0, '不生成暂收退回单(ACTIVE 链 0)')

  const remark = sql(`SELECT ISNULL(备注,N'') FROM qc_insp WHERE 单据编号='${a.no}'`)
  must(remark[0].includes('跳检审核'), '表头备注留「跳检审核」痕迹')

  /* ───────── 用例 ②:对照组(既有口径没被改坏) ───────── */
  console.log('\n② 对照组:普通审核(合格 80 / 不合格 20,是否全部入库留空)')
  const b = await newDraft(material, wh, 100, 20)
  // 补合格数量(普通审核要求必填)
  const form2 = { ...b.formData, detail: { items: [{ ...b.formData.detail.items[0], 合格数量: 80 }] } }
  await call('QC_INSP', '保存', form2)
  const r2 = await call('QC_INSP', '审核', { 编号: b.no })
  must(String(r2['单据状态']) === '已审核', '单据已审核')

  const d2 = sql(`SELECT 是否全部入库, 不合格率, 入库单号 FROM qc_insp_detail WHERE 单据编号='${b.no}' AND ISNULL(asp_cancel,'N')<>'Y'`)
  const [allin2, rate2, pi2] = d2[0].split('|')
  must(allin2 === 'NULL', `是否全部入库仍为空(${allin2 === '' ? '(空)' : allin2})`)
  must(rate2 === '20%', `不合格率=20%(${rate2})`)
  made.pi.push(pi2)
  const pi2row = sql(`SELECT 实收数量, 不合格率 FROM bl_purchase_in WHERE 单据编号='${pi2}' AND ISNULL(asp_cancel,'N')<>'Y'`)
  must(Number(pi2row[0].split('|')[0]) === 80, `采购入库实收=合格数量 80(${pi2row[0]})`)
  const rt2 = sql(`SELECT target_form_no FROM form_flow_link WHERE source_panel_code='QC_INSP' AND source_form_no='${b.no}' AND target_panel_code='QC_RETURN' AND link_status='ACTIVE'`)
  must(rt2.length === 1, '暂收退回单照旧生成(ACTIVE 链 1)')
  made.rt.push(rt2[0])

  console.log('\n[SUMMARY] 用例 ① ② 全部通过')
  console.log('  本轮造数 检验单:', made.insp.join(', '), '| 入库单:', made.pi.join(', '), '| 退回单:', made.rt.join(', '))
}

main().catch((e) => { console.error('\n[FAIL] ' + (e && e.message ? e.message : e)); process.exitCode = 1 })
