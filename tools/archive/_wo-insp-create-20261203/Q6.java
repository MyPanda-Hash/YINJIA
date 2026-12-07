import java.sql.*;

/** scjl 列清单(建/删验证用报工行前摸底)。 */
public class Q6 {
    public static void main(String[] a) throws Exception {
        Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://localhost:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", "Yinjia@2026");
        try (Statement st = c.createStatement();
             ResultSet rs = st.executeQuery("SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='scjl' ORDER BY ORDINAL_POSITION")) {
            System.out.println("COLUMN | TYPE | NULLABLE | DEFAULT");
            while (rs.next()) {
                System.out.println(rs.getString(1) + " | " + rs.getString(2) + " | " + rs.getString(3) + " | " + rs.getString(4));
            }
        }
        c.close();
    }
}
