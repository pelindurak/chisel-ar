import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
T, G = 128, 8
FONT = "C:/Windows/Fonts/ARLRDBD.TTF"
INK = (52, 62, 98, 255)
img = Image.new("RGBA", (T*G, T*G), (255, 255, 255, 255))

def base(bevel=True):
    t = Image.new("RGBA", (T, T), (255, 255, 255, 255))
    if bevel:
        d = ImageDraw.Draw(t)
        for i in range(14):           # soft rounded edge shading
            v = int(196 + (255-196) * (i/13)**0.6)
            d.rounded_rectangle([i, i, T-1-i, T-1-i], radius=max(2, 22-i), outline=(v, v, min(255, v+6), 255), width=1)
    return t

def tile(n, style):
    t = base()
    d = ImageDraw.Draw(t)
    s = str(n)
    size = 64 if len(s) == 1 else 48
    if style == 0: size += 8
    f = ImageFont.truetype(FONT, size)
    d.text((T/2, T/2+2), s, font=f, fill=INK, anchor="mm")
    if style == 1:
        d.ellipse([22, 22, T-23, T-23], outline=INK, width=8)
    elif style == 2:
        d.rounded_rectangle([22, 22, T-23, T-23], radius=10, outline=INK, width=8)
    return t

def put(t, idx):
    img.paste(t, ((idx % G)*T, (idx // G)*T))

for n in range(13):
    for style in range(3):
        put(tile(n, style), n*3 + style)
put(base(True), 39)
put(base(False), 40)
img.save(sys.argv[1])
