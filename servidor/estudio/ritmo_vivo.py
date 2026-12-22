"""Rejilla de compases para canciones que cambian de velocidad.

Una rejilla fija no les vale, y los compases detectados tal cual tampoco: el detector pasa de contar
compases enteros a contar medios, se deja algunos y mete otros de más. Aquí se sigue la velocidad a lo
largo de la canción, siempre dentro de la misma octava (nunca salta al doble ni a la mitad), se colocan
los pulsos uno a uno y se decide qué pulso abre cada compás.
"""

from __future__ import annotations

import numpy as np

FPS = 100  # precisión del seguimiento: un fotograma cada 10 ms
MAS_LENTO, MAS_RAPIDO = 68.0, 136.0  # pulsos por minuto; el doble justo, para que solo quepa una lectura
COMPAS = 4
FIRMEZA = 3000.0  # cuánto cuesta separarse de la velocidad: con poca, se escapa a los contratiempos


def _evidencia(marcas: np.ndarray, n: int, ancho: float = 0.02) -> np.ndarray:
    """Una campana de `ancho` segundos en cada marca."""
    y = np.zeros(n)
    radio = int(4 * ancho * FPS) + 1
    for m in marcas:
        c = m * FPS
        i = np.arange(max(0, int(c) - radio), min(n, int(c) + radio + 1))
        y[i] = np.maximum(y[i], np.exp(-0.5 * ((i - c) / (ancho * FPS)) ** 2))
    return y


def _velocidad_local(fuerza: np.ndarray, paso: int) -> np.ndarray:
    """Duración del pulso (en fotogramas) cada `paso` fotogramas, sin saltos bruscos."""
    bpms = np.geomspace(MAS_LENTO, MAS_RAPIDO, 140, endpoint=False)
    periodos = 60.0 * FPS / bpms
    ventana = 12 * FPS
    centros = np.arange(0, len(fuerza), paso)
    relleno = np.pad(fuerza, ventana // 2)
    puntos = np.empty((len(centros), len(periodos)))
    campana = np.hanning(ventana)
    for i, c in enumerate(centros):
        x = relleno[c : c + ventana]
        x = (x - x.mean()) * campana
        ac = np.fft.irfft(np.abs(np.fft.rfft(x, 2 * ventana)) ** 2)[:ventana]
        ac = ac / (ac[0] + 1e-9)
        # Un pulso de verdad se repite a su distancia, al doble y a cuatro veces (el compás)
        puntos[i] = sum(peso * np.interp(periodos * k, np.arange(ventana), ac) for k, peso in ((1, 1.0), (2, 1.0), (4, 1.0)))
    # Camino con menos cambios: moverse una casilla (0,5 %) cuesta poco; saltar, mucho
    j = np.arange(len(periodos))
    coste = np.minimum(0.02 * np.abs(j[:, None] - j[None, :]), 0.8)
    total, atras = puntos[0].copy(), []
    for fila in puntos[1:]:
        opciones = total[None, :] - coste
        mejor = opciones.argmax(axis=1)
        atras.append(mejor)
        total = opciones[j, mejor] + fila
    camino = [int(total.argmax())]
    for mejor in reversed(atras):
        camino.append(int(mejor[camino[-1]]))
    return np.interp(np.arange(len(fuerza)), centros, periodos[camino[::-1]])


def _seguir(fuerza: np.ndarray, periodo: np.ndarray) -> np.ndarray:
    """Pulsos (en fotogramas) que recogen más fuerza separándose lo que dice la velocidad de cada momento."""
    n = len(fuerza)
    total, atras = fuerza.copy(), np.full(n, -1)
    for t in range(n):
        p = periodo[t]
        a, b = t - int(1.35 * p), t - int(0.7 * p)
        if b < 0:
            continue
        i = np.arange(max(0, a), b + 1)
        v = total[i] - FIRMEZA * np.log((t - i) / p) ** 2
        k = int(v.argmax())
        if v[k] > 0:
            total[t] += v[k]
            atras[t] = i[k]
    cola = max(0, n - int(periodo[-1] * 1.5))
    t = cola + int(total[cola:].argmax())
    pulsos = []
    while t >= 0:
        pulsos.append(t)
        t = int(atras[t])
    return np.array(pulsos[::-1], dtype=float)


def _fases(cabezas: np.ndarray) -> np.ndarray:
    """Lugar de cada pulso en su compás (0 = el primero).

    Romper la cuenta deja un compás más corto o más largo, que en un mashup suena acelerado o frenado. Por
    eso cuesta mucho, y nunca se hace por medio compás: el detector confunde a menudo el primer pulso con el
    tercero, y ahí es mejor seguir contando igual.
    """
    antes = (np.arange(COMPAS) - 1) % COMPAS
    coste = np.array([[(0.0, 10.0, 1e9, 10.0)[(f - a - 1) % COMPAS] for a in range(COMPAS)] for f in range(COMPAS)])
    total, atras = np.where(np.arange(COMPAS) == 0, cabezas[0], 0.0), []
    for c in cabezas[1:]:
        v = total[None, :] - coste
        mejor = np.where(v.max(axis=1) > v[np.arange(COMPAS), antes], v.argmax(axis=1), antes)
        atras.append(mejor)
        total = v[np.arange(COMPAS), mejor]
        total[0] += c
    f = [int(total.argmax())]
    for m in reversed(atras):
        f.append(int(m[f[-1]]))
    return np.array(f[::-1])


def _tramos_rectos(t: np.ndarray, error: float = 0.018, coste: float = 12.0, minimo: int = 8) -> list[tuple[int, int]]:
    """Parte los pulsos en tramos de velocidad fija: los menos posibles sin alejarse de lo detectado."""
    n = len(t)
    if n < 2 * minimo:
        return [(0, n)]
    x = np.arange(n, dtype=float)
    s = [np.r_[0.0, np.cumsum(v)] for v in (x, t, x * x, x * t, t * t)]
    mejor, atras = np.full(n + 1, np.inf), np.zeros(n + 1, dtype=int)
    mejor[0] = 0.0
    for b in range(minimo, n + 1):
        a = np.arange(0, b - minimo + 1)
        m = b - a
        sx, st, sxx, sxt, stt = (v[b] - v[a] for v in s)
        vx, vxt, vt = sxx - sx * sx / m, sxt - sx * st / m, stt - st * st / m
        c = mejor[a] + np.maximum(vt - vxt * vxt / vx, 0) / error**2 + coste
        k = int(c.argmin())
        mejor[b], atras[b] = c[k], a[k]
    cortes, b = [], n
    while b > 0:
        cortes.append((int(atras[b]), b))
        b = int(atras[b])
    return cortes[::-1]


def _afinar(periodo: float, centro: float, n: int, golpes: np.ndarray, fps: int) -> tuple[float, float]:
    """El detector solo afina a 20 ms: con la batería se busca el sitio exacto muy cerca de ahí."""
    k = np.arange(n) - n // 2
    ps = periodo * (1 + np.linspace(-0.002, 0.002, 41))
    ds = np.linspace(-0.03, 0.03, 31)
    v = np.interp((centro + ds[None, :, None] + ps[:, None, None] * k) * fps, np.arange(len(golpes)), golpes).mean(axis=-1)
    i, d = np.unravel_index(v.argmax(), v.shape)
    return (float(ps[i]), centro + float(ds[d])) if v[i, d] > 1.15 * v[20, 15] else (periodo, centro)


def _asentar(t: np.ndarray, fuerza: np.ndarray, duracion: float, golpes: np.ndarray | None, fps: int) -> np.ndarray:
    """Pulsos a distancia fija dentro de cada tramo, sin el temblor ni los resbalones del seguimiento.

    Casi toda la música va a velocidad fija durante minutos. Empezando por el tramo más largo, su rejilla se
    alarga a los dos lados mientras explique la canción casi tan bien como lo seguido pulso a pulso: así pasa
    por encima de los parones y de los sitios donde el seguimiento se había ido a un contratiempo.
    """
    tramos = sorted(_tramos_rectos(t), key=lambda ab: ab[0] - ab[1])
    donde = np.arange(len(fuerza)) / FPS
    seguido = np.interp(t, donde, fuerza)
    normal = float(np.median(seguido))
    libres = [(0.0, duracion)]
    salida: list[tuple[float, float, np.ndarray]] = []
    for a, b in tramos:
        medio = t[(a + b) // 2]
        hueco = next(((x, y) for x, y in libres if x <= medio < y), None)
        if hueco is None or b - a < 16:
            continue
        if b - a < 48 and float(seguido[a:b].mean()) < 0.6 * normal:
            continue  # corto y casi sin golpes: ahí la velocidad es una suposición
        x0, x1 = hueco
        periodo, fase = np.polyfit(np.arange(b - a), t[a:b], 1)
        centro = fase + periodo * ((b - a) // 2)
        if golpes is not None and b - a >= 32:
            periodo, centro = _afinar(float(periodo), float(centro), b - a, golpes, fps)
        atras, delante = int((centro - x0) / periodo), int((x1 - centro) / periodo)
        malla = centro + periodo * np.arange(-atras, delante + 1)
        ventaja = np.interp(malla, donde, fuerza) - 0.6 * np.interp(malla, t, seguido)

        def alcance(v: np.ndarray) -> int:
            suma = np.cumsum(v)
            techo = np.maximum.accumulate(suma)
            fin = np.flatnonzero(suma < techo - 8.0)
            hasta = int(fin[0]) if len(fin) else len(v)
            return int(suma[:hasta].argmax()) + 1 if hasta else 0

        i0, i1 = atras - alcance(ventaja[: atras + 1][::-1]) + 1, atras + alcance(ventaja[atras:])
        i0, i1 = max(0, min(i0, atras)), max(i1, atras + 1)
        suyos = malla[i0:i1]
        d, h = suyos[0] - periodo / 2, suyos[-1] + periodo / 2
        salida.append((d, h, suyos))
        libres.remove(hueco)
        libres += [(p, q) for p, q in ((x0, max(x0, d)), (min(x1, h), x1)) if q - p > 0]
    if not salida:
        return t
    # Entre dos tramos: si es corto, pulsos repartidos por igual; si es largo, lo que se siguió.
    # Antes del primero y después del último manda su velocidad: ahí suele quedar solo un final que se apaga.
    salida.sort(key=lambda s: s[0])
    todos = [salida[0][2]]
    for _, _, s in salida[1:]:
        p, q = todos[-1][-1], s[0]
        periodo = (s[1] - s[0] + todos[-1][-1] - todos[-1][-2]) / 2 if len(s) > 1 and len(todos[-1]) > 1 else float(np.median(np.diff(t)))
        n = max(1, round((q - p) / periodo))
        medio = np.linspace(p, q, n + 1)[1:-1] if n <= 24 else t[(t > p + periodo / 2) & (t < q - periodo / 2)]
        todos += [x for x in (medio, s) if len(x)]
    r = np.concatenate(todos)
    antes, despues = r[1] - r[0], r[-1] - r[-2]
    return np.r_[np.arange(r[0] - antes, 0, -antes)[::-1], r, np.arange(r[-1] + despues, duracion, despues)]


def compases_vivos(
    pulsos: np.ndarray, primeros: np.ndarray, duracion: float, golpes: np.ndarray | None = None, fps_golpes: int = 250
) -> tuple[np.ndarray, float] | None:
    """(inicio de cada compás, velocidad más habitual), o None si no hay de dónde sacarlo."""
    if len(pulsos) < 16 or duracion < 10:
        return None
    n = int(duracion * FPS) + 1
    fuerza = _evidencia(pulsos, n) + _evidencia(primeros, n)
    if golpes is not None and golpes.max() > 0:
        g = np.interp(np.arange(n) / FPS * fps_golpes, np.arange(len(golpes)), golpes)
        fuerza = fuerza + np.clip(g / (np.percentile(g, 98) + 1e-9), 0, 1)
    marcas = _seguir(fuerza, _velocidad_local(fuerza, FPS // 2)) / FPS
    if len(marcas) < 16:
        return None
    marcas = _asentar(marcas, fuerza, duracion, golpes, fps_golpes)
    fases = _fases(np.interp(marcas * FPS, np.arange(n), _evidencia(primeros, n, 0.035)))

    bordes = marcas[fases == 0]
    # Un salto de fase deja un compás corto: se junta con el siguiente para no trocear la música
    d = np.diff(bordes)
    normal = float(np.median(d))
    bordes = bordes[np.r_[True, d > 0.6 * normal]]
    antes, despues = bordes[1] - bordes[0], bordes[-1] - bordes[-2]
    delante = np.arange(bordes[0] - antes, 0.05 * antes, -antes)[::-1]
    detras = np.arange(bordes[-1] + despues, duracion - 0.25 * despues, despues)
    bordes = np.r_[delante, bordes, detras]
    return bordes, round(60.0 * COMPAS / normal, 2)
