import com.yinjia.mes.service.PagePanelRegistry;
import java.util.*;
class MobileRows {
    public static void main(String[] args) {
        Set<String> codes = new HashSet<>();
        for (var p : PagePanelRegistry.ALL) {
            if (!p.module().equals("手机扫码")) continue;
            if (!codes.add(p.code())) throw new IllegalStateException(p.code());
            System.out.print(p.code()+" "+p.name());
            for (var a : p.actions()) System.out.print(" "+a[0]+"="+a[1]);
            System.out.println();
        }
    }
}
