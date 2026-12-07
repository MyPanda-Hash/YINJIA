import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

public class Enc {
    public static void main(String[] a) throws Exception {
        String s = new String(Files.readAllBytes(Path.of(a[0])), StandardCharsets.UTF_8);
        System.out.println("chars=" + s.length() + " has_检验结论=" + s.contains("检验结论")
                + " has_检验意见=" + s.contains("检验意见") + " has_视图=" + s.contains("视图"));
        System.out.println("first20=" + s.substring(0, 20).replace("\n", "\\n"));
        for (int i = 0; i < 20; i++) System.out.print(Integer.toHexString(s.charAt(i)) + " ");
        System.out.println();
    }
}
