"""
El buscador con IA: interpretar una consulta escrita como la escribe la gente.

    GET /api/search/interpretar?q=conciertos este finde en providencia

Pública como la búsqueda de eventos, porque no toca nada de nadie: lee la consulta y
devuelve lo que entendió. Ver `app/ml/buscador/interpretar.py`.
"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.time import en_local, utcnow
from app.ml.buscador.interpretar import interpretar
from app.models.category import Category

router = APIRouter(prefix="/api/search", tags=["buscador"])


@router.get("/interpretar")
async def interpretar_consulta(
    q: str = Query(..., min_length=1, max_length=200, description="Lo que la persona escribió"),
    db: Session = Depends(get_db),
):
    categorias = {c.name: c.id for c in db.query(Category).all()}
    # «Hoy» es el de Santiago, no el del servidor: a las 22:00 en Chile ya es mañana
    # en UTC, y «eventos hoy» devolvería los de mañana.
    hoy = en_local(utcnow()).date()
    return interpretar(q, hoy, categorias)
