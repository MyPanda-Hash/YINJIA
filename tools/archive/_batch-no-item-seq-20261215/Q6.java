import java.sql.*;

public class Q6 {
    public static void main(String[] a) throws Exception {
        for (String db : new String[]{"HSDZ_MES", "HSDZ_MES_TEST"}) {
            try (Connection c = DriverManager.getConnection(
                    "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true",
                    "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
                System.out.println("== " + db + " ==");
                try (Statement st = c.createStatement();
                     ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM sys.tables WHERE name='yj_batch_no_seq'")) {
                    rs.next(); System.out.println("table exists = " + rs.getInt(1));
                }
                try (Statement st = c.createStatement();
                     ResultSet rs = st.executeQuery("SELECT c.name, t.name AS typ, c.max_length FROM sys.columns c"
                             + " JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('dbo.yj_batch_no_seq') ORDER BY c.column_id")) {
                    while (rs.next()) System.out.println("  col " + rs.getString(1) + " " + rs.getString(2) + "(" + rs.getInt(3) + ")");
                }
                try (Statement st = c.createStatement();
                     ResultSet rs = st.executeQuery("SELECT minor_id, CAST(value AS nvarchar(300)) v FROM sys.extended_properties WHERE major_id=OBJECT_ID('dbo.yj_batch_no_seq')")) {
                    while (rs.next()) System.out.println("  cmt " + rs.getInt(1) + " = " + rs.getString(2));
                }
            }
        }
    }
}
