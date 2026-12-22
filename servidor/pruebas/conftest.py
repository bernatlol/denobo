"""Las pruebas usan una carpeta de datos temporal: nunca tocan tu biblioteca."""

import os
import tempfile

os.environ["ESTUDIO_DATOS"] = tempfile.mkdtemp(prefix="estudio-pruebas-")
