import com.yinjia.mes.service.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.*;

public class ProbeReprint {
  public static void main(String[] args) throws Exception {
    String db = args.length > 0 ? args[0] : "HSDZ_MES";
    DriverManagerDataSource ds = new DriverManagerDataSource(
      "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true", "yinjia", "Yinjia@2026");
    JdbcTemplate jdbc = new JdbcTemplate(ds);
    BatchService batch = new BatchService(jdbc, null);
    FormNoService formNo = new FormNoService(jdbc, null);
    PuPrintService svc = new PuPrintService(jdbc, formNo, batch, null);
    List<Map<String,Object>> heads = jdbc.queryForList(
      "SELECT TOP 20 [单据编号] docNo, ISNULL([采购订单号],N'') orderNo, ISNULL([供应商编码],N'') supplierCode,"
      + " ISNULL([合并批次],N'') mergeBatch, ISNULL([打印次数],0) cnt, ISNULL([行数],0) lines"
      + " FROM bd_pu_print WHERE [打印版式]=N'无金额' AND ISNULL(asp_cancel,'N')<>'Y'"
      + " ORDER BY CASE WHEN ISNULL([合并批次],N'')=N'' THEN 1 ELSE 0 END, [单据编号] DESC");
    System.out.println("无金额记录数(前20)=" + heads.size());
    for (Map<String,Object> h : heads) System.out.println("  " + h);
    // find a merged group with >=2 docs
    Map<String, List<String>> groups = new LinkedHashMap<>();
    for (Map<String,Object> h : heads) {
      String mb = String.valueOf(h.get("mergeBatch"));
      if (!mb.isEmpty()) groups.computeIfAbsent(mb, k -> new ArrayList<>()).add(String.valueOf(h.get("docNo")));
    }
    List<String> pick = null;
    for (List<String> g : groups.values()) if (g.size() > 1) { pick = g; break; }
    if (pick == null && !heads.isEmpty()) pick = List.of(String.valueOf(heads.get(0).get("docNo")));
    if (pick == null) { System.out.println("没有可用记录"); return; }
    System.out.println("测试补打组=" + pick);
    TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
    final List<String> docNos = pick;
    tx.execute(status -> {
      try {
        Map<String,Object> res = svc.reprintDeliveryNote(docNos, "probe", 2, null);
        System.out.println("reprint 结果: 版式=" + res.get("打印版式") + " 单据编号s=" + res.get("单据编号s")
          + " 供应商=" + res.get("供应商") + " 行数=" + res.get("行数") + " 数量合计=" + res.get("数量合计")
          + " 赠品合计=" + res.get("赠品合计") + " 本次份数=" + res.get("本次份数"));
        Object ls = res.get("lines");
        if (ls instanceof List<?> list) {
          for (Object o : list) {
            Map<?,?> l = (Map<?,?>) o;
            System.out.println("  line 来源订单号=" + l.get("来源订单号") + " 物料=" + l.get("物料编码")
              + " 数量=" + l.get("数量") + " 赠品=" + l.get("赠品数量") + " 备注=" + l.get("备注"));
          }
        }
        Integer after = jdbc.queryForObject("SELECT ISNULL([打印次数],0) FROM bd_pu_print WHERE [单据编号]=?", Integer.class, docNos.get(0));
        System.out.println("组内首个记录打印次数(事务内)=" + after);
      } catch (Exception e) {
        System.out.println("reprint 异常: " + e.getClass().getSimpleName() + ": " + e.getMessage());
      }
      status.setRollbackOnly();
      return null;
    });
    Integer restored = jdbc.queryForObject("SELECT ISNULL([打印次数],0) FROM bd_pu_print WHERE [单据编号]=?", Integer.class, docNos.get(0));
    System.out.println("回滚后打印次数=" + restored);
  }
}
