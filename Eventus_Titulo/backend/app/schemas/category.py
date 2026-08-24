"""
Esquemas Pydantic para Categorías
Validación y serialización de datos
"""
from pydantic import BaseModel, validator
from typing import Optional

# Esquema base
class CategoryBase(BaseModel):
    name: str
    description: Optional[str] = None
    icon: str = "calendar-event"
    
    @validator('name')
    def validate_name(cls, v):
        if len(v.strip()) < 2:
            raise ValueError('El nombre debe tener al menos 2 caracteres')
        # Se guarda tal como lo escribieron, solo sin espacios sobrantes.
        #
        # Antes había un `.title()`. Dos problemas: `.title()` es incorrecto en
        # español —«Arte y Cultura» salía «Arte Y Cultura»— y, al vivir en
        # `CategoryBase`, `CategoryResponse` lo heredaba y lo aplicaba **en la
        # respuesta**, así que la API devolvía un nombre distinto al de la base.
        return v.strip()

# Esquema para crear categoría
class CategoryCreate(CategoryBase):
    pass

# Esquema para actualizar categoría
class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    icon: Optional[str] = None
    
    @validator('name')
    def validate_name(cls, v):
        if v and len(v.strip()) < 2:
            raise ValueError('El nombre debe tener al menos 2 caracteres')
        return v.strip() if v else v

# Esquema de respuesta
class CategoryResponse(CategoryBase):
    id: int
    
    class Config:
        from_attributes = True