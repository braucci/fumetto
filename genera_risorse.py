#!/usr/bin/env python3
"""Disegna le icone e sintetizza il suono dell'app. Serve solo per modificarli: python3 genera_risorse.py  (richiede Pillow e NumPy)"""
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

QUI = Path(__file__).parent
K = 8                                                     # si disegna 8 volte più grande e si riduce: bordi netti
SCURO, BIANCO, ROSSO, BLU = "#20242a", "#ffffff", "#d3321d", "#1272b6"
FONT = next(p for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf", "/usr/share/fonts/TTF/DejaVuSansCondensed-Bold.ttf") if Path(p).exists())


def fumetto(lato, fondo, bordo, spessore):
    """un fumetto su una tela di 64 unità; prima la sagoma del bordo, poi quella interna"""
    s = lato*K/64; im = Image.new("RGBA", (lato*K, lato*K)); d = ImageDraw.Draw(im)
    for g, c in ((0, bordo), (spessore, fondo)):
        d.rounded_rectangle([(1 + g)*s, (3 + g)*s, (63 - g)*s, (52 - g)*s], radius=(15 - g)*s, fill=c)
        d.polygon([((12 + g*.9)*s, 44*s), ((12 + g*.9)*s, (63 - g*2.1)*s), ((31 - g*1.2)*s, 46*s)], fill=c)
    return im, d, s


def salva(im, lato, nome):
    p = QUI/"icone"/nome; p.parent.mkdir(parents=True, exist_ok=True); im.resize((lato, lato), Image.LANCZOS).save(p, optimize=True)


def barra(testo, nome):
    im, d, s = fumetto(64, ROSSO if testo else BIANCO, BIANCO if testo else SCURO, 3 if testo else 4.5)
    if testo:
        c = {1: 49, 2: 43}.get(len(testo), 26); d.text((32*s, 27.5*s), testo, font=ImageFont.truetype(FONT, int(c*s)), fill=BIANCO, anchor="mm")
    else:
        for x in (18, 32, 46): d.ellipse([(x - 4.5)*s, 23*s, (x + 4.5)*s, 32*s], fill=SCURO)
    salva(im, 64, f"barra/{nome}.png")


def suono():
    f = 44100; t = np.arange(int(.62*f))/f; y = np.zeros_like(t)
    for inizio, nota in ((0, 784.0), (.13, 1174.7)):      # sol e re: una quinta ascendente
        q = np.clip(t - inizio, 0, None); y += (t >= inizio)*np.minimum(q/.004, 1)*np.exp(-q/.13)*(np.sin(2*np.pi*nota*q) + .28*np.sin(4*np.pi*nota*q))
    y *= .55/abs(y).max(); y[-400:] *= np.linspace(1, 0, 400)
    (QUI/"suoni").mkdir(exist_ok=True)
    with wave.open(str(QUI/"suoni/avviso.wav"), "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(f); w.writeframes((y*32767).astype("<i2").tobytes())


barra("", "0")
for n in range(1, 100): barra(str(n), str(n))
barra("99+", "oltre")
for lato in (48, 128, 256):
    im, d, s = fumetto(lato, BLU, BIANCO, 3)
    for x in (18, 32, 46): d.ellipse([(x - 4.5)*s, 23*s, (x + 4.5)*s, 32*s], fill=BIANCO)
    salva(im, lato, f"fumetto-{lato}.png")
suono()
