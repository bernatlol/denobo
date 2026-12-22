"""Cambiar la rejilla de compases de una canción sin estropear los mashups que ya la usan.

Los trozos de un mashup apuntan a compases de la canción. Si la canción se vuelve a medir, «el compás 40»
pasa a ser otro sitio. Por eso cada canción guarda todas las rejillas que ha tenido (`rejillas.json`) y
cada mashup apunta con cuál se hizo (`rejillas`: canción → número; sin apuntar, la 0). Al abrir o guardar
un mashup hecho con una rejilla vieja, se pasa a la de ahora: cada trozo sigue sonando desde el mismo segundo.
"""

from __future__ import annotations

import copy
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np

from . import analizar, audio, config

Rejilla = dict[str, Any]  # {"tempo": float, "compases": [segundos]}


def _segundos(compases: np.ndarray, x: float) -> float:
    """Igual que `segundosDeCompas` en app/src/musica/rejilla.ts."""
    n = len(compases)
    if x <= 0:
        return float(compases[0] + x * (compases[1] - compases[0]))
    if x >= n - 1:
        return float(compases[-1] + (x - (n - 1)) * (compases[-1] - compases[-2]))
    return float(np.interp(x, np.arange(n), compases))


def _compas(compases: np.ndarray, t: float) -> float:
    n = len(compases)
    if t <= compases[0]:
        return float((t - compases[0]) / (compases[1] - compases[0]))
    if t >= compases[-1]:
        return float(n - 1 + (t - compases[-1]) / (compases[-1] - compases[-2]))
    return float(np.interp(t, compases, np.arange(n)))


def paso_de_compas(cancion: float, proyecto: float) -> float:
    """Igual que `pasoDeCompas` en app/src/musica/rejilla.ts."""
    r = cancion / proyecto
    return 2.0 if r > 1.45 else 0.5 if r < 0.69 else 1.0


def historia(carpeta: Path) -> list[Rejilla]:
    """Las rejillas que ha tenido la canción, de la primera a la de ahora (vacía si solo ha tenido una)."""
    try:
        return json.loads((carpeta / "rejillas.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def _escribir(ruta: Path, datos: Any) -> None:
    tmp = ruta.with_name(ruta.name + ".tmp")
    tmp.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, ruta)


def cambiar(carpeta: Path, bordes: np.ndarray, tempo: float, estable: bool) -> dict[str, Any]:
    """Pone otra rejilla a una canción ya preparada, vuelve a buscar sus partes y apunta la anterior."""
    f = carpeta / "analisis.json"
    datos = json.loads(f.read_text(encoding="utf-8"))
    with ThreadPoolExecutor(4) as hilos:
        leidas = hilos.map(lambda p: audio.leer(carpeta / "piezas" / f"{p}.flac"), config.PIEZAS)
        piezas = dict(zip(config.PIEZAS, leidas))
    rejillas = historia(carpeta) or [{"tempo": datos["tempo"], "compases": datos["compases"]}]
    duracion = float(datos["duracion"])
    fin = np.r_[bordes, min(duracion, bordes[-1] + (bordes[-1] - bordes[-2]))]
    partes, voz, energia = analizar.partes(fin, piezas)
    datos.update(
        tempo=tempo,
        tempo_estable=estable,
        rejilla_afinada=True,
        ritmo_vivo=True,
        rejilla_n=len(rejillas),
        pulsos=[round(float(x), 4) for x in analizar.pulsos_de(bordes)],
        compases=[round(float(x), 4) for x in bordes],
        partes=partes,
        voz_por_compas=voz,
        energia_por_compas=energia,
    )
    # Primero la historia: si algo se corta a medias, el análisis viejo sigue siendo coherente
    _escribir(carpeta / "rejillas.json", [*rejillas, {"tempo": tempo, "compases": datos["compases"]}])
    _escribir(f, datos)
    return datos


def apuntar(carpeta: Path, datos: dict[str, Any]) -> None:
    """Al analizar otra vez una canción entera: si su rejilla ha cambiado, se apunta como una más."""
    f = carpeta / "analisis.json"
    rejillas = historia(carpeta)
    if not rejillas and f.exists():
        viejo = json.loads(f.read_text(encoding="utf-8"))
        rejillas = [{"tempo": viejo["tempo"], "compases": viejo["compases"]}]
    if not rejillas:
        return
    if rejillas[-1]["compases"] != datos["compases"]:
        rejillas.append({"tempo": datos["tempo"], "compases": datos["compases"]})
        _escribir(carpeta / "rejillas.json", rejillas)
    datos["rejilla_n"] = len(rejillas) - 1


def a_la_mitad(compases: np.ndarray) -> np.ndarray:
    """Un compás donde había dos."""
    return compases[::2]


def al_doble(compases: np.ndarray) -> np.ndarray:
    todos = np.r_[compases, compases[-1] + (compases[-1] - compases[-2])]
    return np.sort(np.r_[compases, (todos[:-1] + todos[1:]) / 2])


def correr(compases: np.ndarray, pulsos: int) -> np.ndarray:
    """El primer golpe de cada compás pasa a ser otro, `pulsos` más tarde."""
    todos = analizar.pulsos_de(compases)
    return todos[pulsos % 4 :: 4]


# ---------------------------------------------------------------- mashups


def _a_pulso(compas: float, referencia: float) -> float:
    """Si el original estaba en un golpe justo, el nuevo también."""
    return round(compas * 4) / 4 if abs(referencia * 4 - round(referencia * 4)) < 1e-6 else round(compas, 4)


def _convertir(p: dict[str, Any], cancion: str, vieja: Rejilla, nueva: Rejilla) -> None:
    """Pasa los trozos de una canción de una rejilla a otra."""
    antes, ahora = np.asarray(vieja["compases"], float), np.asarray(nueva["compases"], float)
    if len(antes) < 2 or len(ahora) < 2:
        return

    def traducir(c: float) -> float:
        return _a_pulso(_compas(ahora, _segundos(antes, c)), c)

    tempo0 = float(p["tempo"])
    suyas = [x for x in p["pistas"] if x["cancion"] == cancion]
    # Si la base pasa a ir al doble o a la mitad, el mashup también: así se lee como la canción
    octava = 1.0
    if p.get("base") == cancion:
        r = nueva["tempo"] / vieja["tempo"]
        octava = 0.5 if r < 0.69 else 2.0 if r > 1.45 else 1.0
        if not 40 <= tempo0 * octava <= 250:
            octava = 1.0
    tempo1 = tempo0 * octava
    paso0, paso1 = paso_de_compas(vieja["tempo"], tempo0), paso_de_compas(nueva["tempo"], tempo1)

    # La base sin mover (cada trozo en su sitio de la canción): la línea de tiempo es la canción misma
    natural = p.get("base") == cancion and all(
        abs(t["inicio"] / 4 * paso0 - t["desdeCompas"]) < 1e-6 for x in suyas for t in x["trozos"]
    )

    def en_linea(pulso: float) -> float:
        return traducir(pulso / 4 * paso0) / paso1 * 4 if natural else pulso * octava

    for pista in p["pistas"]:
        propia = pista["cancion"] == cancion
        for t in pista["trozos"]:
            inicio, duracion = float(t["inicio"]), float(t["duracion"])
            t["inicio"] = max(0.0, en_linea(inicio))
            t["duracion"] = en_linea(inicio + duracion) - en_linea(inicio) if natural and propia else duracion * octava
            if propia:
                t["desdeCompas"] = traducir(float(t["desdeCompas"]))
            t["duracion"] = max(0.25, t["duracion"])
            escala = t["duracion"] / duracion
            for clave in ("largoEntrada", "largoSalida"):
                if t.get(clave) is not None:
                    t[clave] = t[clave] * octava
            for punto in t.get("puntos") or []:
                punto["en"] = punto["en"] * escala
        # Al redondear a golpes, dos trozos seguidos no pueden pisarse
        pista["trozos"].sort(key=lambda t: t["inicio"])
        for a, b in zip(pista["trozos"], pista["trozos"][1:]):
            if a["inicio"] + a["duracion"] > b["inicio"] and b["inicio"] - a["inicio"] >= 0.25:
                a["duracion"] = b["inicio"] - a["inicio"]
    p["tempo"] = round(tempo1, 2)
    if plan := p.get("simple"):
        # El plan del modo Simple se hizo con los compases de antes: se sigue viendo bien, pero hay que montarlo otra vez
        plan["ritmoCambiado"] = True
        plan["tempo"] = p["tempo"]
        for b in plan.get("bloques", []):
            b["inicio"], b["compases"] = b["inicio"] * octava, b["compases"] * octava


def al_dia(proyecto: dict[str, Any], carpeta_de) -> tuple[dict[str, Any], bool]:
    """El mashup con las rejillas de ahora, y si ha hecho falta cambiar algo. No toca el que recibe."""
    p, cambiado = proyecto, False
    for cancion in proyecto.get("canciones", []):
        try:
            rejillas = historia(carpeta_de(cancion))
        except ValueError:
            continue
        ultima = len(rejillas) - 1
        suya = int((proyecto.get("rejillas") or {}).get(cancion, 0))
        if ultima < 1 or suya == ultima:
            continue
        if not cambiado:
            p, cambiado = copy.deepcopy(proyecto), True
        if 0 <= suya < ultima:
            _convertir(p, cancion, rejillas[suya], rejillas[ultima])
        p["rejillas"] = {**(p.get("rejillas") or {}), cancion: ultima}
    return p, cambiado
