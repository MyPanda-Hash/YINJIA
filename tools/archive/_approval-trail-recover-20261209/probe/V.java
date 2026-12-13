import java.sql.*;

/** 只读验收:服务器两库的 self_audit 列 + 近两轮迁移新增列/对象是否齐。 */
public class V {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String HOST = System.getenv().getOrDefault("YINJIA_SQL_HOST", "36.140.66.163");

    static final String[][] COLS = {
        { "yj_form_approval", "self_audit" },
        { "qc_insp_detail", "不合格率" }, { "qc_insp_detail", "是否全部入库" },
        { "bl_purchase_in", "不合格率" },
        { "plang", "是否补工单" }, { "plang", "补工单来源工单号" }, { "plang", "补工单来源行id" }, { "plang", "混料最大重量" },
        { "rd_selfmade_detail", "数量" },
        { "bd_pu_print", "合并批次" },
        { "wo_mixing_list", "配料批次号" }, { "wo_mixing_list", "混料重量" }, { "wo_mixing_list", "混料批次" },
    };

    public static void main(String[] a) throws Exception {
        int fail = 0;
        for (String db : new String[] { "HSDZ_MES", "HSDZ_MES_TEST" }) {
            String url = "jdbc:sqlserver://" + HOST + ":1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
            System.out.println("=== " + HOST + " / " + db + " ===");
            try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
                for (String[] x : COLS) {
                    String len = null, typ = null;
                    try (PreparedStatement p = c.prepareStatement(
                            "SELECT t.name, c.max_length FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id " +
                            "WHERE c.object_id=OBJECT_ID('dbo." + x[0] + "') AND c.name=?")) {
                        p.setString(1, x[1]);
                        try (ResultSet rs = p.executeQuery()) { if (rs.next()) { typ = rs.getString(1); len = String.valueOf(rs.getInt(2)); } }
                    }
                    boolean ok = typ != null;
                    if (!ok) fail++;
                    System.out.printf("  %s %-24s.%-16s %s%n", ok ? "[OK]  " : "[缺]  ", x[0], x[1], ok ? typ + "(" + len + ")" : "");
                }
                // 表
                for (String tb : new String[] { "yj_batch_no_seq" }) {
                    try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM sys.tables WHERE object_id=OBJECT_ID('dbo." + tb + "')")) {
                        rs.next(); boolean ok = rs.getInt(1) > 0; if (!ok) fail++;
                        System.out.printf("  %s 表 %s%n", ok ? "[OK]  " : "[缺]  ", tb);
                    }
                }
                // self_audit 列注释
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery(
                         "SELECT COUNT(*) FROM sys.extended_properties WHERE major_id=OBJECT_ID('dbo.yj_form_approval') " +
                         "AND minor_id=COLUMNPROPERTY(OBJECT_ID('dbo.yj_form_approval'),'self_audit','ColumnId') AND name='MS_Description'")) {
                    rs.next(); System.out.println("  self_audit 中文注明: " + (rs.getInt(1) > 0 ? "[有]" : "[缺]"));
                }
                try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM dbo.yj_form_approval")) {
                    rs.next(); System.out.println("  审批留痕行数 = " + rs.getLong(1));
                }
            } catch (Exception e) { System.out.println("  [ERR] " + e.getMessage()); fail++; }
        }
        System.out.println(fail == 0 ? "RESULT: PASS" : "RESULT: FAIL(" + fail + ")");
    }
}
