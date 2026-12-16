import java.util.HashMap;
import java.util.Map;

/** 直接验证打包后的草稿尺寸取值和空值过滤。无需连接数据库。 */
class SpecSizeCheck {
    public static void main(String[] args) throws Exception {
        check(Map.of("产品编号", "A-55-02", "整体外径", "48.1±0.7", "整体内径", "21.3±0.5",
                "整体长度", "217±0.5", "产品整体尺寸", "旧尺寸",
                "炭棒外径", "47±0.5", "炭棒内径", "21.3±0.5", "炭棒长度", "217±0.5"),
                "产品整体尺寸：外径 48.1±0.7 / 内径 21.3±0.5 / 长度 217±0.5");
        check(Map.of("整体外径", " ", "整体长度", " 217±0.5mm ", "产品整体尺寸", "旧尺寸",
                "炭棒外径", "47±0.5"), "产品整体尺寸：长度 217±0.5mm");
        check(Map.of("产品整体尺寸", " 40*12*230 ", "炭棒外径", "35"), "40*12*230");
        check(Map.of("产品整体尺寸", " ", "炭棒外径", "47±0.5", "炭棒尺寸", "47*21.3*217"), null);
    }

    private static void check(Map<String, String> row, String expected) throws Exception {
        var service = Class.forName("com.yinjia.mes.service.ButtonService");
        var size = service.getDeclaredMethod("specSizeText", Map.class);
        var put = service.getDeclaredMethod("putIfVal", Map.class, String.class, Object.class);
        size.setAccessible(true);
        put.setAccessible(true);
        Map<String, Object> draft = new HashMap<>();
        put.invoke(null, draft, "整体规格参数", size.invoke(null, row));
        var wanted = expected == null ? Map.of() : Map.of("整体规格参数", expected);
        if (!draft.equals(wanted)) throw new AssertionError("expected " + wanted + ", got " + draft);
        System.out.println("PASS " + draft);
    }
}
