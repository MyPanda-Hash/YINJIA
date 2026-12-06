import java.sql.*;

public class Probe6b {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES_TEST";
        Connection c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false", "yinjia", "Yinjia@2026");
        Statement s = c.createStatement();
        System.out.println("===== yj_doc_status 列 =====");
        try (ResultSet r = s.executeQuery("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID('yj_doc_status') ORDER BY column_id")) { while (r.next()) System.out.println(r.getString(1)); }
        System.out.println("\n===== 检验数据记录 =====");
        try (ResultSet r = s.executeQuery("SELECT 单据编号, 物料编码, 物料名称, 规格型号, 检验结论, 来料检验单号, 不合格品处理单号 FROM qc_insp_rec WHERE ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC")) {
            System.out.println("单据编号 | 物料编码 | 物料名称 | 规格型号 | 检验结论 | 来料检验单号 | 不合格品处理单号");
            while (r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+" | "+r.getString(3)+" | "+r.getString(4)+" | "+r.getString(5)+" | "+r.getString(6)+" | "+r.getString(7));
        }
        System.out.println("\n===== 不合格品处理单 =====");
        try (ResultSet r = s.executeQuery("SELECT 单据编号, 产品名称, 规格型号, 检验数据记录单号, 检验单号, ISNULL(asp_cancel,'N') FROM qc_tc_in ORDER BY id DESC")) {
            System.out.println("单据编号 | 产品名称 | 规格型号 | 检验数据记录单号 | 检验单号 | cancel");
            while (r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+" | "+r.getString(3)+" | "+r.getString(4)+" | "+r.getString(5)+" | "+r.getString(6));
        }
        c.close();
    }
}
