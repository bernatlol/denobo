"""Mandar archivos a la papelera de reciclaje de Windows, para que siempre se puedan recuperar."""

from __future__ import annotations

import ctypes
import winreg
from ctypes import wintypes
from pathlib import Path

_BORRAR = 3
_A_LA_PAPELERA = 0x40
_SIN_PREGUNTAR = 0x10
_CALLADO = 0x4 | 0x400
_DISCO_FIJO = 3
_PAPELERAS = r"Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket\Volume"


class _Operacion(ctypes.Structure):
    _fields_ = [
        ("hwnd", wintypes.HWND),
        ("wFunc", wintypes.UINT),
        ("pFrom", wintypes.LPCWSTR),
        ("pTo", wintypes.LPCWSTR),
        ("fFlags", ctypes.c_uint16),
        ("fAnyOperationsAborted", wintypes.BOOL),
        ("hNameMappings", ctypes.c_void_p),
        ("lpszProgressTitle", wintypes.LPCWSTR),
    ]


def admite(ruta: Path) -> bool:
    """Si ese archivo cabe en la papelera. Cuando no (un USB, un disco de red, la papelera apagada o demasiado
    pequeña), Windows lo borraría del todo sin decirlo."""
    kernel = ctypes.windll.kernel32
    disco = ruta.resolve().anchor
    if kernel.GetDriveTypeW(disco) != _DISCO_FIJO:
        return False
    volumen = ctypes.create_unicode_buffer(64)
    if not kernel.GetVolumeNameForVolumeMountPointW(disco, volumen, 64):
        return False
    guid = volumen.value[volumen.value.find("{") : volumen.value.find("}") + 1]
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, rf"{_PAPELERAS}\{guid}") as k:
            if winreg.QueryValueEx(k, "NukeOnDelete")[0]:
                return False
            return ruta.stat().st_size < winreg.QueryValueEx(k, "MaxCapacity")[0] * 1_048_576
    except OSError:
        return True  # sin tocar: la que trae Windows


def a_la_papelera(ruta: Path) -> None:
    # La lista de archivos acaba en dos ceros; por eso el búfer lleva uno más
    lista = ctypes.create_unicode_buffer(str(ruta.resolve()) + "\0")
    op = _Operacion(None, _BORRAR, ctypes.cast(lista, wintypes.LPCWSTR), None, _A_LA_PAPELERA | _SIN_PREGUNTAR | _CALLADO)
    fallo = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
    if fallo or op.fAnyOperationsAborted or ruta.exists():
        raise OSError(f"Windows no ha podido mandar «{ruta.name}» a la papelera")
