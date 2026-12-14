import com.yinjia.mes.service.*;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.lang.reflect.*;
import java.sql.*;
import java.util.*;

/** 两个开发账套只读。框标夹具仅替换本连接 SELECT 中的两个空表为派生表。 */
public class TraceReadCheck {
    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    static Map<String,Object> search(ProductionTraceService s, String value, int line) {
        return s.search(new ProductionTraceService.Lookup(value, "", "", line, 1));
    }

    static List<?> list(Map<String,Object> data, String field) {
        return (List<?>)data.get(field);
    }

    static long first(Map<String,Object> result) {
        return ((Number)((Map<?,?>)list(result,"rows").getFirst()).get("行id")).longValue();
    }

    static Connection fixture(Connection real) {
        return (Connection)Proxy.newProxyInstance(TraceReadCheck.class.getClassLoader(),
                new Class<?>[]{Connection.class}, (proxy,method,values) -> {
            if (method.getName().equals("prepareStatement")) {
                String sql = (String)values[0];
                String normalized = sql.stripLeading().toUpperCase(Locale.ROOT);
                check(normalized.startsWith("SELECT") || normalized.startsWith("WITH"),"Only SELECT");
                values[0]=sql.replace("dbo.wo_carb_batch b", """
                    (SELECT N'GD-2026-11-0002' 工单号,1 工单行号,N'TRACE-LOT' 批次号,
                     N'PL2612080001' 配料批次号,CAST('20261208' AS date) 灌料日期,'N' asp_cancel) b""")
                    .replace("dbo.wo_frame_label f","""
                    (SELECT N'FLFIX' 单据编号,N'TRACE-LOT' 批次号,N'PL2612080001' 混料单号,
                     N'QC' asp_user1,N'A-54-08|TRACE-LOT' 二维码内容,x.cancel asp_cancel
                     FROM (VALUES ('N'),('N'),('Y')) x(cancel)) f""");
            }
            try { return method.invoke(real,values); }
            catch (InvocationTargetException e) { throw e.getCause(); }
        });
    }

    static ProductionTraceService service(JdbcTemplate db, boolean allow) {
        var board = new ScheduleBoardService(db);
        return new ProductionTraceService(db,board,new ProcessTaskService(db,board),
                new PanelPermissionService(db,null){
                    @Override public boolean hasAnyPerm(String panel,String... words){return allow;}
                });
    }

    public static void main(String[] args) throws Exception {
        var yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application.yml"));
        var props = Objects.requireNonNull(yaml.getObject());
        for(String prefix:List.of("spring.datasource.","yinjia.test-datasource.")) {
            String url = props.getProperty(prefix+"url");
            check(url.startsWith("jdbc:sqlserver://localhost:"),"Local only");
            try(var raw = DriverManager.getConnection(url,props.getProperty(prefix+"username"),props.getProperty(prefix+"password"))) {
                var db = new JdbcTemplate(new SingleConnectionDataSource(raw,true));
                String name = db.queryForObject("SELECT DB_NAME()",String.class);
                var s = service(db,true);
                check(list(search(s,"NO-TRACE-DOES-NOT-EXIST",0),"rows").isEmpty(),"unknown");
                check(!list(search(s,"",0),"rows").isEmpty(),"recent");
                if ("HSDZ_MES_TEST".equals(name)) {
                    var simulated = new JdbcTemplate(new SingleConnectionDataSource(fixture(raw),true));
                    var framed = service(simulated,true);
                    var hidden = service(simulated,false);
                    long id = first(search(s,"HL1",0));
                    for(String key:List.of("PL2612080001","A-54-08|20261208|12.77","FLFIX","TRACE-LOT","A-54-08|TRACE-LOT")) {
                        check(first(search(framed,key,0))==id,key);
                        check(list(search(hidden,key,0),"rows").isEmpty(),"restricted "+key);
                    }
                    var data=framed.detail(id);
                    check(list(data,"混料记录").size()==2 && list(data,"半成品称重").size()==1,"mix");
                    var docs = list(data,"灌料记录");
                    check(docs.size()==1 && "2".equals(((Map<?,?>)docs.getFirst()).get("框数").toString()),"frames");
                    check(!hidden.detail(id).containsKey("灌料记录"),"hidden detail");
                } else {
                    var order=search(s,"GD-2026-10-0228",0);
                    check(list(order,"rows").size()>1,"multiple");
                    var line=search(s,"GD-2026-10-0228",1);
                    check(list(line,"rows").size()==1,"unique");
                    check(list(s.detail(first(line)),"报工记录").size()==4,"reports");
                    var material=s.search(new ProductionTraceService.Lookup("0@T361@20261014","T361","20261014",0,1));
                    check(first(material)==first(search(s,"GD-2026-09-0005",1)),"material");
                    var receipt=search(s,"FI-2026-11-0010",0);
                    var box=(Map<?,?>)list(s.detail(first(receipt)),"成品打码").getFirst();
                    check(first(search(s,box.get("箱码").toString(),0))==first(receipt),"carton");
                }
                System.out.println("PASS "+name);
            }
        }
    }
}
