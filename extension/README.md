# Cairn · extensión de Chrome

Extensión de Chrome (Manifest V3) que registra las cookies y el `localStorage` de cada web que se visita, los clasifica en 6 categorías y los muestra en un popup y en una página de registro.

## Instalación

1. Abre `chrome://extensions` en Chrome y activa el **Modo de desarrollador**.
2. Pulsa **Cargar descomprimida** y elige esta carpeta.
3. Después de cambiar el código, pulsa el botón de recargar de la extensión en `chrome://extensions`.

No necesita compilación, dependencias ni librerías externas: es HTML, CSS y JavaScript sin más.

## Cómo funciona

1. **Captura** (`background.js`). Al terminar de cargar cada página (`chrome.webNavigation.onCompleted`, solo el marco principal y solo `http` o `https`), lee:
   - las cookies que el navegador enviaría a esa página, incluidas las de su dominio padre;
   - las cookies de los hosts de terceros a los que la página ha hecho peticiones (`chrome.webRequest`);
   - el `localStorage` de la página (`chrome.scripting.executeScript`).

   No vuelve a capturar un dominio hasta que pasa un minuto. Guarda una captura por dominio y día en `chrome.storage.local`, en la clave `registroCookies`.
2. **Clasificación** (`comun/cookieClasificador.js`). Busca el nombre de cada cookie, por orden, en:
   1. la [Open Cookie Database](https://github.com/jkwakman/Open-Cookie-Database), que se descarga de GitHub y se guarda en caché 24 horas;
   2. la base propia `datos/custom-cookie-database.csv`, con el mismo formato, para lo que la anterior no recoge;
   3. reglas por patrones del nombre (`_ga`, `csrf`, `consent`, `lang`…).

   Si no la encuentra, la cookie queda como Desconocido. Las categorías de la base se agrupan así: Necessary y Functional pasan a Necesarias, Security a Seguridad, Analytics a Analítica, Marketing a Marketing y Personalization a Preferencias.
3. **Impresión** (opcional). Después de guardar cada dominio, `background.js` envía el dominio y su recuento por categoría a `http://127.0.0.1:8033/imprimir`. Si el programa de [`../impresora/`](../impresora/README.md) no está abierto, no pasa nada.

## Estructura

```
extension/
├── manifest.json                   Permisos, service worker y popup
├── iconos/                       Icono de la extensión: SVG y PNG de 16, 32, 48 y 128 px
├── background.js                   Service worker: captura las cookies y el localStorage de cada web visitada
├── comun/
│   ├── categorias.js               Las 6 categorías, sus colores, el orden de los vértices, glifos y siluetas
│   ├── cookieClasificador.js       Carga las bases de datos de cookies y clasifica cada rastreador
│   ├── accesibilidad.js            Ajustes de accesibilidad, compartidos por el popup y el registro
│   ├── estilos.css                 Estilos base: temas, paleta, fuentes y botones
│   └── fuentes/                    Barlow, Barlow Condensed, IBM Plex Mono y Atkinson Hyperlegible (woff2) y sus licencias
├── popup/
│   ├── popup.html / popup.css
│   └── popup.js                    Lista y recuento de los rastreadores de la web abierta, con filtro por categoría
├── registro/
│   ├── registro.html / registro.css
│   ├── registro.js                 Lista de webs, filtros por fecha y por día, pestañas y Ajustes
│   ├── calendarioMojones.js        Calendario de mojones en SVG isométrico y dibujo de cada piedra
│   ├── camino.js                   Pestaña Camino: sendero con semilla y mojón del día con sus capas
│   ├── semilla.js                  Semilla del camino, a partir de la huella del navegador
│   ├── vista3d.js                  Girar, inclinar, acercar, alejar, desplazar y restablecer la vista
│   ├── sonido.js                   Sonorización de los mojones con Web Audio API
│   ├── impresion.js                Pestaña Impresión y estado de la impresora en la cabecera
│   ├── importarExportar.js         Exportar e importar el registro como JSON
│   └── herramientas.js             Copiar las cookies desconocidas como texto para una IA, sin datos identificativos
└── datos/
    └── custom-cookie-database.csv  Base de datos propia de cookies
```

## Datos guardados

Todo se guarda en `chrome.storage.local`:

| Clave | Contenido |
|---|---|
| `registroCookies` | Por dominio: primera y última visita, número de visitas, rastreadores (nombre, valor, tipo, categoría, dominio, expiración y si son de terceros) y una captura por cada día visitado |
| `ajustesAccesibilidad` | Tema, tamaño del texto, tipografía, patrones, mojones como tabla y sonorización |
| `semillaCamino` | Semilla del camino y la huella del navegador con la que se calculó |
| caché de la Open Cookie Database | La base descargada y la fecha de descarga |

Desde Ajustes se puede exportar el registro a un archivo JSON e importarlo después; al importar, se combina con el registro actual sin perder datos.

## Permisos

| Permiso | Para qué |
|---|---|
| `cookies` y `host_permissions` `*://*/*` | Leer las cookies de cualquier web y de sus terceros |
| `scripting` y `activeTab` | Leer el `localStorage` de la página |
| `webNavigation` | Saber cuándo termina de cargar una página |
| `webRequest` | Apuntar los hosts de terceros a los que la página hace peticiones |
| `storage` y `unlimitedStorage` | Guardar el registro |
