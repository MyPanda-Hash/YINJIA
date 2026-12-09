import java.sql.*;

/** 只读:服务器上关键表的 create_date / modify_date(判断谁被重建过) + yj_schema_log 里 setup-db.sql 的记账。 */
public class Q8 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");
    static final String HOST = System.getenv().getOrDefault("YINJIA_SQL_HOST", "127.0.0.1");
    static final String DB = System.getenv().getOrDefault("YINJIA_SQL_DB", "HSDZ_MES");

    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://" + HOST + ":1433;databaseName=" + DB + ";encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
            System.out.println("HOST=" + HOST + " DB=" + DB);
            System.out.println("  --- yj_schema_log 列 ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT c.name, t.name FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id WHERE c.object_id=OBJECT_ID('dbo.yj_schema_log') ORDER BY c.column_id")) {
                while (rs.next()) System.out.println("    " + rs.getString(1) + " : " + rs.getString(2));
            }
            System.out.println("  --- sys.tables.create_date(关键表, 按创建时间倒序) ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery(
                     "SELECT name, create_date, modify_date FROM sys.tables WHERE name IN " +
                     "('yj_panel','yj_field','yj_doc_status','yj_form_approval','yj_user','qc_insp','qc_insp_rec','plang','kucun','yj_batch_no_seq','yj_schema_log') ORDER BY create_date DESC")) {
                while (rs.next()) System.out.println(String.format("    %-24s create=%s  modify=%s", rs.getString(1), rs.getTimestamp(2), rs.getTimestamp(3)));
            }
            System.out.println("  --- 最近 12 张被 ALTER/创建 的表(modify_date 倒序) ---");
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT TOP 12 name, modify_date, create_date FROM sys.tables ORDER BY modify_date DESC, create_date DESC")) {
                while (rs.next()) System.out.println(String.format("    %-28s modify=%s create=%s", rs.getString(1), rs.getTimestamp(2), rs.getTimestamp(3)));
            }
        }
    }
}
