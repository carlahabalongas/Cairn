// Clasificador de cookies y claves de localStorage. Combina tres fuentes, por orden de prioridad:
//   1. Open Cookie Database, descargada de GitHub y guardada en caché 24 h en chrome.storage.local.
//   2. datos/custom-cookie-database.csv, la base de datos propia incluida en la extensión
//      (solo aporta las cookies que Open Cookie Database no tiene).
//   3. Reglas manuales por nombre, para lo que no aparece en ninguno de los dos CSV.

// URL del CSV en el repositorio de Open Cookie Database
const COOKIE_DB_URL = 'https://raw.githubusercontent.com/jkwakman/Open-Cookie-Database/master/open-cookie-database.csv';
const ARCHIVO_LOCAL_CSV = 'datos/custom-cookie-database.csv';
const DURACION_CACHE_DB_MS = 24 * 60 * 60 * 1000;

let cookieDatabase = {};

// 1. Cargar ambas bases de datos (de la caché de chrome.storage, internet y el archivo local de la extensión)
async function inicializarBaseDatos() {

  // Open Cookie Database
  const result = await chrome.storage.local.get([
    'cookieDb',
    'lastUpdate'
  ]);

  const ahora = Date.now();

  if (
    result.cookieDb &&
    result.lastUpdate &&
    (ahora - result.lastUpdate < DURACION_CACHE_DB_MS)
  ) {
    cookieDatabase = result.cookieDb;
  } else {
    try {
      const response = await fetch(COOKIE_DB_URL);
      const csv = await response.text();
      cookieDatabase = parsearCSV(csv);
      chrome.storage.local.set({
        cookieDb: cookieDatabase,
        lastUpdate: ahora
      });

    } catch (e) {
      console.warn("No se pudo descargar Open Cookie Database");
      if (result.cookieDb)
        cookieDatabase = result.cookieDb;

    }

  }

  // custom-cookie-database.csv
  try {
    const url = chrome.runtime.getURL(ARCHIVO_LOCAL_CSV);
    const response = await fetch(url);

    if (response.ok) {
      const csv = await response.text();
      const customDatabase = parsearCSV(csv);
      for (const nombre in customDatabase) {
        // Solo añade si Open Cookie Database no la tiene
        if (!cookieDatabase[nombre]) {
          cookieDatabase[nombre] = customDatabase[nombre];
        }
      }
    }

  } catch (e) {
    console.warn("No se pudo cargar custom-cookie-database.csv");
  }

  // La base ha cambiado (se le han añadido las entradas propias): hay que recompilar los patrones.
  basePatrones = null;
}

// 2. Procesador de CSV mejorado (Soporta índices tanto de Open Cookie como de tu CSV con IDs)
function parsearCSV(text) {
  const lineas = text.split('\n');
  const db = {};

  for (let i = 1; i < lineas.length; i++) {
    const linea = lineas[i].trim();
    if (!linea) continue;

    const columnas = [];
    let dentroDeComillas = false;
    let columnaActual = "";

    for (let j = 0; j < linea.length; j++) {
      const char = linea[j];
      if (char === '"') {
        dentroDeComillas = !dentroDeComillas;
      } else if (char === ',' && !dentroDeComillas) {
        columnas.push(columnaActual);
        columnaActual = "";
      } else {
        columnaActual += char;
      }
    }
    columnas.push(columnaActual);

    // Al usar columnas.length >= 8, validamos de forma segura la fila
    if (columnas.length >= 8) {
      const plataforma = columnas[1] ? columnas[1].trim() : "";
      // Forzamos minúsculas para evitar problemas con "Functional", "Analytics", etc.
      const categoria = columnas[2] ? columnas[2].trim().toLowerCase() : "";
      const nombreCookie = columnas[3] ? columnas[3].trim().toLowerCase() : "";
      const descripcion = columnas[5] ? columnas[5].trim() : "";
      const urlPrivacidad = columnas[8] ? columnas[8].trim() : "";
      const wildcard = columnas[9] ? columnas[9].trim() : "0";

      if (nombreCookie) {
        db[nombreCookie] = { plataforma, categoria, descripcion, urlPrivacidad, wildcard: wildcard === "1" };
      }
    }
  }
  return db;
}

function obtenerMetadatosDB(name) {

  const n = name.toLowerCase();

  // Coincidencia exacta
  if (cookieDatabase[n]) {
    return cookieDatabase[n];
  }

  // Coincidencia por patrón: se usa el más específico (el más largo) que encaje con el nombre completo.
  const patron = patronesDB().find(p => p.regex.test(n));
  return patron ? patron.meta : null;
}

let patronesCompilados = [];
let basePatrones = null;

function patronesDB() {
  if (basePatrones === cookieDatabase) return patronesCompilados;

  const escapar = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  patronesCompilados = [];
  for (const key in cookieDatabase) {
    const meta = cookieDatabase[key];
    const tieneAsterisco = key.includes('*');
    if (!tieneAsterisco && !meta.wildcard) continue;

    const partesFijas = key.replace(/\*/g, '');
    if (partesFijas.length < 3) continue;

    const glob = tieneAsterisco ? key : key + '*';
    const regex = new RegExp('^' + glob.split('*').map(escapar).join('.*') + '$');
    patronesCompilados.push({ regex, longitud: partesFijas.length, meta });
  }
  patronesCompilados.sort((a, b) => b.longitud - a.longitud);
  basePatrones = cookieDatabase;
  return patronesCompilados;
}

// Traduce la categoría del CSV (en inglés) a la categoría de la extensión. label es el texto corto del badge del popup.
const MAPA_CATEGORIAS_CSV = {
  'necessary': { id: 'necesarias', label: 'Necesaria', class: 'cat-necesarias' },
  'functional': { id: 'necesarias', label: 'Funcional', class: 'cat-necesarias' },
  'security': { id: 'seguridad', label: 'Seguridad', class: 'cat-seguridad' },
  'personalization': { id: 'personalizacion', label: 'Preferencias', class: 'cat-personalizacion' },
  'analytics': { id: 'analitica', label: 'Analítica', class: 'cat-analitica' },
  'marketing': { id: 'marketing', label: 'Marketing', class: 'cat-marketing' }
};

// 3. Clasificación automatizada con mapeo expandido (tolerante a sinónimos y variaciones)
function clasificarCookie(name, value) {
  const n = name.toLowerCase();

  const meta = obtenerMetadatosDB(name);

  // Si existe en la DB y la categoría mapea correctamente, devolvemos los datos completados
  if (meta && MAPA_CATEGORIAS_CSV[meta.categoria]) {
    return MAPA_CATEGORIAS_CSV[meta.categoria];
  }

  // --- Tus reglas manuales de respaldo (si no se encuentra en ningún CSV) ---
  if (n.includes('cookielawinfo') || n.includes('consent') || n.includes('optanon') || n.includes('cookie_list') || n.includes('didomi') || n.includes('euconsent') || n.includes('gdpr') || n.includes('privacy') || n.includes('__cmp')) {
    return { id: 'necesarias', label: 'Necesaria', class: 'cat-necesarias' };
  }
  if (n.includes('csrf') || n.includes('xsrf') || n.includes('awswaf') || n.includes('waf') || n.includes('recaptcha')) {
    return { id: 'seguridad', label: 'Seguridad', class: 'cat-seguridad' };
  }
  if (n.startsWith('_ga') || n.startsWith('_gid') || n.startsWith('_gat') || n.includes('hj') || n.includes('clarity') || n.includes('_cl')) {
    return { id: 'analitica', label: 'Analítica', class: 'cat-analitica' };
  }
  if (n.includes('_fbp') || n.includes('_fbc') || n.includes('gclid') || n.includes('adsense') || n.includes('utm') || n.includes('crto_')) {
    return { id: 'marketing', label: 'Marketing', class: 'cat-marketing' };
  }
  if (n.includes('lang') || n.includes('locale') || n.includes('language') || n.includes('currency')) {
    return { id: 'personalizacion', label: 'Preferencias', class: 'cat-personalizacion' };
  }
  // Cookies de sesión de usuario (PHPSESSID, JSESSIONID, ASP.NET_SessionId, laravel_session, connect.sid...):
  // como en Open Cookie Database, son técnicas (Functional) y cuentan como Necesarias.
  if (n.includes('session') || n.includes('sessid') || n === 'sid' || n === 'connect.sid' || n === 'cfid' || n === 'cftoken') {
    return { id: 'necesarias', label: 'Necesaria', class: 'cat-necesarias' };
  }

  return { id: 'desconocido', label: 'Desconocido', class: 'cat-otros' };
}

function formatearExpiracion(expirationDate) {
  if (!expirationDate) return 'Al finalizar la sesión';
  const fecha = new Date(expirationDate * 1000);
  return fecha.toLocaleString('es-ES', { timeZone: 'UTC' }) + ' UTC';
}
