<p align="center"><img src="extension/iconos/icono-128.png" alt="Icono de Cairn: tres piedras apiladas, la de arriba roja" width="96"></p>

# Cairn

Cairn es una extensión de Chrome que hace visibles las cookies y otros rastreadores que deja cada web que visitas. Cada web se convierte en una piedra con una forma propia, y las webs de un día se apilan en un mojón. Con un programa aparte, cada web visitada también puede imprimirse en 3D en el momento.

Forma parte de un Trabajo Fin de Máster del Máster en Artes Visuales y Multimedia de la Universitat Politècnica de València (2026).

<p align="center"><img src="docs/imagenes/figura-08-camino.png" alt="Camino de mojones de Cairn: un mojón por día y, a la derecha, las capas del día elegido" width="900"></p>

<p align="center"><b><a href="docs/manual-de-usuario.md">Manual de usuario</a></b> · <a href="#instalación">Instalación</a> · <a href="#privacidad">Privacidad</a> · <a href="impresora/README.md">Impresión 3D</a></p>

## Un vistazo

<table>
<tr>
<td width="34%" align="center"><img src="docs/imagenes/figura-04-ventana-emergente.png" alt="Ventana emergente con el recuento por categoría de la web abierta" width="260"><br><b>Ventana emergente</b><br>Los rastreadores de la web abierta, por categoría.</td>
<td width="66%" align="center"><img src="docs/imagenes/figura-06-panel.png" alt="Panel con la lista de webs visitadas y el calendario de mojones" width="560"><br><b>Panel</b><br>Todas las webs visitadas y un mojón por día.</td>
</tr>
<tr>
<td align="center"><img src="docs/imagenes/figura-10-alto-contraste.png" alt="Panel con el tema de alto contraste y patrones" width="260"><br><b>Accesibilidad</b><br>Temas, patrones, tipografía legible y sonido.</td>
<td align="center"><img src="docs/imagenes/figura-11-impresion.png" alt="Pestaña Impresión con el mapa de la cama de la impresora" width="560"><br><b>Impresión 3D</b><br>La pieza de cada web, impresa en el momento.</td>
</tr>
</table>

Las capturas usan datos de ejemplo. El [manual de usuario](docs/manual-de-usuario.md) explica cada pantalla paso a paso.

## Qué hace

- **Popup.** Al pulsar el icono de la extensión, lista las cookies y el `localStorage` de la web abierta, con su categoría, sus atributos (Secure, HttpOnly, SameSite), la plataforma que los usa y un recuento por categoría que sirve de filtro.
- **Registro.** Página con el historial de todas las webs visitadas, en tres pestañas:
  - **Panel**: lista de webs con filtros por fecha y un calendario de mojones, uno por día.
  - **Camino**: los mojones de todos los días colocados en un sendero, y al lado el mojón del día elegido con sus capas, una por web.
  - **Impresión**: control de una impresora Prusa MINI que imprime la pieza de cada web al visitarla (opcional, ver [`impresora/`](impresora/README.md)).
- **Accesibilidad.** Tema claro, oscuro o de alto contraste, tamaño del texto, tipografía Atkinson Hyperlegible, patrones además del color, mojones como tabla y sonorización de los mojones al seleccionarlos. Los dibujos en 3D se pueden girar, acercar y desplazar con el ratón o con el teclado.

### Las piezas

Cada rastreador se clasifica en una de 6 categorías: Necesarias, Seguridad, Analítica, Marketing, Preferencias y Desconocido. La pieza de una web es un hexágono con un vértice por categoría: cuantos más rastreadores de esa categoría, más sale ese vértice. Su color es el de la categoría que predomina. Un mojón apila las piezas de un día, de la primera web visitada (abajo) a la última, y nunca pasa de 20 capas: si hay más webs, se ensancha por la base.

<p align="center"><img src="docs/imagenes/figura-02-como-se-genera-una-capa.png" alt="Cuatro pasos: cookies de la web, recuento por categoría, piedra hexagonal y capa del mojón" width="900"></p>

<p align="center"><img src="docs/imagenes/figura-01-colores-categorias.png" alt="Las seis categorías con su color y su vértice del hexágono" width="640"></p>

## Privacidad

- Todo se guarda en el propio navegador (`chrome.storage.local`). No hay servidor ni telemetría.
- La única petición externa es la descarga de la [Open Cookie Database](https://github.com/jkwakman/Open-Cookie-Database) desde GitHub, una vez cada 24 horas, sin ningún dato del usuario.
- El programa de impresión solo escucha en `127.0.0.1` y solo acepta datos de la propia extensión.
- El registro guarda el valor completo de cada cookie, también en el archivo que se exporta desde Ajustes. Conviene no compartir ese archivo.
- La opción «Copiar cookies desconocidas para IA» no copia valores. Además, cambia por `*` los trozos del nombre que parecen identificadores, da la duración en lugar de la fecha y desordena la lista.

Todos los detalles están en la [política de privacidad](docs/privacidad.md).

## Instalación

Cairn es gratuito y funciona en Google Chrome de escritorio. Hay dos formas de instalarlo; el [manual](docs/manual-de-usuario.md#2-instalación) las explica con más detalle.

### Desde la Chrome Web Store

1. Abre la página de Cairn en la Chrome Web Store: _[enlace pendiente]_.
2. Pulsa **Añadir a Chrome** y después **Añadir extensión**.

Chrome lo mantiene actualizado.

### Desde este repositorio

1. Pulsa **Code** › **Download ZIP** (o clona el repositorio) y descomprime el archivo.
2. Abre `chrome://extensions` en Chrome y activa el **Modo de desarrollador** (arriba a la derecha).
3. Pulsa **Cargar descomprimida** y elige la carpeta [`extension/`](extension/README.md).

Para actualizar, descarga la versión nueva, sustituye la carpeta y pulsa el botón de recargar de Cairn en `chrome://extensions`.

### Primeros pasos

Fija el icono de Cairn en la barra de Chrome (pieza de puzle › chincheta) y navega con normalidad. El icono abre el popup con la web actual; el botón «Abrir registro» del popup abre el historial completo.

<p align="center"><img src="docs/imagenes/figura-03-barra-de-chrome.png" alt="Esquema de la barra de Chrome con el icono de Cairn y su ventana emergente" width="700"></p>

### Impresora (opcional)

Necesita Python 3 y `pyserial`. Las instrucciones están en [`impresora/README.md`](impresora/README.md). Sin la impresora, la extensión funciona igual.

## Estructura

```
.
├── extension/          Extensión de Chrome (Manifest V3)
│   ├── manifest.json
│   ├── background.js   Captura las cookies y el localStorage de cada web visitada
│   ├── comun/          Categorías, clasificador, ajustes de accesibilidad, estilos y fuentes
│   ├── popup/          Ventana emergente
│   ├── registro/       Página de registro: Panel, Camino, Impresión y Ajustes
│   └── datos/          Base de datos propia de cookies (formato de Open Cookie Database)
├── impresora/          Programa en Python que imprime las piezas en una Prusa MINI
└── docs/               Manual de usuario, sus imágenes y política de privacidad
```

Cada carpeta tiene su propio README con más detalle.

## Limitaciones

- Las cookies se leen al terminar de cargar cada página. No se ven las que aparecen después (por ejemplo, al aceptar un banner de cookies), ni las navegaciones dentro de aplicaciones de una sola página, `sessionStorage` o IndexedDB.
- La clasificación se hace solo por el nombre de la cookie, con coincidencias exactas y por comodín. Puede haber falsos positivos.
- Las cookies de terceros se leen de los dominios a los que la página ha hecho peticiones. No se ven las cookies particionadas (CHIPS).

## Créditos y licencias de terceros

- **[Open Cookie Database](https://github.com/jkwakman/Open-Cookie-Database)**, de Jan Kwakman, con licencia Apache 2.0. Se descarga al usar la extensión; la base propia de `extension/datos/` sigue su formato.
- **Fuentes** [Barlow y Barlow Condensed](https://github.com/jpt/barlow), [IBM Plex Mono](https://github.com/IBM/plex) y [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/), con licencia SIL Open Font License 1.1. Los textos de las licencias están en [`extension/comun/fuentes/licencias/`](extension/comun/fuentes/licencias/).

## Licencia

Copyright © 2026 Cairn.

Cairn es software libre: se puede usar, estudiar, modificar y redistribuir, también con fines comerciales, según los términos de la [Licencia Pública General de GNU, versión 3](LICENSE) (GPL-3.0). Quien distribuya una versión modificada tiene que publicar su código con la misma licencia.

Se distribuye sin ninguna garantía.

Las fuentes y la Open Cookie Database mantienen sus propias licencias (ver «Créditos y licencias de terceros»).
