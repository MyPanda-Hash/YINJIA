import com.yinjia.mes.service.FormNoService;
import com.yinjia.mes.service.PanelRegistry;
import com.yinjia.mes.service.SelfmadeInspService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 探针：在 HSDZ_MES_TEST 上直接调用 SelfmadeInspService.ensureRecord，验证 §3.1 的四条口径
 * （建单 / 幂等跳过 / 草稿跟随改名 / 材料名匹配不到留空告警），跑完把自己造的 5 类行全删干净。
 * 运行：javac -encoding UTF-8 -cp target/classes;<cp> _ProbeSelfmade.java 然后 java -cp ...
 */
public class _ProbeSelfmade {

    static final String DOC = "ZZJY-PROBE-2612-0001";

    public static void main(String[] args) throws Exception {
        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("com.microsoft.sqlserver.jdbc.SQLServerDriver");
        ds.setUrl("jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true");
        ds.setUsername("yinjia");
        ds.setPassword("Yinjia@2026");
        JdbcTemplate jdbc = new JdbcTemplate(ds);
        SelfmadeInspService svc = new SelfmadeInspService(jdbc, new FormNoService(jdbc, new PanelRegistry(jdbc)));

        // 挑一个「商品档案里恰好 1 行」的存货名称当材料名（走命中分支）
        List<String> names = jdbc.queryForList(
                "SELECT TOP 1 存货名称 FROM bs_inv WHERE ISNULL(asp_cancel,'N')<>'Y'"
                        + " AND ISNULL(存货名称,N'')<>N'' GROUP BY 存货名称 HAVING COUNT(*)=1 ORDER BY 存货名称",
                String.class);
        String matName = names.isEmpty() ? "探针材料" : names.get(0);
        System.out.println("== 命中分支用的材料名 = " + matName);

        clean(jdbc);
        jdbc.update("INSERT INTO rd_selfmade_head (单据编号, 单据日期, 材料名, 主批次, 录入人, asp_user1, asp_time1)"
                + " VALUES (?,?,?,?,?,?,GETDATE())", DOC, "2026-12-04", matName, "261025", "probe", "probe");
        jdbc.update("INSERT INTO rd_selfmade_detail (单据编号, 序号, 子批次, asp_user1, asp_time1) VALUES (?,?,?,?,GETDATE())",
                DOC, "1", "261025-1", "probe");
        jdbc.update("INSERT INTO rd_selfmade_detail (单据编号, 序号, 子批次, asp_user1, asp_time1) VALUES (?,?,?,?,GETDATE())",
                DOC, "2", "261025-2", "probe");

        Map<String, Object> r1 = svc.ensureRecord(DOC, "probe");
        System.out.println("== ① 首次出单 = " + r1);
        System.out.println("   记录行 = " + jdbc.queryForList(
                "SELECT 单据编号, 单据日期, 检验日期, 物料名称, 物料编码, 主批次, 物料批次, 计量单位, 文件编码, 检验依据,"
                        + " 表单审核人, 检验人, 备注, 来源单号 FROM qc_self_insp_rec WHERE 来源单号=?", DOC));
        System.out.println("   状态行 = " + jdbc.queryForList(
                "SELECT panel_code, doc_no, canceled, saved FROM yj_doc_status WHERE panel_code=N'QC_SELF_INSP_REC' AND doc_no=?",
                String.valueOf(r1.get("单号"))));

        Map<String, Object> r2 = svc.ensureRecord(DOC, "probe");
        System.out.println("== ② 再存一次(草稿+空体 ⇒ 跟随改名) = " + r2);

        // ③ 填了数量+表体后不能再被覆盖
        String recNo = String.valueOf(r1.get("单号"));
        jdbc.update("UPDATE qc_self_insp_rec SET 合格数量=10, 送检数量=10 WHERE 单据编号=?", recNo);
        jdbc.update("INSERT INTO qc_self_insp_rec_detail (单据编号, 检验项, 单项判定) VALUES (?,N'探针项',N'合格')", recNo);
        jdbc.update("UPDATE rd_selfmade_head SET 材料名=? WHERE 单据编号=?", matName + "-改名", DOC);
        Map<String, Object> r3 = svc.ensureRecord(DOC, "probe");
        System.out.println("== ③ 已填数量(应 skipped) = " + r3);
        System.out.println("   物料名称仍是 = " + jdbc.queryForList(
                "SELECT 物料名称 FROM qc_self_insp_rec WHERE 单据编号=?", String.class, recNo));

        // ④ 材料名在商品档案匹配不到 ⇒ 物料编码留空(只 warn)
        String doc2 = DOC + "-NOMATCH";
        jdbc.update("INSERT INTO rd_selfmade_head (单据编号, 单据日期, 材料名, 主批次, 录入人) VALUES (?,?,?,?,?)",
                doc2, "2026-12-04", "探针不存在材料名XYZ", "999999", "probe");
        Map<String, Object> r4 = svc.ensureRecord(doc2, "probe");
        System.out.println("== ④ 匹配不到物料档案 = " + r4);
        System.out.println("   物料编码/备注 = " + jdbc.queryForList(
                "SELECT 物料编码, 计量单位, 备注 FROM qc_self_insp_rec WHERE 来源单号=?", doc2));

        // ⑤ 材料名/主批次为空 ⇒ 不建单
        String doc3 = DOC + "-EMPTY";
        jdbc.update("INSERT INTO rd_selfmade_head (单据编号, 单据日期, 材料名, 主批次, 录入人) VALUES (?,?,?,?,?)",
                doc3, "2026-12-04", null, "111", "probe");
        System.out.println("== ⑤ 材料名为空 = " + svc.ensureRecord(doc3, "probe"));

        // ⑥ 不存在 / 已作废的制程单 ⇒ 不建单
        System.out.println("== ⑥ 不存在的单 = " + svc.ensureRecord("ZZJY-PROBE-NOT-EXIST", "probe"));

        int a = clean(jdbc);
        System.out.println("== ⑦ 已清理探针行(共 " + a + " 条，含 rd/qc/status/s_allno)");
    }

    /** 删掉本探针造的全部行（rd_selfmade_* / qc_self_insp_rec* / yj_doc_status / s_allno 里本探针的号） */
    static int clean(JdbcTemplate jdbc) {
        List<String> recNos = jdbc.queryForList(
                "SELECT 单据编号 FROM qc_self_insp_rec WHERE 来源单号 LIKE ?", String.class, DOC + "%");
        int n = 0;
        for (String rec : recNos) {
            n += jdbc.update("DELETE FROM qc_self_insp_rec_detail WHERE 单据编号=?", rec);
            n += jdbc.update("DELETE FROM qc_self_insp_rec WHERE 单据编号=?", rec);
            n += jdbc.update("DELETE FROM yj_doc_status WHERE panel_code=N'QC_SELF_INSP_REC' AND doc_no=?", rec);
            n += jdbc.update("DELETE FROM s_allno WHERE dh=?", rec);
        }
        n += jdbc.update("DELETE FROM rd_selfmade_detail WHERE 单据编号 LIKE ?", DOC + "%");
        n += jdbc.update("DELETE FROM rd_selfmade_head WHERE 单据编号 LIKE ?", DOC + "%");
        return n;
    }
}
