"""
Las pantallas del simulador, en HTML servido por el backend.

------------------------------------------------------------------------
Por qué aquí y no en la app de React
------------------------------------------------------------------------
Porque en la vida real esta pantalla **no es del comercio**: es de Transbank,
vive en otra dirección y el comercio solo manda al usuario allí y lo espera de
vuelta. Ponerla dentro de la app de Eventus enseñaría un flujo que no existe —el
de pagar sin salir de la tienda— y escondería el que sí hay que entender: la
salida a la pasarela y la vuelta con un token que todavía hay que confirmar.

Parecida a la de Webpay en el orden de las cosas —monto, tarjeta, banco—, sin
su logotipo ni su marca, y con el aviso de simulador siempre a la vista.
"""
from html import escape

from app.simulador_webpay.modelo import TransaccionWebpay
from app.simulador_webpay.servicio import TARJETAS, segundos_para_pagar

PREFIJO = "/webpay-simulado"

TIPOS = {"credito": "Crédito", "debito": "Débito", "prepago": "Prepago"}


def _pesos(monto: int) -> str:
    return f"${monto:,}".replace(",", ".")


def _numero_legible(numero: str) -> str:
    """En grupos de cuatro, como se lee en la tarjeta. Amex va 4-6-5."""
    if len(numero) == 15:
        return f"{numero[:4]} {numero[4:10]} {numero[10:]}"
    return " ".join(numero[i:i + 4] for i in range(0, len(numero), 4))


ESTILOS = """
:root { --acento: #a3004f; --acento-oscuro: #7d003c; --texto: #1d1d24; --suave: #5d5d6b;
        --borde: #d9d9e1; --fondo: #f3f3f6; --error: #b42318; --ok: #1f7a3d; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
       background: var(--fondo); color: var(--texto); }
.barra { display: flex; align-items: center; justify-content: space-between; gap: 12px;
         padding: 14px 20px; background: var(--acento); color: #fff; }
.marca { font-weight: 800; letter-spacing: .02em; font-size: 18px; }
.sim { font-size: 12px; font-weight: 600; background: rgba(255,255,255,.18);
       padding: 4px 10px; border-radius: 999px; }
.caja { max-width: 460px; margin: 24px auto; padding: 0 16px 40px; display: grid; gap: 16px; }
.tarjeta { background: #fff; border: 1px solid var(--borde); border-radius: 14px; padding: 20px; }
.comercio { margin: 0; color: var(--suave); font-size: 14px; }
.monto { margin: 4px 0 6px; font-size: 34px; font-weight: 800; letter-spacing: -.01em; }
.dato { margin: 2px 0; font-size: 13px; color: var(--suave); }
.dato code { font-size: 13px; color: var(--texto); }
.reloj { margin-top: 10px; font-size: 13px; color: var(--suave); }
.reloj strong { color: var(--texto); font-variant-numeric: tabular-nums; }
.aviso { margin: 0; padding: 12px 14px; border-radius: 10px; font-size: 14px; line-height: 1.45;
         background: #fff4e5; border: 1px solid #f5c27a; }
.aviso--error { background: #fdecea; border-color: #f3a59e; color: var(--error); }
form { display: grid; gap: 12px; margin: 0; }
label { display: grid; gap: 6px; font-size: 13px; font-weight: 600; color: var(--suave); }
input, select { font: inherit; font-size: 16px; padding: 11px 12px; border: 1px solid var(--borde);
                border-radius: 10px; background: #fff; color: var(--texto); width: 100%; min-width: 0; }
input:focus, select:focus { outline: 2px solid var(--acento); outline-offset: 1px; }
.fila { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.boton { font: inherit; font-weight: 700; font-size: 16px; padding: 13px; border-radius: 10px;
         border: none; cursor: pointer; }
.boton--pagar { background: var(--acento); color: #fff; }
.boton--pagar:hover { background: var(--acento-oscuro); }
.boton--secundario { background: transparent; color: var(--acento); border: 1px solid var(--borde); }
.boton--secundario:hover { background: #fff; border-color: var(--acento); }
h1 { margin: 0 0 4px; font-size: 18px; }
details summary { cursor: pointer; font-weight: 700; font-size: 14px; }
.pruebas p { font-size: 13px; color: var(--suave); line-height: 1.45; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
td, th { padding: 7px 4px; border-bottom: 1px solid var(--borde); text-align: left; }
th { color: var(--suave); font-weight: 600; }
td code { font-size: 12px; }
.res-si { color: var(--ok); font-weight: 600; }
.res-no { color: var(--error); font-weight: 600; }
.usar { font: inherit; font-size: 12px; font-weight: 700; color: var(--acento); background: none;
        border: 1px solid var(--borde); border-radius: 8px; padding: 4px 8px; cursor: pointer; }
.pie { text-align: center; font-size: 12px; color: var(--suave); }
"""


def _pagina(titulo: str, cuerpo: str, script: str = "") -> str:
    return f"""<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<link rel="icon" href="data:,">
<title>{escape(titulo)}</title>
<style>{ESTILOS}</style>
</head>
<body>
<header class="barra">
  <span class="marca">Webpay Plus</span>
  <span class="sim">Simulador · ambiente de pruebas</span>
</header>
<main class="caja">
{cuerpo}
<p class="pie">Simulador de Webpay Plus del proyecto Eventus. No se realizan cobros reales.</p>
</main>
{f"<script>{script}</script>" if script else ""}
</body>
</html>"""


def _resumen(transaccion: TransaccionWebpay, con_reloj: bool = True) -> str:
    reloj = (
        f'<p class="reloj">Tiempo para pagar: <strong id="reloj">--:--</strong></p>'
        if con_reloj else ""
    )
    return f"""
<section class="tarjeta">
  <p class="comercio">Estás pagando a <strong>Eventus</strong></p>
  <p class="monto">{_pesos(transaccion.amount)}</p>
  <p class="dato">Orden de compra <code>{escape(transaccion.buy_order)}</code></p>
  {reloj}
</section>"""


def _reloj(transaccion: TransaccionWebpay) -> str:
    """La cuenta atrás, y la vuelta al comercio cuando llega a cero."""
    segundos = segundos_para_pagar(transaccion)
    destino = f"{PREFIJO}/pagar/expirar?token_ws={escape(transaccion.token)}"
    return f"""
(function () {{
  var restan = {segundos};
  var reloj = document.getElementById('reloj');
  function pintar() {{
    var m = Math.floor(restan / 60), s = restan % 60;
    if (reloj) reloj.textContent = m + ':' + (s < 10 ? '0' : '') + s;
  }}
  pintar();
  var id = setInterval(function () {{
    restan -= 1;
    if (restan <= 0) {{ clearInterval(id); window.location.href = '{destino}'; return; }}
    pintar();
  }}, 1000);
}})();"""


def _formulario_anular(token: str) -> str:
    return f"""
<form method="post" action="{PREFIJO}/pagar/anular">
  <input type="hidden" name="token_ws" value="{escape(token)}">
  <button class="boton boton--secundario" type="submit">Anular compra y volver al comercio</button>
</form>"""


def pantalla_tarjeta(transaccion: TransaccionWebpay, error: str = None, numero: str = "") -> str:
    """El primer paso: la tarjeta, con las de prueba a mano."""
    aviso = f'<p class="aviso aviso--error" role="alert">{escape(error)}</p>' if error else ""

    filas = []
    for digitos, t in TARJETAS.items():
        resultado = (
            '<span class="res-si">Aprueba</span>' if t["aprueba"]
            else '<span class="res-no">Rechaza</span>'
        )
        # Tres columnas y no cuatro: el resultado va bajo la marca, para que la
        # tabla quepa en un celular sin desplazarse hacia el lado.
        filas.append(
            f"<tr><td>{escape(t['marca'])}<br><small>{TIPOS[t['tipo']]} · {resultado}</small></td>"
            f"<td><code>{_numero_legible(digitos)}</code></td>"
            f"<td><button type=\"button\" class=\"usar\" data-numero=\"{digitos}\" "
            f"data-cvv=\"{t['cvv'] or ''}\" data-tipo=\"{t['tipo']}\">Usar</button></td></tr>"
        )

    cuotas = "".join(
        f'<option value="{n}">{"Sin cuotas" if n == 1 else f"{n} cuotas"}</option>'
        for n in range(1, 13)
    )

    cuerpo = f"""
{_resumen(transaccion)}
<p class="aviso">Esto es un <strong>simulador</strong>: solo acepta las tarjetas de prueba de
Transbank que están más abajo. No escribas una tarjeta real.</p>
{aviso}
<section class="tarjeta">
  <h1>Paga con tu tarjeta</h1>
  <form method="post" action="{PREFIJO}/pagar/tarjeta" autocomplete="off">
    <input type="hidden" name="token_ws" value="{escape(transaccion.token)}">
    <label>Número de tarjeta
      <input name="numero" id="numero" inputmode="numeric" required
             placeholder="0000 0000 0000 0000" value="{escape(numero)}">
    </label>
    <div class="fila" id="campos-credito">
      <label>Vencimiento <input name="vencimiento" id="vencimiento" placeholder="MM/AA"></label>
      <label>CVV <input name="cvv" id="cvv" inputmode="numeric" placeholder="123"></label>
    </div>
    <label id="campo-cuotas">Cuotas <select name="cuotas">{cuotas}</select></label>
    <button class="boton boton--pagar" type="submit">Continuar</button>
  </form>
</section>
{_formulario_anular(transaccion.token)}
<section class="tarjeta pruebas">
  <details open>
    <summary>Tarjetas de prueba</summary>
    <p>Son las del ambiente de integración de Transbank. Unas aprueban y otras rechazan,
    para poder ver los dos finales. El vencimiento puede ser cualquiera.</p>
    <table>
      <thead><tr><th>Tarjeta</th><th>Número</th><th></th></tr></thead>
      <tbody>{"".join(filas)}</tbody>
    </table>
    <p>Después el banco pide <strong>RUT 11.111.111-1</strong> y <strong>clave 123</strong>.</p>
  </details>
</section>"""

    script = _reloj(transaccion) + """
(function () {
  var numero = document.getElementById('numero');
  var credito = document.getElementById('campos-credito');
  var cuotas = document.getElementById('campo-cuotas');
  function mostrar(tipo) {
    var esCredito = tipo !== 'debito' && tipo !== 'prepago';
    credito.style.display = esCredito ? '' : 'none';
    cuotas.style.display = esCredito ? '' : 'none';
  }
  document.querySelectorAll('.usar').forEach(function (b) {
    b.addEventListener('click', function () {
      numero.value = b.dataset.numero.replace(/(\\d{4})(?=\\d)/g, '$1 ');
      document.getElementById('cvv').value = b.dataset.cvv;
      document.getElementById('vencimiento').value = b.dataset.cvv ? '12/29' : '';
      mostrar(b.dataset.tipo);
      numero.focus();
    });
  });
})();"""
    return _pagina("Webpay Plus · simulador", cuerpo, script)


def pantalla_banco(transaccion: TransaccionWebpay, tarjeta: dict, error: str = None) -> str:
    """El segundo paso: el banco pide autorizar el pago."""
    aviso = f'<p class="aviso aviso--error" role="alert">{escape(error)}</p>' if error else ""
    if tarjeta["tipo"] == "credito":
        cuotas = transaccion.installments_number
        forma = f"Crédito, {cuotas} cuotas" if cuotas else "Crédito, sin cuotas"
    else:
        forma = "Débito" if tarjeta["tipo"] == "debito" else "Prepago"

    cuerpo = f"""
{_resumen(transaccion)}
{aviso}
<section class="tarjeta">
  <h1>Banco de prueba</h1>
  <p class="dato">Autoriza el pago con tu {escape(tarjeta['marca'])} terminada en
  <strong>{escape(transaccion.card_number or '')}</strong> · {forma}</p>
  <form method="post" action="{PREFIJO}/pagar/banco" autocomplete="off">
    <input type="hidden" name="token_ws" value="{escape(transaccion.token)}">
    <label>RUT <input name="rut" placeholder="11.111.111-1"></label>
    <label>Clave <input name="clave" type="password" placeholder="123"></label>
    <div class="fila">
      <button class="boton boton--secundario" type="submit" name="accion" value="rechazar">Rechazar</button>
      <button class="boton boton--pagar" type="submit" name="accion" value="aceptar">Aceptar</button>
    </div>
  </form>
  <p class="dato">En el ambiente de pruebas el RUT es 11.111.111-1 y la clave 123.</p>
</section>"""
    return _pagina("Webpay Plus · banco de prueba", cuerpo, _reloj(transaccion))


def pantalla_no_disponible(mensaje: str, url_volver: str = None) -> str:
    """Una compra que ya no se puede pagar, con la vuelta al comercio si se sabe."""
    volver = (
        f'<a class="boton boton--pagar" style="text-align:center;text-decoration:none" '
        f'href="{escape(url_volver)}">Volver a Eventus</a>'
        if url_volver else ""
    )
    cuerpo = f"""
<section class="tarjeta">
  <h1>No se puede pagar</h1>
  <p class="dato">{escape(mensaje)}</p>
</section>
{volver}"""
    return _pagina("Webpay Plus · simulador", cuerpo)
