"""Generates the OCR benchmark corpus for the FlashCard scan pipeline.

Creates vocabulary sheets in two templates (dash-separated lines and a
two-column table) in Russian and Kazakh, in clean, degraded ("bad phone
photo") and preprocessed variants, plus a ground_truth.json manifest.

Run:  python -I generate_corpus.py
Output: ./images/*.jpg and ./ground_truth.json
"""

import json
import os
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "images")
os.makedirs(OUT, exist_ok=True)

FONT_PATH = r"C:\Windows\Fonts\segoeui.ttf"
FONT_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"

# Realistic vocab like the app's starter decks.
RUSSIAN = [
    ("Hemostasis", "Гемостаз"),
    ("Inflammation", "Воспаление"),
    ("Resilience", "Устойчивость"),
    ("Muscle tissue", "Мышечная ткань"),
    ("Blood vessel", "Кровеносный сосуд"),
    ("Joint", "Сустав"),
    ("Fracture", "Перелом"),
    ("Breathing", "Дыхание"),
    ("Digestion", "Пищеварение"),
    ("Immunity", "Иммунитет"),
    ("Nerve cell", "Нервная клетка"),
    ("Skin", "Кожа"),
    ("Heart rate", "Пульс"),
    ("Treatment", "Лечение"),
]

KAZAKH = [
    ("Negotiation", "Келіссөз"),
    ("Agreement", "Келісім"),
    ("Meeting", "Кездесу"),
    ("Contract", "Келісімшарт"),
    ("Market", "Нарық"),
    ("Money", "Ақша"),
    ("Price", "Баға"),
    ("Trade", "Сауда"),
    ("Customer", "Тұтынушы"),
    ("Service", "Қызмет"),
    ("Quality", "Сапа"),
    ("Report", "Есеп"),
    ("Responsibility", "Жауапкершілік"),
    ("Deadline", "Мерзім"),
]


def render_template_a(pairs, title, path, font_size=34):
    """Template A: numbered 'term — translation' lines (the user's first template)."""
    font = ImageFont.truetype(FONT_PATH, font_size)
    tfont = ImageFont.truetype(FONT_BOLD, font_size + 8)
    pad = 60
    line_h = int(font_size * 1.9)
    w = 1200
    h = pad * 2 + line_h * (len(pairs) + 1)
    img = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(img)
    d.text((pad, pad - 18), title, font=tfont, fill=(20, 20, 20))
    y = pad + line_h
    for i, (term, tr) in enumerate(pairs, 1):
        d.text((pad, y), f"{i}. {term} — {tr}", font=font, fill=(15, 15, 15))
        y += line_h
    img.save(path, "JPEG", quality=95)
    return img


def render_template_b(pairs, title, path, font_size=34):
    """Template B: two-column table (term left, translation right) like a printed glossary."""
    font = ImageFont.truetype(FONT_PATH, font_size)
    tfont = ImageFont.truetype(FONT_BOLD, font_size + 8)
    pad = 60
    line_h = int(font_size * 1.9)
    w = 1200
    col2_x = 640
    h = pad * 2 + line_h * (len(pairs) + 2)
    img = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(img)
    d.text((pad, pad - 18), title, font=tfont, fill=(20, 20, 20))
    d.text((pad, pad + line_h), "Term", font=tfont, fill=(60, 60, 60))
    d.text((col2_x, pad + line_h), "Перевод", font=tfont, fill=(60, 60, 60))
    y = pad + line_h * 2
    for term, tr in pairs:
        d.text((pad, y), term, font=font, fill=(15, 15, 15))
        d.text((col2_x, y), tr, font=font, fill=(15, 15, 15))
        y += line_h
    d.line([(pad, pad + line_h * 2 - 14), (w - pad, pad + line_h * 2 - 14)], fill=(150, 150, 150), width=2)
    img.save(path, "JPEG", quality=95)
    return img


def degrade(img, seed):
    """Simulate a poor-quality phone photo: low res, blur, noise, tilt, low contrast."""
    rng = random.Random(seed)
    small = img.resize((img.width // 2, img.height // 2), Image.LANCZOS)
    small = small.filter(ImageFilter.GaussianBlur(radius=rng.uniform(0.9, 1.4)))
    small = Image.effect_noise(small.size, 28).convert("L").point(lambda p: p)
    # Blend noise at ~22% over a contrast-reduced copy.
    base = img.resize((img.width // 2, img.height // 2), Image.LANCZOS)
    base = ImageOps.autocontrast(base, cutoff=(1, 12))  # crush contrast like dim lighting
    noise = Image.effect_noise(base.size, 26).convert("RGB")
    mixed = Image.blend(base, noise, 0.22)
    mixed = mixed.filter(ImageFilter.GaussianBlur(radius=rng.uniform(1.0, 1.5)))
    tilted = mixed.rotate(rng.uniform(-2.0, 2.0), expand=True, fillcolor=(235, 235, 235))
    # Downscale + JPEG artifacts, then upscale again (blurry phone shot feel).
    q = rng.randint(28, 40)
    tmp = os.path.join(OUT, "_tmp.jpg")
    tilted.save(tmp, "JPEG", quality=q)
    reloaded = Image.open(tmp)
    final = reloaded.resize((reloaded.width * 2, reloaded.height * 2), Image.BILINEAR)
    os.remove(tmp)
    return final


def preprocess(img):
    """Stands in for the in-app canvas preprocessing: upscale, grayscale, gentle contrast.

    Hard binarization is deliberately NOT applied — Tesseract binarizes internally
    and performs worse on pre-thresholded blurry photos.
    """
    gray = ImageOps.grayscale(img)
    gray = ImageOps.autocontrast(gray, cutoff=1)
    gray = gray.resize((gray.width * 2, gray.height * 2), Image.LANCZOS)
    gray = gray.filter(ImageFilter.UnsharpMask(radius=2, percent=80, threshold=2))
    return gray.convert("RGB")


def main():
    rng = random.Random(7)
    manifest = []

    def emit(name, pairs, template, variant, img):
        path = os.path.join(OUT, f"{name}.jpg")
        img.save(path, "JPEG", quality=95)
        manifest.append(
            {
                "name": name,
                "template": template,
                "variant": variant,
                "pairs": [{"term": t, "translation": tr} for t, tr in pairs],
            }
        )

    suites = [
        ("ru", RUSSIAN, "Unit 4 · Medical terms", render_template_a, "A"),
        ("kz", KAZAKH, "Business Kazakh · 2-сабақ", render_template_a, "A"),
        ("ru2", RUSSIAN[2:], "Unit 7 · Glossary", render_template_b, "B"),
        ("kz2", KAZAKH[3:], "Әдістер терминдері", render_template_b, "B"),
    ]

    for key, pairs, title, renderer, template in suites:
        clean = renderer(pairs, title, os.path.join(OUT, f"{key}-clean-raw.jpg"))
        emit(f"{key}-clean", pairs, template, "clean", clean)
        for n in range(2):
            degraded = degrade(clean, seed=rng.random())
            emit(f"{key}-bad{n}", pairs, template, "bad", degraded)
            emit(f"{key}-bad{n}-pre", pairs, template, "bad-preprocessed", preprocess(degraded))

    with open(os.path.join(HERE, "ground_truth.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print(f"wrote {len(manifest)} images to {OUT}")


if __name__ == "__main__":
    main()
