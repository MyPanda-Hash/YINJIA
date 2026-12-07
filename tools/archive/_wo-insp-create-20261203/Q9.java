import java.sql.*;

/** 直查:建单即出的两张单的报工数量是否为 NULL。 */
public class Q9 {
    public static void main(String[] a) throws Exception {
        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        try (Statement st = c.createStatement();
             ResultSet rs = st.executeQuery("SELECT 单据编号, 报工数量, CASE WHEN 报工数量 IS NULL THEN N'NULL' ELSE N'有值' END 判, 检验数量 FROM qc_first_insp_head WHERE 单据编号=N'SJ-2026-12-0001' UNION ALL SELECT 单据编号, 报工数量, CASE WHEN 报工数量 IS NULL THEN N'NULL' ELSE N'有值' END, 检验数量 FROM qc_proc_insp_head WHERE 单据编号=N'ZC-2026-12-0003'")) {
            while (rs.next()) System.out.println(rs.getString(1) + " | 报工数量=" + rs.getString(2) + " | " + rs.getString(3) + " | 检验数量=" + rs.getString(4));
        }
        c.close();
    }
}
