import java.sql.*;

public class Probe8 {
    public static void main(String[] a) throws Exception {
        Connection c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false", "yinjia", "Yinjia@2026");
        Statement s = c.createStatement();
        try (ResultSet r = s.executeQuery("SELECT 单据编号, 产品名称, 规格型号, 总数量, 不合格品数量, 不合格品比例, 不良说明, 检验数据记录单号, 检验单号 FROM qc_tc_in WHERE 单据编号='TCI-2026-12-0002'")) {
            ResultSetMetaData m = r.getMetaData();
            if (r.next()) for (int i = 1; i <= m.getColumnCount(); i++) System.out.println(m.getColumnLabel(i) + " = " + r.getString(i));
        }
        c.close();
    }
}
