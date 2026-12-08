#!/usr/bin/env python3
"""Juez de textos MOON (nace con U3M y el CVC, 8-dic-2026).
Revisa en papel, antes de diseñar, cada pantalla de una página:
  1. Título en 2 renglones o menos en un celular de 320 px (~17 letras por renglón).
  2. Texto principal en 3 renglones o menos (~26 letras por renglón).
  3. Ninguna palabra (ni su misma raíz) se repite en la misma pantalla,
     contando lo fijo que se ve en ella (por ejemplo el botón flotante de WhatsApp).
Uso: python3 juez-textos.py pantallas.json
pantallas.json = {"Nombre": {"titulo": "...", "textos": [...], "etiquetas": [...], "fijo": [...]}}
Los anchos son estimados; la medida real la da el juez de tamaños en el navegador."""
import json, re, sys, textwrap, collections
VACIAS = set("a de la el en y que por para con los las tu su sus es se no lo te un una al del más hoy todo".split())
p = json.load(open(sys.argv[1], encoding="utf-8"))
fallas = 0
for nombre, s in p.items():
    todo = [s["titulo"]] + s.get("textos", []) + s.get("etiquetas", []) + s.get("fijo", [])
    pal = [w.lower() for t in todo for w in re.findall(r"[a-záéíóúüñ]+", t, re.I) if w.lower() not in VACIAS and len(w) > 3]
    rep = {r: n for r, n in collections.Counter(w[:6] for w in pal).items() if n > 1}
    rt = len(textwrap.wrap(s["titulo"], 17))
    rx = [len(textwrap.wrap(t, 26)) for t in s.get("textos", [])] or [0]
    malo = []
    if rt > 2: malo.append(f"título en {rt} renglones")
    if max(rx) > 3: malo.append(f"texto en {max(rx)} renglones")
    if rep: malo.append(f"palabras repetidas {rep}")
    fallas += bool(malo)
    print(("FALLA " if malo else "OK    ") + nombre + ("  → " + "; ".join(malo) if malo else ""))
print(f"\n{len(p)} pantallas, {fallas} con falla")
sys.exit(1 if fallas else 0)
