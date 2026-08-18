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
        return v.strip().title()  # Capitalizar nombre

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
        return v.strip().title() if v else v

# Esquema de respuesta
class CategoryResponse(CategoryBase):
    id: int
    
    class Config:
        from_attributes = True