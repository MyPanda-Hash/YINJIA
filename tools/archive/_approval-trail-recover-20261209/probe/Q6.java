import java.sql.*;

public class Q6 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
            System.out.println("yj_panel 列:");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('dbo.yj_panel') ORDER BY column_id")) {
                while (rs.next()) System.out.print(rs.getString(1) + " ");
            }
            System.out.println();
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT TOP 20 * FROM dbo.yj_panel WHERE code IN (N'QC_INSP_REC',N'QC_INSP')")) {
                ResultSetMetaData m = rs.getMetaData();
                while (rs.next()) {
                    for (int i = 1; i <= m.getColumnCount(); i++)
                        if (m.getColumnName(i).matches("code|panel_name|table_name|view_name|view|table_"))
                            System.out.print(m.getColumnName(i) + "=" + rs.getString(i) + "  ");
                    System.out.println();
                }
            }
        }
    }
}
