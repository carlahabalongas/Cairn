// Definiciones compartidas por todas las partes de la extensión
// (service worker, popup y página de registro).

// Clave de chrome.storage.local donde se guarda el registro de rastreo por dominio.
const CLAVE_REGISTRO = 'registroCookies';

// Las 6 categorías en las que se clasifica cada rastreador. Siguen la Open Cookie Database: allí «session»
// es una duración y no una categoría, así que las cookies de sesión de usuario (PHPSESSID...) son Necesarias.
const CATEGORIAS = [
  { id: 'necesarias', etiqueta: 'Necesarias', clase: 'cat-necesarias', color: 0x0072b2 },
  { id: 'seguridad', etiqueta: 'Seguridad', clase: 'cat-seguridad', color: 0xcc79a7 },
  { id: 'personalizacion', etiqueta: 'Preferencias', clase: 'cat-personalizacion', color: 0x009e73 },
  { id: 'analitica', etiqueta: 'Analítica', clase: 'cat-analitica', color: 0xe69f00 },
  { id: 'marketing', etiqueta: 'Marketing', clase: 'cat-marketing', color: 0xd55e00 },
  { id: 'desconocido', etiqueta: 'Desconocido', clase: 'cat-otros', color: 0x6b6f66 }
];
const CATEGORIA_POR_ID = Object.fromEntries(CATEGORIAS.map(c => [c.id, c]));

// Orden de las categorías en los vértices del polígono (piezas de los mojones y piezas impresas): un
// vértice por categoría, empezando por Necesarias.
const ORDEN_VERTICES = ['necesarias', 'seguridad', 'analitica', 'marketing', 'personalizacion', 'desconocido'];
const NUM_VERTICES = ORDEN_VERTICES.length;

// Orden en que se listan las categorías en la interfaz (recuento del popup, leyenda, barras apiladas y
// etiquetas): el mismo que el de los vértices, para que la lista y la forma de la pieza coincidan.
const ORDEN_LISTA = ORDEN_VERTICES;

// --- Colores y glifos de las categorías (diseño Cairn) ---
// Los colores están en comun/estilos.css como --c-<id>, con su versión clara y oscura.

function colorCategoriaCSS(id) {
  return `var(--c-${id})`;
}

// Color de la cara de una pieza: el de la categoría mezclado con el color «piedra».
function colorPiezaCSS(id) {
  return `color-mix(in srgb, var(--c-${id}) var(--mixp), var(--stone))`;
}

// Ángulo del vértice i de los dibujos en 2D, empezando arriba y en sentido horario.
function anguloVertice2D(i) {
  return i * 2 * Math.PI / NUM_VERTICES - Math.PI / 2;
}

// Glifo de una categoría: el polígono de la pieza con un punto de color en el vértice de esa categoría.
function glifoCategoria(id, tamano = 18) {
  const r = 7;
  const puntos = ORDEN_VERTICES.map((_, k) =>
    `${(Math.cos(anguloVertice2D(k)) * r).toFixed(2)},${(Math.sin(anguloVertice2D(k)) * r).toFixed(2)}`).join(' ');
  const i = Math.max(0, ORDEN_VERTICES.indexOf(id));
  const cx = (Math.cos(anguloVertice2D(i)) * r).toFixed(2);
  const cy = (Math.sin(anguloVertice2D(i)) * r).toFixed(2);
  return `<svg class="glifo" width="${tamano}" height="${tamano}" viewBox="-9 -9 18 18" aria-hidden="true">` +
    `<polygon points="${puntos}" fill="none" stroke="var(--ink)" stroke-width="1.3"/>` +
    `<circle cx="${cx}" cy="${cy}" r="2.8" fill="${colorCategoriaCSS(id)}" stroke="var(--ink)" stroke-width=".6"/></svg>`;
}

// Silueta en 2D de la pieza de un conteo, con la escala del diseño Cairn: el radio crece con la raíz
// del número de rastreadores y satura en 30 (la impresora usa su propia escala).
function siluetaPieza(conteo, escala, trazo = 1) {
  const valores = valoresVerticesDesde(conteo);
  const puntos = valores.map((v, k) => {
    const r = (0.22 + 0.11 * Math.sqrt(Math.min(Math.max(v || 0, 0), 30))) * escala;
    return `${(Math.cos(anguloVertice2D(k)) * r).toFixed(1)},${(Math.sin(anguloVertice2D(k)) * r).toFixed(1)}`;
  }).join(' ');
  const color = colorPiezaCSS(categoriaDominante(conteo));
  return `<polygon points="${puntos}" style="fill:${color}" stroke="var(--ink)" stroke-width="${trazo}" stroke-linejoin="round"/>` +
    `<polygon points="${puntos}" class="pat" fill="url(#patron-${categoriaDominante(conteo)})"/>`;
}

// Categoría con más rastreadores de un conteo (en empate, la primera de CATEGORIAS).
function categoriaDominante(conteo) {
  conteo = conteo || {};
  let mejorId = 'desconocido';
  let mejorValor = -1;
  for (const { id } of CATEGORIAS) {
    if ((conteo[id] || 0) > mejorValor) {
      mejorValor = conteo[id] || 0;
      mejorId = id;
    }
  }
  return mejorId;
}

function crearConteoVacio() {
  return Object.fromEntries(CATEGORIAS.map(c => [c.id, 0]));
}

// Recuenta por categoría una lista de rastreadores; lo que no tenga una categoría válida cuenta como desconocido.
function contarPorCategoria(rastreadores) {
  const conteo = crearConteoVacio();
  for (const r of (rastreadores || [])) {
    conteo[conteo.hasOwnProperty(r.categoria) ? r.categoria : 'desconocido']++;
  }
  return conteo;
}

// Recuento por categoría solo de los rastreadores de terceros. Los datos antiguos sin `origen` cuentan como propios.
function contarTercerosPorCategoria(rastreadores) {
  return contarPorCategoria((rastreadores || []).filter(esTercero));
}

// --- Rastreadores de terceros ---
// Cada rastreador lleva `origen: 'propio' | 'tercero'`; los de terceros llevan además `dominioTercero`,
// el host de la petición desde la que se leyeron sus cookies.

function esTercero(rastreador) {
  return !!rastreador && rastreador.origen === 'tercero';
}

// Segundos niveles genéricos que forman parte del sufijo público (ejemplo.co.uk, ejemplo.com.es...).
const SEGUNDOS_NIVELES_GENERICOS = ['co', 'com', 'org', 'net', 'gov', 'gob', 'edu', 'ac', 'nom'];

// Dominio raíz aproximado de un hostname (sin lista de sufijos públicos): las dos últimas etiquetas,
// o las tres últimas si la penúltima es un segundo nivel genérico de un país (ejemplo.co.uk).
function dominioRaiz(hostname) {
  const partes = String(hostname || '').toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (partes.length <= 2) return partes.join('.');
  const ultima = partes[partes.length - 1];
  const penultima = partes[partes.length - 2];
  const n = (ultima.length === 2 && SEGUNDOS_NIVELES_GENERICOS.includes(penultima)) ? 3 : 2;
  return partes.slice(-n).join('.');
}

// Un host es de terceros si su dominio raíz es distinto del de la página visitada.
function esHostTercero(host, hostPagina) {
  if (!host || !hostPagina) return false;
  return dominioRaiz(host) !== dominioRaiz(hostPagina);
}

function claveCookie(cookie) {
  return `${cookie.domain}|${cookie.path}|${cookie.name}`;
}

// Cookies de la página (las que el navegador enviaría a su URL, incluidas las del dominio padre)
// y cookies de los hosts de terceros contactados desde ella, sin duplicados.
// Devuelve [{ cookie, origen, dominioTercero }].
async function leerCookiesPaginaYTerceros(urlPagina, hostsTerceros) {
  const vistas = new Set();
  const resultado = [];

  const propias = await chrome.cookies.getAll({ url: urlPagina });
  for (const cookie of propias) {
    const clave = claveCookie(cookie);
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    resultado.push({ cookie, origen: 'propio' });
  }

  for (const host of (hostsTerceros || [])) {
    let cookies;
    try {
      cookies = await chrome.cookies.getAll({ url: `https://${host}/` });
    } catch (e) {
      continue;
    }
    for (const cookie of cookies) {
      const clave = claveCookie(cookie);
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      resultado.push({ cookie, origen: 'tercero', dominioTercero: host });
    }
  }

  return resultado;
}

// Convierte el conteo por categoría en un valor por vértice del polígono, en ORDEN_VERTICES.
function valoresVerticesDesde(conteo) {
  conteo = conteo || {};
  return ORDEN_VERTICES.map(id => conteo[id] || 0);
}

// --- Registro por días ---
// Cada dominio del registro guarda, además de su última captura, un objeto `dias` con una captura
// por cada día en que se visitó: { 'AAAA-MM-DD': { dia, primeraVisita, ultimaVisita, numeroVisitas,
// totalRastreadores, conteoPorCategoria, conteoTerceros, rastreadores } }.

// Clave del día local de un timestamp, en formato AAAA-MM-DD.
function claveDia(timestamp) {
  const d = new Date(timestamp);
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

// Timestamp del inicio (00:00 local) del día de un timestamp.
function inicioDia(timestamp) {
  const d = new Date(timestamp);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// Migra un dominio guardado con el formato antiguo (sin `dias`): su única captura pasa a ser la del
// día de su última visita, que es el único día del que se conservan datos. Devuelve true si cambió.
function migrarDominioADias(info) {
  if (!info || typeof info !== 'object') return false;
  if (info.dias && typeof info.dias === 'object') return false;

  info.dias = {};
  if (info.ultimaVisita) {
    info.dias[claveDia(info.ultimaVisita)] = {
      dia: inicioDia(info.ultimaVisita),
      primeraVisita: info.ultimaVisita,
      ultimaVisita: info.ultimaVisita,
      numeroVisitas: 1,
      totalRastreadores: (info.rastreadores || []).length,
      conteoPorCategoria: info.conteoPorCategoria || contarPorCategoria(info.rastreadores),
      conteoTerceros: info.conteoTerceros || contarTercerosPorCategoria(info.rastreadores),
      rastreadores: info.rastreadores || []
    };
  }
  return true;
}

function migrarRegistroADias(registro) {
  let huboCambios = false;
  for (const info of Object.values(registro || {})) {
    if (migrarDominioADias(info)) huboCambios = true;
  }
  return huboCambios;
}

// Lista de capas (una por dominio y día visitado) para la visualización.
function capasPorDia(dominios) {
  const capas = [];
  for (const info of dominios) {
    for (const capa of Object.values(info.dias || {})) {
      capas.push({ ...capa, dominio: info.dominio });
    }
  }
  return capas;
}
