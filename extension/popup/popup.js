// Popup de la extensión: muestra las cookies y el localStorage del dominio de la pestaña activa,
// con el recuento por categoría y un filtro al pulsar cada categoría.

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

document.addEventListener('DOMContentLoaded', async () => {
  iniciarAccesibilidad();
  const cookieListContainer = document.getElementById('cookie-list');
  const domainContainer = document.getElementById('domain');
  const totalContainer = document.getElementById('total-cookies');

  const counts = crearConteoVacio();
  let baseDomain = 'desconocido';
  let numTarjetas = 0;

  const hoy = new Date();
  document.getElementById('fecha-hoy').textContent = `${hoy.getDate()} ${MESES_CORTOS[hoy.getMonth()]}`;

  const btnAbrirRegistro = document.getElementById('btn-abrir-registro');
  if (btnAbrirRegistro) {
    btnAbrirRegistro.addEventListener('click', () => {
      chrome.tabs.create({ url: chrome.runtime.getURL('registro/registro.html') });
    });
  }

  crearBotonesCategoria();
  actualizarContadoresUI(counts);
  configurarFiltroPorCategoria(cookieListContainer, counts);

  await inicializarBaseDatos();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url) return;

  // Clasifica un rastreador, lo suma al recuento y añade su tarjeta a la lista.
  function agregarTarjeta(name, value, tipo, cookieData, dominioTercero) {
    const categoria = clasificarCookie(name, value);
    counts[categoria.id]++;
    cookieListContainer.appendChild(crearTarjetaCookie(name, value, tipo, cookieData, categoria, dominioTercero, numTarjetas++));
  }

  try {
    const url = new URL(tab.url);
    baseDomain = url.hostname.replace(/^www\./, '');
    domainContainer.textContent = baseDomain;
    mostrarPiedraDeHoy(baseDomain, hoy);

    // 1. COOKIES (propias de la página y de los terceros a los que ha hecho peticiones)
    let hostsTerceros = [];
    try {
      const respuesta = await chrome.runtime.sendMessage({ tipo: 'obtenerHostsTerceros', tabId: tab.id });
      hostsTerceros = (respuesta && respuesta.hosts) || [];
    } catch (e) {
      // Sin respuesta del service worker: solo se muestran las cookies propias.
    }

    leerCookiesPaginaYTerceros(tab.url, hostsTerceros).then((cookies) => {
      let totalElementos = cookies.length;
      totalContainer.textContent = totalElementos;

      cookies.forEach(({ cookie, origen, dominioTercero }) => {
        agregarTarjeta(cookie.name, cookie.value, 'Cookie', cookie, origen === 'tercero' ? dominioTercero : null);
      });

      // 2. LOCAL STORAGE
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => { return { ...localStorage }; }
      }, (results) => {
        if (results && results[0] && results[0].result) {
          const storageData = results[0].result;
          const storageKeys = Object.keys(storageData);

          totalElementos += storageKeys.length;
          totalContainer.textContent = totalElementos;

          storageKeys.forEach(key => {
            agregarTarjeta(key, storageData[key], 'LocalStorage', null);
          });
        }
        actualizarContadoresUI(counts);
      });
    }).catch(() => {
      domainContainer.textContent = "Error al leer los datos.";
    });

  } catch (error) {
    domainContainer.textContent = "Error al leer los datos.";
  }
});

// Junto a la fecha, qué piedra del mojón de hoy es esta web: su posición entre las webs registradas hoy,
// por orden de la primera visita del día. Si la web aún no está en el registro de hoy, solo se ve la fecha.
async function mostrarPiedraDeHoy(dominio, hoy) {
  try {
    const datos = await chrome.storage.local.get(CLAVE_REGISTRO);
    const registro = datos[CLAVE_REGISTRO] || {};
    const claveHoy = claveDia(hoy.getTime());
    const deHoy = Object.values(registro)
      .filter(info => info && info.dias && info.dias[claveHoy])
      .sort((a, b) => a.dias[claveHoy].primeraVisita - b.dias[claveHoy].primeraVisita);
    const posicion = deHoy.findIndex(info => info.dominio === dominio);
    if (posicion !== -1) {
      document.getElementById('fecha-hoy').textContent += ` · piedra nº ${posicion + 1} de hoy`;
    }
  } catch (e) {
    // Sin registro: solo se muestra la fecha.
  }
}

// Una fila por categoría, en el orden de ORDEN_LISTA: glifo, nombre, barra y recuento.
function crearBotonesCategoria() {
  const contenedor = document.getElementById('stats-grid');
  contenedor.innerHTML = ORDEN_LISTA.map(id => {
    const cat = CATEGORIA_POR_ID[id];
    return `<button type="button" class="cat-btn" data-category="${id}" aria-pressed="false">` +
      `${glifoCategoria(id, 16)}<span>${cat.etiqueta}</span>` +
      `<span class="bar"><i data-patron="${id}" style="width:0%;background-color:${colorCategoriaCSS(id)}"></i></span>` +
      `<span class="v" id="count-${id}">0</span></button>`;
  }).join('');
}

function actualizarContadoresUI(counts) {
  const maximo = Math.max(1, ...CATEGORIAS.map(({ id }) => counts[id]));
  for (const { id } of CATEGORIAS) {
    const valor = document.getElementById(`count-${id}`);
    valor.textContent = counts[id];
    valor.closest('.cat-btn').querySelector('.bar i').style.width = `${counts[id] / maximo * 100}%`;
  }
  dibujarPiezaDominio(counts);
}

// Silueta de la pieza del dominio: un vértice por categoría, como en la visualización 3D.
function dibujarPiezaDominio(counts) {
  const svg = document.getElementById('pieza-dominio');
  const contorno = ORDEN_VERTICES.map((_, k) =>
    `${(Math.cos(anguloVertice2D(k)) * 55).toFixed(1)},${(Math.sin(anguloVertice2D(k)) * 55).toFixed(1)}`).join(' ');
  svg.innerHTML = `<polygon points="${contorno}" fill="none" stroke="var(--line)" stroke-dasharray="2 3"/>` +
    siluetaPieza(counts, 68, 1.5);
}

// Al pulsar una categoría del recuento solo se muestran sus tarjetas; al volver a pulsarla
// (o con «Quitar filtro») se quita el filtro.
function configurarFiltroPorCategoria(cookieListContainer, counts) {
  let filtroActivo = null;
  const statsGrid = document.getElementById('stats-grid');
  const statItems = statsGrid.querySelectorAll('.cat-btn');
  const cabeceraLista = document.getElementById('list-h');
  const tituloLista = document.getElementById('list-titulo');

  function aplicarFiltro() {
    statsGrid.classList.toggle('filtering', filtroActivo !== null);
    statItems.forEach(i => i.setAttribute('aria-pressed', String(i.dataset.category === filtroActivo)));
    cookieListContainer.querySelectorAll('.ck').forEach(card => {
      card.hidden = filtroActivo !== null && card.dataset.category !== filtroActivo;
    });
    cabeceraLista.hidden = filtroActivo === null;
    if (filtroActivo !== null) {
      tituloLista.textContent = `${counts[filtroActivo]} de ${CATEGORIA_POR_ID[filtroActivo].etiqueta.toLowerCase()}`;
    }
  }

  statItems.forEach(item => {
    item.addEventListener('click', () => {
      const categoriaSeleccionada = item.dataset.category;
      filtroActivo = filtroActivo === categoriaSeleccionada ? null : categoriaSeleccionada;
      aplicarFiltro();
    });
  });

  document.getElementById('btn-quitar-filtro').addEventListener('click', () => {
    filtroActivo = null;
    aplicarFiltro();
  });
}

function crearFilaDetalle(etiqueta, valor, { claseEtiqueta } = {}) {
  const fila = document.createElement('span');
  if (claseEtiqueta) fila.className = claseEtiqueta;
  fila.appendChild(document.createTextNode(`${etiqueta} `));
  const valorEl = document.createElement('b');
  valorEl.textContent = valor;
  fila.appendChild(valorEl);
  return fila;
}

function crearFlag(clase, texto) {
  const flag = document.createElement('span');
  flag.className = clase;
  flag.textContent = texto;
  return flag;
}

// Atributos de seguridad de la cookie: Secure, HttpOnly y SameSite.
function crearFlagsCookie(contenedor, cookieData) {
  contenedor.appendChild(crearFlag(`flag${cookieData.secure ? ' on' : ''}`, `Secure ${cookieData.secure ? '✓' : '✗'}`));
  contenedor.appendChild(crearFlag(`flag${cookieData.httpOnly ? ' on' : ''}`, `HttpOnly ${cookieData.httpOnly ? '✓' : '✗'}`));
  if (cookieData.sameSite) {
    contenedor.appendChild(crearFlag('flag on', `SameSite: ${cookieData.sameSite}`));
  }
}

// Al final de la tarjeta: la «i» con la descripción (tooltip por CSS, también con el foco) y el enlace a la política de privacidad.
function crearAccionesCookie(contenedor, meta, tieneDesc, tieneUrl, indice) {
  if (tieneDesc) {
    const info = document.createElement('span');
    info.className = 'tip';
    info.tabIndex = 0;
    info.textContent = 'i';
    info.setAttribute('aria-describedby', `desc-${indice}`);

    const tooltip = document.createElement('span');
    tooltip.className = 'tip-box';
    tooltip.id = `desc-${indice}`;
    tooltip.setAttribute('role', 'tooltip');
    tooltip.textContent = meta.descripcion;

    info.appendChild(tooltip);
    contenedor.appendChild(info);
  }

  if (tieneUrl) {
    const enlace = document.createElement('a');
    enlace.href = meta.urlPrivacidad;
    enlace.textContent = 'Privacidad ↗';
    enlace.title = "Ver políticas de privacidad y derechos GDPR";
    enlace.addEventListener('click', (e) => {
      e.preventDefault();
      chrome.tabs.create({ url: meta.urlPrivacidad });
    });
    contenedor.appendChild(enlace);
  }
}

function crearTarjetaCookie(name, value, tipo, cookieData, categoria, dominioTercero, indice) {
  const meta = obtenerMetadatosDB(name);
  const esCookie = tipo === 'Cookie' && cookieData;

  const card = document.createElement('li');
  card.className = 'ck';
  card.dataset.category = categoria.id;
  card.innerHTML = glifoCategoria(categoria.id, 16);

  const cuerpo = document.createElement('div');
  cuerpo.className = 'ck-cuerpo';

  // Cabecera: nombre, tipo, marca de tercero y categoría
  const cabecera = document.createElement('div');
  cabecera.className = 'ck-h';
  const nameEl = document.createElement('code');
  nameEl.textContent = name;
  const tipoEl = document.createElement('span');
  tipoEl.className = 'tipo';
  tipoEl.textContent = `[${tipo}]`;
  cabecera.appendChild(nameEl);
  cabecera.appendChild(tipoEl);
  if (dominioTercero) cabecera.appendChild(crearFlag('marca-tercero', 'tercero'));
  const catEl = document.createElement('span');
  catEl.className = 'cat';
  catEl.textContent = categoria.label;
  cabecera.appendChild(catEl);
  cuerpo.appendChild(cabecera);

  // Dominio, tercero, expiración y plataforma (el localStorage no tiene dominio ni expiración)
  const detailsEl = document.createElement('div');
  detailsEl.className = 'ck-m';
  if (esCookie) {
    detailsEl.appendChild(crearFilaDetalle('Dominio:', cookieData.domain));
    if (dominioTercero) {
      detailsEl.appendChild(crearFilaDetalle('Tercero:', dominioTercero, { claseEtiqueta: 'tercero-label' }));
    }
    detailsEl.appendChild(crearFilaDetalle('Expiración:', formatearExpiracion(cookieData.expirationDate)));
  }
  if (meta && meta.plataforma) {
    detailsEl.appendChild(crearFilaDetalle('Plataforma:', meta.plataforma));
  }
  if (detailsEl.childNodes.length) cuerpo.appendChild(detailsEl);

  const valEl = document.createElement('div');
  valEl.className = 'ck-v';
  valEl.textContent = value;
  cuerpo.appendChild(valEl);

  // Flags y acciones
  const tieneDesc = meta && meta.descripcion && meta.descripcion.trim() !== "" && !meta.descripcion.toLowerCase().includes("pending");
  const tieneUrl = meta && meta.urlPrivacidad && meta.urlPrivacidad.trim() !== "" && meta.urlPrivacidad.startsWith("http");
  if (esCookie || tieneDesc || tieneUrl) {
    const pie = document.createElement('div');
    pie.className = 'ck-f';
    if (esCookie) crearFlagsCookie(pie, cookieData);
    const hueco = document.createElement('span');
    hueco.className = 'grow';
    pie.appendChild(hueco);
    crearAccionesCookie(pie, meta, tieneDesc, tieneUrl, indice);
    cuerpo.appendChild(pie);
  }

  card.appendChild(cuerpo);
  return card;
}
