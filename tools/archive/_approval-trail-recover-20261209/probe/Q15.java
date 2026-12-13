import java.sql.*;

/** 只读:权限自检 + 取检验数据记录单号。 */
public class Q15 {
    static final String PASS = System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026");

    public static void main(String[] a) throws Exception {
        String url = "jdbc:sqlserver://36.140.66.163:1433;databaseName=HSDZ_MES;encrypt=false;trustServerCertificate=true;loginTimeout=10";
        try (Connection c = DriverManager.getConnection(url, "yinjia", PASS)) {
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT SUSER_NAME(), IS_SRVROLEMEMBER('sysadmin'), IS_SRVROLEMEMBER('dbcreator'), HAS_PERMS_BY_NAME(NULL,NULL,'CREATE ANY DATABASE')")) {
                if (rs.next())
                    System.out.println("login=" + rs.getString(1) + " sysadmin=" + rs.getObject(2) + " dbcreator=" + rs.getObject(3) + " createDb=" + rs.getObject(4));
            }
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery(
                     "SELECT TOP 5 单据编号, 来料检验单号, 物料名称, 检验日期, COALESCE(表单审核人,N'(空)') FROM dbo.qc_insp_rec WHERE 来料检验单号 = N'IJ-2026-12-0013' ORDER BY id DESC")) {
                while (rs.next())
                    System.out.println("  记录单号=" + rs.getString(1) + "  来源检验单=" + rs.getString(2) + "  物料=" + rs.getString(3) + "  检验日期=" + rs.getObject(4) + "  表单审核人=" + rs.getString(5));
            }
        }
    }
}
