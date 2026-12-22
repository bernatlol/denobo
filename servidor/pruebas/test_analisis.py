"""Pruebas del análisis con una canción sintética de respuesta conocida."""

from __future__ import annotations

import numpy as np
import pytest

from estudio import analizar, musica
from pruebas import sintetica


@pytest.fixture(scope="module")
def piezas():
    return sintetica.piezas()


def bordes(n_compases: int) -> np.ndarray:
    return np.arange(n_compases + 1) * sintetica.COMPAS


def test_rejilla_estable_con_compases_temblorosos():
    rng = np.random.default_rng(1)
    reales = 0.8 + np.arange(120) * 2.5
    detectados = reales + rng.normal(0, 0.02, len(reales))
    bordes, tempo, estable = analizar.rejilla(detectados, detectados, duracion=302.0)
    assert estable
    assert tempo == pytest.approx(96.0, abs=0.05)
    assert bordes[0] == pytest.approx(0.8, abs=0.03)
    assert np.allclose(np.diff(bordes), 2.5, atol=0.01)
    assert bordes[-1] < 302.0


def test_rejilla_aguanta_compases_mal_detectados():
    """Como en la salsa: algún compás detectado sale de 3 pulsos y medio."""
    reales = list(0.3 + np.arange(200) * 1.32)
    malos = [x + (0.33 if i % 9 == 4 else 0) for i, x in enumerate(reales)]
    del malos[50:53]
    bordes, tempo, estable = analizar.rejilla(np.array(malos), np.array(malos), duracion=265.0)
    assert estable
    assert tempo == pytest.approx(181.8, abs=0.3)
    assert np.allclose(np.diff(bordes), 1.32, atol=0.005)


def test_rejilla_sigue_un_tempo_que_cambia():
    """Un directo que acelera poco a poco: se respetan los compases detectados."""
    largos = np.linspace(2.6, 2.2, 100)
    detectados = np.r_[0.5, 0.5 + np.cumsum(largos)]
    bordes, tempo, estable = analizar.rejilla(detectados, detectados, duracion=float(detectados[-1] + 1))
    assert not estable
    assert np.allclose(bordes[: len(detectados)], detectados)


def test_pulsos_de_cuatro_por_compas():
    p = analizar.pulsos_de(np.array([0.0, 2.0, 4.0]))
    assert np.allclose(p, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5])


def test_partes_de_la_cancion_sintetica(piezas):
    lista, voz, energia = analizar.partes(bordes(48), piezas)
    tipos = [(p["tipo"], p["desde_compas"], p["hasta_compas"]) for p in lista]
    assert tipos == [
        ("intro", 0, 8),
        ("verso", 8, 16),
        ("estribillo", 16, 24),
        ("verso", 24, 32),
        ("estribillo", 32, 40),
        ("final", 40, 48),
    ]
    assert [p["nombre"] for p in lista] == ["Intro", "Verso 1", "Estribillo 1", "Verso 2", "Estribillo 2", "Final"]
    assert max(voz[:8]) < 0.2 and min(voz[8:40]) > 0.5


def test_sin_voz_no_hay_estribillos(piezas):
    sin_voz = dict(piezas, voz=piezas["voz"] * 0.0)
    lista, voz, _ = analizar.partes(bordes(48), sin_voz)
    assert all(p["tipo"] != "estribillo" for p in lista)
    assert max(voz) == 0


def test_tono_la_menor(piezas):
    t = analizar.tono(piezas["bajo"] + piezas["melodia"])
    assert t is not None
    assert t["corto"] == "Am" and t["camelot"] == "8A" and t["nombre"] == "La menor"


@pytest.mark.parametrize(
    ("tonica", "menor", "camelot"),
    [(0, False, "8B"), (9, True, "8A"), (11, False, "1B"), (8, True, "1A"), (4, True, "9A"), (7, False, "9B")],
)
def test_camelot(tonica, menor, camelot):
    assert musica.describir(tonica, menor)["camelot"] == camelot


def test_afinar_rejilla_corrige_un_periodo_casi_bueno(piezas):
    """Una rejilla 0,3 % lenta y 30 ms tarde se va separando de los golpes: el afinado la devuelve a su sitio."""
    n = 48
    reales = np.arange(n) * sintetica.COMPAS
    mala = 0.03 + np.arange(n) * sintetica.COMPAS * 1.003
    golpes = analizar.envolvente_golpes(piezas["bateria"])
    duracion = len(piezas["bateria"]) / sintetica.SR
    afinada = analizar.afinar_rejilla(mala, golpes, duracion)
    assert afinada is not None
    bordes, tempo = afinada
    assert tempo == pytest.approx(sintetica.BPM, abs=0.05)
    assert len(bordes) == n  # mismos compases: los trozos ya colocados no cambian de compás
    assert np.abs(bordes[1:] - reales[1:]).max() < 0.035
    # Con la mala, el final iba 0,3 s tarde; ahora no se separa
    desvio = bordes[1:] - reales[1:]
    assert abs(desvio[-1] - desvio[0]) < 0.01


def test_afinar_rejilla_no_cambia_de_pulso(piezas):
    """Si la rejilla de partida está medio pulso desplazada, no se salta a otro pulso: se queda en el golpe más cercano."""
    n = 48
    golpes = analizar.envolvente_golpes(piezas["bateria"])
    duracion = len(piezas["bateria"]) / sintetica.SR
    bordes, _ = analizar.afinar_rejilla(sintetica.PULSO + np.arange(n) * sintetica.COMPAS, golpes, duracion)
    # El compás 10 sigue empezando en el segundo pulso del compás 10, no en el primero
    assert bordes[10] == pytest.approx(10 * sintetica.COMPAS + sintetica.PULSO, abs=0.035)


def test_reafinar_una_cancion_ya_analizada(piezas, tmp_path):
    import json

    import soundfile as sf

    (tmp_path / "piezas").mkdir()
    sf.write(tmp_path / "piezas" / "bateria.flac", piezas["bateria"], sintetica.SR)
    n = 48
    mala = [round(0.03 + k * sintetica.COMPAS * 1.003, 4) for k in range(n)]
    datos = {
        "version": 1,
        "duracion": len(piezas["bateria"]) / sintetica.SR,
        "tempo": 95.71,
        "tempo_estable": True,
        "compases": mala,
        "pulsos": [0.0] * (4 * n),
        "partes": [{"tipo": "estribillo", "desde_compas": 16, "hasta_compas": 24, "nombre": "Estribillo 1", "desde": mala[16], "hasta": mala[24]}],
    }
    (tmp_path / "analisis.json").write_text(json.dumps(datos), encoding="utf-8")
    nuevo = analizar.reafinar(tmp_path)
    assert nuevo is not None
    assert nuevo["tempo"] == pytest.approx(96.0, abs=0.05)
    assert nuevo["rejilla_afinada"] is True
    assert len(nuevo["compases"]) == n and len(nuevo["pulsos"]) == 4 * n
    assert nuevo["partes"][0]["desde"] == pytest.approx(16 * sintetica.COMPAS, abs=0.035)
    assert (tmp_path / "analisis.antes-de-afinar.json").exists()
    assert json.loads((tmp_path / "analisis.json").read_text(encoding="utf-8")) == nuevo
    # Una sola vez
    assert analizar.reafinar(tmp_path) is None


def test_reafinar_deja_en_paz_un_tempo_variable(tmp_path):
    import json

    datos = {"version": 1, "duracion": 100.0, "tempo": 120.0, "tempo_estable": False, "compases": [0.0, 2.0], "partes": []}
    (tmp_path / "analisis.json").write_text(json.dumps(datos), encoding="utf-8")
    assert analizar.reafinar(tmp_path) is None
    guardado = json.loads((tmp_path / "analisis.json").read_text(encoding="utf-8"))
    assert guardado["rejilla_afinada"] is True
    assert guardado["compases"] == [0.0, 2.0]
    assert not (tmp_path / "analisis.antes-de-afinar.json").exists()
