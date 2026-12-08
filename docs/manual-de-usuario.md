<p align="center"><img src="../extension/iconos/icono-128.png" alt="Icono de Cairn" width="80"></p>

# Manual de usuario de Cairn

Este manual explica cómo instalar Cairn, cómo leer sus piedras y mojones y cómo usar cada parte de la extensión, incluida la impresión 3D. También aparece como anexo en la memoria del Trabajo Fin de Máster.

> Las capturas se han hecho con datos de ejemplo: los nombres de las webs son inventados.

**Índice**

1. [Qué es Cairn](#1-qué-es-cairn)
2. [Instalación](#2-instalación)
3. [La ventana emergente](#3-la-ventana-emergente)
4. [La página de registro](#4-la-página-de-registro)
5. [Ajustes y accesibilidad](#5-ajustes-y-accesibilidad)
6. [Impresión 3D de las piedras](#6-impresión-3d-de-las-piedras)
7. [Privacidad, límites y problemas frecuentes](#7-privacidad-límites-y-problemas-frecuentes)

---

## 1. Qué es Cairn

Cairn es una extensión de Google Chrome que hace visibles las cookies y otros rastreadores que deja cada web que visitas. No bloquea nada: observa, clasifica y dibuja.

Cada web visitada se convierte en una piedra con una forma propia. Las piedras de un mismo día se apilan en un mojón, y los mojones de todos los días forman un camino. De forma opcional, cada web puede imprimirse en 3D en el momento de visitarla.

### Las seis categorías

Cada rastreador se clasifica en una de seis categorías. Cada una tiene un color de la paleta Okabe-Ito, pensada para distinguirse también con daltonismo.

| Categoría | Qué agrupa | Ejemplos de nombres |
| --- | --- | --- |
| Necesarias | Cookies que la web necesita para funcionar o para recordar tu consentimiento | consent, cookielawinfo, didomi |
| Seguridad | Protección frente a ataques y comprobación de que eres una persona | csrf, xsrf, recaptcha |
| Analítica | Medición de visitas y de cómo se usa la web | _ga, _gid, hj, clarity |
| Marketing | Publicidad y seguimiento entre webs | _fbp, gclid, crto_ |
| Preferencias | Idioma, moneda y otras elecciones tuyas | lang, locale, currency |
| Desconocido | Rastreadores que no aparecen en ninguna base de datos | — |

<p align="center"><img src="imagenes/figura-01-colores-categorias.png" alt="Las seis categorías con su color y el vértice del hexágono que ocupa cada una" width="720"></p>
<p align="center"><em>Figura 1. Color de cada categoría y vértice del hexágono que ocupa.</em></p>

### Cómo se lee una piedra

La piedra de una web es un hexágono con un vértice por categoría. Cuantos más rastreadores tiene esa categoría, más sale su vértice. En la pantalla el vértice crece cada vez más despacio y deja de crecer a partir de 30 rastreadores; en la pieza impresa crece lo mismo por cada rastreador, hasta 10. El color de la piedra es el de la categoría que predomina.

<p align="center"><img src="imagenes/figura-02-como-se-genera-una-capa.png" alt="Cuatro pasos: cookies de la web, recuento por categoría, piedra hexagonal y capa del mojón" width="900"></p>
<p align="center"><em>Figura 2. Cómo se genera la capa de una web: de sus cookies al recuento, del recuento a la piedra y de la piedra al mojón del día.</em></p>

Un mojón apila las piedras de un día: abajo la primera web visitada y arriba la última. Nunca pasa de 20 capas de altura; si ese día hay más webs, el mojón se ensancha por la base.

---

## 2. Instalación

Cairn funciona en Google Chrome de escritorio y es gratuito. No necesita cuenta. Se puede instalar de dos formas.

### Opción A. Desde la Chrome Web Store

1. Abre la página de Cairn en la Chrome Web Store: _[enlace pendiente]_.
2. Pulsa **Añadir a Chrome**.
3. Chrome muestra los permisos que pide la extensión (ver [Permisos que pide](#permisos-que-pide)). Pulsa **Añadir extensión**.

Instalada así, Chrome actualiza Cairn solo cuando sale una versión nueva.

### Opción B. Desde GitHub

Es la forma de usar la última versión del código o de modificarlo.

1. En la página principal de este repositorio, [github.com/carlahabalongas/Cairn](https://github.com/carlahabalongas/Cairn), pulsa **Code** y después **Download ZIP**. Descomprime el archivo descargado.
2. En Chrome, escribe `chrome://extensions` en la barra de direcciones.
3. Activa el **Modo de desarrollador** con el interruptor de arriba a la derecha.
4. Pulsa **Cargar descomprimida** y elige la carpeta `extension` que hay dentro de la carpeta descomprimida.

Instalada así, Cairn no se actualiza solo. Para pasar a una versión nueva, descárgala, sustituye la carpeta y pulsa el botón de recargar de Cairn en `chrome://extensions`. El registro guardado se conserva.

### Después de instalar

Fija el icono de Cairn en la barra de Chrome para tenerlo siempre a mano. A partir de ese momento, navega con normalidad: Cairn registra cada web al terminar de cargarla.

<p align="center"><img src="imagenes/figura-03-barra-de-chrome.png" alt="Esquema de la barra de Chrome con el icono de la pieza de puzle y el icono de Cairn marcados" width="820"></p>
<p align="center"><em>Figura 3. Esquema de la barra de Chrome: dónde fijar el icono de Cairn (1) y dónde pulsar para abrir la ventana emergente (2).</em></p>

### Permisos que pide

Chrome muestra los permisos al instalar. Todos se usan solo dentro de tu navegador.

| Permiso | Para qué lo usa Cairn |
| --- | --- |
| Leer y cambiar los datos de todos los sitios web | Leer las cookies y el localStorage de cada web y de sus terceros |
| Navegación y peticiones | Saber cuándo termina de cargar una página y a qué otros dominios llama |
| Almacenamiento | Guardar el registro en el propio navegador |

---

## 3. La ventana emergente

Al pulsar el icono de Cairn en la barra de Chrome se abre una ventana con los rastreadores de la web que tienes abierta. Es la forma más rápida de ver qué deja una página concreta.

<table>
<tr>
<td width="50%" align="center"><img src="imagenes/figura-04-ventana-emergente.png" alt="Ventana emergente de Cairn con el recuento por categoría y la lista de cookies" width="340"><br><em>Figura 4. Ventana emergente: la piedra de la web, el recuento por categoría y la lista de rastreadores.</em></td>
<td width="50%" align="center"><img src="imagenes/figura-05-ventana-emergente-filtro.png" alt="Ventana emergente filtrada por la categoría Marketing" width="340"><br><em>Figura 5. La misma ventana filtrada por la categoría Marketing.</em></td>
</tr>
</table>

- **Cabecera.** Muestra la fecha, el nombre de la web, el número total de rastreadores y su piedra.
- **Recuento por categoría.** Seis botones, uno por categoría, en el mismo orden que los vértices de la piedra. Al pulsar uno, la lista muestra solo esa categoría. Para quitar el filtro, vuelve a pulsarlo o pulsa **Quitar filtro**.
- **Lista de rastreadores.** Primero las cookies y después el localStorage. De cada uno se ve el tipo, el valor, el dominio, la caducidad, la plataforma que lo usa, los atributos Secure, HttpOnly y SameSite y, si existe, un enlace a la política de privacidad.
- **Descripción.** El icono «i» explica para qué sirve cada cookie. Aparece al pasar el ratón o al llegar con el tabulador.
- **Abrir registro.** Abre la página de registro, con el historial de todas las webs visitadas.

Los tres atributos son reglas que la web pone a cada cookie y que el navegador respeta:

| Atributo | Qué significa |
| --- | --- |
| Secure | La cookie solo viaja por conexiones cifradas (https), así que no se puede leer por el camino |
| HttpOnly | Los programas de la propia página no pueden leerla; solo la ve el servidor. Protege frente al robo de sesiones |
| SameSite | Decide si la cookie se envía cuando llegas desde otra web. Strict: nunca. Lax: solo al seguir un enlace. None: siempre, que es lo que necesitan los rastreadores que te siguen entre webs |

---

## 4. La página de registro

La página de registro reúne todas las webs que has visitado desde que instalaste Cairn. Se abre con el botón **Abrir registro** de la ventana emergente y tiene tres pestañas: Panel, Camino e Impresión. En la cabecera están también el estado de la impresora, el botón **Parar** y el botón **Ajustes**.

### Panel

El Panel es el resumen de tu actividad.

<p align="center"><img src="imagenes/figura-06-panel.png" alt="Panel con la lista de webs visitadas y el calendario de mojones" width="900"></p>
<p align="center"><em>Figura 6. Panel con el filtro de 7 días: lista de webs a la izquierda y calendario de mojones a la derecha.</em></p>

- **Filtro de días.** Elige entre Hoy, 7 días, Mes y Todo. Las cifras de arriba a la derecha se recalculan con el periodo elegido.
- **Webs visitadas.** La lista de webs del periodo. Al desplegar una se ven sus rastreadores por categoría.
- **Todos tus mojones.** Un calendario con un mojón por día; los días sin registro no aparecen. El día de hoy se marca en azul. Al pulsar un mojón se marca en rojo y la lista muestra solo las webs de ese día; al pulsarlo otra vez se vuelve al periodo completo.

<p align="center"><img src="imagenes/figura-07-panel-dia-elegido.png" alt="Panel con un día elegido en rojo y una web desplegada con la tabla de sus cookies" width="900"></p>
<p align="center"><em>Figura 7. Un día elegido en el calendario (en rojo) y una web desplegada con sus rastreadores.</em></p>

### Camino

El Camino coloca los mojones de todos los días a lo largo de un sendero. Cada día ocupa siempre la misma distancia, así que los huecos del camino son días sin navegar. La forma del sendero es única para cada navegador (ver [Tu camino](#tu-camino)).

<p align="center"><img src="imagenes/figura-08-camino.png" alt="Camino de mojones con un mojón elegido y la ficha de una de sus capas" width="900"></p>
<p align="center"><em>Figura 8. Camino con un mojón elegido y, a la derecha, sus capas y la ficha de la capa seleccionada.</em></p>

- Pulsa un mojón del camino para verlo en grande en la columna de la derecha. Con **← Anterior** y **Siguiente →** pasas de un día a otro.
- Junto al mojón aparece la lista de sus capas, una por web, de la primera visitada a la última. Al elegir una capa, esa piedra se resalta con su color y el resto se oscurece. Debajo se muestra su ficha con el recuento por categoría.
- En la lista de capas puedes moverte con las flechas ↑ y ↓.

### Mover los dibujos en 3D

El calendario de mojones, el camino y el mojón individual se pueden girar, inclinar, acercar y desplazar. Cada uno tiene sus botones de vista, y también responde al ratón y al teclado.

| Acción | Con el ratón | Con el teclado (con el dibujo seleccionado) |
| --- | --- | --- |
| Girar e inclinar | Arrastrar con el botón izquierdo | `[` y `]` giran a izquierda y derecha |
| Acercar o alejar | Rueda del ratón | `+` y `−` |
| Desplazar | Arrastrar con el botón derecho o central, o con Mayús pulsada | Flechas |
| Volver a la vista inicial | Botón **Restablecer vista** | `0` |

### Sonorización

Los mojones también se pueden escuchar. Es una ayuda pensada sobre todo para personas ciegas o con baja visión, y está activada de forma predeterminada.

- Al elegir un día suena un golpe por cada web, de la capa de abajo a la de arriba. Al elegir una capa suena solo la suya.
- Cada categoría tiene su timbre: piedra seca para Necesarias, madera para Seguridad, campana metálica para Analítica, cascabel para Marketing, arena para Desconocido y marimba para Preferencias. Suena el timbre de la categoría que predomina en esa web.
- La altura del sonido depende del número de cookies de la web, y el volumen, de cuántas tiene en comparación con la web con más cookies de ese día.
- La tecla **Esc** para el sonido. Nunca suena al abrir la página, solo cuando eliges algo.
- Haya o no sonido, el lector de pantalla recibe siempre un resumen en texto.

---

## 5. Ajustes y accesibilidad

El botón **Ajustes** de la cabecera abre un panel con cuatro grupos. Los cambios se aplican al momento y se guardan para la próxima vez, también en la ventana emergente.

<p align="center"><img src="imagenes/figura-09-ajustes.png" alt="Panel de Ajustes con las opciones de registro, accesibilidad, camino y herramientas" width="560"></p>
<p align="center"><em>Figura 9. Panel de Ajustes.</em></p>

### Registro

- **Exportar registro (.json)** descarga una copia completa de tu registro.
- **Importar registro** carga una copia guardada. Se combina con el registro actual sin borrar nada, así que sirve para pasar datos de un ordenador a otro.

### Accesibilidad

| Ajuste | Qué hace |
| --- | --- |
| Tema | Sistema, Claro, Oscuro o Alto contraste. Con «Sistema» sigue la configuración del ordenador |
| Tamaño del texto | De 90 % a 160 %, en pasos de 10 |
| Tipografía | Barlow o Atkinson Hyperlegible, una fuente diseñada para leerse mejor con baja visión |
| Patrones además del color | Añade una trama distinta a cada categoría, útil con daltonismo |
| Mostrar los mojones como tabla | Sustituye el calendario por una tabla, más cómoda con lector de pantalla |
| Sonorizar al seleccionar | Activa o desactiva el sonido de los mojones |

<p align="center"><img src="imagenes/figura-10-alto-contraste.png" alt="Panel con el tema de alto contraste, la tipografía Atkinson Hyperlegible y patrones en las piedras" width="900"></p>
<p align="center"><em>Figura 10. El Panel con el tema Alto contraste, la tipografía Atkinson Hyperlegible y los patrones activados.</em></p>

Si el ordenador tiene activada la opción de reducir el movimiento, Cairn la respeta. Toda la página se puede usar con el teclado; el enlace «Saltar al contenido» aparece al pulsar el tabulador por primera vez.

### Tu camino

**Semilla del camino** muestra el número que decide la forma del sendero. Se calcula una sola vez, con la huella del navegador, la primera vez que abres el registro. Por eso el camino es el mismo cada vez que lo abres, pero distinto en cada navegador.

### Herramientas

**Copiar cookies desconocidas para IA** copia al portapapeles la lista de rastreadores sin clasificar, lista para pegarla en un asistente de inteligencia artificial y pedirle que las identifique. La copia no incluye valores: cambia por `*` los trozos del nombre que parecen identificadores, da la duración en lugar de la fecha y desordena la lista.

---

## 6. Impresión 3D de las piedras

Con una impresora Prusa MINI, Cairn imprime la piedra de cada web en el momento en que la visitas. Es opcional: sin impresora, la extensión funciona igual. Los detalles técnicos están en [`impresora/README.md`](../impresora/README.md).

La pieza impresa es un hexágono plano con los mismos vértices que la piedra de la pantalla. Cada pieza se coloca en el hueco libre más cercano a la esquina delantera izquierda de la cama, sin pisar las anteriores.

### Qué necesitas

- Una Prusa MINI conectada al ordenador por USB, con filamento cargado.
- Un ordenador con Windows, macOS o Linux y Python 3.
- La librería `pyserial`, que se instala una vez con `pip install pyserial`.

### Puesta en marcha

1. Abre un terminal en la carpeta de Cairn y ejecuta el programa de impresión. Se abre una página de control en el navegador. Deja el terminal abierto mientras imprimes.

   | Sistema | Orden |
   | --- | --- |
   | Windows | `py impresora\impresion_hexagonos.py` |
   | macOS y Linux | `python3 impresora/impresion_hexagonos.py` |

2. En la página de registro de Cairn, abre la pestaña **Impresión**. También puedes usar la página de control del programa: las dos hacen lo mismo.
3. En **Puerto**, elige el de la impresora y pulsa **Conectar**. En Windows el puerto se llama `COM` seguido de un número (por ejemplo, `COM3`); en macOS y Linux, `/dev/…`.
4. Pulsa **Preparar impresora**. Calienta la cama, la mide con la sonda y calienta la boquilla. Basta con hacerlo una vez al empezar.
5. Navega con Chrome. Cada web que registra Cairn entra en la cola y se imprime por orden.
6. Cuando la cama se llena, las webs esperan en la cola. Retira las piezas y pulsa **He vaciado la cama**.

### La pestaña Impresión

<p align="center"><img src="imagenes/figura-11-impresion.png" alt="Pestaña Impresión con el mapa de la cama, el estado de la impresora y la cola de webs" width="900"></p>
<p align="center"><em>Figura 11. Pestaña Impresión con la impresora simulada: mapa de la cama, estado de la impresora y cola.</em></p>

- **Mapa de la cama.** Muestra desde arriba los 180 × 180 mm de la cama, con cada pieza en su sitio. La última impresa aparece con borde rojo y la que se está imprimiendo, con borde rojo discontinuo. Al pasar por una pieza se ve su web y su recuento.
- **Impresora.** Puerto, temperaturas, **Preparar impresora** y **Pausar**. En **Más acciones** están **Reposo** (boquilla templada con el filamento recogido), **Apagar calentadores** y **Apartar cabezal**.
- **Cola.** Las webs que esperan. Cada una se puede quitar, y **Vaciar cola** las quita todas.
- **Ajustes de la pieza** y **Ajustes de impresión.** Forma de la pieza, tamaño, separación, temperaturas y otros valores (tabla siguiente). La forma predeterminada, **Como en pantalla**, imprime la misma figura que se ve en la extensión. **Lineal** es la forma de las primeras versiones y solo sirve para terminar una serie de piezas empezada con ella.
- **Registro.** Las órdenes enviadas a la impresora, para consultar si algo falla.

### Ajustes predeterminados

| Ajuste | Valor |
| --- | --- |
| Forma de la pieza | Como en pantalla |
| Tamaño | 22 mm de radio en el vértice más largo (30 cookies o más); la pieza más grande mide 44 mm |
| Separación entre piezas | 3 mm |
| Margen al borde de la cama | 8 mm |
| Contornos por pieza | 2 |
| Capas | 5, de 0,15 mm cada una; la pieza mide unos 0,75 mm de grosor |
| Altura de la primera capa | 0,15 mm |
| Cantidad de plástico | ×2 |
| Velocidad al dibujar | 10 mm/s |
| Temperaturas | Boquilla 172 °C, cama 60 °C, reposo 150 °C |
| Repetir webs | Sí; desmárcalo para imprimir cada web una sola vez mientras esté en la cama |

Los ajustes y la posición de las piezas se guardan junto al programa. Al volver a abrirlo, no imprime encima de lo que ya hay en la cama.

### Parada de emergencia

El botón **Parar** de la cabecera está siempre visible. Detiene la impresora al instante. Después hay que apagarla y volver a encenderla.

### Probar sin impresora

Añadiendo `--demo` a la orden (por ejemplo, `py impresora\impresion_hexagonos.py --demo` en Windows), el programa usa una impresora simulada. Sirve para ver cómo se llena la cama y cómo avanza la cola sin imprimir nada. La figura 11 está hecha así.

---

## 7. Privacidad, límites y problemas frecuentes

### Tus datos

- Todo se guarda en tu propio navegador. Cairn no tiene servidor, no envía estadísticas y no comparte nada.
- La única conexión externa es la descarga de la [Open Cookie Database](https://github.com/jkwakman/Open-Cookie-Database) desde GitHub, como mucho una vez al día y sin ningún dato tuyo.
- El programa de impresión solo funciona dentro de tu ordenador y solo acepta órdenes de Cairn. Una web cualquiera no puede mandar a imprimir.
- El registro guarda el valor completo de cada cookie, y el archivo exportado también. Algunos valores identifican tu sesión en una web, así que no compartas ese archivo.

### Lo que Cairn no ve

- Las cookies se leen al terminar de cargar cada página. No aparecen las que llegan después, por ejemplo al aceptar un aviso de cookies, hasta la siguiente visita a esa web.
- Una misma web no se vuelve a registrar hasta pasado un minuto.
- No se ven los cambios de página dentro de aplicaciones que no recargan, ni sessionStorage, IndexedDB o las cookies particionadas.
- La clasificación se hace solo por el nombre de la cookie, así que puede haber alguna equivocada.

### Problemas frecuentes

| Problema | Qué hacer |
| --- | --- |
| La ventana emergente no muestra nada | Recarga la página. Cairn no lee páginas internas de Chrome como `chrome://` ni la tienda de extensiones |
| Hay muchas cookies en Desconocido | Es normal en webs poco conocidas. Puedes usar «Copiar cookies desconocidas para IA» para investigarlas |
| La cabecera dice «Programa de impresión cerrado» | El programa de impresión no está abierto. Ábrelo desde el terminal ([apartado 6](#6-impresión-3d-de-las-piedras)) |
| El puerto dice «No veo la impresora» | Comprueba el cable USB y que la impresora esté encendida, y vuelve a abrir la lista |
| Las webs se quedan en la cola («Cama llena» o «En pausa») | La cama está llena o la impresora está en pausa. Vacía la cama y pulsa **He vaciado la cama** |

### Desinstalar

Haz clic derecho en el icono de Cairn y elige **Quitar de Chrome**, o pulsa **Quitar** en su tarjeta de `chrome://extensions`. Funciona igual con las dos formas de instalación. Se borra también el registro guardado, así que expórtalo antes si quieres conservarlo.
