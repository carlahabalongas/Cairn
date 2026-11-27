// Herramienta del panel de Ajustes que actúa sobre los dominios visualizados: copiar las cookies
// desconocidas como prompt para una IA.
// El texto se pega en un servicio externo, así que lleva solo lo necesario para clasificar cada cookie
// (minimización de datos): nunca el valor; los trozos del nombre que parecen identificadores se cambian
// por *; la expiración va como duración, no como fecha (que delataría cuándo se visitó la web); y la
// lista va sin repetidos y en orden mezclado, para que no se vea cuándo ni cuántas veces se visitó cada web.

// ¿Parece un identificador este trozo del nombre? Correos, UUID, números largos, códigos hexadecimales
// y cadenas largas que mezclan letras y números.
function pareceIdentificador(trozo) {
  if (!trozo) return false;
  if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(trozo)) return true;
  if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(trozo)) return true;
  if (/^\d{5,}$/.test(trozo)) return true;
  if (/^[0-9a-f]{8,}$/i.test(trozo) && /\d/.test(trozo)) return true;
  if (trozo.length >= 16 && /\d/.test(trozo) && /[a-z]/i.test(trozo)) return true;
  return false;
}

// Nombre de la cookie con los identificadores cambiados por * (el comodín de Open Cookie Database).
function anonimizarNombre(nombre) {
  let texto = String(nombre);
  // Un correo entero, también codificado en la URL (%40 es la @).
  texto = texto.replace(/[\w.+-]+(@|%40)[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/gi, '*');
  // Un UUID entero, antes de partir por los guiones.
  texto = texto.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '*');
  // El resto, trozo a trozo entre separadores (_ - . : | / %XX), conservando los separadores.
  const partes = texto.split(/(%[0-9a-f]{2}|[_\-.:|/])/i);
  const resultado = partes.map((p, i) => (i % 2 === 0 && pareceIdentificador(p)) ? '*' : p).join('');
  const final = resultado.replace(/\*+/g, '*');
  return { nombre: final, comodin: final !== String(nombre) };
}

// Duración aproximada de la cookie («session», «1 day», «13 months»…) a partir de su fecha de expiración
// y del momento en que se capturó, como en la columna «Retention period» de Open Cookie Database.
function duracionCookie(expiracion, capturada) {
  if (!expiracion || expiracion === 'Al finalizar la sesión') return 'session';
  if (expiracion.startsWith('Variable')) return 'persistent (localStorage)';
  const m = expiracion.match(/(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})/);
  if (!m || !capturada) return 'unknown';
  const fin = Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]);
  const segundos = (fin - capturada) / 1000;
  const unidad = (n, palabra) => `${n} ${palabra}${n === 1 ? '' : 's'}`;
  if (segundos <= 0) return 'session';
  if (segundos < 90 * 60) return unidad(Math.max(1, Math.round(segundos / 60)), 'minute');
  if (segundos < 36 * 3600) return unidad(Math.round(segundos / 3600), 'hour');
  const dias = segundos / 86400;
  if (dias < 45) return unidad(Math.round(dias), 'day');
  // Años si es un número redondo de años (1 year, 2 years); si no, meses hasta los dos años (13 months).
  const anos = dias / 365;
  if (Math.abs(anos - Math.round(anos)) < 0.05) return unidad(Math.round(anos), 'year');
  const meses = Math.round(dias / 30.44);
  if (meses < 24) return unidad(meses, 'month');
  return unidad(Math.round(anos), 'year');
}

function mezclar(lista) {
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
  return lista;
}

function copiarDesconocidasAlPortapapeles(dominios) {
  const porClave = new Map();
  for (const info of dominios) {
    for (const r of (info.rastreadores || [])) {
      if (r.categoria === 'desconocido') {
        const { nombre, comodin } = anonimizarNombre(r.nombre);
        const dominio = r.dominioCookie || info.dominio;
        const clave = `${nombre}|${dominio}`;
        if (porClave.has(clave)) continue;
        porClave.set(clave, { nombre, comodin, dominio, expiracion: duracionCookie(r.expiracion, info.ultimaVisita) });
      }
    }
  }
  const desconocidas = mezclar([...porClave.values()]);

  if (desconocidas.length === 0) {
    mostrarMensajeAjustes('No hay cookies desconocidas en lo que se está visualizando.', '');
    return;
  }

  let textoCopiar = `ID Inicial: completar\n`;
  textoCopiar += `ACTÚA COMO UN AUDITOR EXPERTO EN PRIVACIDAD WEB Y COOKIES.\n`;
  textoCopiar += `A continuación tienes una lista de rastreadores web desconocidos. Analízalos e investiga su procedencia usando las normas de Open Cookie Database.\n\n`;
  textoCopiar += `CATEGORÍAS PERMITIDAS: Analytics, Functional, Marketing, Security, Personalization\n\n`;
  textoCopiar += `DEVUÉLVEME LOS DATOS RELLENADOS EXACTAMENTE EN ESTE FORMATO DE CSV (usa comillas si el texto contiene comas), pero sin incluir esta cabecera:\n`;
  textoCopiar += `ID,Platform,Category,Cookie / Data Key name,Domain,Description,Retention period,Data Controller,User Privacy & GDPR Rights Portals,Wildcard match\n`;
  textoCopiar += `La Platform no debe ir entre comillas. únicamente va entre comillas la descripción. Añade un ID delante de cada entrada empezando por el número indicado al principio del prompt\n`;
  textoCopiar += `--------------------------------------------------\n\n`;

  desconocidas.forEach(item => {
    textoCopiar += `Platform: [COMPLETAR]\n`;
    textoCopiar += `Category: [COMPLETAR CON UNA DE LAS REGLAS]\n`;
    textoCopiar += `Cookie / Data Key name: ${item.nombre}\n`;
    textoCopiar += `Domain: ${item.dominio}\n`;
    textoCopiar += `Description: [COMPLETAR UTILIDAD EN INGLÉS]\n`;
    textoCopiar += `Retention period: ${item.expiracion}\n`;
    textoCopiar += `Data Controller: [COMPLETAR EMPRESA RESPONSABLE]\n`;
    textoCopiar += `User Privacy & GDPR Rights Portals: [COMPLETAR URL PRIVACIDAD]\n`;
    textoCopiar += `Wildcard match: ${item.comodin ? 1 : 0}\n\n`;
  });

  navigator.clipboard.writeText(textoCopiar).then(() => {
    mostrarMensajeAjustes(`${desconocidas.length} cookie${desconocidas.length === 1 ? '' : 's'} desconocida${desconocidas.length === 1 ? '' : 's'} copiada${desconocidas.length === 1 ? '' : 's'} al portapapeles.`, 'exito');
  }).catch(err => {
    console.error('Error al intentar copiar al portapapeles: ', err);
    mostrarMensajeAjustes('No se pudo copiar al portapapeles.', 'error');
  });
}
