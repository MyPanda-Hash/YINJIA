import java.sql.*;
public class CleanupShotData {
  public static void main(String[] a) throws Exception {
    String url="jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true";
    try(Connection c=DriverManager.getConnection(url,"yinjia","Yinjia@2026"); Statement st=c.createStatement()){
      int d1=st.executeUpdate("DELETE FROM qc_catalog_detail WHERE 检验单号 LIKE 'IJ-SHOT-%'");
      int d2=st.executeUpdate("DELETE FROM yj_doc_status WHERE doc_no LIKE 'IJ-SHOT-%' OR doc_no LIKE 'JYSJ-SHOT-%' OR doc_no LIKE 'ZZJY-SHOT-%'");
      int d3=st.executeUpdate("DELETE FROM qc_insp WHERE 单据编号 LIKE 'IJ-SHOT-%'");
      int d4=st.executeUpdate("DELETE FROM qc_insp_rec WHERE 单据编号 LIKE 'JYSJ-SHOT-%'");
      int d5=st.executeUpdate("DELETE FROM qc_self_insp_rec WHERE 单据编号 LIKE 'ZZJY-SHOT-%'");
      System.out.println("CLEANED detail="+d1+" status="+d2+" insp="+d3+" inspRec="+d4+" selfRec="+d5);
    }
  }
}
