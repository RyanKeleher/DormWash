import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.Set;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.util.Iterator;

/**
 * CWE-434 mitigation for DormWash maintenance-report image attachments.
 * Only .jpg and .img filenames containing valid JPEG image data are accepted.
 * Call validate before saving any uploaded attachment.
 */
public final class MaintenanceUploadValidator {
    private static final Set<String> ALLOWED_EXTENSIONS = Set.of("jpg", "img");
    private static final long MAX_FILE_SIZE = 5L * 1024 * 1024; // 5 MiB

    private MaintenanceUploadValidator() {}

    public static void validator(String originalFilename, byte[] contents) throws IOException {
        if (originalFilename == null || originalFilename.isBlank()) {
            throw new IllegalArgumentException("A filename is required.");
        }
        // Do not accept directory components, control characters, or misleading names.
        if (originalFilename.contains("/") || originalFilename.contains("\\") ||
                originalFilename.chars().anyMatch(c -> c < 32 || c == 127)) {
            throw new IllegalArgumentException("Invalid filename.");
        }
        int dot = originalFilename.lastIndexOf('.');
        if (dot <= 0 || dot == originalFilename.length() - 1) {
            throw new IllegalArgumentException("Only .jpg and .img attachments are allowed.");
        }
        String extension = originalFilename.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new IllegalArgumentException("Only .jpg and .img attachments are allowed.");
        }
        if (contents == null || contents.length == 0 || contents.length > MAX_FILE_SIZE) {
            throw new IllegalArgumentException("Attachment must be between 1 byte and 5 MiB.");
        }
        // Verify the JPEG signature and end-of-image marker before decoding.
        if (contents.length < 4 || (contents[0] & 0xff) != 0xff ||
                (contents[1] & 0xff) != 0xd8 ||
                (contents[contents.length - 2] & 0xff) != 0xff ||
                (contents[contents.length - 1] & 0xff) != 0xd9) {
            throw new IllegalArgumentException("Attachment must contain a JPEG image.");
        }
        try (ImageInputStream stream = ImageIO.createImageInputStream(new ByteArrayInputStream(contents))) {
            if (stream == null) throw new IllegalArgumentException("Invalid image data.");
            Iterator<ImageReader> readers = ImageIO.getImageReaders(stream);
            if (!readers.hasNext()) throw new IllegalArgumentException("Invalid JPEG image.");
            ImageReader reader = readers.next();
            try {
                if (!"JPEG".equalsIgnoreCase(reader.getFormatName())) {
                    throw new IllegalArgumentException("Only JPEG image data is allowed.");
                }
                reader.setInput(stream, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || (long) width * height > 20_000_000L) {
                    throw new IllegalArgumentException("Image dimensions are invalid or too large.");
                }
                if (reader.read(0) == null) {
                    throw new IllegalArgumentException("JPEG could not be decoded.");
                }
            } finally {
                reader.dispose();
            }
        } catch (IOException ex) {
            throw new IllegalArgumentException("Invalid or damaged JPEG image.", ex);
        }
    }
}
