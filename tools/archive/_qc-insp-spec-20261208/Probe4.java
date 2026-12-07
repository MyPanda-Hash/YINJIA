import java.sql.*;

public class Probe4 {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES";
        Connection c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false", "yinjia", "Yinjia@2026");
        Statement s = c.createStatement();
        String[] codes = {"YJ-XH-001","YJ-XH-002","YJ-YKRS-008","YJ-YKRS-007","YJ-YCYX-024","YJ-SX-001-2","YJ-SX-002-2","YJ-SX-003-1","YJ-SX-003-2","YJ-SX-035","YJ-YPS-002","YJ-HSM-004","YJ-YKRS-014"};
        StringBuilder in = new StringBuilder();
        for (String x : codes) { if (in.length() > 0) in.append(','); in.append("N'").append(x).append("'"); }
        ResultSet r = s.executeQuery("SELECT 存货编码, 存货名称, 规格型号, 所属类别 FROM bs_inv WHERE 存货编码 IN (" + in + ") ORDER BY 存货编码");
        System.out.println("===== bs_inv 截图里的物料 =====");
        System.out.println("存货编码 | 存货名称 | 规格型号 | 所属类别");
        while (r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+" | "+r.getString(3)+" | "+r.getString(4));
        r = s.executeQuery("SELECT 单据编号, 物料编码, 物料名称, 规格型号 FROM qc_insp_detail WHERE 物料编码 IN (" + in + ") AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id DESC");
        System.out.println("\n===== qc_insp_detail 截图物料 =====");
        System.out.println("单据编号 | 物料编码 | 物料名称 | 规格型号");
        while (r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+" | "+r.getString(3)+" | "+r.getString(4));
        c.close();
    }
}
