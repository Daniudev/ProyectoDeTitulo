"""
Un simulador de Webpay Plus: el otro lado de la pasarela de pago.

------------------------------------------------------------------------
Qué es y qué no es
------------------------------------------------------------------------
Eventus no integra un medio de pago real —decisión del 23 de agosto de 2026, ver
`Documentacion/MODELO_DE_NEGOCIO_2026-08-23.md` §5—, pero sí hace el ejercicio
de compra completo. Y si se simula una pasarela, se simula **una concreta**: la
de Webpay Plus de Transbank, con su flujo de dos tiempos.

    1. El comercio crea la transacción      → recibe un token y una URL
    2. Manda al usuario a esa URL           → con el token en un formulario
    3. El usuario paga (o no)               → esta es la pantalla que se simula
    4. Vuelve a la URL de retorno           → con el token en la dirección
    5. El comercio CONFIRMA la transacción  → recién ahí sabe si se pagó
    6. Solo entonces entrega lo comprado

Este paquete es **Transbank**, no Eventus. Tiene su propia tabla, sus propias
rutas y su propia pantalla, y Eventus no lo toca más que a través del contrato
(`app/core/webpay.py`). La separación no es por orden: es la que hay en la vida
real, y deja claro qué sabe cada lado. El número de tarjeta se escribe aquí y
aquí se queda —solo se guardan sus cuatro últimos dígitos—; Eventus no lo ve
nunca.

------------------------------------------------------------------------
Solo tarjetas de prueba
------------------------------------------------------------------------
Acepta las tarjetas de prueba que publica Transbank para su ambiente de
integración y rechaza cualquier otro número diciendo que es un simulador. Es la
precaución que pedía el modelo de negocio: que nadie, probando o en la demo,
teclee una tarjeta real en un formulario.
"""
