import java.sql.*;

/** 清掉测试账套号池里这两支料的当天流水(让两种物料都从 -01 开始 = 撞号场景)。 */
public class QResetSeq {
    public static void main(String[] a) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true",
                "yinjia", System.getenv().getOrDefault("YINJIA_SQL_PASS", "Yinjia@2026"))) {
            try (Statement st = c.createStatement()) {
                int n = st.executeUpdate("DELETE FROM yj_batch_no_seq WHERE 物料编码 IN ('YJ-JPL-04','YJ-JPL-25')");
                System.out.println("reset " + n + " 行");
            }
        }
    }
}
