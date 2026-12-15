"""Encabezado de marca de Jc-System para documentos (propuestas, manuales, PDF).

Logo plateado sobre el azul marino de la marca, con el lema del sitio, el contacto y la franja cian a
violeta. Mide 1344 x 288 px: llena el ancho de un documento a doble resolución.

Uso (desde la raíz del repositorio):
    python3 docs/marca/encabezado.py docs/marca/encabezado-jc-system.png
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parents[2]
LOGO = RAIZ / "sitio" / "img" / "logo-jc.png"
SALIDA = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name("encabezado-jc-system.png")

# Colores de sitio/estilos.css.
FONDO_1 = (7, 24, 51)  # #071833
FONDO_2 = (10, 33, 71)  # #0a2147
CIAN = (76, 195, 255)  # #4cc3ff
VIOLETA = (109, 124, 255)  # #6d7cff
TEXTO = (230, 235, 242)  # #e6ebf2
SUAVE = (154, 166, 184)  # #9aa6b8

W, H = 1344, 288


def fuente(peso: str, tam: int) -> ImageFont.FreeTypeFont:
    """Inter si está instalada (es la letra del sitio); si no, DejaVu Sans."""
    candidatas = [
        f"/usr/share/fonts/opentype/inter/Inter-{peso}.otf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
        if peso == "Bold"
        else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for ruta in candidatas:
        if Path(ruta).exists():
            return ImageFont.truetype(ruta, tam)
    return ImageFont.load_default(tam)


def mezcla(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


img = Image.new("RGB", (W, H), FONDO_1)
d = ImageDraw.Draw(img)
for x in range(W):
    d.line([(x, 0), (x, H)], fill=mezcla(FONDO_1, FONDO_2, x / W))

# Brillo cian tenue arriba a la derecha, como en el sitio.
brillo = Image.new("L", (W, H), 0)
bd = ImageDraw.Draw(brillo)
for r in range(260, 0, -4):
    bd.ellipse([W - 200 - r, -60 - r, W - 200 + r, -60 + r], fill=int(38 * (1 - r / 260)))
img.paste(Image.new("RGB", (W, H), CIAN), (0, 0), brillo)
d = ImageDraw.Draw(img)

logo = Image.open(LOGO).convert("RGBA")
alto = 168
logo = logo.resize((round(logo.width * alto / logo.height), alto), Image.LANCZOS)
img.paste(logo, (64, (H - 10 - alto) // 2), logo)

x = 64 + logo.width + 40
d.text((x, 78), "Jc-System", font=fuente("Bold", 76), fill=(255, 255, 255))
d.text((x + 2, 176), "Su socio tecnológico para el crecimiento inteligente", font=fuente("Regular", 28), fill=SUAVE)

chico = fuente("Medium", 24)
for i, linea in enumerate(["Roatán, Islas de la Bahía", "jcsystemhn.com"]):
    ancho = d.textlength(linea, font=chico)
    d.text((W - 64 - ancho, 100 + i * 38), linea, font=chico, fill=TEXTO if i else SUAVE)

for xx in range(W):
    d.line([(xx, H - 10), (xx, H)], fill=mezcla(CIAN, VIOLETA, xx / W))

img.save(SALIDA, optimize=True)
print(SALIDA, img.size)
