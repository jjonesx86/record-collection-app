"""Makes public/og-image.png (1200x630), the picture shown when someone shares
a vinyly.ai link. Run: python3 scripts/og-image.py  (needs Pillow + Inter font)."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H = 1200, 630
BG, ACCENT, GOLD, TEXT, MUTED = (26, 26, 46), (91, 184, 255), (245, 166, 35), (255, 255, 255), (190, 190, 205)
img = Image.new('RGB', (W, H), BG)
d = ImageDraw.Draw(img)
# soft glow behind the logo
glow = Image.new('RGB', (W, H), BG)
ImageDraw.Draw(glow).ellipse((760, 90, 1160, 490), fill=(45, 80, 120))
img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(90)), 0.9)
d = ImageDraw.Draw(img)
logo = Image.open('assets/logo-web.jpg').convert('RGB').resize((340, 340))
mask = Image.new('L', logo.size, 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, 340, 340), 70, fill=255)
img.paste(logo, (790, 145), mask)
F = '/usr/share/fonts/opentype/inter/Inter-%s.otf'
big, mid, small = ImageFont.truetype(F % 'ExtraBold', 92), ImageFont.truetype(F % 'Bold', 44), ImageFont.truetype(F % 'Medium', 30)
d.text((80, 120), 'Vinyly', font=big, fill=TEXT)
d.text((80, 250), 'Your record collection,', font=mid, fill=TEXT)
d.text((80, 305), 'shared with your people.', font=mid, fill=TEXT)
for i, (t, c) in enumerate([('Scan barcodes', ACCENT), ('Wish lists', GOLD), ('Family & friends', ACCENT)]):
    y = 400 + i * 44
    d.ellipse((82, y + 10, 96, y + 24), fill=c)
    d.text((110, y), t, font=small, fill=MUTED)
d.text((80, 548), 'vinyly.ai', font=small, fill=ACCENT)
img.save('public/og-image.png', optimize=True)
