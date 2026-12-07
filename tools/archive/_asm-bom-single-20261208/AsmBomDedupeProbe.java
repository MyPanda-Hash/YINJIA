import com.yinjia.mes.service.FormNoService;
import com.yinjia.mes.service.PanelRegistry;
import com.yinjia.mes.service.ProcBomArchiveSyncService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.List;
import java.util.Map;

/**
 * 组装物料清单「一个产品(同工序)只保留一张」的 E2E 探针(2026-12-08)。
 *
 * <p>为什么要有它:归档同步的新逻辑(cancelOtherAsmDocs / 回填只取最新)是挂在
 * {@link ProcBomArchiveSyncService} 上的,直接调服务比 curl 猜测 token 更接近真实路径。
 * 本探针 <b>只允许在测试账套</b>造数(硬闸门),跑完自己删干净(见 finally)。
 *
 * <p>场景(证明「多个 bom 不能取旧版」):
 * <ol>
 *   <li>造一个产品 ZZ-PROBE-ASM-2601,先放**两张**活清单:V0001(默认BOM=是)、V0009(非默认、版本更新);</li>
 *   <li>造一张已归档的组装工艺清单 AP-PROBE-2601(版本号 V0010,BOM 表 2 行);</li>
 *   <li>调 syncAsmProc ⇒ 应写进「领料会选中」的那张(V0001),并把 V0009 **作废**;</li>
 *   <li>再调 backfillArchived ⇒ 应只跑「每产品最近归档那张」,不重复/不增生;</li>
 *   <li>断言:同产品活清单张数 = 1,且被保留那张的 来源/版本号/行数 都来自工艺清单。</li>
 * </ol>
 *
 * 用法(仓库根,tools 目录取 classpath):
 * <pre>
 *   java -cp "backend\target\classes;<cp.txt 的内容>" tools\archive\_asm-bom-single-20261208\AsmBomDedupeProbe.java
 * </pre>
 */
public class AsmBomDedupeProbe {

    static final String PROD_DB = "HSDZ_MES";
    static final String TEST_DB = "HSDZ_MES_TEST";
    static final String PRODUCT = "ZZ-PROBE-ASM-2601";
    static final String AP_NO = "AP-PROBE-2601";
    static final String BOM_DEFAULT = "ZZPROBE-ASM-V0001";   // 默认BOM=是,版本较旧
    static final String BOM_NEWER = "ZZPROBE-ASM-V0009";     // 非默认,版本更新

    static JdbcTemplate jdbc;

    public static void main(String[] args) throws Exception {
        String db = args.length > 0 ? args[0] : TEST_DB;
        String user = args.length > 1 ? args[1] : "yinjia";
        String pass = args.length > 2 ? args[2] : System.getenv("YINJIA_SQL_PASS");
        if (PROD_DB.equalsIgnoreCase(db)) throw new IllegalArgumentException("本探针只允许在测试账套造数(传 HSDZ_MES_TEST)");
        if (pass == null || pass.isBlank()) throw new IllegalArgumentException("缺少 SQL 口令(env YINJIA_SQL_PASS 或第 3 个参数)");

        DriverManagerDataSource ds = new DriverManagerDataSource(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;loginTimeout=10", user, pass);
        jdbc = new JdbcTemplate(ds);
        PanelRegistry registry = new PanelRegistry(jdbc);
        FormNoService formNo = new FormNoService(jdbc, registry);
        ProcBomArchiveSyncService svc = new ProcBomArchiveSyncService(jdbc, registry, formNo);

        System.out.println("== 目标账套:" + db + " / 产品:" + PRODUCT + " ==");
        boolean ok = false;
        try {
            cleanup();            // 上一次失败残留
            seed();
            System.out.println("\n-- 造数后(改前):同产品活清单 --");
            dumpLive("改前");

            System.out.println("\n-- 调 syncAsmProc(" + AP_NO + ") --");
            Map<String, Object> out = svc.syncAsmProc(AP_NO, "probe");
            out.forEach((k, v) -> System.out.println("   " + k + " = " + v));

            System.out.println("\n-- 调 backfillArchived(幂等重放) --");
            Object backfill = svc.backfillArchived("probe");
            System.out.println("   " + backfill);

            System.out.println("\n-- 改后:同产品活清单 --");
            ok = verify();
        } finally {
            cleanup();
            System.out.println("\n-- 已清理(探针造数:head/detail/doc_status/BOM 行全删) --");
            System.out.println("   残留 BOM 行=" + count("SELECT COUNT(*) FROM dbo.bs_asm_bom WHERE 产品编码 = ?", PRODUCT)
                    + " / 残留工艺清单行=" + count("SELECT COUNT(*) FROM dbo.rd_asm_proc_detail WHERE 单据编号 = ?", AP_NO)
                    + " / 残留状态行=" + count("SELECT COUNT(*) FROM dbo.yj_doc_status WHERE doc_no IN (?,?,?)",
                            AP_NO, BOM_DEFAULT, BOM_NEWER));
        }
        if (!ok) {
            System.out.println("\n[FAIL] 单张化断言未通过");
            System.exit(1);
        }
        System.out.println("\n[PASS] 同产品只保留一张:同步写进领料选中的那张,旧版被作废,回填幂等");
    }

    /** 造数:两张活 BOM + 一张已归档的组装工艺清单(BOM 表 2 行) */
    static void seed() {
        // 两张活清单(同产品、同工序=组装)
        insertBom(BOM_DEFAULT, "V0001", "是", 2);
        insertBom(BOM_NEWER, "V0009", "", 3);
        // 已归档的组装工艺清单(表头 + 物料清单两行)
        jdbc.update("INSERT INTO dbo.rd_asm_proc_head (单据编号,单据日期,产品编号,产品名称,版本号,表区,asp_user1,asp_time1,asp_cancel)"
                + " VALUES (?,?,?,?,?,?,?,GETDATE(),'N')", AP_NO, "2026-12-08", PRODUCT, "探针产品", "V0010", "物料清单", "probe");
        insertProcLine("1", "YJ-TS-004", "PP棉", "44.1*28.7*215.5", "2");
        insertProcLine("2", "YJ-GL-002", "纸箱", "46.5*29*46.5", "0.01");
        // 归档状态(backfillArchived 只认 yj_doc_status.archived='Y')
        jdbc.update("MERGE dbo.yj_doc_status AS t USING (VALUES (?)) AS s(doc_no)"
                + " ON t.panel_code='RD_ASM_PROC' AND t.doc_no=s.doc_no"
                + " WHEN MATCHED THEN UPDATE SET archived='Y', canceled='N', update_at=GETDATE()"
                + " WHEN NOT MATCHED THEN INSERT (panel_code,doc_no,archived,canceled,update_at)"
                + "   VALUES ('RD_ASM_PROC', s.doc_no, 'Y', 'N', GETDATE());", AP_NO);
    }

    static void insertBom(String docNo, String ver, String dft, int lineCnt) {
        for (int i = 1; i <= lineCnt; i++) {
            jdbc.update("INSERT INTO dbo.bs_asm_bom (单据编号,产品编码,产品名称,工序,版本号,默认BOM,来源,状态,行序,"
                            + "子件编码,子件名称,子件规格,计量单位,标准用量,用量分子,用量分母,损耗量,asp_user1,asp_time1,asp_cancel)"
                            + " VALUES (?,?,?,N'组装',?,?,N'探针造数',N'启用',?,?,?,?,N'个',?,?,1,0,'probe',GETDATE(),'N')",
                    docNo, PRODUCT, "探针产品", ver, dft.isEmpty() ? null : dft, i,
                    "PROBE-SUB-" + i, "探针子件" + i, "规格" + i, i + ".0000", i + ".0000");
        }
    }

    static void insertProcLine(String seq, String code, String name, String spec, String qty) {
        jdbc.update("INSERT INTO dbo.rd_asm_proc_detail (单据编号,表区,序号,物料编号,物料名,物料规格,用量,asp_user1,asp_time1,asp_cancel)"
                + " VALUES (?,N'物料清单',?,?,?,?,?,'probe',GETDATE(),'N')", AP_NO, seq, code, name, spec, qty);
    }

    /** 改前快照:同产品的活清单(未作废) */
    static void dumpLive(String tag) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT b.单据编号 AS no, ISNULL(b.版本号,N'') AS ver, ISNULL(b.默认BOM,N'') AS dft,"
                        + " ISNULL(b.来源,N'') AS src, COUNT(*) AS rows"
                        + " FROM dbo.bs_asm_bom b WHERE b.产品编码 = ? AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code='ASM_BOM'"
                        + "   AND s.doc_no=b.单据编号 AND s.canceled='Y')"
                        + " GROUP BY b.单据编号, b.版本号, b.默认BOM, b.来源 ORDER BY b.单据编号", PRODUCT);
        for (Map<String, Object> r : rows) System.out.println("   " + r);
        System.out.println("   活清单张数 = " + rows.size());
    }

    /** 断言:只剩一张;它是领料会选中的那张(默认BOM=是的那张被同步覆盖);行来自工艺清单 */
    static boolean verify() {
        dumpLive("改后");
        int live = count("SELECT COUNT(DISTINCT b.单据编号) FROM dbo.bs_asm_bom b WHERE b.产品编码 = ?"
                + " AND ISNULL(b.asp_cancel,'N') <> 'Y' AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s"
                + "   WHERE s.panel_code='ASM_BOM' AND s.doc_no=b.单据编号 AND s.canceled='Y')", PRODUCT);
        int voided = count("SELECT COUNT(DISTINCT s.doc_no) FROM dbo.yj_doc_status s JOIN dbo.bs_asm_bom b"
                + " ON b.单据编号 = s.doc_no AND b.产品编码 = ?"
                + " WHERE s.panel_code='ASM_BOM' AND s.canceled='Y'", PRODUCT);
        Map<String, Object> kept = jdbc.queryForMap(
                "SELECT TOP 1 b.单据编号 AS no, ISNULL(b.版本号,N'') AS ver, ISNULL(b.来源,N'') AS src,"
                        + " (SELECT COUNT(*) FROM dbo.bs_asm_bom x WHERE x.单据编号=b.单据编号 AND ISNULL(x.asp_cancel,'N')<>'Y') AS rows"
                        + " FROM dbo.bs_asm_bom b WHERE b.产品编码 = ? AND ISNULL(b.asp_cancel,'N') <> 'Y'"
                        + " AND NOT EXISTS (SELECT 1 FROM dbo.yj_doc_status s WHERE s.panel_code='ASM_BOM'"
                        + "   AND s.doc_no=b.单据编号 AND s.canceled='Y')", PRODUCT);
        System.out.println("   保留=" + kept + " / 作废张数=" + voided);
        boolean ok = live == 1
                && String.valueOf(kept.get("src")).startsWith("组装工艺清单")
                && "V0010".equals(String.valueOf(kept.get("ver")))
                && "2".equals(String.valueOf(kept.get("rows")))
                && voided == 1;
        System.out.println("   断言:N1 活清单=1:" + (live == 1) + " N2 来源=组装工艺清单:" + String.valueOf(kept.get("src")).startsWith("组装工艺清单")
                + " N3 版本号=V0010(取自源单):" + "V0010".equals(String.valueOf(kept.get("ver")))
                + " N4 行数=2:" + "2".equals(String.valueOf(kept.get("rows"))) + " N5 作废张数=1:" + (voided == 1));
        return ok;
    }

    /** 清理探针造数(只按本探针固定的单号/产品删,不碰别的东西) */
    static void cleanup() {
        jdbc.update("DELETE FROM dbo.bs_asm_bom WHERE 产品编码 = ? OR 单据编号 IN (?,?)", PRODUCT, BOM_DEFAULT, BOM_NEWER);
        jdbc.update("DELETE FROM dbo.rd_asm_proc_detail WHERE 单据编号 = ?", AP_NO);
        jdbc.update("DELETE FROM dbo.rd_asm_proc_head WHERE 单据编号 = ?", AP_NO);
        jdbc.update("DELETE FROM dbo.yj_doc_status WHERE doc_no IN (?,?,?)", AP_NO, BOM_DEFAULT, BOM_NEWER);
    }

    static int count(String sql, Object... args) {
        Integer n = jdbc.queryForObject(sql, Integer.class, args);
        return n == null ? 0 : n;
    }
}
