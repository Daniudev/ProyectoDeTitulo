# VALIDACIÓN DE RUN/RUT CHILENO
def validate_rut(rut): 
    if not rut:
        return False
    
    rut = rut.replace(".", "").replace("-", "")
    
    if len(rut) < 2:
        return False
    
    cuerpo = rut[:-1] 
    dv = rut[-1].upper() 
    
    try: 
        cuerpo = int(cuerpo) 
    except ValueError: 
        return False

    suma = 0 
    multiplicador = 2
    
    for d in reversed(str(cuerpo)): 
        suma += int(d) * multiplicador 
        multiplicador = multiplicador + 1 if multiplicador < 7 else 2 
    
    dv_esperado = str(11 - (suma % 11)) 
    if dv_esperado == '11':
        dv_esperado = '0' 
    elif dv_esperado == '10': 
        dv_esperado = 'K' 
    
    return dv == dv_esperado 