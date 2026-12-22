"""Teoría musical mínima: nombres de tonos en español y rueda Camelot."""

from __future__ import annotations

NOTAS = ["Do", "Do♯", "Re", "Mi♭", "Mi", "Fa", "Fa♯", "Sol", "La♭", "La", "Si♭", "Si"]
CORTO = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
_ALIAS = {"Db": 1, "D#": 3, "Gb": 6, "G#": 8, "A#": 10, "Cb": 11, "E#": 5, "Fb": 4, "B#": 0}

# Rueda Camelot: número por tónica (0 = Do). Mayor = B, menor = A.
CAMELOT_MAYOR = {11: 1, 6: 2, 1: 3, 8: 4, 3: 5, 10: 6, 5: 7, 0: 8, 7: 9, 2: 10, 9: 11, 4: 12}
CAMELOT_MENOR = {8: 1, 3: 2, 10: 3, 5: 4, 0: 5, 7: 6, 2: 7, 9: 8, 4: 9, 11: 10, 6: 11, 1: 12}


def clase(nota: str) -> int:
    nota = nota.strip()
    if nota in CORTO:
        return CORTO.index(nota)
    if nota in _ALIAS:
        return _ALIAS[nota]
    raise ValueError(f"Nota desconocida: {nota}")


def describir(tonica: int, menor: bool, fuerza: float | None = None) -> dict:
    numero = (CAMELOT_MENOR if menor else CAMELOT_MAYOR)[tonica]
    return {
        "tonica": tonica,
        "modo": "menor" if menor else "mayor",
        "nombre": f"{NOTAS[tonica]} {'menor' if menor else 'mayor'}",
        "corto": CORTO[tonica] + ("m" if menor else ""),
        "camelot": f"{numero}{'A' if menor else 'B'}",
        "fuerza": None if fuerza is None else round(float(fuerza), 3),
    }
