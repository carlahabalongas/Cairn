// Service worker: registra automáticamente las cookies y el localStorage
// de cada dominio que se visita y los guarda en chrome.storage.local.

importScripts('comun/categorias.js', 'comun/cookieClasificador.js');

// Tiempo mínimo entre dos capturas del mismo dominio.
const REESCANEO_MIN_MS = 60 * 1000;

// Programa que imprime en tiempo real el hexágono de cada dominio (impresora/impresion_hexagonos.py).
const URL_IMPRESORA = 'http://127.0.0.1:8033/imprimir';

// Por cada pestaña: host de la página principal y hosts de terceros a los que ha hecho peticiones.
// Se guarda en memoria del service worker, así que se pierde si Chrome lo detiene.
const tercerosPorPestana = new Map();

function hostsTercerosDe(tabId) {
  const info = tercerosPorPestana.get(tabId);
  return info ? [...info.hosts] : [];
}

async function obtenerRegistro() {
  const datos = await chrome.storage.local.get(CLAVE_REGISTRO);
  return datos[CLAVE_REGISTRO] || {};
}

async function guardarRegistro(registro) {
  await chrome.storage.local.set({ [CLAVE_REGISTRO]: registro });
}

async function capturarDominio(tabId, url) {
  let baseDomain;
  try {
    baseDomain = new URL(url).hostname.replace(/^www\./, '');
  } catch (e) {
    return;
  }
  if (!baseDomain) return;

  const registro = await obtenerRegistro();
  const ahora = Date.now();
  const existente = registro[baseDomain];

  if (existente && (ahora - existente.ultimaVisita) < REESCANEO_MIN_MS) {
    return;
  }

  await inicializarBaseDatos();

  const counts = crearConteoVacio();
  const countsTerceros = crearConteoVacio();
  const rastreadores = [];

  const cookies = await leerCookiesPaginaYTerceros(url, hostsTercerosDe(tabId));

  for (const { cookie, origen, dominioTercero } of cookies) {
    const categoria = clasificarCookie(cookie.name, cookie.value);
    counts[categoria.id]++;
    const rastreador = {
      nombre: cookie.name,
      valor: cookie.value,
      tipo: 'Cookie',
      categoria: categoria.id,
      dominioCookie: cookie.domain,
      expiracion: formatearExpiracion(cookie.expirationDate),
      origen
    };
    if (origen === 'tercero') {
      rastreador.dominioTercero = dominioTercero;
      countsTerceros[categoria.id]++;
    }
    rastreadores.push(rastreador);
  }

  try {
    const resultados = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        try { return { ...localStorage }; } catch (e) { return {}; }
      }
    });
    const storageData = resultados && resultados[0] && resultados[0].result;
    if (storageData) {
      for (const key of Object.keys(storageData)) {
        const categoria = clasificarCookie(key, storageData[key]);
        counts[categoria.id]++;
        rastreadores.push({
          nombre: key,
          valor: storageData[key],
          tipo: 'LocalStorage',
          categoria: categoria.id,
          dominioCookie: baseDomain,
          expiracion: 'Variable (LocalStorage)',
          origen: 'propio'
        });
      }
    }
  } catch (e) {
    // Páginas especiales (chrome://, Chrome Web Store, etc.) no admiten scripting.
  }

  // Se conserva una captura por cada día visitado; la del día actual se actualiza con la última visita.
  if (existente) migrarDominioADias(existente);
  const dias = existente ? existente.dias : {};
  const clave = claveDia(ahora);
  const capturaDia = dias[clave];
  dias[clave] = {
    dia: inicioDia(ahora),
    primeraVisita: capturaDia ? capturaDia.primeraVisita : ahora,
    ultimaVisita: ahora,
    numeroVisitas: (capturaDia ? capturaDia.numeroVisitas : 0) + 1,
    totalRastreadores: rastreadores.length,
    conteoPorCategoria: counts,
    conteoTerceros: countsTerceros,
    rastreadores
  };

  registro[baseDomain] = {
    dominio: baseDomain,
    primeraVisita: existente ? existente.primeraVisita : ahora,
    ultimaVisita: ahora,
    numeroVisitas: (existente ? existente.numeroVisitas : 0) + 1,
    totalRastreadores: rastreadores.length,
    conteoPorCategoria: counts,
    conteoTerceros: countsTerceros,
    rastreadores,
    dias
  };

  await guardarRegistro(registro);
  enviarAImpresora(baseDomain, counts);
}

// Manda el dominio y su recuento por vértice al programa de impresión. Si no está abierto, no pasa nada.
function enviarAImpresora(dominio, conteo) {
  fetch(URL_IMPRESORA, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dominio, valores: valoresVerticesDesde(conteo) }),
    signal: AbortSignal.timeout(3000)
  }).catch(() => { /* el programa de impresión no está abierto */ });
}

// Al empezar una navegación nueva en el marco principal se vacía la lista de terceros de la pestaña.
chrome.webNavigation.onBeforeNavigate.addListener((detalle) => {
  if (detalle.frameId !== 0) return;
  let hostPagina = '';
  try { hostPagina = new URL(detalle.url).hostname; } catch (e) { /* URL no válida */ }
  tercerosPorPestana.set(detalle.tabId, { hostPagina, hosts: new Set() });
});

// Cada petición completada de una pestaña cuyo dominio no es el de la página se apunta como tercero.
chrome.webRequest.onCompleted.addListener((detalle) => {
  if (detalle.tabId < 0 || detalle.type === 'main_frame') return;
  const info = tercerosPorPestana.get(detalle.tabId);
  if (!info || !info.hostPagina) return;

  let host;
  try { host = new URL(detalle.url).hostname; } catch (e) { return; }
  if (esHostTercero(host, info.hostPagina)) info.hosts.add(host);
}, { urls: ['http://*/*', 'https://*/*'] });

chrome.tabs.onRemoved.addListener((tabId) => {
  tercerosPorPestana.delete(tabId);
});

// El popup pide los hosts de terceros de su pestaña para leer también sus cookies.
chrome.runtime.onMessage.addListener((mensaje, remitente, responder) => {
  if (mensaje && mensaje.tipo === 'obtenerHostsTerceros') {
    responder({ hosts: hostsTercerosDe(mensaje.tabId) });
  }
});

chrome.webNavigation.onCompleted.addListener((detalle) => {
  // Solo el documento principal de la pestaña, y solo páginas http(s) reales.
  if (detalle.frameId !== 0) return;
  if (!/^https?:/i.test(detalle.url)) return;

  capturarDominio(detalle.tabId, detalle.url).catch(err => {
    console.warn('No se pudo capturar el registro de cookies para', detalle.url, err);
  });
});
