import java.sql.*;

/** 首件/功能单「报工数量」字段口径(测试账套)。 */
public class Q8 {
    public static void main(String[] a) throws Exception {
        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        q(c, "① 字段定义", "SELECT panel_code, label, col_name, data_type, editable, visible, place, seq FROM yj_field WHERE panel_code IN (N'QC_FIRST_INSP',N'QC_PROC_INSP') AND label LIKE N'%报工数量%' ORDER BY panel_code");
        q(c, "② 列可空", "SELECT TABLE_NAME, COLUMN_NAME, IS_NULLABLE, COLUMN_DEFAULT FROM INFORMATION_SCHEMA.COLUMNS WHERE COLUMN_NAME=N'报工数量' AND TABLE_NAME IN (N'qc_first_insp_head',N'qc_proc_insp_head')");
        q(c, "③ 历史单报工数量分布", "SELECT N'首件' t, COUNT(*) n, SUM(CASE WHEN 报工数量 IS NULL THEN 1 ELSE 0 END) 空数, MIN(报工数量) 最小, MAX(报工数量) 最大 FROM qc_first_insp_head WHERE ISNULL(asp_cancel,'N')<>'Y' UNION ALL SELECT N'功能', COUNT(*), SUM(CASE WHEN 报工数量 IS NULL THEN 1 ELSE 0 END), MIN(报工数量), MAX(报工数量) FROM qc_proc_insp_head WHERE ISNULL(asp_cancel,'N')<>'Y'");
        c.close();
    }

    static void q(Connection c, String title, String sql) {
        System.out.println("\n===== " + title + " =====");
        try (Statement st = c.createStatement(); ResultSet rs = st.executeQuery(sql)) {
            ResultSetMetaData m = rs.getMetaData();
            StringBuilder h = new StringBuilder();
            for (int i = 1; i <= m.getColumnCount(); i++) h.append(m.getColumnLabel(i)).append(i < m.getColumnCount() ? " | " : "");
            System.out.println(h);
            int n = 0;
            while (rs.next() && n++ < 20) {
                StringBuilder b = new StringBuilder();
                for (int i = 1; i <= m.getColumnCount(); i++) {
                    String v = rs.getString(i);
                    b.append(v == null ? "" : v.trim()).append(i < m.getColumnCount() ? " | " : "");
                }
                System.out.println(b);
            }
            if (n == 0) System.out.println("(空)");
        } catch (Exception e) {
            System.out.println("[SKIP] " + e.getMessage());
        }
    }
}
