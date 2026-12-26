import java.sql.*;
public class SetupShotData {
  public static void main(String[] a) throws Exception {
    String url="jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES_TEST;encrypt=false;trustServerCertificate=true";
    try(Connection c=DriverManager.getConnection(url,"yinjia","Yinjia@2026")){
      c.setAutoCommit(false);
      try(Statement st=c.createStatement()){
        // cleanup any previous shot rows
        st.executeUpdate("DELETE FROM qc_catalog_detail WHERE 检验单号 LIKE 'IJ-SHOT-%'");
        st.executeUpdate("DELETE FROM yj_doc_status WHERE doc_no LIKE 'IJ-SHOT-%' OR doc_no LIKE 'JYSJ-SHOT-%' OR doc_no LIKE 'ZZJY-SHOT-%'");
        st.executeUpdate("DELETE FROM qc_insp WHERE 单据编号 LIKE 'IJ-SHOT-%'");
        st.executeUpdate("DELETE FROM qc_insp_rec WHERE 单据编号 LIKE 'JYSJ-SHOT-%'");
        st.executeUpdate("DELETE FROM qc_self_insp_rec WHERE 单据编号 LIKE 'ZZJY-SHOT-%'");
      }
      // external catalog rows (head JYML-2026-09-0001)
      insertCat(c,"JYML-2026-09-0001","原材料","HP-12","HP-12","20261226-01",175,"个","IJ-SHOT-E01","JYSJ-SHOT-E01");
      insertCat(c,"JYML-2026-09-0001","原材料","HP-14","HP-14","20261226-02",260,"个","IJ-SHOT-E02","JYSJ-SHOT-E02");
      insertCat(c,"JYML-2026-09-0001","矿化料","方解石（20-40目）","XC-2040","20261226-03",195,"kg","IJ-SHOT-E03","JYSJ-SHOT-E03");
      // self catalog rows (head ZJML-2026-12-0001)
      insertCat(c,"ZJML-2026-12-0001","自制材料","TS58-30","TS58-30","261221",9.5,"个","IJ-SHOT-S01","ZZJY-SHOT-S01");
      insertCat(c,"ZJML-2026-12-0001","自制材料","TS34-30","TS34-30","20261226-01",79,"个","IJ-SHOT-S02","ZZJY-SHOT-S02");
      insertCat(c,"ZJML-2026-12-0001","自制材料","TS58-30","TS58-30","20261226-02",20,"个","IJ-SHOT-S03","ZZJY-SHOT-S03");
      // docs + statuses
      extDoc(c,"IJ-SHOT-E01","JYSJ-SHOT-E01",true,true);
      extDoc(c,"IJ-SHOT-E02","JYSJ-SHOT-E02",false,false);
      extDoc(c,"IJ-SHOT-E03","JYSJ-SHOT-E03",true,false);
      selfDoc(c,"IJ-SHOT-S01","ZZJY-SHOT-S01",true,true);
      selfDoc(c,"IJ-SHOT-S02","ZZJY-SHOT-S02",false,false);
      selfDoc(c,"IJ-SHOT-S03","ZZJY-SHOT-S03",true,false);
      c.commit();
      System.out.println("SETUP-OK");
    }
  }
  static void insertCat(Connection c,String head,String cat,String name,String code,String batch,double qty,String unit,String insp,String rec) throws Exception {
    try(PreparedStatement ps=c.prepareStatement("INSERT INTO qc_catalog_detail(单据编号,检测物料类别,物料名称,物料编码,规格型号,批次号,数量,计量单位,检验状态,是否合格,检验单号,检验数据记录单号,asp_user1,asp_time1,asp_cancel) VALUES (?,?,?,?,?,?,?,?,N'正在检验中',NULL,?,?,N'shot',GETDATE(),'N')")){
      ps.setString(1,head);ps.setString(2,cat);ps.setString(3,name);ps.setString(4,code);ps.setString(5,"");ps.setString(6,batch);ps.setDouble(7,qty);ps.setString(8,unit);ps.setString(9,insp);ps.setString(10,rec);ps.executeUpdate();
    }
  }
  static void extDoc(Connection c,String insp,String rec,boolean iOk,boolean rOk) throws Exception {
    try(PreparedStatement ps=c.prepareStatement("INSERT INTO qc_insp(单据编号,单据状态) VALUES (?,N'已审核')")){ps.setString(1,insp);ps.executeUpdate();}
    try(PreparedStatement ps=c.prepareStatement("INSERT INTO qc_insp_rec(单据编号) VALUES (?)")){ps.setString(1,rec);ps.executeUpdate();}
    status(c,"QC_INSP",insp,iOk);
    status(c,"QC_INSP_REC",rec,rOk);
  }
  static void selfDoc(Connection c,String insp,String rec,boolean iOk,boolean rOk) throws Exception {
    try(PreparedStatement ps=c.prepareStatement("INSERT INTO qc_insp(单据编号,单据状态) VALUES (?,N'已审核')")){ps.setString(1,insp);ps.executeUpdate();}
    try(PreparedStatement ps=c.prepareStatement("INSERT INTO qc_self_insp_rec(单据编号,来源单号,检验结论) VALUES (?,N'IJ-SHOT',N'合格')")){ps.setString(1,rec);ps.executeUpdate();}
    status(c,"QC_INSP",insp,iOk);
    status(c,"QC_SELF_INSP_REC",rec,rOk);
  }
  static void status(Connection c,String panel,String doc,boolean approved) throws Exception {
    try(PreparedStatement ps=c.prepareStatement("INSERT INTO yj_doc_status(panel_code,doc_no,shr,shsj,canceled,saved,update_at) VALUES (?,?,?,?, 'N','Y',GETDATE())")){
      ps.setString(1,panel);ps.setString(2,doc); if(approved){ps.setString(3,"管理员");ps.setTimestamp(4,new Timestamp(System.currentTimeMillis()));} else {ps.setNull(3,Types.NVARCHAR);ps.setNull(4,Types.TIMESTAMP);} ps.executeUpdate();
    }
  }
}
