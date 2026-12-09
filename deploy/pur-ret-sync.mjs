// 金蝶「采购退货单」同步 → erp_pur_ret_line(退货回冲数据源)
//
// 【为什么必须有这一步(2026-12-08,取证 tools/archive/_pi-2026120006-erp-check-20261208/)】
//   现场报障「采购入库单已转ERP,但生单一直占位,重新送货后又不能生单」。追查结论:
//     · MES 的 PI-2026-12-0006 转ERP 建出金蝶 CGRK-20261201-03915 并已审核;
//     · 12-03 有人在**金蝶里直接**做了整张采购退货 CGTH-20261203-00129(12-04 审核)
//       ⇒ 金蝶侧库存净额 0、订单行 in_qty 回 0、un_out_qty 回到 1050(额度已退回订单);
//     · 但 MES 的 form_flow_link 占用还停在 1064 ⇒ 剩余 = 1050 − 1064 + 0 = −14 截成 0,
//       界面「已生单 1064 / 剩余 0 / 可送上限 511 / 可加入」自相矛盾,重送后生不了单。
//   根因:BatchService.returnedByOrderLine 的「已退回」只查 MES 暂收退回单 QC_RETURN,
//   金蝶里做的采购退货单 MES 从来不拉 ⇒ 退货回冲这条链是断的。本模块就是补这一环。
//
// 【金蝶退货行的致命特点:它不带采购订单号】
//   金蝶 pur_ret 明细只有 src_bill_no(被退的**采购入库单**)+ src_seq,实测 5 张样本 0 张带订单号。
//   所以必须中转:退货行 → 源入库单 → 该入库行的 src_bill_no/src_seq(= 采购订单号 + 订单行号)。
//   实测可解率:有源单的行 93.2%(41/44);其余是**金蝶里手工开的退货单**(没有源单,挂不上订单)。
//
// 【为什么按「全量列表」重建,而不是增量 by modify_time】
//   实测 pur_ret 传 modify_start_time/modify_end_time 直接 HTTP 500(端点不支持)⇒ 无法增量。
//   退货单总量很小(2026-12-09 实测 已审核 119 张 + 未审核 2 张),全量重扫 + 整表重建是简单且正确的做法:
//   作废/删除的退货单会从列表消失 ⇒ 重建后该行自动消失 ⇒ 回冲自动撤销(不需要单独的"撤销"逻辑)。
//   ⚠ 2026-12-09 起未审核(Z)也拉(用户口径见 pullReturns 注释);因为金蝶「保存即回冲订单执行量」,
//   只拉 C 会让 MES 看不到已经生效的那笔回冲,界面自相矛盾。
//
// 【不写 MES 业务单据,只写镜像表】
//   不往 qc_return 里塞行 —— 那是 MES 自己的审批流单据,塞进去会让现场看到"我没开过的退回单",
//   且要伪造 yj_doc_status 审核痕迹。镜像表是 ERP 事实的只读副本,只服务「已退回」这一个口径。
//
// 用法:
//   node pur-ret-sync.mjs               正式同步(整表重建)
//   node pur-ret-sync.mjs --dry-run     只拉取/解析/对比,不写库
//   node pur-ret-sync.mjs --probe       只验证凭证与接口连通(不连数据库)
//   node pur-ret-sync.mjs --window-days=0   不限日期(默认 0 = 全部已审核退货单)
import { readFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAppToken, kingdeeGet } from './kingdee-client.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const argOf = (n) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.split('=').slice(1).join('=') : undefined; };
const has = (n) => args.includes(`--${n}`);
const DRY = has('dry-run');
const PROBE = has('probe');

const stamp = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const log = (m) => {
  const line = `[${stamp()}] [退货同步] ${m}`;
  console.log(line);
  try { appendFileSync(join(HERE, 'logs', `sync-${new Date().toISOString().slice(0, 10)}.log`), line + '\n', 'utf8'); } catch { /* 忽略 */ }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const n = (v) => (v === undefined || v === null ? '' : String(v).trim());
const num = (v) => { const x = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(x) ? x : 0; };

/** 载入配置(与 sync-core 同口径:deploy/config.json,支持 --config=) */
function loadConfig() {
  const p = argOf('config') || join(HERE, 'config.json');
  return JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
}

/**
 * 拉采购退货单(分页)。
 *
 * 【2026-12-09 口径变更:未审核(Z)也要拉】
 *   用户口径:「我们这边也一样,只要金蝶那边有退货单就返回已退回,不管审核没有,不要影响生单」。
 *   实测依据(同单三行对照 CGRK-20261206-03980,取证 tools/archive/_po-send-close-20261209/):
 *   金蝶对采购退货单是**保存即回冲订单执行量**(订单行 in_qty 归 0、un_out_qty 回原数量),
 *   **审核才动库存**(该物料现存量仍是 1204)。⇒ 只拉 C 的话,MES 会看不到金蝶已经生效的那笔回冲,
 *   出现「金蝶未入库 1000 / MES 已退回 0 / 剩余 0 / 可送上限只剩超送额度」的自相矛盾。
 *   故改为按状态逐个拉(默认 C + Z),金蝶单据状态原样落库,由 BatchService 决定要不要算。
 */
async function pullReturns(cfg, token, pageSize = 100, maxPages = 40, statuses = ['C', 'Z']) {
  const out = [];
  for (const st of statuses) {
    for (let page = 1; page <= maxPages; page++) {
      const r = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret',
        { bill_status: st, page: String(page), page_size: String(pageSize) });
      const rows = r.rows || [];
      out.push(...rows.map((x) => ({ ...x, __status: st })));
      if (rows.length < pageSize || page >= Number(r.total_page || 1)) break;
      await sleep(120);
    }
  }
  return out;
}

/**
 * 源入库单 → Map(入库行号 → { poNo, poSeq })
 * 缓存按入库单号,一轮内只查一次(实测 376 行退货只涉及 ~100 张入库单)。
 */
function makeInboundResolver(cfg, token) {
  const cache = new Map();
  return async function linesOf(inboundNo) {
    if (!inboundNo) return new Map();
    if (cache.has(inboundNo)) return cache.get(inboundNo);
    const m = new Map();
    try {
      const rows = (await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound',
        { bill_no: inboundNo, page: '1', page_size: '5' })).rows || [];
      if (!rows[0]) { cache.set(inboundNo, m); return m; }
      const d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_inbound_detail', { id: String(rows[0].id) });
      for (const e of d.material_entity || []) {
        m.set(Number(e.seq), { poNo: n(e.src_bill_no), poSeq: n(e.src_seq), mat: n(e.material_number) });
      }
    } catch (e) {
      log(`源入库单 ${inboundNo} 取详情失败(按"源单不存在"处理): ${e.message}`);
      m.set(-1, { error: e.message });
    }
    cache.set(inboundNo, m);
    await sleep(120);
    return m;
  };
}

/** 主流程:拉取 → 解析 → 落库 */
export async function runPurRetSync(opt = {}) {
  const cfgFile = opt.configPath ? loadConfig(opt.configPath) : loadConfig();
  const cfg = { ...cfgFile.kingdee };
  const tk = await fetchAppToken(cfg);
  cfg.domain = tk.domain || cfg.domain;
  const token = tk.token;

  if (PROBE || opt.probe) {
    const r = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret', { bill_status: 'C', page: '1', page_size: '1' });
    log(`probe OK:已审核采购退货单 count=${n(r.count)}`);
    return { ok: true, probe: true };
  }

  const t0 = Date.now();
  const heads = await pullReturns(cfg, token);
  const stC = heads.filter((h) => h.__status === 'C').length;
  log(`拉取采购退货单 ${heads.length} 张(已审核 ${stC} / 未审核 ${heads.length - stC})`);

  const resolveInbound = makeInboundResolver(cfg, token);
  const rows = [];
  const st = { 已解析: 0, 无源单: 0, 解不出: 0, 源单不存在: 0 };
  for (const h of heads) {
    let d;
    try {
      d = await kingdeeGet(cfg, token, '/jdy/v2/scm/pur_ret_detail', { id: String(h.id) });
    } catch (e) {
      log(`${n(h.bill_no)} 取详情失败,跳过: ${e.message}`);
      continue;
    }
    const auditAt = n(d.audit_time) || null;
    for (const e of d.material_entity || []) {
      const srcBill = n(e.src_bill_no);
      const srcSeq = Number(e.src_seq) || 0;
      let poNo = null, poSeq = null, state;
      if (!srcBill) {
        state = '无源单';
      } else {
        const m = await resolveInbound(srcBill);
        if (m.has(-1)) state = '源单不存在';
        else {
          const hit = m.get(srcSeq);
          if (hit && hit.poNo) { poNo = hit.poNo; poSeq = hit.poSeq || null; state = '已解析'; }
          else state = '解不出';
        }
      }
      st[state] = (st[state] || 0) + 1;
      rows.push({
        退货单号: n(h.bill_no),
        行号: Number(e.seq) || 0,
        退货日期: n(h.bill_date) || null,
        供应商编码: n(h.supplier_number) || null,
        供应商: n(h.supplier_name) || null,
        物料编码: n(e.material_number),
        物料名称: n(e.material_name) || null,
        退货数量: num(e.qty),
        仓库编码: n(e.stock_number) || null,
        仓库名称: n(e.stock_name) || null,
        源入库单号: srcBill || null,
        源入库行号: srcSeq || null,
        采购订单号: poNo,
        采购订单行号: poSeq,
        解析状态: state,
        金蝶单据状态: n(h.__status) || 'C',
        审核时间: auditAt,
        备注: n(h.remark).slice(0, 500) || null,
      });
    }
    await sleep(120);
  }

  log(`解析完成 ${rows.length} 行: ${Object.entries(st).map(([k, v]) => `${k} ${v}`).join(' / ')}`);
  log(`可回冲(已解析)${st.已解析} 行;挂不上订单的 ${rows.length - st.已解析} 行不参与回冲`);

  if (DRY || opt.dryRun) {
    log(`[dry-run] 不写库;将重建 erp_pur_ret_line 为 ${rows.length} 行`);
    return { ok: true, dryRun: true, rows: rows.length, stats: st };
  }

  // 落库(整表重建:弃审/作废的退货单会从 C 列表消失 ⇒ 重建后自动撤销回冲)
  const sqlMod = await import('file://' + join(HERE, 'node_modules', 'mssql', 'index.js').replace(/\\/g, '/'));
  const sql = sqlMod.default;
  const db = cfgFile.database;
  const pool = await new sql.ConnectionPool({
    server: db.server, port: db.port, database: db.database,
    user: db.user, password: db.password,
    options: { encrypt: false, trustServerCertificate: true },
  }).connect();
  try {
    const now = new Date();
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      await new sql.Request(tx).query('DELETE FROM dbo.erp_pur_ret_line');
      for (const r of rows) {
        await new sql.Request(tx)
          .input('no', sql.NVarChar(50), r.退货单号)
          .input('seq', sql.Int, r.行号)
          .input('d', sql.Date, r.退货日期)
          .input('supNo', sql.NVarChar(60), r.供应商编码)
          .input('sup', sql.NVarChar(200), r.供应商)
          .input('mat', sql.NVarChar(60), r.物料编码)
          .input('matName', sql.NVarChar(200), r.物料名称)
          .input('qty', sql.Decimal(18, 4), r.退货数量)
          .input('whNo', sql.NVarChar(100), r.仓库编码)
          .input('wh', sql.NVarChar(200), r.仓库名称)
          .input('srcNo', sql.NVarChar(50), r.源入库单号)
          .input('srcSeq', sql.Int, r.源入库行号)
          .input('poNo', sql.NVarChar(50), r.采购订单号)
          .input('poSeq', sql.NVarChar(50), r.采购订单行号)
          .input('state', sql.NVarChar(20), r.解析状态)
          .input('billSt', sql.NVarChar(4), r.金蝶单据状态)
          .input('auditAt', sql.DateTime2, r.审核时间 ? new Date(r.审核时间.replace(' ', 'T')) : null)
          .input('remark', sql.NVarChar(500), r.备注)
          .input('now', sql.DateTime2, now)
          .query(`INSERT INTO dbo.erp_pur_ret_line
                    ([退货单号],[行号],[退货日期],[供应商编码],[供应商],[物料编码],[物料名称],[退货数量],
                     [仓库编码],[仓库名称],[源入库单号],[源入库行号],[采购订单号],[采购订单行号],[解析状态],
                     [金蝶单据状态],[审核时间],[备注],[同步时间],asp_user1,asp_time1)
                  VALUES (@no,@seq,@d,@supNo,@sup,@mat,@matName,@qty,@whNo,@wh,@srcNo,@srcSeq,@poNo,@poSeq,
                          @state,@billSt,@auditAt,@remark,@now,N'jdy-sync',@now)`);
      }
      await tx.commit();
    } catch (e) {
      try { await tx.rollback(); } catch { /* 忽略 */ }
      throw e;
    }
  } finally {
    await pool.close();
  }

  log(`落库完成 ${rows.length} 行,耗时 ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return { ok: true, rows: rows.length, stats: st };
}

// 直接运行才执行(被 sync.mjs import 时不自跑)
const invokedDirectly = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/pur-ret-sync.mjs');
if (invokedDirectly) {
  try {
    await runPurRetSync({});
  } catch (e) {
    log(`✗ 失败: ${e.message}`);
    process.exit(1);
  }
}
