// Ajustes de accesibilidad (diálogo de Ajustes del registro): tema, tamaño del texto, tipografía,
// patrones además del color, mojones como tabla y sonorizar al seleccionar. Se guardan en chrome.storage.local para que el
// popup y el registro los compartan, y se aplican como atributos de <html> que lee comun/estilos.css.
// No hay opción de reducir movimiento: se respeta prefers-reduced-motion del sistema.

const CLAVE_ACCESIBILIDAD = 'ajustesAccesibilidad';
const ACCESIBILIDAD_POR_DEFECTO = {
  tema: 'sistema',      // sistema | claro | oscuro | contraste
  tamano: 100,          // % del tamaño del texto, de 90 a 160
  fuente: 'barlow',     // barlow | atkinson
  patrones: false,      // trama por categoría además del color
  tabla: false,         // mojones como tabla en lugar del calendario
  sonorizar: true       // sonorizar los mojones al elegir un día o una capa (registro/sonido.js)
};

async function cargarAccesibilidad() {
  try {
    const guardado = (await chrome.storage.local.get(CLAVE_ACCESIBILIDAD))[CLAVE_ACCESIBILIDAD];
    return { ...ACCESIBILIDAD_POR_DEFECTO, ...(guardado || {}) };
  } catch (e) {
    return { ...ACCESIBILIDAD_POR_DEFECTO };
  }
}

async function guardarAccesibilidad(ajustes) {
  await chrome.storage.local.set({ [CLAVE_ACCESIBILIDAD]: ajustes });
}

function aplicarAccesibilidad(ajustes) {
  const raiz = document.documentElement;
  if (ajustes.tema === 'sistema') delete raiz.dataset.tema;
  else raiz.dataset.tema = ajustes.tema;
  if (ajustes.fuente === 'atkinson') raiz.dataset.fuente = 'atkinson';
  else delete raiz.dataset.fuente;
  raiz.dataset.patrones = ajustes.patrones ? 'si' : 'no';
  raiz.dataset.tabla = ajustes.tabla ? 'si' : 'no';
  raiz.dataset.sonorizar = ajustes.sonorizar ? 'si' : 'no';
  raiz.style.setProperty('--escala-texto', String((Number(ajustes.tamano) || 100) / 100));
}

// Tramas de las categorías para los dibujos SVG (una por categoría, en el orden de los vértices).
// Se definen una vez por página y las piezas las usan con fill="url(#patron-<categoría>)".
function insertarPatronesSVG() {
  if (document.getElementById('patrones-categorias')) return;
  const trazo = 'stroke="#000" stroke-opacity=".55"';
  const formas = {
    necesarias: '<circle cx="3" cy="3" r="1.1" fill="#000" fill-opacity=".6"/>',
    seguridad: `<path d="M0 3H6" ${trazo} stroke-width="1.2"/>`,
    analitica: `<path d="M0 3H6" ${trazo} stroke-width="1.4"/>`,
    marketing: `<path d="M0 3H6M3 0V6" ${trazo} stroke-width="1.2"/>`,
    personalizacion: `<path d="M1 1L6 6M6 1L1 6" ${trazo} stroke-width="1"/>`,
    desconocido: `<path d="M3 0V6" ${trazo} stroke-width="1.2"/>`
  };
  const patrones = Object.entries(formas).map(([id, forma]) => {
    const giro = id === 'analitica' ? ' patternTransform="rotate(45)"' : '';
    const lado = id === 'personalizacion' ? 7 : 6;
    return `<pattern id="patron-${id}" width="${lado}" height="${lado}" patternUnits="userSpaceOnUse"${giro}>${forma}</pattern>`;
  }).join('');
  const contenedor = document.createElement('div');
  contenedor.innerHTML = `<svg id="patrones-categorias" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${patrones}</defs></svg>`;
  document.body.prepend(contenedor.firstChild);
}

// Al cargar la página: se aplican los ajustes guardados y, si cambian (desde otra página), se vuelven a aplicar.
async function iniciarAccesibilidad() {
  insertarPatronesSVG();
  const ajustes = await cargarAccesibilidad();
  aplicarAccesibilidad(ajustes);
  chrome.storage.onChanged.addListener((cambios, zona) => {
    if (zona === 'local' && cambios[CLAVE_ACCESIBILIDAD]) {
      aplicarAccesibilidad({ ...ACCESIBILIDAD_POR_DEFECTO, ...(cambios[CLAVE_ACCESIBILIDAD].newValue || {}) });
    }
  });
  return ajustes;
}
