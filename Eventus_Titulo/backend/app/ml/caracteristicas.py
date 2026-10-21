"""
De un evento a un vector de números, sin mirar el futuro ni una sola vez.

------------------------------------------------------------------------------
La trampa que este archivo existe para no pisar
------------------------------------------------------------------------------
La característica más útil del recomendador es también la más peligrosa: *«cómo
le ha ido antes a esta categoría en esta zona»*. Calcularla sobre el dataset
entero es **target encoding, y es fuga de datos**: la fila del 12 de marzo
llevaría dentro el promedio de una zona calculado con eventos de julio. El modelo
entrenaría sabiendo el futuro, la evaluación saldría preciosa, y en producción —
donde el futuro no existe todavía — fallaría sin que nadie entendiera por qué.

Así que la ventana es estrictamente pasada. Y acá es **más estricta que «fecha
anterior»**, que es lo que pedía el plan:

    un evento se puede usar cuando su resultado ya se conoce,
    o sea 7 días después de que se publicó — no el día que ocurrió

Ejemplo concreto de por qué la diferencia importa. Un festival se publica el 1 de
marzo y ocurre el 30 de abril. Su `interes_7d` se termina de medir el 8 de marzo.
Un evento que se publica el 20 de marzo **sí** puede usarlo, aunque el festival
todavía no haya ocurrido. Y al revés: un evento publicado el 5 de marzo **no**
puede, porque ese día la ventana del festival seguía abierta. Con la regla de «lo
que ya ocurrió» las dos cosas saldrían mal.

`Historia` recorre los eventos una sola vez con dos punteros y no vuelve nunca
atrás, que es la forma de que esta regla no dependa de que nadie la recuerde.

------------------------------------------------------------------------------
Lo que NO entra como característica, y por qué
------------------------------------------------------------------------------
- **La afinidad, la calidad del organizador, la estacionalidad, `mu`.** Son
  latentes; viven en `verdad_oculta.csv` y ni siquiera se cargan acá.
- **Quién organiza.** Es observable, pero dejarlo entrar convertiría al modelo en
  un ranking de organizadores y la pregunta es sobre zonas. Su hash sí entra, y
  **no como placebo**: se puso como tal y al medir la importancia quedó en el
  puesto 19 de 93, porque un hash del organizador sigue siendo el organizador.
  Se queda para medir cuánta identidad sobrevive a un hash.
- **La nota del propio evento.** Se sabe después de que ocurrió; usarla sería
  predecir el pasado. Lo que sí entra es la nota histórica **de la zona**.
"""
from __future__ import annotations

import csv
from datetime import datetime, timedelta
from pathlib import Path
from typing import Iterable

import numpy as np

from app.ml.objetivo import VENTANA_DIAS

CARPETA_DATOS = Path(__file__).resolve().parent / "datos"

#: Cuántos antecedentes hacen falta para que un promedio de zona pese lo suyo.
#:
#: Es el `MINIMO_ANTECEDENTES` de `spots.js`, reusado a propósito: el umbral con
#: el que el modelo confía en una zona tiene que ser el mismo con el que la
#: pantalla decide si enseña una recomendación o dice que no hay historia
#: suficiente. Dos umbrales distintos serían dos respuestas distintas a la misma
#: pregunta.
MINIMO_ANTECEDENTES = 3

#: Media móvil bayesiana: una zona con 2 eventos no vale lo que una con 40.
#:
#: `promedio = (suma + m * global) / (n + m)`. Con `m = 3`, una zona con un solo
#: evento queda a un cuarto de camino entre su propio dato y la media de la
#: ciudad, y una con treinta se queda prácticamente con el suyo. Sin esto, una
#: celda con un evento afortunado encabezaría el ranking.
SUAVIZADO = 3.0

#: Cuántos días alrededor cuentan como «la misma semana» para la competencia.
DIAS_DE_COMPETENCIA = 3


def _entero(valor: str, por_defecto: int = 0) -> int:
    return int(valor) if valor not in ("", None) else por_defecto


def cargar(carpeta: Path = CARPETA_DATOS) -> list[dict]:
    """
    Las filas observables del dataset, con los tipos puestos.

    Lee **solo** `eventos_sinteticos.csv`. La verdad oculta no se toca desde acá
    ni por accidente: para llegar a ella hay que llamar a `cargar_verdad`, que
    vive en `evaluar.py` y solo alimenta al oráculo.
    """
    filas = []
    with (carpeta / "eventos_sinteticos.csv").open(encoding="utf-8") as f:
        for cruda in csv.DictReader(f):
            filas.append(
                {
                    "id": int(cruda["id"]),
                    "nombre": cruda["nombre"],
                    "categoria": int(cruda["categoria"]),
                    "lugar": cruda["lugar"],
                    "celda": cruda["celda"],
                    "fecha": datetime.fromisoformat(cruda["fecha"]),
                    "publicado": datetime.fromisoformat(cruda["publicado"]),
                    "mes": int(cruda["mes"]),
                    "dia_semana": int(cruda["dia_semana"]),
                    "dia_del_mes": int(cruda["dia_del_mes"]),
                    "franja": int(cruda["franja"]),
                    "aforo": _entero(cruda["aforo"], 0),
                    "sin_aforo": 1 if cruda["aforo"] in ("", None) else 0,
                    "antelacion": int(cruda["antelacion"]),
                    "largo_del_nombre": int(cruda["largo_del_nombre"]),
                    "hash_organizador": int(cruda["hash_organizador"]),
                    "ruido": float(cruda["ruido"]),
                    "nota_media": float(cruda["nota_media"]) if cruda["nota_media"] else None,
                    "cuantas_resenas": _entero(cruda["cuantas_resenas"], 0),
                    "interes_7d": int(cruda["interes_7d"]),
                }
            )
    return filas


class Historia:
    """
    Lo que se sabía en cada momento, y ni un dato más.

    Se construye una vez con todas las filas y se consulta evento a evento. Por
    dentro son dos recorridos ordenados y un puntero que solo avanza: cuando se
    pregunta por un evento publicado el día D, ya se incorporaron exactamente los
    eventos cuyo resultado se conocía el día D, y ninguno más. No hay forma de
    pedirle el futuro porque no lo tiene cargado todavía.
    """

    def __init__(self, filas: Iterable[dict]):
        self._por_conocido = sorted(
            filas, key=lambda f: f["publicado"] + timedelta(days=VENTANA_DIAS)
        )
        self._siguiente = 0

        # Acumuladores. Cada uno guarda (cuántos, suma del interés, suma de
        # notas ponderada por reseñas, cuántas reseñas, suma de aforos
        # declarados, cuántos declararon aforo).
        self._celda_categoria: dict[tuple[str, int], list[float]] = {}
        self._celda: dict[str, list[float]] = {}
        self._categoria: dict[int, list[float]] = {}
        self._global = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]

        # Para la competencia hace falta saber qué había anunciado y para cuándo,
        # lo cual **no** depende de resultados: un evento anunciado se ve desde
        # que se publica. Por eso este índice usa `publicado` y no la ventana.
        self._anuncios = sorted(filas, key=lambda f: f["publicado"])

    @staticmethod
    def _sumar(acumulador: list[float], fila: dict) -> None:
        acumulador[0] += 1
        acumulador[1] += fila["interes_7d"]
        if fila["nota_media"] is not None and fila["cuantas_resenas"] > 0:
            acumulador[2] += fila["nota_media"] * fila["cuantas_resenas"]
            acumulador[3] += fila["cuantas_resenas"]
        if not fila["sin_aforo"] and fila["aforo"]:
            acumulador[4] += fila["aforo"]
            acumulador[5] += 1

    def _avanzar_hasta(self, corte: datetime) -> None:
        """Incorpora todo lo que ya se sabía en `corte`. Solo avanza."""
        while self._siguiente < len(self._por_conocido):
            fila = self._por_conocido[self._siguiente]
            if fila["publicado"] + timedelta(days=VENTANA_DIAS) > corte:
                break
            clave = (fila["celda"], fila["categoria"])
            vacio = [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]
            self._sumar(self._celda_categoria.setdefault(clave, list(vacio)), fila)
            self._sumar(self._celda.setdefault(fila["celda"], list(vacio)), fila)
            self._sumar(self._categoria.setdefault(fila["categoria"], list(vacio)), fila)
            self._sumar(self._global, fila)
            self._siguiente += 1

    def _promedio(self, acumulador: list[float] | None) -> float:
        """Media suavizada contra la media global conocida hasta ahora."""
        global_n, global_suma = self._global[0], self._global[1]
        media_global = global_suma / global_n if global_n else 0.0
        if not acumulador or acumulador[0] == 0:
            return media_global
        return (acumulador[1] + SUAVIZADO * media_global) / (acumulador[0] + SUAVIZADO)

    def _nota(self, acumulador: list[float] | None) -> float:
        """
        Nota media de la zona, ponderada por cuántas reseñas la sostienen.

        Sin reseñas devuelve 0 y **no** una nota media inventada: de una zona sin
        reseñar no se sabe si es buena, y ponerle un 3 la haría competir con las
        que sí tienen historia. Es la misma decisión que toma `spots.js` en su
        término de valoración, y por el mismo motivo.
        """
        if not acumulador or acumulador[3] == 0:
            return 0.0
        return acumulador[2] / acumulador[3]

    @staticmethod
    def _aforo(acumulador: list[float] | None) -> float:
        """
        El aforo medio de lo que ya se hizo en esa zona.

        ------------------------------------------------------------------
        Por qué hizo falta, y se descubrió en pantalla
        ------------------------------------------------------------------
        Sin esta columna, el recomendador contestaba **«haz tu feria de comida
        para 200 personas en el Santander Arena»**, con una nota de 2,8 de fondo,
        por encima de la Plaza de Maipú que tiene 4,5. No era un error de código:
        el modelo recibía el aforo del evento que se está planeando, pero no
        tenía forma de saber que el promedio alto de esa celda venía de eventos
        de tres mil personas. Con una sola de las dos cifras, «acá funciona bien»
        y «acá funciona bien *para eventos enormes*» son indistinguibles.

        Con las dos, el modelo puede descontar: si lo que se planea es un décimo
        de lo que suele hacerse ahí, el promedio de la zona no aplica. Es el
        confusor del aforo —el mismo que se midió en el dataset— resuelto con lo
        único que se puede resolver, que es una columna observable.

        Cero significa «nadie declaró aforo acá», no «el aforo es cero»: las
        plazas abiertas no lo declaran. Es la misma convención que la nota.
        """
        if not acumulador or acumulador[5] == 0:
            return 0.0
        return acumulador[4] / acumulador[5]

    def competencia(self, fila: dict) -> int:
        """
        Cuántos eventos ya anunciados hay cerca, en esos mismos días.

        No es historia: es lo que un organizador ve al elegir fecha. Cuenta solo
        lo anunciado **antes** que este evento, que es lo único que podía saber.
        """
        desde = fila["fecha"] - timedelta(days=DIAS_DE_COMPETENCIA)
        hasta = fila["fecha"] + timedelta(days=DIAS_DE_COMPETENCIA)
        cuantos = 0
        for otro in self._anuncios:
            if otro["publicado"] >= fila["publicado"]:
                break
            if otro["id"] == fila["id"] or otro["celda"] != fila["celda"]:
                continue
            if desde <= otro["fecha"] <= hasta:
                cuantos += 1
        return cuantos

    def para(self, fila: dict) -> dict:
        """Los agregados que se conocían el día en que este evento se publicó."""
        self._avanzar_hasta(fila["publicado"])
        celda_categoria = self._celda_categoria.get((fila["celda"], fila["categoria"]))
        return {
            "historia_celda_categoria": self._promedio(celda_categoria),
            "antecedentes": celda_categoria[0] if celda_categoria else 0.0,
            "suficientes": 1.0 if celda_categoria and celda_categoria[0] >= MINIMO_ANTECEDENTES else 0.0,
            "historia_celda": self._promedio(self._celda.get(fila["celda"])),
            "historia_categoria": self._promedio(self._categoria.get(fila["categoria"])),
            "nota_de_la_zona": self._nota(celda_categoria),
            "aforo_de_la_zona": self._aforo(celda_categoria),
            "competencia": float(self.competencia(fila)),
        }


# ---------------------------------------------------------------------------
# El vector
# ---------------------------------------------------------------------------
#: Las columnas categóricas se abren en indicadores (one-hot).
#:
#: Hace falta para que la comparación con Ridge sea justa: con el mes como número
#: del 1 al 12, una regresión lineal estaría obligada a creer que diciembre es
#: doce veces enero, y perdería por la codificación y no por el modelo. Lo que se
#: quiere demostrar es otra cosa —que la interacción categoría × zona no se puede
#: escribir como una suma— y para eso Ridge tiene que partir en igualdad.
CATEGORICAS = ("categoria", "celda", "mes", "dia_semana", "franja")

NUMERICAS = (
    "aforo",
    "sin_aforo",
    "antelacion",
    "historia_celda_categoria",
    "antecedentes",
    "suficientes",
    "historia_celda",
    "historia_categoria",
    "nota_de_la_zona",
    "aforo_de_la_zona",
    "competencia",
)

#: Las que no significan nada. Entran como cualquier otra: si alguna sube en la
#: importancia por permutación, hay sobreajuste o hay fuga.
#:
#: `hash_organizador` entra en la matriz pero **no cuenta como placebo**. Se
#: puso como tal y al medirlo quedó en el puesto 19 de 93: un hash del
#: organizador sigue siendo una función del organizador, y la calidad del
#: organizador es la mitad del confusor. Se queda porque mide cuánta identidad
#: sobrevive a un hash, que es una cifra interesante por su cuenta.
#: `largo_del_nombre` tampoco es placebo, por lo mismo: los nombres salen de una
#: bolsa por categoría, así que su largo lleva una traza de la categoría. Medido
#: en +0,12 de correlación con el objetivo. Se queda en la matriz; lo que no
#: puede es contarse como prueba de que no hay sobreajuste.
PLACEBOS = ("dia_del_mes", "ruido")
OTRAS = ("hash_organizador", "largo_del_nombre")


def construir(filas: list[dict]) -> tuple[np.ndarray, np.ndarray, list[str], list[dict]]:
    """
    La matriz de características, el objetivo y los nombres de las columnas.

    Las filas se ordenan por fecha de publicación antes de nada, porque la
    historia se construye avanzando: procesarlas desordenadas daría agregados
    distintos para las mismas filas, y la diferencia no se vería en ninguna
    parte salvo en el resultado.
    """
    ordenadas = sorted(filas, key=lambda f: (f["publicado"], f["id"]))
    historia = Historia(ordenadas)

    agregados = [historia.para(fila) for fila in ordenadas]

    # Los valores posibles de cada categórica salen del dataset completo, no del
    # entrenamiento: si una celda aparece solo en la prueba, su columna tiene que
    # existir igual (valdrá cero en todas las filas de entrenamiento). Saber que
    # una celda existe no es saber cómo le fue.
    niveles = {
        campo: sorted({fila[campo] for fila in ordenadas}) for campo in CATEGORICAS
    }

    nombres: list[str] = []
    for campo in CATEGORICAS:
        nombres += [f"{campo}={valor}" for valor in niveles[campo]]
    nombres += list(NUMERICAS)
    nombres += list(PLACEBOS)
    nombres += list(OTRAS)

    X = np.zeros((len(ordenadas), len(nombres)), dtype=np.float64)
    y = np.zeros(len(ordenadas), dtype=np.float64)

    for i, (fila, agregado) in enumerate(zip(ordenadas, agregados)):
        columna = 0
        for campo in CATEGORICAS:
            for valor in niveles[campo]:
                if fila[campo] == valor:
                    X[i, columna] = 1.0
                columna += 1
        for campo in NUMERICAS:
            X[i, columna] = float(agregado[campo] if campo in agregado else fila[campo])
            columna += 1
        for campo in (*PLACEBOS, *OTRAS):
            X[i, columna] = float(fila[campo])
            columna += 1
        y[i] = fila["interes_7d"]

    return X, y, nombres, ordenadas


def particion_temporal(filas: list[dict], meses_de_prueba: int = 3) -> int:
    """
    Dónde cortar para que la prueba sea el futuro y no una muestra al azar.

    Devuelve el índice del primer evento de prueba, sobre las filas **ya
    ordenadas por publicación** como las devuelve `construir`.

    Un split aleatorio sobre estos datos filtra por dos caminos a la vez: dos
    eventos de la misma celda la misma semana son casi duplicados, y el cambio de
    régimen del último trimestre quedaría repartido entre entrenamiento y prueba
    —o sea que el modelo habría visto el futuro que se le pide predecir—. Los dos
    efectos suben la nota sin que el modelo sea mejor.
    """
    ordenadas = sorted(filas, key=lambda f: (f["publicado"], f["id"]))
    ultima = ordenadas[-1]["publicado"]
    corte = ultima - timedelta(days=round(meses_de_prueba * 30.44))
    for i, fila in enumerate(ordenadas):
        if fila["publicado"] >= corte:
            return i
    return len(ordenadas) - 1
