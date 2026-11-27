// Semilla del camino. La primera vez que se abre el registro se leen datos que cualquier web puede leer
// (navegador y versión, pantalla, idioma, zona horaria y núcleos), se juntan en un texto y se convierten
// con SHA-256 en un número de 32 bits. Ese número alimenta el generador pseudoaleatorio del camino, así
// que el camino es siempre el mismo. Como la huella cambia al actualizar Chrome o cambiar de pantalla,
// la semilla se guarda en chrome.storage la primera vez y se reutiliza.

const CLAVE_SEMILLA = 'semillaCamino';

function huellaNavegador() {
  let zona = '';
  try { zona = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* sin zona horaria */ }
  const navegador = (navigator.userAgent.match(/(Edg|OPR|Chrome|Firefox|Safari)\/[\d]+/) || ['desconocido'])[0];
  return {
    'Navegador': navegador,
    'Pantalla': `${screen.width}×${screen.height} · ${screen.colorDepth} bits`,
    'Idioma': navigator.language || '—',
    'Zona horaria': zona || '—',
    'Núcleos': navigator.hardwareConcurrency || '—'
  };
}

async function hash32(texto) {
  const datos = new TextEncoder().encode(texto);
  const resumen = new Uint8Array(await crypto.subtle.digest('SHA-256', datos));
  return ((resumen[0] << 24) | (resumen[1] << 16) | (resumen[2] << 8) | resumen[3]) >>> 0;
}

// Devuelve { semilla, huella, fecha }: la guardada o, si no hay, una nueva a partir de la huella actual.
async function obtenerSemillaCamino() {
  const guardado = (await chrome.storage.local.get(CLAVE_SEMILLA))[CLAVE_SEMILLA];
  if (guardado && Number.isFinite(guardado.semilla)) return guardado;

  const huella = huellaNavegador();
  const nueva = {
    semilla: await hash32(Object.values(huella).join('|')),
    huella,
    fecha: Date.now()
  };
  await chrome.storage.local.set({ [CLAVE_SEMILLA]: nueva });
  return nueva;
}

function semillaEnTexto(semilla) {
  return semilla.toString(16).padStart(8, '0');
}
