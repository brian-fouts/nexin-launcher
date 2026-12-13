"""Review sheets for a batch of listing pictures (docs/art/game-listing.md "Review images"): each picture at 256, 128
and 96 px on the launcher card colour (#121212 with the card's 1px rgba(255,255,255,0.12) border, 4px radius), the
same sheet in greyscale, and the byte sizes (set total) with subject-vs-backdrop value contrast (centre vs corners).
Usage: python3 save.py ... then python3 review.py <listing dir> <out dir> <slug> [<slug> ...]. Needs Pillow."""
import os, sys
from PIL import Image, ImageDraw, ImageOps

CARD, BORDER, PAD = (18, 18, 18), (51, 51, 51), 16


def card(img: Image.Image, px: int) -> Image.Image:
    c = Image.new("RGB", (px + 2 * PAD, px + 2 * PAD), CARD)
    small = img.resize((px, px), Image.Resampling.LANCZOS)
    mask = Image.new("L", (px, px), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, px - 1, px - 1), 4, fill=255)
    c.paste(small, (PAD, PAD), mask)
    ImageDraw.Draw(c).rounded_rectangle((PAD - 1, PAD - 1, PAD + px, PAD + px), 5, outline=BORDER)
    return c


def lum(img: Image.Image, box) -> float:
    g = img.convert("L").crop(box)
    h = g.histogram()
    return sum(i * n for i, n in enumerate(h)) / max(1, sum(h)) / 255


def main():
    d, out, slugs = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(out, exist_ok=True)
    imgs = [Image.open(os.path.join(d, f"{s}.webp")).convert("RGB") for s in slugs]
    rows = [[card(i, px) for i in imgs] for px in (256, 128, 96)]
    W = sum(c.width for c in rows[0])
    H = sum(r[0].height for r in rows)
    sheet = Image.new("RGB", (W, H), CARD)
    y = 0
    for r in rows:
        x = 0
        for c, base in zip(r, rows[0]):
            sheet.paste(c, (x, y))
            x += base.width
        y += r[0].height
    sheet.save(os.path.join(out, "contact.png"))
    ImageOps.grayscale(sheet).save(os.path.join(out, "contact-grey.png"))
    total = 0
    for s, i in zip(slugs, imgs):
        n = os.path.getsize(os.path.join(d, f"{s}.webp"))
        total += n
        centre = lum(i, (80, 80, 176, 176))
        corners = sum(lum(i, b) for b in ((0, 0, 24, 24), (232, 0, 256, 24), (0, 232, 24, 256), (232, 232, 256, 256))) / 4
        print(f"{s}: {n} bytes, centre {centre:.2f}, corners {corners:.2f}, contrast {abs(centre - corners):.2f}")  # either way round: a dark silhouette on a light ground counts
    print(f"set: {total} bytes")


if __name__ == "__main__":
    main()
