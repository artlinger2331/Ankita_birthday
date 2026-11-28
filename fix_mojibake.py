import os

# Exact codepoint sequences found in the file (Windows-1252 mojibake)
# Format: (tuple of codepoints that form the bad sequence, correct replacement string)
REPLACEMENTS = [
    # ✦ U+2726 -> stored as: â(e2) œ(0153) ¦(a6)
    ((0x00e2, 0x0153, 0x00a6), "\u2726"),
    # ✨ U+2728 -> stored as: â(e2) œ(0153) ¨(a8)
    ((0x00e2, 0x0153, 0x00a8), "\u2728"),
    # ↺ U+21BA -> stored as: â(e2) †(2020) º(ba)
    ((0x00e2, 0x2020, 0x00ba), "\u21ba"),
    # 🕯️ U+1F56F U+FE0F -> stored as: ð(f0) Ÿ(0178) •(2022) ¯(af) ️(fe0f)
    ((0x00f0, 0x0178, 0x2022, 0x00af, 0xfe0f), "\U0001f56f\ufe0f"),
    # 🕯 U+1F56F (no VS16) -> stored as: ð(f0) Ÿ(0178) •(2022) ¯(af)
    ((0x00f0, 0x0178, 0x2022, 0x00af), "\U0001f56f"),
    # ✕ U+2715 -> stored as: â(e2) œ(0153) •(2022)
    ((0x00e2, 0x0153, 0x2022), "\u2715"),
    # ✔ U+2714 -> stored as: â(e2) œ(0153) "(201c)
    ((0x00e2, 0x0153, 0x201c), "\u2714"),
]

files = [
    r"C:\Users\Pritam Mondal\Desktop\Ankita_birthday\src\App.jsx",
    r"C:\Users\Pritam Mondal\Desktop\Ankita_birthday\src\components\BirthdayCake.jsx",
    r"C:\Users\Pritam Mondal\Desktop\Ankita_birthday\src\components\GalaxyScene.jsx",
    r"C:\Users\Pritam Mondal\Desktop\Ankita_birthday\src\components\Heart.jsx",
    r"C:\Users\Pritam Mondal\Desktop\Ankita_birthday\src\components\CakeKnife.jsx",
    r"C:\Users\Pritam Mondal\Desktop\Ankita_birthday\src\components\Candle.jsx",
]

for path in files:
    if not os.path.exists(path):
        print(f"SKIP: {path}")
        continue
    with open(path, "r", encoding="utf-8") as f:
        content = f.read()
    original = content
    for codepoints, good in REPLACEMENTS:
        bad_str = "".join(chr(cp) for cp in codepoints)
        content = content.replace(bad_str, good)
    if content != original:
        with open(path, "w", encoding="utf-8") as f:
            f.write(content)
        print(f"FIXED: {os.path.basename(path)}")
    else:
        print(f"OK: {os.path.basename(path)}")

print("Done.")
