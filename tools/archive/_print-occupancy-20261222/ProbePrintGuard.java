import com.yinjia.mes.service.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.util.*;

public class ProbePrintGuard {
  public static void main(String[] args) throws Exception {
    String db = args.length > 0 ? args[0] : "HSDZ_MES";
    DriverManagerDataSource ds = new DriverManagerDataSource(
      "jdbc:sqlserver://127.0.0.1:1433;databaseName=" + db + ";encrypt=false;trustServerCertificate=true", "yinjia", "Yinjia@2026");
    JdbcTemplate jdbc = new JdbcTemplate(ds);
    BatchService batch = new BatchService(jdbc, null);
    FormNoService formNo = new FormNoService(jdbc, null);
    PuPrintService puPrint = new PuPrintService(jdbc, formNo, batch, null);
    PuLabelService puLabel = new PuLabelService(jdbc, formNo, batch, null);
    for (String po : new String[]{"YJ-20261023-05", "YJ-20261111-06", "YJ-20261110-03"}) {
      System.out.println("===== " + po + " / PuPrintService.quotas(无金额) =====");
      Map<String, Object> q = puPrint.quotas(po, "无金额");
      System.out.println("限额=" + q.get("限额") + " lines=" + ((List<?>) q.get("lines")).size());
      for (Object o : (List<?>) q.get("lines")) {
        Map<?, ?> r = (Map<?, ?>) o;
        System.out.println("line " + r.get("行号") + " id=" + r.get("采购订单行id") + " 订单=" + r.get("订单数量")
          + " 已送=" + r.get("已送数量") + " 已打印=" + r.get("已打印数量") + " 金蝶未入库=" + r.get("金蝶未入库数量")
          + " 占用=" + r.get("在途占用数量") + " 可用=" + r.get("可用数量") + " 完成=" + r.get("已完成")
          + " 占用满=" + r.get("占用满") + " 剩余可打=" + r.get("剩余可打") + " 单据=" + r.get("占用单据"));
      }
      System.out.println("----- PuLabelService.dialog -----");
      Map<String, Object> d = puLabel.dialog(po);
      for (Object o : (List<?>) d.get("lines")) {
        Map<?, ?> r = (Map<?, ?>) o;
        System.out.println("line " + r.get("行号") + " id=" + r.get("id") + " 订单=" + r.get("数量")
          + " 已送=" + r.get("已送数量") + " 已打印=" + r.get("已打印数量") + " 未生单=" + r.get("未生单预约")
          + " 金蝶未入库=" + r.get("金蝶未入库数量") + " 占用=" + r.get("在途占用数量") + " 可用=" + r.get("可用数量")
          + " 完成=" + r.get("已完成") + " 占用满=" + r.get("占用满") + " 剩余可打=" + r.get("剩余可打"));
      }
    }
  }
}
