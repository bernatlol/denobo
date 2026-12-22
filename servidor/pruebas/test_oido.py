"""Pruebas de lo que se oye de cada canción para montar un mashup solo."""

from __future__ import annotations

import json

import numpy as np
import pytest
import soundfile as sf

from estudio import audio, oido

COMPAS = 2.0
N = 6
LA, DO = 9, 0


def _tono(hz: float, n: int) -> np.ndarray:
    return 0.3 * np.sin(2 * np.pi * hz * np.arange(n) / audio.SR)


@pytest.fixture
def cancion(tmp_path):
    """Seis compases: la melodía hace La y la voz canta Do solo en los compases 2 y 3 (y en el 3, solo la primera mitad)."""
    comp = int(COMPAS * audio.SR)
    largo = comp * N
    voz = np.zeros(largo)
    voz[2 * comp : 3 * comp + comp // 2] = _tono(523.25, comp + comp // 2)
    piezas = {"voz": voz, "melodia": _tono(440, largo), "bajo": np.zeros(largo), "bateria": np.zeros(largo)}
    (tmp_path / "piezas").mkdir()
    for p, x in piezas.items():
        sf.write(tmp_path / "piezas" / f"{p}.flac", np.stack([x, x], 1), audio.SR)
    analisis = {"compases": [i * COMPAS for i in range(N + 1)], "rejilla_n": 0}
    (tmp_path / "analisis.json").write_text(json.dumps(analisis), encoding="utf-8")
    return tmp_path


def test_que_notas_suenan_y_donde_canta(cancion):
    d = oido.calcular(cancion)
    assert [int(np.argmax(c)) for c in d["notas_musica"]] == [LA] * N
    assert int(np.argmax(d["notas_voz"][2])) == DO
    assert sum(d["notas_voz"][0]) == 0 and sum(d["notas_voz"][5]) == 0
    assert d["fuerza"]["voz"][2] > -20 > -60 > d["fuerza"]["voz"][0]
    fina = np.array(d["voz_fina"])
    assert len(fina) == N * oido.POR_COMPAS
    canta = np.flatnonzero(fina > -40)
    assert canta[0] == 2 * oido.POR_COMPAS
    assert canta[-1] == 3 * oido.POR_COMPAS + oido.POR_COMPAS // 2 - 1


def test_se_guarda_y_se_rehace_si_cambia_el_ritmo(cancion, monkeypatch):
    oido.de(cancion)
    veces = []
    calcular = oido.calcular
    monkeypatch.setattr(oido, "calcular", lambda c: veces.append(1) or calcular(c))
    oido.de(cancion)
    assert veces == []
    f = cancion / "analisis.json"
    a = json.loads(f.read_text(encoding="utf-8"))
    f.write_text(json.dumps({**a, "compases": a["compases"][:5], "rejilla_n": 1}), encoding="utf-8")
    assert len(oido.de(cancion)["notas_voz"]) == 4
    assert veces == [1]
