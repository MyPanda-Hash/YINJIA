import java.sql.*;

/** 只读:对比 源库(HSDZ_MES_REC_AUDIT) 与 目标库(HSDZ_MES_APPROVAL_RECOVER=模拟被重放后) 里
 *  panel_name_en / yj_field.alias 等没进基线 TSV 的列，看还有没有被覆盖的。 */
public class ExtraCols {
    static final String BASE = "jdbc:sqlserver://127.0.0.1:1433;encrypt=false;trustServerCertificate=true";

    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(BASE, "sa", "Yinjia@2026")) {
            q(c, "面板 panel_name_en 变化",
              "SELECT COUNT(*) FROM HSDZ_MES_APPROVAL_RECOVER.dbo.yj_panel p " +
              "JOIN HSDZ_MES_REC_AUDIT.dbo.yj_panel s ON s.panel_code = p.panel_code " +
              "WHERE ISNULL(p.panel_name_en,'') <> ISNULL(s.panel_name_en,'')");
            q(c, "字段 alias 变化",
              "SELECT COUNT(*) FROM HSDZ_MES_APPROVAL_RECOVER.dbo.yj_field f " +
              "JOIN HSDZ_MES_REC_AUDIT.dbo.yj_field s ON s.panel_code = f.panel_code AND s.col_name = f.col_name AND s.label = f.label " +
              "WHERE ISNULL(f.alias,'') <> ISNULL(s.alias,'')");
            q(c, "字段 visible 变化",
              "SELECT COUNT(*) FROM HSDZ_MES_APPROVAL_RECOVER.dbo.yj_field f " +
              "JOIN HSDZ_MES_REC_AUDIT.dbo.yj_field s ON s.panel_code = f.panel_code AND s.col_name = f.col_name AND s.label = f.label " +
              "WHERE ISNULL(CAST(f.visible AS varchar(2)),'NULL') <> ISNULL(CAST(s.visible AS varchar(2)),'NULL')");
            q(c, "字段 place 变化(全部面板)",
              "SELECT COUNT(*) FROM HSDZ_MES_APPROVAL_RECOVER.dbo.yj_field f " +
              "JOIN HSDZ_MES_REC_AUDIT.dbo.yj_field s ON s.panel_code = f.panel_code AND s.col_name = f.col_name AND s.label = f.label " +
              "WHERE f.place <> s.place");
            q(c, "字段 seq 变化(全部)",
              "SELECT COUNT(*) FROM HSDZ_MES_APPROVAL_RECOVER.dbo.yj_field f " +
              "JOIN HSDZ_MES_REC_AUDIT.dbo.yj_field s ON s.panel_code = f.panel_code AND s.col_name = f.col_name AND s.label = f.label " +
              "WHERE f.seq <> s.seq");
            q(c, "doc_status pending 分布",
              "SELECT ISNULL(pending,'NULL') + '=' + CAST(COUNT(*) AS varchar(10)) FROM HSDZ_MES_APPROVAL_RECOVER.dbo.yj_doc_status GROUP BY pending");
        }
    }

    static void q(Connection c, String label, String sql) throws Exception {
        try (Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
            StringBuilder sb = new StringBuilder();
            while (rs.next()) sb.append(rs.getString(1)).append(' ');
            System.out.println("  " + label + " : " + sb);
        } catch (Exception e) { System.out.println("  " + label + " : [ERR] " + e.getMessage()); }
    }
}
