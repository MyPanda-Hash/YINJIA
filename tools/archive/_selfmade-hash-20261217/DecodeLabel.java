import com.google.zxing.*;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import javax.imageio.ImageIO;
import java.io.File;

class DecodeLabel {
    public static void main(String[] args) throws Exception {
        var image = ImageIO.read(new File(args[0]));
        var bitmap = new BinaryBitmap(new HybridBinarizer(new BufferedImageLuminanceSource(image)));
        String text = new MultiFormatReader().decode(bitmap).getText();
        System.out.println(text);
        if (!"破碎料2##260925#800".equals(text)) throw new AssertionError(text);
    }
}
