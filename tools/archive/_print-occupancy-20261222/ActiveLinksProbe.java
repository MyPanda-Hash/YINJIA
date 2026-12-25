import java.sql.*;
public class probe {
  static String url = "jdbc:sqlserver://127.0.0.1:1433;databaseName=HSDZ_MES;encrypt=false;loginTimeout=10";
  public static void main(String[] a) throws Exception {
    try (Connection c = DriverManager.getConnection(url, "yinjia", "Yinjia@2026")) {
      String[] pos = {"YJ-20261110-03","YJ-20261109-03","YJ-20261105-01","YJ-20261013-01","YJ-20261005-01"};
      for (String po : pos) {
        System.out.println("== "+po);
        try (PreparedStatement ps=c.prepareStatement("SELECT id,行号,物料编码,数量,行未执行数量 FROM bl_pu_order WHERE 单据编号=? AND ISNULL(asp_cancel,'N')<>'Y' ORDER BY id")) { ps.setString(1,po); try(ResultSet rs=ps.executeQuery()){ while(rs.next()) System.out.println(" line id="+rs.getInt(1)+" no="+rs.getString(2)+" "+rs.getString(3)+" qty="+rs.getObject(4)+" un="+rs.getObject(5)); } }
        try (PreparedStatement ps=c.prepareStatement("SELECT source_line_key,target_form_no,linked_quantity FROM form_flow_link WHERE source_panel_code='PU_ORDER' AND source_form_no=? AND link_status='ACTIVE'")) { ps.setString(1,po); try(ResultSet rs=ps.executeQuery()){ while(rs.next()) System.out.println(" link "+rs.getString(1)+" -> "+rs.getString(2)+" q="+rs.getObject(3)); } }
      }
    }
  }
}
