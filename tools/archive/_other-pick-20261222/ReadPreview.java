import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.multi.qrcode.QRCodeMultiReader;
import javax.imageio.ImageIO;
import java.io.File;
import java.util.*;

class ReadPreview {
    public static void main(String[] args) throws Exception {
        var img = ImageIO.read(new File(args[0]));
        int width = img.getWidth(), height = img.getHeight();
        var source = new RGBLuminanceSource(width, height, img.getRGB(0, 0, width, height, null, 0, width));
        var bitmap = new BinaryBitmap(new HybridBinarizer(source));
        var matches = new QRCodeMultiReader().decodeMultiple(bitmap, Map.of(DecodeHintType.TRY_HARDER, true));
        var codes = Arrays.stream(matches).map(Result::getText).sorted().toList();
        System.out.println(codes);
        if (!codes.equals(List.of("0@YJ-KG-C12", "0@YJ-KG-C12", "0@YJ-SS-002", "0@YJ-SS-002")))
            throw new AssertionError("Unexpected preview codes");
    }
}
