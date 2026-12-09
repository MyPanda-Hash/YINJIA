package com.yinjia.mes.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 工艺清单归档 → 基础数据清单的同步(2026-11-18)。
 *
 * <h3>用户口径(原话)</h3>
 * <ul>
 *   <li>「帮我将这个组装物料清单的基础数据表能被组装工艺清单中的bom表填入进去。只要已归档状态的
 *       内容即可。参照产品信息表和物料清单的实现模式。」</li>
 *   <li>「烧结工艺也要实现一个混料物料清单能被这里两种烧结工艺清单中的bom表填入进去。」
 *       「就按照当前烧结工艺清单中bom的字段获取就行,然后需要增加一个字段来区分两种烧结,
 *        从那个烧结单中获取就是那个烧结的产品」</li>
 *   <li>追问澄清(2026-11-18):方向是**工艺清单 → 基础数据**,「我填写组装工艺清单的bom表
 *       就能在当前的组装物料清单中看到」;同一产品按**产品编号**定位,重复归档覆盖同一张。</li>
 * </ul>
 *
 * <h3>实现模式(照抄「产品信息表 → 物料清单」)</h3>
 * 产品信息表(RD_PROD_INFO)归档时由 {@code ButtonService.markArchived} →
 * {@code syncProdBomToMaterialList} 把 BOM 明细灌进物料清单(WLBOM/mate)。本服务是同一件事的
 * 两个新链路,挂的也是**同一个归档入口**({@code markArchived},保存即归档/审批通过/再归档
 * 四条路都汇到它),因此天然满足「只要已归档状态的内容」——保存中/审批中的单据不写:
 * <pre>
 *   RD_ASM_PROC     归档  →  bs_asm_bom(组装物料清单 ASM_BOM)        按 产品编号+工序 定位(一个产品只有一张)
 *   RD_MOLD_PROC    归档  →  bs_mix_bom(混料物料清单 MIX_BOM)        按 产品编号 定位(一个产品只有一张)
 *   RD_X_SINTER     归档  →  bs_mix_bom                              (烧结类型 = X烧结工艺清单,只作来源标记)
 * </pre>
 *
 * <h3>覆盖语义(用户拍板)</h3>
 * 「产品编号应该是唯一的,按照产品编号填入就行」⇒ 同一产品重复归档**覆盖上一次那一张**,
 * 不再增生单据:
 * <ul>
 *   <li>组装:**一个产品(同工序)只有一张清单**(2026-12-08 用户口径:「混料和组装要同步,保证扫码
 *       领料的时候,生成的领料单根据的bom是最新的bom。多个bom不能取旧版」—— 与混料同口径)。
 *       定位键 = 产品编码。优先找「来源 = 组装工艺清单 …」(本服务上一次写的)那张;
 *       没有才退回该产品当前会被取料端选中的那张(默认BOM=是 → 版本号倒序 → 单据编号倒序);
 *       一张都没有才新建(号池前缀 BOM),且**该产品原本没有任何 BOM 时**才把新单置
 *       「默认BOM=是」(用户口径:不改变现有领料/报工取数口径);
 *       写完把同产品**同工序**还活着的其它清单**作废**(见 {@link #cancelOtherAsmDocs})。</li>
 *   <li>混料:**一个产品只有一张清单**(定位键 = 产品编号,号池前缀 MIX)。
 *       2026-12-04 用户口径:「现在要是一个物料有多个配方,按最新的配方来覆盖。混料物料清单
 *       只保留一个bom。烧结工艺清单保持现在不变。」⇒
 *       ① 烧结工艺清单 / X烧结工艺清单 两张源单**不再各占一张**(旧口径按 产品编号+烧结类型
 *          各建一张,已于 {@code migrate-mix-bom-single-per-product-20261207.sql} 合并);
 *       ② 「最新」= **最近归档**那张配方(归档那一刻写的就是它;存量回填按
 *          {@code yj_doc_status.update_at} 倒序取每产品唯一一张,见 {@link #backfillArchived});
 *       ③ 覆盖时把 烧结类型 / 来源单号 / 版本号 一并改成这张源单的值(它们只记「这张清单
 *          是从哪来的」,**不是**定位键),并把该产品还留着的旧清单**作废**(行数据留档);
 *       ④ 烧结工艺清单本身(多版本多单据、审批流)不受影响。</li>
 * </ul>
 * ⚠ 不**物理删除**别的来源(金蝶导入)的 BOM 行:那 3640 行是生产领料/报工在用的标准 BOM,
 * 删掉等于换料。2026-12-08 起改成与混料一致的做法 —— **作废(软删)同产品多余的清单**,行数据留档,
 * 且只保留「会被取料端选中的那一张」,所以领料取数结果不变(以前取哪张,现在还是那张),
 * 只是列表里不再并列显示旧版本。要「完全以工艺清单为准」是另一件事,需用户另行拍板。
 *
 * <h3>失败策略</h3>
 * 归档是业务主流程,同步失败**只记 warning 不抛**(与 {@code syncProdBomToMaterialList} 同口径):
 * 单据卡在未归档比"基础数据没同步"更糟;而同步可随时靠重新归档重算 —— 幂等。
 */
@Service
public class ProcBomArchiveSyncService {

    private static final Logger log = LoggerFactory.getLogger(ProcBomArchiveSyncService.class);

    /** 组装工艺清单(单) */
    public static final String PANEL_ASM_PROC = "RD_ASM_PROC";
    /** 组装物料清单(基础数据,表 bs_asm_bom) */
    public static final String PANEL_ASM_BOM = "ASM_BOM";
    /** 烧结工艺清单(单) */
    public static final String PANEL_MOLD_PROC = "RD_MOLD_PROC";
    /** X烧结工艺清单(单) */
    public static final String PANEL_X_SINTER = "RD_X_SINTER";
    /** 混料物料清单(基础数据,表 bs_mix_bom) */
    public static final String PANEL_MIX_BOM = "MIX_BOM";

    /** 组装工艺清单里 BOM 表的「表区」值(见 recordSheetConfigs.RD_ASM_PROC_DT_BOM.filterVal) */
    private static final String ASM_BOM_AREA = "物料清单";
    /** 两张烧结工艺清单里配方表的「表区」值 */
    private static final String SINTER_RECIPE_AREA = "配方表";

    private final JdbcTemplate jdbc;
    private final PanelRegistry registry;
    private final FormNoService formNoService;

    public ProcBomArchiveSyncService(JdbcTemplate jdbc, PanelRegistry registry, FormNoService formNoService) {
        this.jdbc = jdbc;
        this.registry = registry;
        this.formNoService = formNoService;
    }

    // ================================================================ 组装侧

    /**
     * 组装工艺清单归档 → 组装物料清单(ASM_BOM / bs_asm_bom)。
     *
     * <p>字段映射(工艺清单 BOM 表 → 组装物料清单子件行):
     * <pre>
     *   物料编号 → 子件编码      物料名 → 子件名称      物料规格 → 子件规格
     *   用量     → 标准用量(文本解析成小数;写不出数值的按 0,文本仍留在工艺清单里)
     *   计量单位/子件名称/子件规格 为空时回落商品档案(bs_inv),与 WorkOrderBomService 同口径
     * </pre>
     *
     * @param docNo 组装工艺清单单据编号(必须是已归档的那张)
     * @param user  操作人(写 asp_user1)
     * @return 结果摘要(面板/单据编号/写入行数/目标清单号/结果),失败时「结果」= 失败 + 原因
     */
    public Map<String, Object> syncAsmProc(String docNo, String user) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("面板", PANEL_ASM_PROC);
        out.put("单据编号", docNo == null ? "" : docNo);
        try {
            PanelRegistry.PanelDef proc = registry.panel(PANEL_ASM_PROC);
            if (docNo == null || docNo.isBlank()) throw new IllegalArgumentException("缺少单据编号");

            String headTbl = proc.headTable();
            String lineTbl = proc.lineTable();
            if (headTbl == null || headTbl.isBlank() || lineTbl == null || lineTbl.isBlank()) {
                throw new IllegalStateException("组装工艺清单未登记头/行表");
            }
            String groupCol = proc.groupCol();
            String prodLabel = "产品编号";

            List<Map<String, Object>> heads = jdbc.queryForList(
                    "SELECT TOP 1 [" + col(proc, prodLabel) + "] AS prod, [" + col(proc, "产品名称") + "] AS pname,"
                            + " ISNULL([" + col(proc, "版本号") + "], N'') AS ver"
                            + " FROM [" + headTbl + "] WHERE [" + groupCol + "] = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", docNo);
            if (heads.isEmpty()) throw new IllegalStateException("单据不存在:" + docNo);
            String prod = str(heads.get(0).get("prod"));
            String pname = str(heads.get(0).get("pname"));
            String ver = str(heads.get(0).get("ver"));
            if (prod.isEmpty()) throw new IllegalStateException("表头「产品编号」为空,无法定位组装物料清单");

            List<Map<String, Object>> lines = jdbc.queryForList(
                    "SELECT [" + col(proc, "序号") + "] AS seq, [" + col(proc, "物料编号") + "] AS code,"
                            + " [" + col(proc, "物料名") + "] AS name, [" + col(proc, "物料规格") + "] AS spec,"
                            + " [" + col(proc, "用量") + "] AS qty"
                            + " FROM [" + lineTbl + "]"
                            + " WHERE [" + groupCol + "] = ? AND [" + col(proc, "表区") + "] = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " ORDER BY TRY_CAST([" + col(proc, "序号") + "] AS int), id",
                    docNo, ASM_BOM_AREA);
            List<Map<String, Object>> rows = new ArrayList<>();
            for (Map<String, Object> r : lines) {
                String code = str(r.get("code"));
                if (code.isEmpty()) continue;      // 没有物料编号的行不进 BOM(与领料同口径)
                rows.add(r);
            }
            if (rows.isEmpty()) {
                out.put("结果", "跳过");
                out.put("原因", "该单 BOM 表没有有效明细行");
                log.info("[工艺清单→组装物料清单] {} (产品 {}) 无 BOM 行,跳过", docNo, prod);
                return out;
            }

            // 🔴 2026-12-08:把「子件编码 = 产品编码」的半成品行归一成 {@code 产品编码**TB}。
            //
            // 现场实例:组装工艺清单 AP-2026-11-0011 的物料清单第 1 行写的是 `B-34-04 / 烧结炭棒`
            // (成品编码),而存货档案里半成品是 `B-34-04**TB`(单位「支(成型前)」)——
            // 金蝶引出的 BOM(A-48-41_V0001 / C-23-11_V0001)写的是 `**TB`,同一批工艺清单里
            // AP-2026-10-0016 / AP-2026-10-0006 也漏写了。归档时原样落库的后果:
            //   ① 组装物料清单里**没有 `**TB` 行** ⇒ 「生成工单领料」找不到半成品,
            //      「混料领料」直接报错「组装清单里没有半成品(**TB)」(GD-2026-12-0001 实测);
            //   ② 组装领料还会把**成品**当子件真领料(半成品「只显示不领料」的规则失效)。
            // ⇒ 只在**存货档案里确实存在 `产品编码**TB`**时才归一(不编造编码),并留 warn 便于追溯。
            int semiFixed = normalizeSelfSemiRows(rows, prod);
            if (semiFixed > 0) {
                out.put("半成品编码归一", semiFixed);
                log.warn("[工艺清单→组装物料清单] {} (产品 {}):{} 行把半成品写成了成品编码,已按存货档案归一为 {}**TB"
                        + "(建议把工艺清单里这行也改过来)", docNo, prod, semiFixed, prod);
            }

            Map<String, String[]> inv = loadInv(rows.stream().map(r -> str(r.get("code"))).toList());

            // 目标单:优先上一次同步写的那张(来源=组装工艺清单…),否则退回取料端会选中的那张
            // ⚠ 2026-11-18:已用「删除单据」作废的清单(yj_doc_status.canceled='Y')**不参与定位** ——
            //   作废只写状态不删行,若把它当目标会"往废单里写",界面永远看不到;正确做法是另建一张新号单。
            List<Map<String, Object>> targets = jdbc.queryForList(
                    "SELECT TOP 1 b.[单据编号] AS no, MAX(ISNULL(b.[默认BOM], N'')) AS dft,"
                            + " MAX(ISNULL(b.[版本号], N'')) AS ver"
                            + " FROM [bs_asm_bom] b WHERE b.[产品编码] = ? AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                            + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'ASM_BOM'"
                            + "     AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')"
                            + " GROUP BY b.[单据编号]"
                            + " ORDER BY MAX(CASE WHEN b.[来源] LIKE N'组装工艺清单%' THEN 1 ELSE 0 END) DESC,"
                            + " CASE WHEN MAX(b.[默认BOM]) = N'是' THEN 0 ELSE 1 END,"
                            + " MAX(b.[版本号]) DESC, b.[单据编号] DESC",
                    prod);
            String bomNo;
            String defaultBom;
            if (!targets.isEmpty()) {
                bomNo = str(targets.get(0).get("no"));
                defaultBom = str(targets.get(0).get("dft"));
                String tver = str(targets.get(0).get("ver"));
                if (ver.isEmpty()) ver = tver;
                int del = jdbc.update("DELETE FROM [bs_asm_bom] WHERE [单据编号] = ?", bomNo);
                log.info("[工艺清单→组装物料清单] {} → 覆盖 {}:删旧行 {} 行", docNo, bomNo, del);
            } else {
                bomNo = formNoService.next("BOM", user);
                defaultBom = hasAnyBom(prod) ? "否" : "是";
                log.info("[工艺清单→组装物料清单] {} (产品 {}) → 新建 {} (默认BOM={})", docNo, prod, bomNo, defaultBom);
            }
            if (defaultBom.isEmpty()) defaultBom = "否";

            // 规格型号:该产品在商品档案里的规格(取不到留空,不编造)
            String[] prodInv = inv.get(prod);
            String prodSpec = prodInv != null && prodInv.length > 1 ? str(prodInv[1]) : "";

            int i = 0;
            for (Map<String, Object> r : rows) {
                i++;
                String code = str(r.get("code"));
                String[] ii = inv.get(code);
                // 目标列长度比来源短(工艺清单「物料规格」nvarchar(500) → 组装物料清单「子件规格」nvarchar(200)),
                // 不截断会 8152 截断报错,而这时旧行已经删了。统一按目标列宽截断(宁短勿炸)。
                String name = cut(firstNonBlank(str(r.get("name")), ii != null ? str(ii[0]) : ""), 200);
                String spec = cut(firstNonBlank(str(r.get("spec")), ii != null ? str(ii[1]) : ""), 200);
                String unit = cut(ii != null ? str(ii[2]) : "", 20);
                BigDecimal qty = parseNum(r.get("qty"));
                jdbc.update("INSERT INTO [bs_asm_bom] ([单据编号],[产品编码],[产品名称],[规格型号],[工序],[版本号],"
                                + "[默认BOM],[来源],[状态],[行序],[子件编码],[子件名称],[子件规格],[计量单位],"
                                + "[标准用量],[用量分子],[用量分母],[损耗量],[行备注],[asp_user1],[asp_time1],[asp_cancel])"
                                + " VALUES (?,?,?,?,N'组装',?,?,?,N'启用',?,?,?,?,?,?,?,1,0,N'',?,GETDATE(),'N')",
                        bomNo, cut(prod, 100), cut(pname, 200), cut(prodSpec, 200), cut(ver, 20), defaultBom,
                        "组装工艺清单 " + docNo,
                        i, cut(code, 100), name, spec, unit, qty, qty, user);
            }
            // 收尾:同产品(同工序)若还留着别的清单(金蝶导入的其它版本、手工新建的草稿),
            // 一律作废,兑现「一个产品只有一张」—— 与混料侧 cancelOtherMixDocs 完全同口径
            // (2026-12-08 用户口径:「混料和组装要同步…多个bom不能取旧版」)。
            int dup = cancelOtherAsmDocs(prod, bomNo, user);
            if (dup > 0) {
                out.put("作废多余清单", dup);
                log.info("[工艺清单→组装物料清单] 产品 {} 另有 {} 张旧清单已作废(只保留 {})", prod, dup, bomNo);
            }
            out.put("结果", "成功");
            out.put("目标清单号", bomNo);
            out.put("写入行数", i);
            out.put("产品编号", prod);
            log.info("[工艺清单→组装物料清单] {} 完成:{} 行 → {}", docNo, i, bomNo);
        } catch (Exception e) {
            out.put("结果", "失败");
            out.put("原因", e.getMessage());
            log.warn("[工艺清单→组装物料清单] {} 同步失败(归档照常完成):{}", docNo, e.toString());
        }
        return out;
    }

    // ================================================================ 烧结侧

    /**
     * 烧结工艺清单 / X烧结工艺清单归档 → 混料物料清单(MIX_BOM / bs_mix_bom)。
     *
     * <p>字段映射(两张烧结单「配方表」→ 混料物料清单):
     * <pre>
     *   RD_MOLD_PROC: 实际添加比例 → 添加比例   单支物料含量 → **不回抄,按表头重算**   设计添加量 → 设计添加量
     *   RD_X_SINTER : 添加比例     → 添加比例   单支含量g    → 单支含量g(无理论最高灌料重量可算)  设计添加量 → 设计添加量
     *   两张单的 物料种类/物料编号/物料名称 同名直取; 表头 产品编号/产品名称/版本号 一起带过来
     * </pre>
     *
     * <p><b>2026-12-08 单支含量g 口径</b>(用户口径:「按照当前的理论最高灌料重量*各个物料的比例
     * 得出的最终的单只比例重量,然后再乘订单数」):烧结工艺清单有「理论最高灌料重量g」,
     * 清单里的 **单支含量g = 理论最高灌料重量g × 添加比例**(例:B-34-04 的 160.3 × 39.00% = 62.52),
     * 不再照抄源单配方表的「单支物料含量」(那个是配方引擎的干重合计 149.4,差水分口径)。
     * 源单没有「理论最高灌料重量g」/比例解析不出时,退回照抄源单值(不写 0 把料算没)。
     * 表头的「超额数量%」(默认 3,可现场调整)也一并回填,领料/扫码时按
     * {@code 单支含量g × (1 + 超额数量%/100) × 订单数量} 出应投量 —— 见 {@link MixBomService}。
     * X烧结工艺清单没有「理论最高灌料重量g」列 ⇒ 其清单只补超额数量,单支含量g 照旧。</p>
     *
     * 定位键 = **产品编号**(一个产品只留一张清单;2026-12-04 口径,见类注释)。
     * 同一产品的烧结工艺清单 / X烧结工艺清单 / 多个版本号,谁最新归档就覆盖这一张,
     * 烧结类型 / 来源单号 / 版本号 只是「这张清单从哪来」的标记。
     *
     * @param panelCode 只能传 RD_MOLD_PROC / RD_X_SINTER(其它值直接跳过,防误接线)
     * @param docNo     单据编号(必须是已归档的那张)
     * @param user      操作人(写 asp_user1)
     * @return 结果摘要
     */
    public Map<String, Object> syncSinterProc(String panelCode, String docNo, String user) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("面板", panelCode);
        out.put("单据编号", docNo == null ? "" : docNo);
        if (!PANEL_MOLD_PROC.equals(panelCode) && !PANEL_X_SINTER.equals(panelCode)) {
            out.put("结果", "跳过");
            out.put("原因", "不是烧结工艺清单面板");
            return out;
        }
        boolean xsinter = PANEL_X_SINTER.equals(panelCode);
        String sinterType = xsinter ? "X烧结工艺清单" : "烧结工艺清单";
        try {
            PanelRegistry.PanelDef proc = registry.panel(panelCode);
            String headTbl = proc.headTable();
            String lineTbl = proc.lineTable();
            if (headTbl == null || headTbl.isBlank() || lineTbl == null || lineTbl.isBlank()) {
                throw new IllegalStateException(panelCode + " 未登记头/行表");
            }
            String groupCol = proc.groupCol();

            // 2026-12-08:单支含量g 改为「理论最高灌料重量g × 添加比例」。
            // 只有烧结工艺清单(RD_MOLD_PROC)表头有这一列;X烧结工艺清单没有 ⇒ 保留源单值。
            PanelRegistry.FieldDef pourDef = xsinter ? null : proc.byLabel("理论最高灌料重量g");
            String pourSelect = pourDef == null ? "" : ", ISNULL([" + pourDef.col() + "], N'') AS pour";

            List<Map<String, Object>> heads = jdbc.queryForList(
                    "SELECT TOP 1 [" + col(proc, "产品编号") + "] AS prod, [" + col(proc, "产品名称") + "] AS pname,"
                            + " ISNULL([" + col(proc, "版本号") + "], N'') AS ver" + pourSelect
                            + " FROM [" + headTbl + "] WHERE [" + groupCol + "] = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", docNo);
            if (heads.isEmpty()) throw new IllegalStateException("单据不存在:" + docNo);
            String prodRaw = str(heads.get(0).get("prod"));
            String pname = str(heads.get(0).get("pname"));
            String ver = str(heads.get(0).get("ver"));
            String pour = pourDef == null ? "" : str(heads.get(0).get("pour"));
            if (prodRaw.isEmpty()) throw new IllegalStateException("表头「产品编号」为空,无法定位混料物料清单");
            // 2026-11-18 用户口径:「混料产品编码需要把末尾的 -tb 过滤了」——
            // 烧结工艺清单/ X烧结工艺清单的「产品编号」按前端口径带 -tb 后缀(见 core/panel/productCodeSuffix.js),
            // 那是**单据上的产品键写法**;混料物料清单是基础数据,产品编号必须是原始产品编码(不带 -tb),
            // 否则跟产品信息表/组装物料清单对不上。
            // 复用 DevTaskService.baseProductCode 的同一套规则(仅剥结尾那一层、大小写不敏感、去空格),
            // 不另写一份正则 —— 前后端对"什么算 -tb"必须一致。
            String prod = DevTaskService.baseProductCode(prodRaw);
            if (prod.isEmpty()) throw new IllegalStateException("表头「产品编号」去掉 -tb 后为空,无法定位混料物料清单");
            if (!prod.equals(prodRaw)) log.info("[混料物料清单] 产品编号去掉 -tb 后缀:{} → {}", prodRaw, prod);

            String ratioLabel = xsinter ? "添加比例" : "实际添加比例";
            String contentLabel = xsinter ? "单支含量g" : "单支物料含量";
            List<Map<String, Object>> lines = jdbc.queryForList(
                    "SELECT [" + col(proc, "序号") + "] AS seq, [" + col(proc, "物料种类") + "] AS kind,"
                            + " [" + col(proc, "物料编号") + "] AS code, [" + col(proc, "物料名称") + "] AS name,"
                            + " [" + col(proc, ratioLabel) + "] AS ratio,"
                            + " [" + col(proc, contentLabel) + "] AS content,"
                            + " [" + col(proc, "设计添加量") + "] AS design"
                            + " FROM [" + lineTbl + "]"
                            + " WHERE [" + groupCol + "] = ? AND [" + col(proc, "表区") + "] = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'"
                            + " ORDER BY TRY_CAST([" + col(proc, "序号") + "] AS int), id",
                    docNo, SINTER_RECIPE_AREA);
            List<Map<String, Object>> rows = new ArrayList<>();
            for (Map<String, Object> r : lines) {
                // 整行空(编号/名称都空)的占位行不进基础数据;只有名称没编号的仍保留(现场有手填名称的情形)
                if (str(r.get("code")).isEmpty() && str(r.get("name")).isEmpty()) continue;
                rows.add(r);
            }
            if (rows.isEmpty()) {
                out.put("结果", "跳过");
                out.put("原因", "该单配方表没有有效明细行");
                log.info("[烧结工艺清单→混料物料清单] {}/{} 无配方行,跳过", sinterType, docNo);
                return out;
            }

            // 目标单:混料物料清单**一个产品只有一张**(2026-12-04 用户口径「只保留一个bom」)。
            // 定位键 = 产品编号 —— 不再带 烧结类型:同一产品的 烧结工艺清单 / X烧结工艺清单 /
            // 多个版本,谁最新归档谁覆盖这张(烧结类型 列随之改成这张源单的值)。
            // ⚠ 与组装侧同口径:被「删除单据」作废的清单(yj_doc_status.canceled='Y')不参与定位,
            //   否则会往废单里写。
            // 2026-12-08 新列:表头「理论最高灌料重量g / 超额数量%」落每行(单表 doc 模式)。
            // 列缺失(迁移未跑)时降级:仍然按新口径重算单支含量g,只是清单上不记这两个值 ——
            // 不能因为少一列把归档同步整段打挂(归档是业务主流程,见类注释「失败策略」)。
            boolean pourCol = columnExists("bs_mix_bom", "理论最高灌料重量g");
            boolean overageCol = columnExists("bs_mix_bom", "超额数量");
            if (!pourCol) log.warn("[烧结工艺清单→混料物料清单] bs_mix_bom 缺「理论最高灌料重量g」列:清单不记该值,单支含量g 仍按新口径重算;请跑 migrate-mix-bom-overage-20261208.sql");
            if (!overageCol) log.warn("[烧结工艺清单→混料物料清单] bs_mix_bom 缺「超额数量」列:清单按默认 3% 处理;请跑 migrate-mix-bom-overage-20261208.sql");
            // 覆盖时保留现场调过的超额数量(不是每次归档都重置回 3%)
            String overageSelect = overageCol ? "MAX(ISNULL(b.[超额数量], N'3')) AS overage" : "N'3' AS overage";

            List<Map<String, Object>> targets = jdbc.queryForList(
                    "SELECT TOP 1 b.[单据编号] AS no," + overageSelect
                            + " FROM [bs_mix_bom] b"
                            + " WHERE b.[产品编号] = ? AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                            + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'MIX_BOM'"
                            + "     AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')"
                            + " GROUP BY b.[单据编号]"
                            + " ORDER BY MAX(ISNULL(b.[版本号], N'')) DESC, b.[单据编号] DESC",
                    prod);
            String docNoOut;
            String overage = "3";
            if (!targets.isEmpty()) {
                docNoOut = str(targets.get(0).get("no"));
                overage = firstNonBlank(str(targets.get(0).get("overage")), "3");
                int del = jdbc.update("DELETE FROM [bs_mix_bom] WHERE [单据编号] = ?", docNoOut);
                log.info("[烧结工艺清单→混料物料清单] {}/{} → 覆盖 {}:删旧行 {} 行(超额数量 {}%)",
                        sinterType, docNo, docNoOut, del, overage);
            } else {
                docNoOut = formNoService.next("MIX", user);
                log.info("[烧结工艺清单→混料物料清单] {}/{} (产品 {}) → 新建 {}", sinterType, docNo, prod, docNoOut);
            }

            int i = 0;
            for (Map<String, Object> r : rows) {
                i++;
                // 单支含量g = 理论最高灌料重量g × 添加比例(源单没有/解析不出时退回源单值)
                String content = contentOf(pour, str(r.get("ratio")), str(r.get("content")));
                jdbc.update("INSERT INTO [bs_mix_bom] ([单据编号],[产品编号],[产品名称],[烧结类型],[来源单号],[版本号],"
                                + "[状态],[行序],[物料种类],[物料编号],[物料名称],[添加比例],[单支含量g],[设计添加量],"
                                + "[行备注],[asp_user1],[asp_time1],[asp_cancel])"
                                + " VALUES (?,?,?,?,?,?,N'启用',?,?,?,?,?,?,?,N'',?,GETDATE(),'N')",
                        docNoOut, cut(prod, 100), cut(pname, 200), sinterType, cut(docNo, 60), cut(ver, 60),
                        i, cut(str(r.get("kind")), 60), cut(str(r.get("code")), 100), cut(str(r.get("name")), 200),
                        cut(str(r.get("ratio")), 50), cut(content, 50), cut(str(r.get("design")), 50), user);
            }
            // 新列单独回填(照旧 INSERT 不含它们,缺列时可整段跳过)
            if (pourCol || overageCol) {
                List<String> sets = new ArrayList<>();
                List<Object> args = new ArrayList<>();
                if (pourCol) {
                    sets.add("[理论最高灌料重量g] = ?");
                    args.add(pour.isEmpty() ? null : cut(pour, 50));
                }
                if (overageCol) {
                    sets.add("[超额数量] = ?");
                    args.add(cut(overage, 20));
                }
                args.add(docNoOut);
                int n = jdbc.update("UPDATE [bs_mix_bom] SET " + String.join(",", sets)
                        + " WHERE [单据编号] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", args.toArray());
                log.info("[烧结工艺清单→混料物料清单] {} 回填 理论最高灌料重量g={} / 超额数量={}% ({} 行)",
                        docNoOut, pour.isEmpty() ? "-" : pour, overage, n);
            }
            // 收尾:同产品若还留着别的清单(2026-12-04 之前按 产品编号+烧结类型 各建一张留下的),
            // 一律作废,兑现「混料物料清单只保留一个bom」。行数据留档不删(全系统作废口径)。
            int dup = cancelOtherMixDocs(prod, docNoOut, user);
            if (dup > 0) {
                out.put("作废多余清单", dup);
                log.info("[烧结工艺清单→混料物料清单] 产品 {} 另有 {} 张旧清单已作废(只保留 {})", prod, dup, docNoOut);
            }
            out.put("结果", "成功");
            out.put("目标清单号", docNoOut);
            out.put("写入行数", i);
            out.put("产品编号", prod);
            out.put("烧结类型", sinterType);
            log.info("[烧结工艺清单→混料物料清单] {}/{} 完成:{} 行 → {}", sinterType, docNo, i, docNoOut);
        } catch (Exception e) {
            out.put("结果", "失败");
            out.put("原因", e.getMessage());
            log.warn("[烧结工艺清单→混料物料清单] {}/{} 同步失败(归档照常完成):{}", sinterType, docNo, e.toString());
        }
        return out;
    }

    // ================================================================ 存量回填

    /**
     * 存量回填:把**当前已归档**的工艺清单同步一次(幂等)。
     *
     * <p>用途:功能上线前已归档的单据不会自动补(同步只在归档那一刻发生),由管理端手工触发一次;
     * 也可在怀疑数据不一致时重复调用(按产品编号覆盖,不会增生)。
     *
     * <p><b>组装 / 混料两侧都按「每产品最新那张源单」回填</b>(2026-12-04 混料口径;2026-12-08 组装
     * 同口径「多个bom不能取旧版,生成的领料单必须按最新bom」):
     * 同一产品常有 组装工艺清单 / 烧结工艺清单 / X烧结工艺清单 / 多个版本号 好几张已归档的单,
     * 逐张跑就等于「谁最后被遍历到谁赢」——与「最新」毫无关系,所以这里先按产品归组,
     * 每产品只取 {@code yj_doc_status.update_at}(最近一次状态变动 = 最近归档)最大的那张,
     * 同刻退到 版本号 倒序、单据编号 倒序。被跳过的单不写库,只在日志里说明。
     *
     * @return {@code {组装: [每产品最新那张的结果], 烧结: [每产品最新配方结果]}}
     */
    public Map<String, Object> backfillArchived(String user) {
        Map<String, Object> out = new LinkedHashMap<>();
        List<Map<String, Object>> asm = new ArrayList<>();
        try {
            for (ProcDoc d : latestAsmByProduct().values()) asm.add(syncAsmProc(d.docNo(), user));
        } catch (Exception e) {
            // 定位阶段就炸(例如面板的「产品编号/版本号」字段被改名)不能把整个回填端点打成 500:
            // 另一半照旧跑,只把失败记进结果,返回 200 让管理员看到原因。
            asm.add(failureRow(PANEL_ASM_PROC, e, "[工艺清单→组装物料清单] 回填定位失败:" + e));
        }
        List<Map<String, Object>> sinter = new ArrayList<>();
        try {
            for (ProcDoc d : latestSinterByProduct().values()) {
                sinter.add(syncSinterProc(d.panelCode(), d.docNo(), user));
            }
        } catch (Exception e) {
            sinter.add(failureRow(PANEL_MOLD_PROC + "/" + PANEL_X_SINTER,
                    e, "[烧结工艺清单→混料物料清单] 回填定位失败:" + e));
        }
        out.put("组装", asm);
        out.put("烧结", sinter);
        return out;
    }

    /** 回填里「这一段定位就炸了」的统一结果行(与逐单结果同一套键,前端/日志都好读) */
    private static Map<String, Object> failureRow(String panel, Exception e, String logMessage) {
        log.warn("{}(归档照常完成)", logMessage);
        Map<String, Object> err = new LinkedHashMap<>();
        err.put("面板", panel);
        err.put("结果", "失败");
        err.put("原因", e.getMessage());
        return err;
    }

    /** 一张已归档的工艺清单(源单候选),{@code archivedAt} 取 yj_doc_status.update_at(最近归档时间) */
    private record ProcDoc(String panelCode, String docNo, String product, String version, String archivedAt) {}

    /**
     * 每个产品**最新那张**已归档组装工艺清单。
     *
     * <p>键 = 表头「产品编号」**原样**(组装侧按字面精确匹配:带不带 {@code -tb} / {@code **TB} 属于不同
     * 产品,与烧结侧要先剥 {@code -tb} 不同 —— 见「工艺清单归档同步基础数据清单」§六)。
     * 表头产品编号为空的单跳过(定位不到清单,也建不出有意义的清单)。
     */
    private Map<String, ProcDoc> latestAsmByProduct() {
        Map<String, List<ProcDoc>> byProduct = new LinkedHashMap<>();
        for (ProcDoc d : archivedProcDocs(PANEL_ASM_PROC)) {
            if (d.product().isEmpty()) continue;
            byProduct.computeIfAbsent(d.product(), k -> new ArrayList<>()).add(d);
        }
        return pickLatest(byProduct, "[工艺清单→组装物料清单]", "已归档组装工艺清单");
    }

    /**
     * 每个产品**最新那张**已归档配方单(产品编号已按 {@link DevTaskService#baseProductCode} 归一,
     * 所以 -tb 与不带 -tb 视为同一产品)。键 = 归一化产品编号,值 = 选中的那张单。
     */
    private Map<String, ProcDoc> latestSinterByProduct() {
        Map<String, List<ProcDoc>> byProduct = new LinkedHashMap<>();
        for (String panel : List.of(PANEL_MOLD_PROC, PANEL_X_SINTER)) {
            for (ProcDoc d : archivedProcDocs(panel)) {
                String key = DevTaskService.baseProductCode(d.product());
                if (key.isEmpty()) continue;
                byProduct.computeIfAbsent(key, k -> new ArrayList<>())
                        .add(new ProcDoc(d.panelCode(), d.docNo(), key, d.version(), d.archivedAt()));
            }
        }
        return pickLatest(byProduct, "[烧结工艺清单→混料物料清单]", "已归档配方");
    }

    /**
     * 每产品取「最新」那张:归档时间倒序 → 版本号倒序 → 单据编号倒序(同产品的多张做确定性比较),
     * 被跳过的单只在日志里说明(不静默丢弃)。
     */
    private static Map<String, ProcDoc> pickLatest(Map<String, List<ProcDoc>> byProduct, String logTag, String what) {
        Map<String, ProcDoc> best = new LinkedHashMap<>();
        for (Map.Entry<String, List<ProcDoc>> e : byProduct.entrySet()) {
            ProcDoc win = null;
            for (ProcDoc cand : e.getValue()) win = (win == null || newer(cand, win)) ? cand : win;
            if (e.getValue().size() > 1) {
                StringBuilder skipped = new StringBuilder();
                for (ProcDoc cand : e.getValue()) {
                    if (!cand.docNo().equals(win.docNo())) {
                        skipped.append(skipped.isEmpty() ? "" : ",").append(cand.docNo());
                    }
                }
                log.info("{} 产品 {} 有 {} 张{},取最新 {} ({}),跳过 {}", logTag, e.getKey(),
                        e.getValue().size(), what, win.docNo(), win.archivedAt(), skipped);
            }
            best.put(e.getKey(), win);
        }
        return best;
    }

    /** 两个候选谁更新:归档时间 → 版本号 → 单据编号,三者都倒序(字符串比较,归档时间是 yyyy-mm-dd hh:mi:ss) */
    private static boolean newer(ProcDoc a, ProcDoc b) {
        int c = a.archivedAt().compareTo(b.archivedAt());
        if (c != 0) return c > 0;
        c = a.version().compareTo(b.version());
        if (c != 0) return c > 0;
        return a.docNo().compareTo(b.docNo()) > 0;
    }

    /** 某工艺清单面板当前「已归档 + 未作废」的单据(带表头产品编号/版本号与最近归档时间) */
    private List<ProcDoc> archivedProcDocs(String panelCode) {
        PanelRegistry.PanelDef proc = registry.panel(panelCode);
        String headTbl = proc.headTable();
        if (headTbl == null || headTbl.isBlank()) return List.of();
        String groupCol = proc.groupCol();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT s.doc_no AS no, ISNULL(h.[" + col(proc, "产品编号") + "], N'') AS prod,"
                        + " ISNULL(h.[" + col(proc, "版本号") + "], N'') AS ver,"
                        + " CONVERT(nvarchar(19), ISNULL(s.update_at, CONVERT(datetime, '19000101')), 120) AS upd"
                        + " FROM yj_doc_status s JOIN [" + headTbl + "] h ON h.[" + groupCol + "] = s.doc_no"
                        + " WHERE s.panel_code = ? AND ISNULL(s.archived,'N') = 'Y'"
                        + " AND ISNULL(s.canceled,'N') <> 'Y' AND ISNULL(h.asp_cancel,'N') <> 'Y'"
                        + " ORDER BY s.doc_no",
                panelCode);
        List<ProcDoc> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            out.add(new ProcDoc(panelCode, str(r.get("no")), str(r.get("prod")),
                    str(r.get("ver")), str(r.get("upd"))));
        }
        return out;
    }

    /**
     * 把该产品**除 {@code keepDocNo} 以外**还活着的混料清单作废(只写
     * {@code yj_doc_status.canceled='Y'},行数据留档不删 —— 与面板「删除单据」同一口径)。
     *
     * <p>存在意义:旧口径(2026-12-04 前)按 产品编号 + 烧结类型 各建一张,同一产品会留两张;
     * 现在每次归档顺手把多余那张作废,兑现「混料物料清单只保留一个bom」。
     *
     * @return 作废张数
     */
    private int cancelOtherMixDocs(String product, String keepDocNo, String user) {
        List<String> others = jdbc.queryForList(
                "SELECT DISTINCT b.[单据编号] FROM [bs_mix_bom] b"
                        + " WHERE b.[产品编号] = ? AND b.[单据编号] <> ? AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'MIX_BOM'"
                        + "     AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')",
                String.class, product, keepDocNo);
        for (String other : others) {
            jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?)) AS s(doc_no) "
                    + "ON t.panel_code = 'MIX_BOM' AND t.doc_no = s.doc_no "
                    + "WHEN MATCHED THEN UPDATE SET canceled = 'Y', cancel_by = ?, cancel_at = GETDATE(),"
                    + " update_at = GETDATE() "
                    + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, canceled, cancel_by, cancel_at, update_at) "
                    + "VALUES ('MIX_BOM', s.doc_no, 'Y', ?, GETDATE(), GETDATE());",
                    other, user, user);
        }
        return others.size();
    }

    /**
     * 把该产品**除 {@code keepDocNo} 以外**还活着的组装物料清单作废(只写
     * {@code yj_doc_status.canceled='Y'},行数据留档不删 —— 与面板「删除单据」同一口径)。
     *
     * <p>存在意义(2026-12-08 用户口径「混料和组装要同步,保证扫码领料的时候,生成的领料单根据的bom
     * 是最新的bom。多个bom不能取旧版」):组装侧此前只做「覆盖同一张」,同产品若还留着别的清单
     * (金蝶导入的另一个版本 / 手工新建的草稿),它仍会在列表里并列存在,而
     * {@code WorkOrderBomService.standardOf} 是按「默认BOM=是 → 版本号 → 单号」挑一张 ——
     * 一旦旧版带着「默认BOM=是」,扫码领料就会取旧版。现在与混料完全同口径:**一个产品只有一张**,
     * 归档时把多余的同工序清单作废。
     *
     * <p>只作废**同工序**的清单:领料取数按 {@code 工序='组装'},把别的工序(如半成品)的清单
     * 一起作废会误伤;本服务写进去的行工序恒为「组装」。
     *
     * @return 作废张数
     */
    private int cancelOtherAsmDocs(String product, String keepDocNo, String user) {
        List<String> others = jdbc.queryForList(
                "SELECT DISTINCT b.[单据编号] FROM [bs_asm_bom] b"
                        + " WHERE b.[产品编码] = ? AND b.[单据编号] <> ? AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                        + " AND ISNULL(b.[工序], N'组装') = N'组装'"
                        + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'ASM_BOM'"
                        + "     AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')",
                String.class, product, keepDocNo);
        for (String other : others) {
            jdbc.update("MERGE yj_doc_status AS t USING (VALUES (?)) AS s(doc_no) "
                    + "ON t.panel_code = 'ASM_BOM' AND t.doc_no = s.doc_no "
                    + "WHEN MATCHED THEN UPDATE SET canceled = 'Y', cancel_by = ?, cancel_at = GETDATE(),"
                    + " update_at = GETDATE() "
                    + "WHEN NOT MATCHED THEN INSERT (panel_code, doc_no, canceled, cancel_by, cancel_at, update_at) "
                    + "VALUES ('ASM_BOM', s.doc_no, 'Y', ?, GETDATE(), GETDATE());",
                    other, user, user);
        }
        return others.size();
    }

    // ================================================================ 单支含量g 新口径(2026-12-08)

    /**
     * 单支含量g = 理论最高灌料重量g × 添加比例(2 位小数)。
     *
     * <p>用户口径(2026-12-08):「按照当前的理论最高灌料重量*各个物料的比例得出的最终的
     * 单只比例重量,然后再乘订单数。」 —— 例:B-34-04 的 160.3 × 39.00% = 62.52
     * (源单配方表的「单支物料含量」是 58.27,那是配方引擎的干重口径,不是要的数)。
     *
     * <p>源单没有理论最高灌料重量 / 比例解析不出 / 算出来 ≤0 时**退回源单值**({@code fallback}),
     * 不写 0 —— 宁可保留旧数,也不能把料算没。
     */
    static String contentOf(String pour, String ratio, String fallback) {
        BigDecimal weight = decimalOf(pour);
        BigDecimal percent = ratioOf(ratio);
        if (weight == null || percent == null || weight.signum() <= 0 || percent.signum() <= 0) return fallback;
        return weight.multiply(percent).setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    /** 文本里的第一个数字(支持 `160.3`、`160.3 g`、`1,234.5`;取不到给 null) */
    private static BigDecimal decimalOf(String raw) {
        String s = str(raw).replace(",", "");
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("-?\\d+(?:\\.\\d+)?").matcher(s);
        if (!m.find()) return null;
        try {
            return new BigDecimal(m.group());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * 「添加比例」文本 → 小数。
     *
     * <p>与前端 {@code recipeSheet.parseRatio} 同口径:`39.00%` / `39%` / `39` 都按百分数
     * (0.39),`0.39` 按小数;`1` 恰为 100%。认不出给 null(调用方退回源单值)。
     */
    private static BigDecimal ratioOf(String raw) {
        String s = str(raw).replace("%", "").replace("％", "").replace(",", "").trim();
        if (s.isEmpty()) return null;
        BigDecimal v;
        try {
            v = new BigDecimal(s);
        } catch (NumberFormatException e) {
            return null;
        }
        boolean asPercent = str(raw).contains("%") || str(raw).contains("％") || v.compareTo(BigDecimal.ONE) > 0;
        return asPercent ? v.divide(BigDecimal.valueOf(100), 6, RoundingMode.HALF_UP) : v;
    }

    /** 表里有没有这一列(迁移没跑时降级,不让归档同步整段失败) */
    private boolean columnExists(String table, String colName) {
        try {
            Integer n = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM sys.columns WHERE object_id = OBJECT_ID(?) AND name = ?",
                    Integer.class, "dbo." + table, colName);
            return n != null && n > 0;
        } catch (RuntimeException e) {
            return false;
        }
    }

    // ================================================================ 工具

    /** 标签 → 物理列名(AGENTS §5①:写库一律按 yj_field 的 col_name,不按 label 拼列) */
    private static String col(PanelRegistry.PanelDef def, String label) {
        PanelRegistry.FieldDef f = def.byLabel(label);
        if (f == null) throw new IllegalStateException("面板 " + def.code() + " 缺少字段「" + label + "」");
        return f.col();
    }

    /** 该产品是否已存在任何 BOM 单据(决定新单要不要置「默认BOM=是」) */
    private boolean hasAnyBom(String productCode) {
        // 已作废(删除单据)的清单不算"该产品已有 BOM":否则删掉唯一那张后重新归档会建出默认BOM=否 的新单
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(DISTINCT b.[单据编号]) FROM [bs_asm_bom] b"
                        + " WHERE b.[产品编码] = ? AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM yj_doc_status s WHERE s.panel_code = 'ASM_BOM'"
                        + "     AND s.doc_no = b.[单据编号] AND s.canceled = 'Y')",
                Integer.class, productCode);
        return n != null && n > 0;
    }

    /**
     * 把「自己引用自己」的半成品行归一成 {@code 产品编码**TB}(2026-12-08)。
     *
     * <p>为什么只处理「子件编码 = 产品编码」这一种:一套 BOM 里出现与成品同编码的子件,
     * 在语义上只剩「成型前的那个半成品」(成品不可能由它自己组成)。实测三张组装工艺清单这么写
     * (AP-2026-10-0006 / AP-2026-10-0016 / AP-2026-11-0011),金蝶引出的 BOM 则一律写 {@code **TB}。
     *
     * <p>安全边界:① 只在本行编码**恰好等于**产品编码时动手(不做任何模糊/包含匹配,
     * 免得像「只认裸 TB」那样把 {@code YJ-TB-004} 之类的正常物料吞掉);
     * ② 只在**存货档案里确实有 {@code X**TB}** 时才改,查不到就原样保留、不编造编码;
     * ③ 名称/规格仍用工艺清单里手填的值(那是工艺规格,不该被存货档案盖掉),只按半成品的
     * 存货单位补「计量单位」——与手工按正确编码归档时的落库结果一致。
     *
     * @param rows 工艺清单「物料清单」行(键 seq/code/name/spec/qty,就地改 code)
     * @param prod 该单表头「产品编号」
     * @return 归一的行数(0 = 没有这种行,或存货档案里没有对应的半成品)
     */
    private int normalizeSelfSemiRows(List<Map<String, Object>> rows, String prod) {
        String product = str(prod);
        if (rows == null || rows.isEmpty() || product.isEmpty()) return 0;
        String semiCode = product + "**TB";
        Integer found = null;             // 本期只查一次:同一张单的产品是同一个
        int fixed = 0;
        for (Map<String, Object> r : rows) {
            String code = str(r.get("code"));
            if (!code.equalsIgnoreCase(product)) continue;
            if (found == null) {
                Integer n = jdbc.queryForObject(
                        "SELECT COUNT(1) FROM [bs_inv] WHERE [存货编码] = ? AND ISNULL(asp_cancel,'N') <> 'Y'",
                        Integer.class, semiCode);
                found = n == null ? 0 : n;
            }
            if (found <= 0) return fixed;   // 存货档案没有这个半成品 ⇒ 一行都不改
            r.put("code", semiCode);
            fixed++;
        }
        return fixed;
    }

    /**
     * 批量取商品档案的 名称/规格型号/计量单位(键 = 存货编码)。
     * 取不到的编码不在 map 里 —— 调用方回落工艺清单里手填的值,不编造。
     */
    private Map<String, String[]> loadInv(List<String> codes) {
        Map<String, String[]> out = new LinkedHashMap<>();
        List<String> uniq = codes.stream().filter(c -> c != null && !c.isBlank()).distinct().toList();
        if (uniq.isEmpty()) return out;
        // 逐条查(单张 BOM 通常 ≤ 50 行;拼 IN 列表反而要处理参数上限与注入面)
        for (String code : uniq) {
            List<Map<String, Object>> r = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL([存货名称],N'') AS nm, ISNULL([规格型号],N'') AS sp,"
                            + " ISNULL([计量单位],N'') AS un FROM [bs_inv]"
                            + " WHERE [存货编码] = ? AND ISNULL(asp_cancel,'N') <> 'Y'", code);
            if (!r.isEmpty()) {
                out.put(code, new String[]{str(r.get(0).get("nm")), str(r.get(0).get("sp")), str(r.get(0).get("un"))});
            }
        }
        return out;
    }

    /** 文本用量 → 小数:支持 "1"、"0.026"、"1/124"、" 2 "、"2%"(按 2 处理);解析不出按 0 */
    static BigDecimal parseNum(Object raw) {
        String s = str(raw).replace(",", "").replace(" ", "").replace("%", "");
        if (s.isEmpty()) return BigDecimal.ZERO;
        try {
            int slash = s.indexOf('/');
            if (slash > 0 && slash < s.length() - 1) {
                BigDecimal a = new BigDecimal(s.substring(0, slash));
                BigDecimal b = new BigDecimal(s.substring(slash + 1));
                if (b.compareTo(BigDecimal.ZERO) != 0) return a.divide(b, 4, java.math.RoundingMode.HALF_UP);
                return BigDecimal.ZERO;
            }
            return new BigDecimal(s);
        } catch (NumberFormatException e) {
            return BigDecimal.ZERO;
        }
    }

    private static String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    /** 按目标列宽截断(只用于写库前的兜底,防 nvarchar 长度越界导致 8152 截断) */
    private static String cut(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }

    private static String firstNonBlank(String a, String b) {
        return a != null && !a.isBlank() ? a : (b == null ? "" : b);
    }
}
