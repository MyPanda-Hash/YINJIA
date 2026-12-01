package com.yinjia.mes.controller;

import com.yinjia.mes.dto.ApiResult;
import com.yinjia.mes.service.PanelPermissionService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 手机扫码 · 单据纸面报表取数(2026-11-16)。
 *
 * <h3>用户口径(原话)</h3>
 * 「其他领料,其他退料和生产退料。都要可以打印报表。(这3个都是在提交的时候打印的,可以补打印。
 *  其他领料和其他退料要有对应关系的二维码,方便手机扫码后补打印,或查询补打印)。
 *  打印格式和生产领料一样,只是名称不同」
 *
 * <h3>为什么单独一个接口(而不是前端翻面板列表找单据)</h3>
 * 补打印要按**单号**取回那张单的明细,而通用列表接口({@code /px/queryFormDataList})
 * 对单据面板只支持按日期倒序翻页 —— 用 {@code condition}/{@code keyword} 传单号实测都查不到
 * (2026-11-16 实测:传「单据编号」与 keyword 都返回 totalSize=0)。
 * 与其在前端翻页里捞一张单,不如给一个**按单号**的窄接口:一条头 + 一批行,别的都不做。
 *
 * <h3>返回的行形状 = 打印代理要的键</h3>
 * 代理 {@code tools/printing/print-agent.ps1} 画的纸面是「生产领料单」那套固定版式,
 * 逐行读的是 {@code 材料名称 / 规格 / 单位 / 请领数量 / 实发数量 / 备注}
 * (见该脚本 $heads 与 $vals)。故这里**直接按这套键返回**,前端不用再翻译一遍,
 * 三种报表(其他领料/其他退料/生产退料)因此可以共用同一份版式与同一个取数接口。
 *
 * <p>没有工单 ⇒ {@code 请领数量} 一律留空,数量进 {@code 实发数量}
 * (纸面「订单号」列也是空的 —— 这三张单本来就不挂工单,写假单号比留空更糟)。
 * {@code 备注} 放「批号 / 仓库」,现场凭这张纸核对货位靠的就是它俩。
 */
@RestController
@RequestMapping("/api/px/slip")
public class OtherSlipController {

    /** 支持出纸面的面板(与「打印格式和生产领料一样」的三张单同源) */
    private static final Set<String> PANELS = Set.of("OTHER_OUT", "MATERIAL_RET");

    private final JdbcTemplate jdbc;
    private final PanelPermissionService perm;

    public OtherSlipController(JdbcTemplate jdbc, PanelPermissionService perm) {
        this.jdbc = jdbc;
        this.perm = perm;
    }

    /**
     * 取一张单据的纸面报表数据(头 + 行)。
     *
     * @param body {面板: 'OTHER_OUT' | 'MATERIAL_RET', 单据编号}
     * @return {面板, 单据编号, 单据日期, 部门, 明细:[{材料名称,规格,单位,请领数量,实发数量,备注}]}
     */
    @PostMapping("/rows")
    public ApiResult<Map<String, Object>> rows(@RequestBody Map<String, Object> body) {
        String panel = str(body.get("面板"));
        String no = str(body.get("单据编号"));
        if (!PANELS.contains(panel)) {
            throw new IllegalArgumentException("不支持出纸面的单据面板:" + panel);
        }
        if (no.isEmpty()) throw new IllegalArgumentException("请提供单据编号(扫码或手工输入)");
        // 读这张单的明细 = 读该面板的数据 ⇒ 与列表页同一道权限闸门
        perm.requirePanelView(panel);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("面板", panel);
        out.put("单据编号", no);

        if ("OTHER_OUT".equals(panel)) {
            fillOtherOut(out, no);
        } else {
            fillMaterialRet(out, no);
        }

        List<Map<String, Object>> rows = listOf(out.get("明细"));
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("单据 " + no + " 没有明细行(单号写错或单据已删除)");
        }
        // 明细页要显示的抬头信息:状态 / 创建人 / 数量合计(一次给全,页面只调这一个接口)
        fillMeta(out, panel, no, rows);
        return ApiResult.ok(out);
    }

    /**
     * 补齐明细页抬头:单据状态 / 审核人 / 数量合计 / 金额合计 / 行数。
     *
     * <p>2026-11-18 第三轮(用户口径「单据表头和各行明细的信息太少了,要和生产领料一样」):
     * 明细页原先只有 编号/状态/日期/部门/创建人/数量合计 六行,连「审核人」「行数」都没有 ——
     * 现场拿手机核对一张单时,看不出是谁审的、几行、多少钱。
     *
     * <p>「审核人」取 **MES 单据状态表(yj_doc_status.shr)** 优先(那是本系统里谁审的),
     * 没有才回落到单据头自己的审核人列(金蝶同步过来的)。
     */
    private void fillMeta(Map<String, Object> out, String panel, String no, List<Map<String, Object>> rows) {
        double sum = 0;
        double amount = 0;
        for (Map<String, Object> r : rows) {
            Object q = r.get("实发数量");
            if (q instanceof Number n) sum += n.doubleValue();
            Object a = r.get("金额");
            if (a instanceof Number n) amount += n.doubleValue();
        }
        out.put("数量合计", round4(sum));
        out.put("金额合计", round4(amount));
        out.put("行数", rows.size());
        List<Map<String, Object>> st = jdbc.queryForList(
                "SELECT shr, pending, canceled FROM dbo.yj_doc_status WHERE panel_code = ? AND doc_no = ?", panel, no);
        Map<String, Object> s = st.isEmpty() ? Map.of() : st.get(0);
        out.put("单据状态", statusOf(s));
        String shr = str(s.get("shr"));
        if (!shr.isEmpty()) out.put("审核人", shr);
    }

    /** 其他出库单(其他领料):头 = bd_other_out,行 = bl_other_out */
    private void fillOtherOut(Map<String, Object> out, String no) {
        List<Map<String, Object>> head = jdbc.queryForList(
                "SELECT TOP 1 单据日期, 业务类型, 部门, 部门编码, 经手人, 备注, 审核人, asp_user1, asp_time1"
                        + " FROM dbo.bd_other_out"
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (head.isEmpty()) throw new IllegalArgumentException("没有找到其他出库单 " + no);
        Map<String, Object> h = head.get(0);
        out.put("单据日期", str(h.get("单据日期")));
        out.put("创建人", str(h.get("asp_user1")));
        out.put("创建时间", str(h.get("asp_time1")));
        out.put("业务类型", str(h.get("业务类型")));
        // 纸面/明细页的「领料部门」(2026-12-01 用户报障「其他领料单打印出来的领料部门是蒋小刚」):
        //   **部门这一格绝不能拿经手人顶替** —— 经手人是「谁办的」,部门是「哪个部门领的」,
        //   混用会让纸面把姓名印在部门栏。取值顺序:
        //     ① 单据的「部门」(金蝶回传的行也是名称);
        //     ② 「部门编码」(参照 DEPT,有的单据只填了编码)→ 按部门档案换名称;
        //     ③ 按经手人去**组织架构**(yj_user.real_name → yj_dept)查他所属部门;
        //     ④ 都没有 ⇒ 留空(空着比印错人对)。
        String dept = str(h.get("部门"));
        if (dept.isEmpty()) dept = deptText(str(h.get("部门编码")));
        String handler = str(h.get("经手人"));
        if (dept.isEmpty()) dept = orgDeptNameOfPerson(handler);
        out.put("部门", dept);
        out.put("经手人", handler);
        out.put("备注", str(h.get("备注")));
        String auditor = str(h.get("审核人"));
        if (!auditor.isEmpty()) out.put("审核人", auditor);

        // 明细列与明细页同一口径(2026-11-18):编码/名称/规格型号/计量单位/批号/仓库 + 数量/单价/金额/备注
        List<Map<String, Object>> lines = jdbc.queryForList(
                "SELECT 序号, 存货编码, 存货名称, 规格型号, 计量单位, 数量, 单价, 金额, 批号, 仓库, 明细备注"
                        + " FROM dbo.bl_other_out WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY id", no);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> l : lines) {
            rows.add(row(str(l.get("存货名称")), str(l.get("规格型号")), str(l.get("计量单位")),
                    l.get("数量"), str(l.get("批号")), str(l.get("仓库")), str(l.get("存货编码")),
                    l.get("序号"), l.get("单价"), l.get("金额"), str(l.get("明细备注"))));
        }
        out.put("明细", rows);
    }

    /** 生产退料单(其他退料 / 生产退料):头 = bd_material_ret,行 = bl_material_ret */
    private void fillMaterialRet(Map<String, Object> out, String no) {
        List<Map<String, Object>> head = jdbc.queryForList(
                "SELECT TOP 1 单据日期, 业务类型, 领用人, 仓库, 加工单号, 工单行号, 来源单号, 部门编码,"
                        + " 备注, 审核人, asp_user1, asp_time1 FROM dbo.bd_material_ret"
                        + " WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'", no);
        if (head.isEmpty()) throw new IllegalArgumentException("没有找到生产退料单 " + no);
        Map<String, Object> h = head.get(0);
        out.put("单据日期", str(h.get("单据日期")));
        out.put("创建人", str(h.get("asp_user1")));
        out.put("创建时间", str(h.get("asp_time1")));
        out.put("业务类型", str(h.get("业务类型")));
        // 纸面「领料部门」(2026-12-01 用户口径:「领料部门就是生产领料选择的部门,原路退回,
        //   怎么是 jxg 呢」/「其他退料单打印出来的领料部门是蒋小刚,不是部门」)⇒ 取值顺序:
        //   ① 退料单头自己的部门编码(有就按部门档案换名称);
        //   ② **原领料台账(wo_pick_doc)上的领料部门名称** —— 原路退回,与那张领料单一致;
        //   ③ 按领用人去**组织架构**查他所属部门(其他退料不挂台账,靠这条);
        //   ④ 都没有 ⇒ 留空。**绝不拿领用人顶替部门。**
        String deptName = deptText(str(h.get("部门编码")));
        if (deptName.isEmpty()) deptName = pickDeptNameOfReturn(no);
        if (deptName.isEmpty()) deptName = orgDeptNameOfPerson(str(h.get("领用人")));
        out.put("部门", deptName);
        // 生产退料单可能带工单号(手机扫码生产退料那条链路会写);连行号一起带出去,
        //   纸面「订单号」列才能像生产领料单那样印成 `GD-… #1`(2026-12-01 用户报障「不带订单号」)。
        out.put("工单号", str(h.get("加工单号")));
        out.put("工单行号", h.get("工单行号"));
        // 明细页要的抬头(2026-11-18):头级仓库 / 来源单号 / 备注 —— 空值由前端隐藏,不硬塞占位
        out.put("仓库", str(h.get("仓库")));
        out.put("来源单号", str(h.get("来源单号")));
        out.put("备注", str(h.get("备注")));
        String auditor = str(h.get("审核人"));
        if (!auditor.isEmpty()) out.put("审核人", auditor);

        List<Map<String, Object>> lines = jdbc.queryForList(
                "SELECT 行号, 材料编码, 材料名称, 规格型号, 计量单位, 数量, 单价, 金额, 批号, 仓库, 明细备注"
                        + " FROM dbo.bl_material_ret WHERE 单据编号 = ? AND ISNULL(asp_cancel,'N') <> 'Y'"
                        + " ORDER BY id", no);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> l : lines) {
            rows.add(row(str(l.get("材料名称")), str(l.get("规格型号")), str(l.get("计量单位")),
                    l.get("数量"), str(l.get("批号")), str(l.get("仓库")), str(l.get("材料编码")),
                    l.get("行号"), l.get("单价"), l.get("金额"), str(l.get("明细备注"))));
        }
        out.put("明细", rows);
    }

    /** 部门编码 → 部门名称(金蝶部门档案 bs_dept;查不到回空串,不猜) */
    private String deptNameOfCode(String code) {
        String c = code == null ? "" : code.trim();
        if (c.isEmpty()) return "";
        try {
            List<String> n = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(部门名称,N'') FROM dbo.bs_dept WHERE 部门编码 = ?"
                            + " AND ISNULL(asp_cancel,'N') <> 'Y'", String.class, c);
            return n.isEmpty() ? "" : n.get(0).trim();
        } catch (RuntimeException e) {
            return "";
        }
    }

    /**
     * 部门列的取值:**编码**能对上部门档案就用它的名称,对不上就当成**名称**直接用。
     *
     * <p>为什么两种都认:生产领料/退料面板的「领料部门/退料部门」物理列叫 `部门编码`,
     * 但手机端写进去的是**组织架构部门名称**(如「仓管部」,金蝶部门档案里没有同名行),
     * 只按编码查会把「仓管部」查成空。
     */
    private String deptText(String raw) {
        String v = raw == null ? "" : raw.trim();
        if (v.isEmpty()) return "";
        String n = deptNameOfCode(v);
        return n.isEmpty() ? v : n;
    }

    /**
     * 「人」→ 他在**组织架构**里所属的部门名称(2026-12-01)。
     *
     * <p>用途:其他领料/其他退料的单头部门没填时,纸面「领料部门」按**经手人/领用人所属部门**
     * 兜底 —— 用户报障「打印出来的领料部门是蒋小刚」就是这里拿人顶了部门。
     * 组织架构是 `yj_dept`(账号 `yj_user.dept_id → yj_dept.id`);姓名/账号两种写法都认。
     *
     * @return 部门名称;人查不到 / 没配部门 ⇒ 空串(纸面宁可留空也不印人名)
     */
    private String orgDeptNameOfPerson(String person) {
        String p = person == null ? "" : person.trim();
        if (p.isEmpty()) return "";
        try {
            List<String> n = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(d.dept_name,N'') FROM dbo.yj_user u"
                            + " JOIN dbo.yj_dept d ON d.id = u.dept_id"
                            + " WHERE (u.real_name = ? OR u.username = ?) AND ISNULL(u.asp_cancel,'N') <> 'Y'",
                    String.class, p, p);
            return n.isEmpty() ? "" : n.get(0).trim();
        } catch (RuntimeException e) {
            return "";
        }
    }

    /**
     * 这张**退料单**对应的那笔领料的「领料部门名称」(2026-12-01)。
     *
     * <p>用户口径:「领料部门就是生产领料选择的部门,原路退回」。退料是在领料单上扫码退的,
     * 台账 {@code wo_pick_doc} 上记着那次领料选定的部门(组织架构部门名);退料单头自己
     * 通常没写部门编码,所以纸面必须回台账取,不能拿"领用人"(账号名)顶上去。
     *
     * <p>🔴 2026-12-01 修:一张领料单可以**退好几次**,台账 {@code 退料单号} 是**逗号串**
     * (`TL-…-0001,TL-…-0002`)。原来按 `退料单号 = ?` 精确匹配,退第二张时就命中 0 行 ⇒
     * 又回落成「领用人 jxg」(用户报障「订单号有了,领料部门还是 jxg」就是这一条)。
     * 现在改成**按逗号分段包含匹配**(去掉空格后再比对),单号与列表两种写法都能命中。
     *
     * @return 部门名称;台账里没有这张退料单/没记部门 ⇒ 空串(调用方再回落领用人)
     */
    private String pickDeptNameOfReturn(String returnNo) {
        String no = returnNo == null ? "" : returnNo.trim();
        if (no.isEmpty()) return "";
        try {
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT TOP 1 ISNULL(领料部门名称,N'') AS 名称, ISNULL(领料部门编码,N'') AS 编码"
                            + " FROM dbo.wo_pick_doc"
                            + " WHERE (N',' + REPLACE(ISNULL(退料单号,N''), N' ', N'') + N',') LIKE N'%,' + ? + N',%'"
                            + " ORDER BY id DESC", no.replace(" ", ""));
            if (rows.isEmpty()) return "";
            String name = str(rows.get(0).get("名称"));
            if (!name.isEmpty()) return name;
            return deptNameOfCode(str(rows.get(0).get("编码")));
        } catch (RuntimeException e) {
            return "";
        }
    }

    /**
     * 一行 → 打印代理要的键(材料名称/规格/单位/请领数量/实发数量/备注),
     * 另附**明细页**要的键(物料编码/批号/仓库) —— 代理只读它认识的那几个,多给的键不影响出纸。
     */
    private static Map<String, Object> row(String name, String spec, String uom, Object qty,
                                           String lot, String wh, String code,
                                           Object seq, Object price, Object amount, String lineNote) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("材料名称", name.isEmpty() ? code : name);
        r.put("规格", spec);
        r.put("单位", uom);
        // 这三张单不挂工单 ⇒ 没有"请领数量",数量全部落「实发数量」
        r.put("请领数量", 0);
        r.put("实发数量", qty == null ? 0 : qty);
        // 备注 = 批号 / 仓库(现场照这张纸核对货位)
        String note = lot;
        if (!wh.isEmpty()) note = note.isEmpty() ? wh : note + " / " + wh;
        r.put("备注", note);
        // 明细页用(分开显示,比挤在备注里好读)
        r.put("物料编码", code);
        r.put("批号", lot);
        r.put("仓库", wh);
        // 2026-11-18 第三轮:明细页要和「生产领料」一样把每行的字段摊开(原来只有
        // 「名称 + 编码·批号 + 规格·单位 + 数量」,规格型号/单位/仓库都挤成一坨)。
        // 名称/规格/单位/数量再给一份**同义键**,页面直接用,不必在前端猜我这里的键名。
        r.put("名称", name.isEmpty() ? code : name);
        r.put("规格型号", spec);
        r.put("计量单位", uom);
        r.put("数量", qty == null ? 0 : qty);
        r.put("序号", seq == null ? 0 : toInt(seq));
        r.put("单价", price == null ? 0 : price);
        r.put("金额", amount == null ? 0 : amount);
        r.put("明细备注", lineNote);
        return r;
    }

    /**
     * 历史单据(2026-11-16 第二轮用户口径:「显示历史单据,扫码相当于查询,和生产领料一样」)。
     *
     * <p>与「生产领料」列表页同一个形态:上面查询框(可扫码定位)、下面按状态分组列单据。
     * 单据少而短(手机一单一单提交),故一次给最近 {@link #LIST_LIMIT} 条,不做分页。
     *
     * <p>🔴 **只列本页自己开的单**:其他出库单里还有 ERP 同步来的 QTCK-*、其他退料与生产退料
     * 又落在同一张面板上,不筛的话现场翻半天找不到自己刚提交的那张。
     * 筛法是**备注前缀**(建单时写死的「扫码其他领料(移动端)」/「扫码其他退料(移动端)」,
     * 见 business/scanOther.js 的 buildForm) —— 不加标记列是因为这两张表是金蝶键集克隆的,
    * 多一列就得跟着同步灌数,不值得。
     *
     * @param body {面板, 备注前缀?, 关键字?, 上限?}
     * @return {list:[{单据编号,单据日期,部门,创建人,创建时间,行数,数量合计,单据状态}], 条数}
     */
    @PostMapping("/list")
    public ApiResult<Map<String, Object>> list(@RequestBody Map<String, Object> body) {
        String panel = str(body.get("面板"));
        if (!PANELS.contains(panel)) throw new IllegalArgumentException("不支持的单据面板:" + panel);
        perm.requirePanelView(panel);
        String prefix = str(body.get("备注前缀"));
        String kw = str(body.get("关键字"));
        int limit = toInt(body.get("上限"));
        if (limit <= 0 || limit > LIST_LIMIT) limit = LIST_LIMIT;

        boolean otherOut = "OTHER_OUT".equals(panel);
        String head = otherOut ? "dbo.bd_other_out" : "dbo.bd_material_ret";
        String line = otherOut ? "dbo.bl_other_out" : "dbo.bl_material_ret";
        String dept = otherOut ? "部门" : "领用人";

        String sql = "SELECT TOP (" + limit + ") h.单据编号, h.单据日期, h." + dept + " AS 部门,"
                + " h.asp_user1 AS 创建人, h.asp_time1 AS 创建时间,"
                + " (SELECT COUNT(*) FROM " + line + " l WHERE l.单据编号 = h.单据编号"
                + "    AND ISNULL(l.asp_cancel,'N') <> 'Y') AS 行数,"
                + " (SELECT ISNULL(SUM(l.数量),0) FROM " + line + " l WHERE l.单据编号 = h.单据编号"
                + "    AND ISNULL(l.asp_cancel,'N') <> 'Y') AS 数量合计,"
                + " s.shr AS 审核人, s.pending AS 待审, s.canceled AS 作废"
                + " FROM " + head + " h"
                + " LEFT JOIN dbo.yj_doc_status s ON s.panel_code = ? AND s.doc_no = h.单据编号"
                + " WHERE ISNULL(h.asp_cancel,'N') <> 'Y'"
                + "   AND (? = N'' OR ISNULL(h.备注,N'') LIKE ? + N'%')"
                + "   AND (? = N'' OR h.单据编号 LIKE N'%' + ? + N'%' OR ISNULL(h.备注,N'') LIKE N'%' + ? + N'%')"
                + " ORDER BY h.id DESC";
        List<Map<String, Object>> rows = jdbc.queryForList(sql, panel, prefix, prefix, kw, kw, kw);

        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("单据编号", str(r.get("单据编号")));
            m.put("单据日期", str(r.get("单据日期")));
            m.put("部门", str(r.get("部门")));
            m.put("创建人", str(r.get("创建人")));
            m.put("创建时间", str(r.get("创建时间")));
            m.put("行数", toInt(r.get("行数")));
            m.put("数量合计", r.get("数量合计"));
            m.put("单据状态", statusOf(r));
            out.add(m);
        }
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("面板", panel);
        res.put("条数", out.size());
        res.put("list", out);
        return ApiResult.ok(res);
    }

    /**
     * 单据状态口径(与面板列表页显示一致):
     * 已作废 → 已审核 → 待审核 → 草稿。
     *
     * <p>为什么按这个顺序判定:作废是终态、压过一切;`shr`(审核人)有值即已审核;
     * `pending='Y'` 是「已提交、等审批」(手机端 callButton 保存 → 提交就是这一档)。
     *
     * <p>入参两种键名都认:列表查询里是中文别名(作废/审核人/待审),
     * 明细页取的是原始列名(canceled/shr/pending)。
     */
    private static String statusOf(Map<String, Object> r) {
        if ("Y".equalsIgnoreCase(pick(r, "作废", "canceled"))) return "已作废";
        if (!pick(r, "审核人", "shr").isEmpty()) return "已审核";
        if ("Y".equalsIgnoreCase(pick(r, "待审", "pending"))) return "待审核";
        return "草稿";
    }

    /** 按候选键名取第一个非空值(trim 成字符串) */
    private static String pick(Map<String, Object> r, String... keys) {
        if (r == null) return "";
        for (String k : keys) {
            String v = str(r.get(k));
            if (!v.isEmpty()) return v;
        }
        return "";
    }

    /** 一次最多列多少条(手机屏幕翻不了太多;要更久的用关键字查) */
    private static final int LIST_LIMIT = 200;

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> listOf(Object o) {
        return o instanceof List<?> l ? (List<Map<String, Object>>) l : List.of();
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static int toInt(Object o) {
        if (o == null) return 0;
        try {
            return (int) Double.parseDouble(String.valueOf(o).trim());
        } catch (RuntimeException e) {
            return 0;
        }
    }

    /** 4 位小数四舍五入(与前端 fmtQty 同口径:kg/米 这类数量不让浮点尾巴冒到页面上) */
    private static double round4(double v) {
        return Math.round(v * 10000d) / 10000d;
    }
}
