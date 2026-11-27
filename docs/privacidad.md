# Política de privacidad de Cairn

Última actualización: 27 de noviembre de 2026.

Cairn es una extensión de Chrome que muestra de forma visual las cookies y otros rastreadores de las webs que visitas. Esta política explica qué datos lee, dónde los guarda y qué no hace con ellos.

## Qué datos lee

Para funcionar, Cairn lee en tu navegador:

- **Las webs que visitas**: el dominio de cada página que termina de cargar en la pestaña, sin la ruta ni los parámetros de la dirección.
- **Las cookies de esas webs**: las propias y las de los dominios de terceros a los que la página hace peticiones (nombre, valor, dominio, expiración y atributos Secure, HttpOnly y SameSite).
- **El `localStorage` de esas webs**: el nombre y el valor de cada clave.
- **Datos básicos del navegador**, solo una vez, para calcular la semilla del dibujo del camino: navegador y versión, tamaño y profundidad de color de la pantalla, idioma, zona horaria y número de núcleos del procesador. Se guarda el resultado y los datos con los que se calculó.

## Dónde se guardan

Todo se guarda **solo en tu navegador**, en el almacenamiento local de la extensión (`chrome.storage.local`). Cairn no tiene servidor, no crea cuentas, no usa analítica ni telemetría y no envía tus datos a nadie: ni a la autora, ni a Google, ni a terceros.

Puedes borrarlo todo en cualquier momento desinstalando la extensión.

## Conexiones que hace Cairn

- **Open Cookie Database**: una vez cada 24 horas descarga de GitHub (`raw.githubusercontent.com`) esa base pública de cookies, para clasificarlas. Es una descarga sin ningún dato tuyo.
- **Programa de impresión (opcional)**: si lo instalas y lo abres en tu ordenador, Cairn le envía el dominio de cada web visitada y su recuento de cookies por categoría, para imprimir la pieza. La conexión es solo con tu propio ordenador (`127.0.0.1`) y no sale a internet. Si no usas ese programa, no se envía nada.

## Lo que haces tú

- **Exportar el registro** (Ajustes) crea un archivo JSON en tu ordenador con todo tu historial y el valor de las cookies. Ese archivo es tuyo: no lo compartas si no quieres que otros lo vean.
- **Copiar cookies desconocidas para IA** (Ajustes) copia al portapapeles una lista para que la pegues donde quieras. No incluye los valores de las cookies, sustituye por `*` los trozos del nombre que parecen identificadores, da la duración en lugar de la fecha y desordena la lista. Solo sale de tu ordenador si tú la pegas en otro servicio.

## Lo que Cairn no hace

- No vende ni cede tus datos.
- No los usa para publicidad, para elaborar perfiles ni para nada que no sea mostrarte tus propios rastreadores.
- No los usa para evaluar tu solvencia ni para conceder créditos.

## Cambios y contacto

Si esta política cambia, se actualizará en esta página con la fecha nueva. Para cualquier duda, abre una incidencia (issue) en el [repositorio de Cairn](https://github.com/carlahabalongas/Cairn/issues).

---

## Privacy policy (English summary)

Cairn reads the domains of the pages you visit, their first- and third-party cookies, their `localStorage`, and, once, basic browser data used to seed a drawing. **All of it is stored only in your browser** (`chrome.storage.local`). There is no server, account, analytics or telemetry, and no data is sent to the author or to any third party. The only network requests are a download of the public Open Cookie Database from GitHub every 24 hours (with no user data) and, only if you install and run the optional local printing program, messages to `127.0.0.1` on your own computer. Data is never sold, transferred, used for advertising or profiling, or used for creditworthiness or lending. Uninstalling the extension deletes all stored data. Contact: [GitHub issues](https://github.com/carlahabalongas/Cairn/issues).
