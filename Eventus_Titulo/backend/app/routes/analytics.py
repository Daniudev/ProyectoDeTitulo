"""
Las cifras del organizador sobre sus propios eventos.

`AnalyticsService` existe desde el 23 de agosto de 2026 con sus cuatro métodos
escritos y probados, y hasta hoy **ninguna ruta los exponía**: el proxy de éxito se
calculaba y no llegaba a ninguna pantalla. Esto es esa puerta.

------------------------------------------------------------------------
Lo que se puede ver y quién puede verlo
------------------------------------------------------------------------
Estas cifras son **información de negocio privada**. Cuánto interés genera un
organizador, cuál es su mejor evento y cuáles le funcionan peor es exactamente lo
que su competencia querría saber, y no es un dato público como el nombre de un
evento o su lugar.

Así que la regla es una y sin excepciones cómodas: **cada quien ve lo suyo.**

    GET /api/analytics/organizador/resumen   → el de quien pide, y solo el suyo.
                                               No recibe un id: si lo recibiera,
                                               habría que comprobarlo, y una
                                               comprobación que se puede olvidar
                                               es un agujero esperando. Sin
                                               parámetro no hay nada que olvidar.

    GET /api/analytics/evento/{event_id}     → solo si el evento es tuyo. Aquí el
                                               id es inevitable, así que la
                                               comprobación es explícita.

El administrador **no** entra por aquí. No es un descuido: `require_admin` existe
y podría añadirse en una línea, pero un administrador no tiene ninguna tarea que
necesite el panel de rendimiento de un organizador concreto. Lo que sí necesita
—la cola de revisión, las solicitudes, los tickets— ya lo tiene en su panel. Dar
acceso «por si acaso» es cómo se acaba con un rol que lo ve todo.

------------------------------------------------------------------------
Por qué la comparación es contra uno mismo
------------------------------------------------------------------------
`resumen_de_organizador` compara al organizador con **sus propios eventos
anteriores** y no con otros. Está razonado en el servicio y conviene repetirlo
aquí, porque es lo que hace que esta ruta no necesite ver datos ajenos:
compararlo con alguien de cinco mil seguidores no le informa de nada y solo le
dice que es pequeño, que ya lo sabe.
"""
import json
from datetime import date
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core import planes
from app.core.database import get_db
from app.models.event import Event
from app.models.user import User
from app.routes.users import get_current_user
from app.ml.caracteristicas import PLACEBOS
from app.ml.modelo import CARPETA, obtener_modelo
from app.services import spots_service
from app.services.analytics_service import AnalyticsService

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


def _exigir_el_recomendador(usuario: User) -> None:
    """
    «Dónde publicar» es del plan Productora: sin él, 402 con el precio.

    El mismo código que promocionar sin pagar, y por lo mismo: no es un error
    de quien pide, es la respuesta a «¿esto entra en mi plan?», y lleva dentro lo
    que cuesta que entre. La pantalla lo lee y ofrece el plan en vez del
    formulario.

    Mira `usuario.plan` como el resto de las reglas de planes —el cupo, las
    imágenes, la promoción—, y basta: `get_current_user` ya le venció el plan
    a quien se le acabó el mes (`PagoService.vencer_planes`).
    """
    if not planes.tiene_recomendador(usuario.plan or planes.GRATIS):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                "Dónde publicar es parte del plan Productora "
                f"({planes.en_pesos(planes.PRECIO_PRODUCTORA_MENSUAL_CLP)} al mes)."
            ),
        )


@router.get("/organizador/resumen")
async def resumen_del_organizador(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Las cifras propias: cuántos eventos, el interés medio, el mejor, y el detalle
    evento a evento ordenado del más reciente al más antiguo.

    **No pide acreditación**, solo sesión. Y es deliberado: `documents_verified`
    es lo que hace falta para *publicar*, no para mirar lo que uno ya publicó. Un
    organizador al que se le revoca la acreditación no deja de ser el dueño de su
    historial — quitarle también la vista de sus propios números sería un castigo
    que nadie decidió.

    Quien nunca publicó nada recibe la misma forma con ceros y `detalle` vacío, no
    un 404. La pantalla necesita algo que pintar, y «todavía no hay nada» es un
    estado legítimo del panel, no un error.
    """
    return AnalyticsService.resumen_de_organizador(db, current_user.id)


@router.get("/evento/{event_id}")
async def resumen_del_evento(
    event_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Las cifras de un evento propio: el proxy comparable más los crudos.

    Los crudos —me gusta, guardados, preguntas, RSVP, reseñas— sirven para la
    pantalla y **no** para comparar entre eventos de distinta edad; para eso está
    `interes_7d`, que es el único con ventana fija. La respuesta los separa a
    propósito en vez de sumarlos en un «total» que mezclaría las dos cosas.
    """
    evento = db.query(Event).filter(
        Event.id == event_id, Event.deleted_at.is_(None)
    ).first()

    if evento is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="El evento no existe")

    if evento.organizer_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Estas cifras son del organizador del evento",
        )

    return AnalyticsService.resumen_de_evento(db, event_id)


@router.get("/brecha")
async def brecha_oferta_interes(
    _usuario: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Dónde hay interés que la oferta no cubre, por categoría.

    ------------------------------------------------------------------------
    Por qué esto y no lo que se pidió literalmente
    ------------------------------------------------------------------------
    La petición era «analizar dónde se hicieron más eventos **exitosos o
    fallidos** por categoría, para vender puntos de interés». La segunda mitad la
    resuelve el recomendador de zonas. La primera tiene un problema que conviene
    decir en voz alta antes de que lo diga otro:

    **Eventus no puede saber si un evento fue un éxito.** No ve el objetivo de
    quien lo organizó: un taller con treinta personas puede ser un éxito rotundo y
    un festival con tres mil un fracaso si esperaba diez mil. El aforo declarado no
    sirve de denominador —no está verificado y a menudo significa «sin límite»— y
    una plataforma que escribe «fallido» en el panel del cliente que paga por el
    panel no sobrevive a la primera reunión.

    Así que se cambia la pregunta por una que **sí** se puede contestar con lo que
    ya se registra, y que además es más vendible:

        de «dónde hubo eventos exitosos»
        a  «dónde hay interés que la oferta no cubre»

    Cero etiquetas de éxito, cero juicios. En vez de repartir culpas, señala un
    hueco de mercado, que es lo que un organizador compra.

    ------------------------------------------------------------------------
    Qué es esto metodológicamente, sin inflarlo
    ------------------------------------------------------------------------
    Análisis descriptivo de dos distribuciones —oferta e interés— y su diferencia.
    **No es aprendizaje automático y no se presenta como tal.**

    Y sobre datos sembrados es **descriptivo del catálogo, no de Santiago**. Tiene
    que decirse con esas palabras, y por eso la respuesta lleva `alimentado_con`:
    la pantalla enseña siempre sobre cuántos eventos se calculó.

    ------------------------------------------------------------------------
    Por qué se calcula aquí y no en el navegador
    ------------------------------------------------------------------------
    El módulo `brecha.js` del prototipo lo calculaba en el cliente, recibiendo una
    función `interesDe`. Aquí no: hacerlo en el navegador obliga a mandarle el
    interés de **todos** los eventos futuros del catálogo, que son cientos, y a
    exponer por evento una cifra que hoy solo ve su dueño. Es un agregado de
    mercado, así que se agrega donde están los datos. Del módulo original se porta
    `frase()`, que es la única parte que la pantalla necesita.

    Se compara **cuota con cuota** y no cifra con cifra: «120 guardados de música»
    no dice nada sin saber cuánta música hay programada, y es lo que permite
    comparar categorías de tamaños muy distintos.

    Pide sesión pero no acreditación: es información de mercado agregada, la misma
    para todos, no las cifras de nadie en concreto.
    """
    from app.models.category import Category
    from app.core.time import utcnow

    ahora = utcnow()
    # Solo lo que está por delante: la brecha es una oportunidad, y una oportunidad
    # se mide sobre lo que se puede programar, no sobre lo que ya ocurrió.
    proximos = db.query(Event.id, Event.category_id).filter(
        Event.deleted_at.is_(None),
        Event.estado == "publicado",
        Event.date > ahora,
    ).all()

    total_oferta = len(proximos)
    interes = AnalyticsService.interes_de_eventos(db, [e.id for e in proximos])
    interes_total = sum(interes.get(e.id, 0) for e in proximos)

    categorias = db.query(Category).all()

    if total_oferta == 0 or interes_total == 0:
        # Sin nada programado o sin ninguna señal de interés no hay brecha que
        # medir, y devolver ceros invitaría a leer un empate donde no hay dato.
        return {
            "filas": [],
            "alimentado_con": {"eventos": total_oferta, "interes": interes_total},
        }

    filas = []
    for c in categorias:
        suyos = [e for e in proximos if e.category_id == c.id]
        suma = sum(interes.get(e.id, 0) for e in suyos)
        cuota_oferta = len(suyos) / total_oferta
        cuota_interes = suma / interes_total
        filas.append({
            "categoria": {"id": c.id, "name": c.name},
            "eventos": len(suyos),
            "interes": suma,
            "cuota_oferta": cuota_oferta,
            "cuota_interes": cuota_interes,
            # Positiva: se busca más de lo que se programa. Negativa: al revés.
            "brecha": cuota_interes - cuota_oferta,
            "interes_por_evento": (suma / len(suyos)) if suyos else 0,
        })

    filas.sort(key=lambda f: f["brecha"], reverse=True)
    return {
        "filas": filas,
        "alimentado_con": {"eventos": total_oferta, "interes": interes_total},
    }


@router.get("/recomendaciones")
async def recomendaciones_de_zona(
    category_id: int | None = None,
    fecha: date | None = None,
    mes: int | None = None,
    dia_semana: int | None = None,
    franja: int | None = None,
    escala: str = "mediano",
    limite: int = 5,
    incluir_rejilla: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Dónde conviene hacer un evento como el que estás pensando.

    Devuelve hasta cinco celdas de la rejilla, ordenadas, cada una con su
    predicción, su nivel, cuántos eventos anteriores la sostienen y las razones
    concretas de por qué está donde está. `incluir_rejilla=true` añade además
    todas las celdas con su puntuación, para pintar el mapa.

    ------------------------------------------------------------------
    Los candidatos y la rejilla van en la MISMA respuesta
    ------------------------------------------------------------------
    Podrían ser dos endpoints y sería más limpio de leer. Serían también dos
    llamadas que pueden llegar desfasadas: la rejilla de una petición y los
    candidatos de otra, pintados juntos, enseñando un top-5 que no coincide con
    los colores de abajo. Es la forma que ya probó `spots.js` y se conserva.

    ------------------------------------------------------------------
    Nunca 503, y por eso `estado` es parte de la respuesta
    ------------------------------------------------------------------
    `fecha` es parte de la pregunta y no un adorno: la estacionalidad entra en la
    predicción y la competencia es una afirmación sobre una semana concreta. Sin
    ella se contesta igual, pero la cifra es la de un mes cualquiera y no se dice
    nada sobre con quién competirías — antes se usaba **hoy** para las dos cosas
    sin avisar, que es contestar una pregunta que nadie hizo.

    Si el modelo entrenado no está —el `.joblib` no se copió, la versión de
    scikit-learn no coincide— esto sigue contestando 200 con
    `estado: "heuristica"` y la puntuación de tres términos. Quien pinta la
    pantalla mira `estado` y decide si enseñar el número o solo el orden.

    ------------------------------------------------------------------
    Pide el plan Productora, y no la acreditación
    ------------------------------------------------------------------
    El plan es decisión de Daniel del 9 de noviembre de 2026. La pantalla de
    Planes ya lo vendía como parte de Productora —«Te sugerimos las mejores
    zonas para publicar»— mientras esta ruta le contestaba a cualquiera con
    sesión, o sea que se prometía algo que nadie comprobaba. Y es lo que
    sostiene el precio del plan: ver la nota de `PRECIO_PRODUCTORA_MENSUAL_CLP`.

    La acreditación sigue sin pedirse: elegir dónde hacer un evento es lo que
    uno hace *antes* de tener papeles, y exigirlos aquí sería pedirle a alguien
    que se comprometa con un recinto antes de saber si vale la pena.
    """
    _exigir_el_recomendador(current_user)
    if limite < 1 or limite > 20:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El límite va de 1 a 20 candidatos.",
        )
    return spots_service.recomendar(
        db,
        category_id=category_id,
        fecha=fecha,
        mes=mes,
        dia_semana=dia_semana,
        franja=franja,
        escala=escala,
        limite=limite,
        incluir_rejilla=incluir_rejilla,
    )


@router.get("/modelo")
async def ficha_del_modelo(current_user: User = Depends(get_current_user)):
    """
    Qué modelo está contestando, con qué datos se entrenó y cuánto se equivoca.

    Existe para poder enseñarlo en vivo: la versión, la semilla, el error medio y
    la tabla de baselines contra la que se comparó, servidos por el sistema que
    está corriendo. Es la diferencia entre decir «el modelo acierta» y abrir una
    URL delante de quien pregunta.

    Sin modelo cargado devuelve `disponible: false` y nada más. No es un error: es
    el estado en el que la pantalla enseña la heurística.
    """
    paquete = obtener_modelo()
    if not paquete:
        return {"disponible": False, "estado": "heuristica"}

    metadatos = paquete.metadatos or {}
    return {
        "disponible": True,
        "estado": "modelo",
        "version": metadatos.get("version"),
        "familia": metadatos.get("familia"),
        "parametros": metadatos.get("parametros"),
        "semilla": metadatos.get("semilla"),
        "entrenado_con": metadatos.get("entrenado_con"),
        "generado": metadatos.get("generado"),
        "resultado": metadatos.get("anidada", {}),
        "importancias": (metadatos.get("importancias") or [])[:10],
        "importancias_por_grupo": _importancias_por_grupo(metadatos.get("importancias") or []),
        "intervalos": metadatos.get("intervalos"),
        # La tabla contra la que se compara. El comentario de arriba decía que se
        # servía y no se servía: solo estaba en `baselines.json`, y sin ella «le
        # gana a B3» no se puede poner en contexto delante de nadie.
        "baselines": _baselines(),
        "dataset": _leer_json(_MANIFEST),
    }


_MANIFEST = Path(__file__).resolve().parents[1] / "ml" / "datos" / "manifest.json"



def _leer_json(ruta: Path) -> dict | None:
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _baselines() -> dict | None:
    """La evaluación de los siete baselines y el oráculo, sin el desglose por tramo."""
    datos = _leer_json(CARPETA / "baselines.json")
    if not datos:
        return None
    return {
        "eventos": datos.get("eventos"),
        "cortes": len(datos.get("cortes") or []),
        "prueba": datos.get("prueba"),
        "mae_oraculo": datos.get("mae_oraculo"),
        "margen_disponible": datos.get("margen_disponible"),
        "tabla": [
            {k: fila.get(k) for k in ("baseline", "mae", "rmse", "spearman", "contra_b3")}
            for fila in datos.get("tabla") or []
        ],
    }


def _importancias_por_grupo(importancias: list[dict]) -> list[dict]:
    """
    La importancia por permutación, sumada por familia de variable.

    El modelo ve una columna por celda, por mes y por categoría —«celda=-4651:-8199»,
    «mes=9»—, y una lista de las diez primeras así no se puede leer delante de
    nadie: la mitad son celdas sueltas con números negativos. Agrupadas dicen lo
    que hay que decir: cuánto pesa *dónde*, *cuándo* y *qué*.

    Es la suma de lo que aporta cada columna del grupo permutada por separado, no
    la de permutar el grupo entero, y se dice así en la pantalla.
    """
    grupos: dict[str, dict] = {}
    for fila in importancias:
        columna = fila.get("columna", "")
        grupo = columna.split("=", 1)[0]
        g = grupos.setdefault(grupo, {"grupo": grupo, "importancia": 0.0, "columnas": 0})
        g["importancia"] += fila.get("importancia") or 0.0
        g["columnas"] += 1
    for g in grupos.values():
        # Los placebos de `caracteristicas.py`: la vara de «esto no dice nada».
        g["placebo"] = g["grupo"] in PLACEBOS
    return sorted(grupos.values(), key=lambda g: g["importancia"], reverse=True)


@router.get("/zona/resenas")
async def resenas_de_una_zona(
    celda: str,
    category_id: int | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Lo que escribió la gente sobre los eventos que ya se hicieron en una zona.

    Es la pregunta siguiente a «dónde publicar»: una nota de 3,1 no dice si el
    problema fue el sonido, la comida o que no había dónde estacionar, y esas tres
    se arreglan de forma distinta.

    Devuelve los **textos en crudo**. Quien los agrupa por aspecto es
    `aspectos.js` en el cliente, que cita literal en vez de redactar: un resumen
    generado podría poner en boca de alguien algo que no dijo, y esto es un
    producto sobre la reputación de terceros.

    Del plan Productora, como las recomendaciones: es el detalle de una zona de
    «dónde publicar», y una mitad de la pantalla no se cobra si la otra sí.
    """
    _exigir_el_recomendador(current_user)
    return spots_service.resenas_de_la_zona(db, celda, category_id)
