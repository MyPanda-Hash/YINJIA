import com.yinjia.mes.service.*;
import java.util.List;
import java.util.Map;

/** 纯内存验证同编码两条子件、不同用量、仅配方版本变化。 */
class SheetCheck {
    static class Mix extends MixBomService {
        String version = "A";
        Mix() { super(null); }
        @Override public Doc of(String code) {
            return new Doc("M",code,"X","","",version,List.of(Map.of("标准用量",0.0644,"单位","kg")));
        }
    }
    public static void main(String[] args) {
        var mix = new Mix();
        var asm = new WorkOrderBomService(null) {
            @Override public Bom ofRow(Object id,String code) {
                return new Bom("标准BOM","B","1","",List.of(
                    Map.of("子件行id",11,"子件编码","X**TB","标准用量",1),
                    Map.of("子件行id",12,"子件编码","X**TB","标准用量",2)));
            }
        };
        var svc = new WoBomSheetService(null,asm,mix) {
            @Override public List<Line> lines(String no,int num) {
                return List.of(new Line(101,no,num,"P","F","",100));
            }
        };
        if (!Boolean.FALSE.equals(svc.preview("WO",1,101,"混料","").get("可打印"))) throw new AssertionError();
        var sheet = svc.preview("WO",1,101,"混料","12");
        var row = (Map<?,?>)((List<?>)sheet.get("明细")).getFirst();
        if (!"12.88".equals(row.get("应配量"))) throw new AssertionError(row);
        String token = sheet.get("预览标识").toString();
        svc.forPrint("WO",1,101,"混料","12",token);
        mix.version = "B";
        try {
            svc.forPrint("WO",1,101,"混料","12",token);
            throw new AssertionError("stale preview accepted");
        } catch (IllegalStateException expected) {
            System.out.println("PASS duplicate semi / 12.88 kg / stale version");
        }
    }
}
