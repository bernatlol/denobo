"""Análisis de una canción ya separada: pulsos, compases, tempo, tono, partes y sonoridad.

Las partes (Intro, Verso, Estribillo…) son una propuesta: en la pantalla se pueden cambiar.
"""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import numpy as np

from . import audio, config, musica, ritmo_vivo

COMPAS = 4  # pulsos por compás
FRASE = 8  # compases por frase


# ---------------------------------------------------------------- pulsos

def pulsos_y_compases(wav: Path, dispositivo: str) -> tuple[np.ndarray, np.ndarray]:
    """beat_this (CPJKU, 2024) sobre la mezcla. Devuelve (pulsos, primeros pulsos de compás) en segundos."""
    from beat_this.inference import File2Beats

    f2b = File2Beats(checkpoint_path="final0", device=dispositivo, dbn=False)
    pulsos, compases = f2b(str(wav))
    del f2b
    return np.asarray(pulsos, dtype=float), np.asarray(compases, dtype=float)


def _periodo(marcas: np.ndarray) -> float | None:
    """Duración típica entre marcas (compases), con el tramo regular más largo y mínimos cuadrados."""
    if len(marcas) < 3:
        return None
    d = np.diff(marcas)
    mediana = float(np.median(d))
    bien = np.abs(d - mediana) < mediana * 0.12
    mejor, actual, fin = 0, 0, 0
    for i, b in enumerate(bien):
        actual = actual + 1 if b else 0
        if actual > mejor:
            mejor, fin = actual, i + 1
    if mejor >= 6:
        tramo = marcas[fin - mejor : fin + 1]
        return float(np.polyfit(np.arange(len(tramo)), tramo, 1)[0])
    return mediana


def rejilla(pulsos: np.ndarray, compases: np.ndarray, duracion: float) -> tuple[np.ndarray, float, bool]:
    """Inicio de cada compás de principio a fin. Devuelve (compases, tempo, es_estable).

    Casi toda la música actual se produce a tempo fijo: si la mayoría de compases detectados
    caen en una rejilla regular, se usa esa rejilla (más limpia que la detección).
    Si no (tempo que cambia de verdad), se usan los detectados, arreglando compases rotos.
    """
    if len(compases) < 4:
        compases = pulsos[::COMPAS] if len(pulsos) >= COMPAS * 4 else np.arange(0.0, duracion, 2.0)
    compases = np.asarray(compases, dtype=float)
    periodo = _periodo(compases) or 2.0

    # Fase de la rejilla: media circular de los compases detectados
    angulos = 2 * np.pi * (compases % periodo) / periodo
    fase = (np.angle(np.mean(np.exp(1j * angulos))) % (2 * np.pi)) / (2 * np.pi) * periodo
    # Afinar periodo y fase con los compases que caen cerca de la rejilla
    for _ in range(3):
        k = np.round((compases - fase) / periodo)
        error = compases - (fase + k * periodo)
        cerca = np.abs(error) < 0.07 * periodo
        if cerca.sum() >= 4:
            periodo, fase = (float(v) for v in np.polyfit(k[cerca], compases[cerca], 1))
    k = np.round((compases - fase) / periodo)
    cerca = np.abs(compases - (fase + k * periodo)) < 0.07 * periodo
    estable = cerca.mean() >= 0.7

    if estable:
        primero = fase - np.floor(fase / periodo) * periodo
        if primero > periodo * 0.95:
            primero -= periodo
        bordes = np.arange(primero, duracion - periodo * 0.25, periodo)
        bordes = bordes[bordes > -periodo * 0.5]
        bordes[0] = max(bordes[0], 0.0)
        return bordes, round(60.0 * COMPAS / periodo, 2), True

    # Tempo variable: compases detectados, uniendo los muy cortos y partiendo los muy largos
    arreglados = [float(compases[0])]
    for t in compases[1:]:
        largo = t - arreglados[-1]
        if largo < periodo * 0.6:
            continue
        while largo > periodo * 1.5:
            arreglados.append(arreglados[-1] + periodo)
            largo = t - arreglados[-1]
        arreglados.append(float(t))
    t = arreglados[0] - periodo
    while t > periodo * 0.05:
        arreglados.insert(0, t)
        t -= periodo
    while arreglados[-1] + periodo < duracion - periodo * 0.25:
        arreglados.append(arreglados[-1] + periodo)
    return np.array(arreglados), round(60.0 * COMPAS / periodo, 2), False


# ---------------------------------------------------------------- afinar la rejilla con el bombo

FPS_GOLPES = 250  # fotogramas por segundo de la envolvente de golpes (uno cada 4 ms)


def envolvente_golpes(bateria: np.ndarray) -> np.ndarray:
    """Fuerza de los golpes de la batería en el tiempo (FPS_GOLPES por segundo), mirando el bombo.

    Si la batería casi no tiene graves (no hay bombo), cuentan todos los golpes.
    """
    import librosa
    from scipy.ndimage import maximum_filter1d

    sr = 4000  # el bombo y la caja caben de sobra; así el cálculo es ligero
    y = librosa.resample(audio.a_mono(bateria), orig_sr=audio.SR, target_sr=sr)
    S = np.abs(librosa.stft(y, n_fft=256, hop_length=sr // FPS_GOLPES))
    f = librosa.fft_frequencies(sr=sr, n_fft=256)
    banda = f < 150
    if S[banda].sum() < 0.08 * S.sum():
        banda = np.ones_like(banda)
    nivel = librosa.amplitude_to_db(S[banda], ref=np.max)
    golpes = np.r_[0.0, np.maximum(0.0, np.diff(nivel, axis=1)).mean(axis=0)]
    # Un poco de holgura (±4 ms) para que el máximo no dependa de un solo fotograma
    return maximum_filter1d(golpes, size=3)


def _puntuar(golpes: np.ndarray, tiempos: np.ndarray) -> np.ndarray:
    """Fuerza media de los golpes en esos tiempos (la última dimensión son los pulsos)."""
    return np.interp(tiempos * FPS_GOLPES, np.arange(len(golpes)), golpes).mean(axis=-1)


def afinar_rejilla(bordes: np.ndarray, golpes: np.ndarray, duracion: float) -> tuple[np.ndarray, float] | None:
    """Ajusta periodo y fase de una rejilla regular para que sus pulsos caigan sobre los golpes.

    La detección puede fallar el periodo por unas milésimas: con 129,76 en vez de 130, la rejilla
    se separa 3,5 ms por compás y a mitad de canción los pulsos ya van una décima tarde.
    Se busca el periodo (±0,6 %) y la fase que más golpes recogen. Entre los golpes fuertes
    posibles se elige el más cercano a la rejilla de partida, para no cambiar qué pulso abre
    cada compás. Devuelve la rejilla nueva con los mismos compases (mismo número y orden) y su
    tempo, o None si no se puede afinar.
    """
    n = len(bordes)
    if n < 8 or len(golpes) < FPS_GOLPES * 10 or golpes.max() <= 0:
        return None
    periodo0 = float(np.median(np.diff(bordes[1:])))
    m = n // 2
    centro = float(bordes[m])
    k = np.arange(n)

    def malla(periodos: np.ndarray, desplazamientos: np.ndarray) -> np.ndarray:
        """Puntuación de cada (periodo, desplazamiento del compás central)."""
        salida = np.empty((len(periodos), len(desplazamientos)))
        for i, p in enumerate(periodos):
            pb = p / 4
            j = np.arange(np.ceil((pb - centro) / pb), np.floor((duracion - pb - centro) / pb) + 1)
            t = centro + desplazamientos[:, None] + j[None, :] * pb
            salida[i] = _puntuar(golpes, t)
        return salida

    # 1) A lo grueso: periodo ±0,6 % y cualquier fase dentro de un pulso
    pb0 = periodo0 / 4
    periodos = periodo0 * (1 + np.arange(-0.006, 0.00601, 0.0001))
    desps = np.arange(-pb0 / 2, pb0 / 2, 0.002)
    puntos = malla(periodos, desps)
    i, _ = np.unravel_index(np.argmax(puntos), puntos.shape)
    periodo = float(periodos[i])

    # 2) Golpes fuertes posibles con ese periodo: se queda el más cercano a la rejilla de partida
    fila = puntos[i]
    vecinos = np.maximum(np.roll(fila, 1), np.roll(fila, -1))
    picos = np.flatnonzero((fila >= vecinos) & (fila >= 0.7 * fila.max()))
    if len(picos) == 0:
        return None

    def distancia(d: float) -> float:
        nuevo = centro + d + (k - m) * periodo
        return float(np.abs(nuevo[1:] - bordes[1:]).mean())

    desp = float(desps[min(picos, key=lambda x: distancia(float(desps[x])))])

    # 3) A lo fino, alrededor de lo elegido
    periodos = periodo * (1 + np.arange(-0.0002, 0.00021, 0.00001))
    desps = desp + np.arange(-0.004, 0.0041, 0.0005)
    puntos = malla(periodos, desps)
    i, d = np.unravel_index(np.argmax(puntos), puntos.shape)
    periodo, desp = float(periodos[i]), float(desps[d])

    nuevo = centro + desp + (k - m) * periodo
    # Si se fuera más de un pulso de la rejilla de partida, algo no cuadra: mejor no tocar
    if np.abs(nuevo[1:] - bordes[1:]).max() > periodo / 4:
        return None
    nuevo[0] = max(nuevo[0], 0.0)
    return nuevo, round(60.0 * COMPAS / periodo, 2)


def medir_rejilla(
    pulsos: np.ndarray, compases: np.ndarray, duracion: float, golpes: np.ndarray
) -> tuple[np.ndarray, float, bool]:
    """La mejor rejilla para la canción: fija si va siempre a la misma velocidad, y si no, la que la sigue."""
    bordes, tempo, estable = rejilla(pulsos, compases, duracion)
    if estable:
        afinada = afinar_rejilla(bordes, golpes, duracion)
        return (*afinada, True) if afinada is not None else (bordes, tempo, True)
    viva = ritmo_vivo.compases_vivos(pulsos, compases, duracion, golpes, FPS_GOLPES)
    return (*viva, False) if viva is not None else (bordes, tempo, False)


def volver_a_medir(carpeta: Path, original: Path, dispositivo: str) -> tuple[np.ndarray, float, bool]:
    """Mide otra vez el ritmo de una canción ya separada, desde su archivo original."""
    with tempfile.TemporaryDirectory(dir=carpeta) as tmp:
        wav = Path(tmp) / "mezcla.wav"
        audio.a_wav(original, wav)
        pulsos, compases = pulsos_y_compases(wav, dispositivo)
        duracion = len(audio.leer(wav)) / audio.SR
    return medir_rejilla(pulsos, compases, duracion, envolvente_golpes(audio.leer(carpeta / "piezas" / "bateria.flac")))


def reafinar(carpeta: Path) -> dict[str, Any] | None:
    """Afina la rejilla de un análisis ya hecho, sin repetir lo demás. Guarda una copia del anterior.

    Devuelve el análisis nuevo si ha cambiado, o None. Cada análisis se afina una sola vez.
    """
    f = carpeta / "analisis.json"
    bateria = carpeta / "piezas" / "bateria.flac"
    if not f.exists():
        return None
    texto = f.read_text(encoding="utf-8")
    datos = json.loads(texto)
    if datos.get("rejilla_afinada"):
        return None
    cambiado = None
    if datos.get("tempo_estable") and bateria.exists():
        duracion = float(datos["duracion"])
        r = afinar_rejilla(np.asarray(datos["compases"], dtype=float), envolvente_golpes(audio.leer(bateria)), duracion)
        if r is not None:
            bordes, tempo = r
            (carpeta / "analisis.antes-de-afinar.json").write_text(texto, encoding="utf-8")
            fin = np.r_[bordes, min(duracion, bordes[-1] + (bordes[-1] - bordes[-2]))]
            datos["tempo"] = tempo
            datos["pulsos"] = [round(float(x), 4) for x in pulsos_de(bordes)]
            datos["compases"] = [round(float(x), 4) for x in bordes]
            for p in datos.get("partes", []):
                p["desde"] = round(float(fin[min(p["desde_compas"], len(fin) - 1)]), 3)
                p["hasta"] = round(float(fin[min(p["hasta_compas"], len(fin) - 1)]), 3)
            cambiado = datos
    datos["rejilla_afinada"] = True
    tmp = carpeta / "analisis.json.tmp"
    tmp.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, f)
    return cambiado


def pulsos_de(bordes: np.ndarray) -> np.ndarray:
    """Cuatro pulsos por compás, repartidos dentro de cada compás."""
    if len(bordes) < 2:
        return bordes
    fin = bordes[-1] + (bordes[-1] - bordes[-2])
    todos = np.r_[bordes, fin]
    return np.concatenate([a + (b - a) * np.arange(COMPAS) / COMPAS for a, b in zip(todos[:-1], todos[1:])])


# ---------------------------------------------------------------- tono

def tono(instrumental: np.ndarray) -> dict[str, Any] | None:
    """essentia.js KeyExtractor (vía Node). Si falla, plan B con perfiles en librosa."""
    mono = audio.a_mono(instrumental)
    if config.NODE:
        script = config.SERVIDOR / "tono" / "tono.cjs"
        with tempfile.TemporaryDirectory() as tmp:
            f32 = Path(tmp) / "inst.f32"
            mono.astype("<f4").tofile(f32)
            r = subprocess.run([config.NODE, str(script), str(f32)], capture_output=True, creationflags=audio.SIN_VENTANA, check=False)
            if r.returncode == 0:
                try:
                    d = json.loads(r.stdout.decode("utf-8"))
                    return musica.describir(musica.clase(d["tonica"]), d["modo"] == "minor", d.get("fuerza"))
                except (ValueError, KeyError):
                    pass
    return tono_librosa(mono)


# Perfiles de Krumhansl-Kessler
_MAYOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
_MENOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def tono_librosa(mono: np.ndarray) -> dict[str, Any] | None:
    import librosa

    y = librosa.resample(mono, orig_sr=audio.SR, target_sr=22050)
    croma = librosa.feature.chroma_cqt(y=y, sr=22050).mean(axis=1)
    if not np.any(croma):
        return None
    mejor = (-2.0, 0, False)
    for t in range(12):
        for menor, perfil in ((False, _MAYOR), (True, _MENOR)):
            c = float(np.corrcoef(croma, np.roll(perfil, t))[0, 1])
            if c > mejor[0]:
                mejor = (c, t, menor)
    return musica.describir(mejor[1], mejor[2], mejor[0])


# ---------------------------------------------------------------- partes

def _energia_db(x: np.ndarray) -> float:
    return float(20 * np.log10(np.sqrt(np.mean(np.square(x))) + 1e-9)) if len(x) else -120.0


def por_compas(mono: np.ndarray, bordes: np.ndarray) -> np.ndarray:
    idx = (bordes * audio.SR).astype(int)
    return np.array([_energia_db(mono[a:b]) for a, b in zip(idx[:-1], idx[1:])])


def croma_por_compas(mono: np.ndarray, bordes: np.ndarray) -> np.ndarray:
    import librosa

    sr = 22050
    y = librosa.resample(mono, orig_sr=audio.SR, target_sr=sr)
    hop = 2048
    croma = librosa.feature.chroma_stft(y=y, sr=sr, hop_length=hop)
    tiempos = librosa.frames_to_time(np.arange(croma.shape[1]), sr=sr, hop_length=hop)
    filas = []
    for a, b in zip(bordes[:-1], bordes[1:]):
        m = (tiempos >= a) & (tiempos < b)
        filas.append(croma[:, m].mean(axis=1) if m.any() else np.zeros(12))
    return np.array(filas)


def _normalizar(v: np.ndarray) -> np.ndarray:
    n = np.linalg.norm(v)
    return v / n if n > 0 else v


def partes(bordes: np.ndarray, piezas: dict[str, np.ndarray]) -> tuple[list[dict[str, Any]], list[float], list[float]]:
    """Propone partes en frases de 8 compases (16 si el tempo es muy rápido):
    Intro, Verso, Estribillo, Puente, Instrumental, Final."""
    n = len(bordes) - 1
    if n <= 0:
        return [], [], []
    FRASE = 16 if float(np.median(np.diff(bordes))) < 1.6 else 8
    monos = {k: audio.a_mono(v) for k, v in piezas.items()}
    db = {k: por_compas(m, bordes) for k, m in monos.items()}
    total = 10 * np.log10(sum(10 ** (db[k] / 10) for k in db) + 1e-12)

    # Voz: relativa a su parte más fuerte, pero con un suelo fijo para que el silencio no cuente como voz
    techo_voz = float(np.percentile(db["voz"], 95))
    suelo_voz = max(techo_voz - 24, -50.0)
    voz = np.clip((db["voz"] - suelo_voz) / max(techo_voz - suelo_voz, 6.0), 0, 1)
    techo = float(np.percentile(total, 95))
    energia = np.clip((total - (techo - 30)) / 30, 0, 1)

    # En reguetón y pop los acordes suelen ser un bucle: lo que distingue verso y estribillo
    # es la melodía de la voz y la energía. Por eso la voz pesa más que la armonía.
    croma_voz = croma_por_compas(monos["voz"], bordes) * (voz[:, None] > 0.2)
    croma_arm = croma_por_compas(monos["melodia"] + monos["bajo"], bordes)
    bateria = np.clip((db["bateria"] - techo + 30) / 30, 0, 1)
    rasgos = np.column_stack([croma_voz * 1.5, croma_arm * 0.5, energia * 1.5, voz * 1.5, bateria])

    # Dónde empiezan las frases: probamos los 8 desfases y nos quedamos con el que
    # pone los bordes de frase donde más cambia la música.
    cambio = np.r_[0, np.linalg.norm(np.diff(rasgos, axis=0), axis=1)]
    desfase = int(np.argmax([cambio[d::FRASE].sum() for d in range(min(FRASE, n))]))
    cortes = sorted({0, *range(desfase, n, FRASE), n})
    bloques = [(a, b) for a, b in zip(cortes[:-1], cortes[1:]) if b > a]

    def huella(a: int, b: int) -> np.ndarray:
        trozo = rasgos[a:b]
        if len(trozo) < FRASE:
            trozo = np.vstack([trozo, np.repeat(trozo[-1:], FRASE - len(trozo), axis=0)])
        return _normalizar(trozo[:FRASE].flatten())

    huellas = [huella(a, b) for a, b in bloques]
    con_voz = [float(voz[a:b].mean()) > 0.35 for a, b in bloques]
    fuerza = [float(energia[a:b].mean()) for a, b in bloques]

    # Grupos de frases que se repiten
    grupo = [-1] * len(bloques)
    g = 0
    for i in range(len(bloques)):
        if grupo[i] >= 0:
            continue
        grupo[i] = g
        for j in range(i + 1, len(bloques)):
            if grupo[j] < 0 and float(huellas[i] @ huellas[j]) > 0.93:
                grupo[j] = g
        g += 1

    etiqueta = ["instrumental"] * len(bloques)
    vocales = [i for i, v in enumerate(con_voz) if v]
    if vocales:
        primera, ultima = vocales[0], vocales[-1]
        for i in range(primera):
            etiqueta[i] = "intro"
        for i in range(ultima + 1, len(bloques)):
            etiqueta[i] = "final"
        candidatos: dict[int, list[int]] = {}
        for i in vocales:
            candidatos.setdefault(grupo[i], []).append(i)
        puntos = {k: len(v) * 1.0 + np.mean([fuerza[i] for i in v]) for k, v in candidatos.items() if len(v) >= 2}
        if puntos:
            coro = max(puntos, key=puntos.get)  # type: ignore[arg-type]
            estribillos = set(candidatos[coro])
        else:
            umbral = np.percentile([fuerza[i] for i in vocales], 70)
            estribillos = {i for i in vocales if fuerza[i] >= umbral}
        for i in vocales:
            etiqueta[i] = "estribillo" if i in estribillos else "verso"
        # Puente: frases con voz que no se repiten, en el último tercio y antes del último estribillo
        if estribillos:
            ultimo = max(estribillos)
            corte = len(bloques) * 0.55
            sueltas = [
                i for i in vocales
                if corte <= i < ultimo and etiqueta[i] == "verso" and len(candidatos[grupo[i]]) == 1
            ]
            for i in sueltas[-2:]:
                etiqueta[i] = "puente"
    else:
        etiqueta = ["intro"] + ["instrumental"] * (len(bloques) - 2) + ["final"] if len(bloques) > 2 else ["instrumental"] * len(bloques)

    nombres = {"intro": "Intro", "verso": "Verso", "estribillo": "Estribillo", "puente": "Puente", "instrumental": "Instrumental", "final": "Final"}
    salida: list[dict[str, Any]] = []
    cuenta: dict[str, int] = {}
    for (a, b), tipo in zip(bloques, etiqueta):
        if salida and salida[-1]["tipo"] == tipo and tipo in ("intro", "final"):
            salida[-1]["hasta_compas"] = b
            continue
        if salida and salida[-1]["tipo"] == tipo and salida[-1]["hasta_compas"] - salida[-1]["desde_compas"] < 16:
            salida[-1]["hasta_compas"] = b
            continue
        cuenta[tipo] = cuenta.get(tipo, 0) + 1
        salida.append({"tipo": tipo, "desde_compas": a, "hasta_compas": b})
    for p in salida:
        repetidas = cuenta[p["tipo"]] > 1 and p["tipo"] not in ("intro", "final")
        orden = sum(1 for q in salida[: salida.index(p) + 1] if q["tipo"] == p["tipo"])
        p["nombre"] = nombres[p["tipo"]] + (f" {orden}" if repetidas else "")
        p["desde"] = round(float(bordes[p["desde_compas"]]), 3)
        p["hasta"] = round(float(bordes[p["hasta_compas"]]), 3)
    return salida, [round(float(v), 3) for v in voz], [round(float(v), 3) for v in energia]


# ---------------------------------------------------------------- sonoridad

def sonoridad(datos: np.ndarray) -> float | None:
    import pyloudnorm

    try:
        v = float(pyloudnorm.Meter(audio.SR).integrated_loudness(datos))
    except ValueError:
        return None
    return round(v, 2) if np.isfinite(v) else None


# ---------------------------------------------------------------- todo junto

def analizar(carpeta: Path, dispositivo: str, avisar=lambda p, m: None) -> dict[str, Any]:
    mezcla_wav = carpeta / "mezcla.wav"
    mezcla = audio.leer(mezcla_wav)
    duracion = len(mezcla) / audio.SR
    piezas = {p: audio.leer(carpeta / "piezas" / f"{p}.flac") for p in config.PIEZAS}

    avisar(0.1, "Buscando los pulsos")
    detectados, primeros = pulsos_y_compases(mezcla_wav, dispositivo)
    bordes, tempo, estable = medir_rejilla(detectados, primeros, duracion, envolvente_golpes(piezas["bateria"]))
    pulsos = pulsos_de(bordes)
    bordes_fin = np.r_[bordes, min(duracion, bordes[-1] + (bordes[-1] - bordes[-2] if len(bordes) > 1 else 2.0))]

    avisar(0.45, "Buscando el tono")
    t = tono(piezas["bajo"] + piezas["melodia"])

    avisar(0.65, "Buscando las partes")
    lista, voz, energia = partes(bordes_fin, piezas)

    avisar(0.9, "Midiendo el volumen")
    lufs = {"mezcla": sonoridad(mezcla), **{p: sonoridad(piezas[p]) for p in config.PIEZAS}}

    return {
        "version": 1,
        "duracion": round(duracion, 3),
        "tempo": tempo,
        "tempo_estable": bool(estable),
        "rejilla_afinada": True,
        "ritmo_vivo": True,
        "pulsos_por_compas": COMPAS,
        "pulsos": [round(float(x), 4) for x in pulsos],
        "compases": [round(float(x), 4) for x in bordes],
        "tono": t,
        "partes": lista,
        "voz_por_compas": voz,
        "energia_por_compas": energia,
        "sonoridad": lufs,
    }
