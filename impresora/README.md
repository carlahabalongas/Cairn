# Cairn · impresión de las piezas

Programa en Python que imprime en una **Prusa MINI** la pieza de cada web que registra la extensión, en el momento en que se visita. La pieza es un hexágono plano: un vértice por categoría, en el mismo orden que en la extensión, con la misma forma que en la pantalla de la extensión: el radio de cada vértice crece con la raíz del número de cookies de esa categoría (0,22 + 0,11 × √n, con n como mucho 30), y el vértice más largo mide 22 mm. Cada pieza se coloca en el hueco libre más cercano a la esquina delantera izquierda de la cama, sin pisar las anteriores.

## Requisitos

- Python 3.
- `pyserial` para hablar con la impresora por USB:

  ```bash
  pip install pyserial
  ```
- Una Prusa MINI conectada al ordenador por USB. El programa busca los puertos `/dev/cu.usbmodem*`, `/dev/cu.usbserial*`, `/dev/ttyUSB*` y `/dev/ttyACM*` en macOS y Linux, y los puertos `COM` en Windows.

## Uso

```bash
python3 impresora/impresion_hexagonos.py
```

Se abre una página de control en `http://127.0.0.1:8033`. También se puede controlar todo desde la pestaña **Impresión** de la página de registro de la extensión.

1. **Conectar**: elige el puerto de la impresora y conecta.
2. **Preparar impresora**: calienta la cama, la mide con la sonda y calienta la boquilla. Se hace una vez al empezar.
3. Navega con Chrome. Cada web que registra la extensión entra en la cola y se imprime en orden.
4. Cuando la cama se llena, las webs esperan en la cola. Retira las piezas y pulsa **He vaciado la cama**.

**PARAR** envía una parada de emergencia; después hay que apagar y encender la impresora.

### Opciones

| Opción | Para qué |
|---|---|
| `--demo` | Usa una impresora simulada, para probar sin la Prusa MINI |
| `--puerto-web N` | Escucha en otro puerto local (hay que cambiarlo también en `extension/background.js` y `extension/registro/impresion.js`) |
| `--no-abrir` | No abre la página de control en el navegador |
| `--forma pantalla` o `--forma lineal` | Forma de las piezas. «pantalla» (la predeterminada) es la de la extensión. «lineal», la de las primeras versiones (radio = (cookies, como mucho 10) + 1, por 2 mm), sirve para terminar una serie empezada con ella |

## Ajustes

Se cambian desde la página de control o desde la pestaña Impresión, y se guardan en `ajustes_impresion_hexagonos.json`, junto al programa. Por defecto:

| Ajuste | Valor |
|---|---|
| Forma de la pieza | Como en pantalla |
| Tamaño | 22 mm de radio en el vértice más largo (30 cookies o más); la pieza más grande mide 44 mm |
| Separación entre piezas | 3 mm |
| Margen al borde de la cama | 8 mm |
| Contornos por pieza | 2 |
| Capas | 6 (0,15 + 5 × 0,2 = 1,15 mm de alto, para que la pieza sea rígida y no se doble al despegarla) |
| Altura de la primera capa | 0,15 mm |
| Cantidad de plástico | ×2 en la primera capa, ×1,5 en el resto |
| Tiempo mínimo por capa | 8 s (las piezas pequeñas esperan a que la capa de abajo se enfríe) |
| Ventilador de capa | desde la 2.ª capa |
| Velocidad al dibujar | 10 mm/s |
| Temperaturas | boquilla 172 °C, cama 60 °C, reposo 150 °C |
| Repetir webs | sí (desmárcalo para imprimir cada web una sola vez mientras esté en la cama) |

Las piezas que hay en la cama se guardan en `cama_impresion_hexagonos.json`, así que al volver a abrir el programa no imprime encima de lo que ya hay. Los dos archivos JSON se crean al usarlo y no se suben al repositorio.

## Seguridad

El servidor solo escucha en `127.0.0.1` y solo acepta peticiones de la propia página de control y de la extensión (`chrome-extension://`): una web cualquiera no puede mandar a imprimir.

## API local

La usa la extensión. Todas las respuestas son JSON.

| Ruta | Método | Qué hace |
|---|---|---|
| `/estado?desde=N` | GET | Estado de la impresora, cola, piezas de la cama, ajustes y registro de órdenes a partir de la línea N |
| `/puertos` | GET | Puertos serie disponibles |
| `/imprimir` | POST | Añade una web a la cola: `{"dominio": "…", "valores": [6 números]}` |
| `/conectar`, `/desconectar` | POST | Conecta (`{"puerto": "…"}`) o desconecta la impresora |
| `/emergencia` | POST | Parada de emergencia |
| `/ajustes` | POST | Cambia ajustes: `{"clave": valor}` |
| `/accion` | POST | `{"accion": "preparar" \| "pausar" \| "reposo" \| "apagar" \| "aparcar" \| "quitar" \| "vaciar_cola" \| "cama_vacia" \| "ejemplo"}` |
