"""
Lo compartido por los tests.

De momento, solo lo que hace falta para hablar con el JavaScript: los tests de
paridad de la rejilla ejecutan `frontend/src/eventos/geo.js` de verdad, así que
necesitan `node`. Si no está, se saltan con un motivo escrito en vez de fallar:
un test rojo tiene que significar «el código está mal», no «a esta máquina le
falta una herramienta».
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ_BACKEND = Path(__file__).resolve().parents[1]
GUION_PARIDAD = RAIZ_BACKEND / "tests" / "paridad_geo.mjs"


@pytest.fixture(scope="session")
def geo_en_javascript():
    """
    Lo que calcula `geo.js` para unos puntos dados.

    Un solo proceso de node por sesión de tests: arrancarlo cuesta más que todo
    lo que se mide aquí, y los tres tests preguntan por lo mismo.
    """
    if shutil.which("node") is None:
        pytest.skip("hace falta node para comparar contra geo.js")

    def preguntar(puntos, pares):
        entrada = json.dumps({"puntos": puntos, "pares": pares})
        resultado = subprocess.run(
            ["node", str(GUION_PARIDAD)],
            input=entrada,
            capture_output=True,
            text=True,
            timeout=60,
        )
        if resultado.returncode != 0:
            pytest.fail(f"geo.js no pudo ejecutarse:\n{resultado.stderr}")
        return json.loads(resultado.stdout)

    return preguntar
