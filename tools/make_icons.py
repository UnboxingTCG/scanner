"""Genera los íconos de la app a partir del logo de la tienda UnboxingTCG en eBay.
Uso: python3 make_icons.py [url]"""
import io, sys, urllib.request
from PIL import Image, ImageDraw
URL = sys.argv[1] if len(sys.argv) > 1 else 'https://i.ebayimg.com/images/g/RqIAAeSwE8hrC8RC/s-l1600.webp'
req = urllib.request.Request(URL, headers={'User-Agent': 'Mozilla/5.0'})
logo = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=60).read())).convert('RGBA')
W, H = logo.size
# Recorta el círculo del logo (el fondo fuera del círculo queda transparente)
mask = Image.new('L', (W * 4, H * 4), 0)
ImageDraw.Draw(mask).ellipse([4, 4, W * 4 - 5, H * 4 - 5], fill=255)
mask = mask.resize((W, H), Image.LANCZOS)
circ = logo.copy(); circ.putalpha(mask)
# Color rojo del logo (borde interior del círculo)
red = logo.convert('RGB').getpixel((W // 2, int(H * 0.06)))
print('rojo del logo', red)
def save(img, size, path):
    img.resize((size, size), Image.LANCZOS).save(path, optimize=True)
save(circ, 192, 'icons/icon-192.png'); save(circ, 512, 'icons/icon-512.png'); save(circ, 96, 'icons/logo.png')
# Ícono "maskable" y de iPhone: fondo rojo completo con el logo al 84%
for size, path in [(512, 'icons/maskable-512.png'), (180, 'icons/apple-touch-icon.png')]:
    bg = Image.new('RGBA', (size, size), red + (255,))
    s = int(size * 0.84); c = circ.resize((s, s), Image.LANCZOS)
    bg.alpha_composite(c, ((size - s) // 2, (size - s) // 2)); bg.convert('RGB').save(path, optimize=True)
print('íconos listos')
