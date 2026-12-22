"""Pruebas del ritmo que cambia dentro de una canción y de pasar los mashups de una rejilla a otra."""

from __future__ import annotations

import json

import numpy as np
import pytest

from estudio import rejillas, ritmo_vivo


def _dos_velocidades(semilla: int = 3):
    """Un minuto a 83 y tres a 90, detectado como lo hace el detector: a ratos medios compases y golpes de más."""
    rng = np.random.default_rng(semilla)
    lento = np.arange(0.5, 60.0, 60 / 83)
    rapido = np.arange(lento[-1] + 60 / 83, 240.0, 60 / 90)
    pulsos = np.r_[lento, rapido]
    compases = np.r_[lento[::4], rapido[(-len(lento)) % 4 :: 2]]  # medios compases en la parte rápida
    contratiempos = (rapido[20:120:3] + 60 / 180)[:30]
    vistos = np.sort(np.r_[np.delete(pulsos, rng.choice(len(pulsos), 20, replace=False)), contratiempos])
    tiembla = lambda x: np.round((x + rng.normal(0, 0.008, len(x))) / 0.02) * 0.02  # noqa: E731
    return pulsos, tiembla(vistos), tiembla(compases)


def test_sigue_un_cambio_de_velocidad_sin_doblarla():
    pulsos, vistos, compases = _dos_velocidades()
    r = ritmo_vivo.compases_vivos(vistos, compases, 240.0)
    assert r is not None
    bordes, tempo = r
    assert tempo == pytest.approx(90, abs=0.3)
    lejos = np.array([np.abs(pulsos - b).min() for b in bordes[1:-1]])
    assert np.median(lejos) < 0.02 and np.percentile(lejos, 95) < 0.06
    # Nada de «rápido, lento, rápido»: como mucho, el compás donde cambia la canción
    v = 240 / np.diff(bordes)
    assert np.sum((v < 78) | (v > 96)) <= 2
    assert (np.abs(np.diff(v)) > 2).sum() <= 4


def test_sin_pulsos_no_se_inventa_nada():
    assert ritmo_vivo.compases_vivos(np.array([1.0, 2.0]), np.array([1.0]), 60.0) is None


def test_mitad_doble_y_correr():
    c = np.arange(0.0, 20.0, 2.0)
    assert np.allclose(rejillas.a_la_mitad(c), np.arange(0.0, 20.0, 4.0))
    assert np.allclose(rejillas.al_doble(c), np.arange(0.0, 20.0, 1.0))
    assert np.allclose(rejillas.correr(c, 1), c + 0.5)


def _trozo(inicio, duracion, desde, **mas):
    return {"id": f"t{inicio}", "inicio": inicio, "duracion": duracion, "desdeCompas": desde, **mas}


@pytest.fixture
def cancion_a_la_mitad(tmp_path):
    vieja = np.arange(100) * 1.3333
    (tmp_path / "rejillas.json").write_text(
        json.dumps([{"tempo": 180.0, "compases": vieja.tolist()}, {"tempo": 90.0, "compases": vieja[::2].tolist()}]), encoding="utf-8"
    )
    return tmp_path


def _segundos_de(p, pista, t, rejilla):
    paso = rejillas.paso_de_compas(rejilla["tempo"], p["tempo"])
    c = np.asarray(rejilla["compases"])
    return (
        rejillas._segundos(c, t["desdeCompas"]),
        rejillas._segundos(c, t["desdeCompas"] + t["duracion"] / 4 * paso),
        t["inicio"] * 60 / p["tempo"],
    )


@pytest.mark.parametrize("base", ["a", "b"])
def test_un_mashup_suena_igual_con_la_rejilla_nueva(cancion_a_la_mitad, tmp_path, base):
    viejas = json.loads((tmp_path / "rejillas.json").read_text(encoding="utf-8"))
    p = {
        "nombre": "x", "tempo": 180.0, "base": base, "canciones": ["a", "b"],
        "pistas": [
            {"cancion": "a", "trozos": [_trozo(0, 80, 0), _trozo(100, 40, 25, largoEntrada=8, puntos=[{"en": 20, "vol": 0.5}])]},
            {"cancion": "b", "trozos": [_trozo(40, 32, 7)]},
        ],
        "simple": {"tempo": 180.0, "bloques": [{"inicio": 8, "compases": 16}]},
    }
    original = json.loads(json.dumps(p))
    vacia = tmp_path / "otra"
    nuevo, cambiado = rejillas.al_dia(p, lambda c: tmp_path if c == "a" else vacia)
    assert cambiado and p == original  # no toca el que recibe
    assert nuevo["rejillas"] == {"a": 1}
    assert nuevo["tempo"] == (90.0 if base == "a" else 180.0)
    for antes, ahora in zip(p["pistas"][0]["trozos"], nuevo["pistas"][0]["trozos"]):
        assert _segundos_de(p, "a", antes, viejas[0]) == pytest.approx(_segundos_de(nuevo, "a", ahora, viejas[1]), abs=1e-3)
    b0, b1 = p["pistas"][1]["trozos"][0], nuevo["pistas"][1]["trozos"][0]
    assert b1["desdeCompas"] == 7
    assert b0["inicio"] / p["tempo"] == pytest.approx(b1["inicio"] / nuevo["tempo"])
    assert b0["duracion"] / p["tempo"] == pytest.approx(b1["duracion"] / nuevo["tempo"])
    # El plan del modo Simple se marca y sus partes siguen cuadrando con el mashup
    k = nuevo["tempo"] / 180
    assert nuevo["simple"] == {
        "ritmoCambiado": True, "tempo": nuevo["tempo"], "bloques": [{"inicio": 8 * k, "compases": 16 * k}],
    }
    # Una segunda vez ya no hay nada que cambiar
    assert rejillas.al_dia(nuevo, lambda c: tmp_path if c == "a" else vacia) == (nuevo, False)
