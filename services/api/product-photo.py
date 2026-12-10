"""Make a metadata-free JPEG preview for private review. Keep the original upstream."""
import io
import sys
import struct
import warnings
from PIL import Image, ImageOps, features

Image.MAX_IMAGE_PIXELS = 12_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)
expected = sys.argv[1]
if not features.check_codec("jpg") or not features.check({"JPEG": "jpg", "PNG": "zlib", "WEBP": "webp"}[expected]):
    sys.exit(69)  # API host is missing a required codec.
raw = sys.stdin.buffer.read(4 * 1024 * 1024 + 1)
if len(raw) > 4 * 1024 * 1024:
    sys.exit(65)
formats = ("JPEG", "PNG", "WEBP")
try:
    with Image.open(io.BytesIO(raw), formats=formats) as header:
        if header.format != expected:
            sys.exit(66)
        if getattr(header, "n_frames", 1) != 1:
            sys.exit(68)
        header.verify()
    with Image.open(io.BytesIO(raw), formats=(expected,)) as src:
        src.load()
        image = ImageOps.exif_transpose(src).convert("RGBA")
        image.thumbnail((1800, 1800), Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", image.size, "white")
        canvas.paste(image, mask=image.getchannel("A"))
except (Image.DecompressionBombError, Image.DecompressionBombWarning):
    sys.exit(67)
except (OSError, ValueError, SyntaxError, EOFError, struct.error):
    sys.exit(65)

# Write the header only after encoding succeeds. Encoder/pipe failures are host errors.
preview = io.BytesIO()
canvas.save(preview, format="JPEG", quality=90)
sys.stdout.buffer.write(struct.pack(">II", *canvas.size))
sys.stdout.buffer.write(preview.getbuffer())
