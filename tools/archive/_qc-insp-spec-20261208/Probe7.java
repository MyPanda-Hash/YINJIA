import java.sql.*;

public class Probe7 {
    public static void main(String[] a) throws Exception {
        String db = a.length > 0 ? a[0] : "HSDZ_MES_TEST";
        Connection c = DriverManager.getConnection("jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false", "yinjia", "Yinjia@2026");
        Statement s = c.createStatement();
        try (ResultSet r = s.executeQuery("SELECT doc_no, saved, archived, pending, canceled, shr FROM yj_doc_status WHERE panel_code='QC_INSP_REC' ORDER BY doc_no DESC")) {
            System.out.println("doc_no | saved | archived | pending | canceled | shr");
            while (r.next()) System.out.println(r.getString(1)+" | "+r.getString(2)+" | "+r.getString(3)+" | "+r.getString(4)+" | "+r.getString(5)+" | "+r.getString(6));
        }
        c.close();
    }
}
