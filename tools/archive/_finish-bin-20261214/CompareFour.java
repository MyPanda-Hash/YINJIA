import java.util.*;
import java.nio.file.Path;

/** 与已有四单检查器同一基线，只汇总字段属性差异，不输出业务数据。 */
public class CompareFour {
    public static void main(String[] args) throws Exception {
        var baseline=FourDocAudit.readTsv(Path.of("fourdoc-baseline.tsv"));
        var changes=new TreeMap<String,Integer>();
        for (var r:FourDocAudit.readDb("HSDZ_MES_TEST")) {
            var b=FourDocAudit.match(baseline,r);
            if(b==null || FourDocAudit.sameContent(b,r)) continue;
            for(String name:List.of("width","flags","type","refPanel","refField","displayField","refFilter","dictSql","labelEn","colGroup","alias")) {
                var field=r.getClass().getDeclaredField(name);
                if(!Objects.toString(field.get(b),"").equals(Objects.toString(field.get(r),"")))
                    changes.merge(r.panel+"."+name,1,Integer::sum);
            }
        }
        System.out.println(changes);
    }
}
