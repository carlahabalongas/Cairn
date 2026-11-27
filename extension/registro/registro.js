// Página de registro: lista de dominios visitados con sus rastreadores, filtros por fecha, calendario de mojones,
// pestañas Camino e Impresión y panel de Ajustes.

function reclasificarRegistro(registro) {
  if (typeof clasificarCookie !== 'function') return false;

  let huboCambios = false;

  // Se reclasifica la última captura de cada dominio y también la de cada día visitado.
  for (const dominio of Object.keys(registro)) {
    const info = registro[dominio];
    for (const captura of [info, ...Object.values(info.dias || {})]) {
      for (const r of (captura.rastreadores || [])) {
        const nuevaCategoria = clasificarCookie(r.nombre, r.valor).id;
        if (r.categoria !== nuevaCategoria) {
          r.categoria = nuevaCategoria;
          huboCambios = true;
        }
      }

      // Los recuentos se rehacen siempre con las categorías actuales, así desaparecen las claves de
      // categorías que ya no existen (p. ej. la antigua «sesion») aunque ningún rastreador cambie.
      const conteoPorCategoria = contarPorCategoria(captura.rastreadores);
      const conteoTerceros = contarTercerosPorCategoria(captura.rastreadores);
      if (JSON.stringify(captura.conteoPorCategoria) !== JSON.stringify(conteoPorCategoria) ||
          JSON.stringify(captura.conteoTerceros) !== JSON.stringify(conteoTerceros)) {
        huboCambios = true;
      }
      captura.conteoPorCategoria = conteoPorCategoria;
      captura.conteoTerceros = conteoTerceros;
      captura.totalRastreadores = (captura.rastreadores || []).length;
    }
  }

  return huboCambios;
}

function formatearFecha(timestamp) {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleString('es-ES');
}

function truncar(texto, longitud) {
  if (!texto) return '';
  const str = String(texto);
  return str.length > longitud ? str.slice(0, longitud) + '…' : str;
}

const ETIQUETA_FILTRO = {
  hoy: 'hoy',
  '7dias': 'en los últimos 7 días',
  mes: 'en el último mes',
  historico: 'en el histórico'
};

function inicioDeHoy() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function desdeParaFiltro(filtro) {
  const ahora = Date.now();
  switch (filtro) {
    case 'hoy': return inicioDeHoy();
    case '7dias': return ahora - 7 * 24 * 60 * 60 * 1000;
    case 'mes': return ahora - 30 * 24 * 60 * 60 * 1000;
    default: return null;
  }
}

// Datos de un dominio calculados solo con los días del periodo: rastreadores distintos de esos días
// (unión sin repetidos), visitas de esos días y primera y última visita dentro del periodo.
// Devuelve null si el dominio no se visitó en el periodo.
function dominioEnPeriodo(info, desde) {
  const dias = Object.values(info.dias || {}).filter(c => c.ultimaVisita >= desde);
  if (dias.length === 0) return info.dias ? null : (info.ultimaVisita >= desde ? info : null);
  const combinado = dias.reduce((acumulado, captura) => fusionarCapturas(acumulado, captura));
  return {
    ...combinado,
    dominio: info.dominio,
    rastreadores: combinado.rastreadores || [],
    totalRastreadores: (combinado.rastreadores || []).length,
    conteoPorCategoria: contarPorCategoria(combinado.rastreadores),
    conteoTerceros: contarTercerosPorCategoria(combinado.rastreadores)
  };
}

// Webs del periodo, con sus números calculados solo con ese periodo. Con «Todo» se usan los datos completos.
function filtrarPorFecha(dominios, filtro) {
  const desde = desdeParaFiltro(filtro);
  if (desde == null) return dominios;
  return dominios
    .map(d => dominioEnPeriodo(d, desde))
    .filter(Boolean)
    .sort((a, b) => b.ultimaVisita - a.ultimaVisita);
}

// Días con registro para el calendario de mojones, en orden cronológico: [{ clave, dia, capas }], con
// una capa por dominio visitado ese día, ordenadas por la primera visita del día (la primera abajo).
function agruparCapasPorDia(dominios) {
  const porDia = new Map();
  for (const capa of capasPorDia(dominios)) {
    const clave = claveDia(capa.dia || capa.ultimaVisita);
    if (!porDia.has(clave)) porDia.set(clave, { clave, dia: inicioDia(capa.dia || capa.ultimaVisita), capas: [] });
    porDia.get(clave).capas.push(capa);
  }
  const dias = [...porDia.values()].sort((a, b) => a.dia - b.dia);
  dias.forEach(d => d.capas.sort((a, b) => a.primeraVisita - b.primeraVisita));
  return dias;
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// Fecha corta del diseño: «29 sep».
function formatearFechaCorta(timestamp) {
  if (!timestamp) return '—';
  const d = new Date(timestamp);
  return `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;
}

function plural(n, singular, pluralTexto) {
  return `${n} ${n === 1 ? singular : pluralTexto}`;
}

function crearKpi(valor, texto) {
  const div = document.createElement('div');
  const b = document.createElement('b');
  b.textContent = valor;
  const span = document.createElement('span');
  span.textContent = texto;
  div.appendChild(b);
  div.appendChild(span);
  return div;
}

function crearBadgeCategoria(catInfo, texto) {
  const span = document.createElement('span');
  span.className = 'badge';
  span.innerHTML = glifoCategoria(catInfo.id, 14);
  span.appendChild(document.createTextNode(texto));
  return span;
}

function crearTablaRastreadores(rastreadores) {
  const tabla = document.createElement('table');
  tabla.className = 'mini';

  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th scope="col">Nombre</th><th scope="col">Tipo</th><th scope="col">Categoría</th><th scope="col">Valor</th><th scope="col">Expiración</th></tr>';
  tabla.appendChild(thead);

  const tbody = document.createElement('tbody');
  const ordenados = [...rastreadores].sort((a, b) => a.nombre.localeCompare(b.nombre));

  for (const r of ordenados) {
    const catInfo = CATEGORIA_POR_ID[r.categoria] || CATEGORIAS[CATEGORIAS.length - 1];
    const tr = document.createElement('tr');

    const tdNombre = document.createElement('td');
    const nombre = document.createElement('code');
    nombre.textContent = r.nombre;
    tdNombre.appendChild(nombre);
    if (esTercero(r)) {
      const marca = document.createElement('span');
      marca.className = 'marca-tercero';
      marca.textContent = 'tercero';
      tdNombre.appendChild(document.createTextNode(' '));
      tdNombre.appendChild(marca);
      if (r.dominioTercero) {
        const dominio = document.createElement('div');
        dominio.className = 'dominio-tercero';
        dominio.textContent = r.dominioTercero;
        tdNombre.appendChild(dominio);
      }
    }
    tr.appendChild(tdNombre);

    const tdTipo = document.createElement('td');
    tdTipo.textContent = r.tipo;
    tr.appendChild(tdTipo);

    const tdCategoria = document.createElement('td');
    tdCategoria.appendChild(crearBadgeCategoria(catInfo, catInfo.etiqueta));
    tr.appendChild(tdCategoria);

    const tdValor = document.createElement('td');
    tdValor.className = 'val';
    tdValor.textContent = truncar(r.valor, 80);
    tdValor.title = r.valor || '';
    tr.appendChild(tdValor);

    const tdExpiracion = document.createElement('td');
    tdExpiracion.className = 'exp';
    tdExpiracion.textContent = r.expiracion || '—';
    tr.appendChild(tdExpiracion);

    tbody.appendChild(tr);
  }

  tabla.appendChild(tbody);
  return tabla;
}

// Barra apilada con el peso de cada categoría, de más a menos riesgo.
function crearBarraApilada(conteo, total) {
  const barra = document.createElement('div');
  barra.className = 'stackbar';
  barra.setAttribute('aria-hidden', 'true');
  if (!total) return barra;
  for (const id of ORDEN_LISTA) {
    const n = (conteo && conteo[id]) || 0;
    if (!n) continue;
    const tramo = document.createElement('i');
    tramo.style.width = `${n / total * 100}%`;
    tramo.style.backgroundColor = colorCategoriaCSS(id);
    tramo.dataset.patron = id;
    barra.appendChild(tramo);
  }
  return barra;
}

// Cada web es un desplegable: al abrirlo se muestran sus datos, sus categorías y la tabla de rastreadores.
function crearTarjetaDominio(info, { onHoverEnter, onHoverLeave } = {}) {
  const card = document.createElement('details');
  card.className = 'dom';

  const summary = document.createElement('summary');
  summary.innerHTML = `<svg viewBox="-24 -24 48 48" width="32" height="32" aria-hidden="true">` +
    `${siluetaPieza(info.conteoPorCategoria, 29)}</svg>`;

  const textos = document.createElement('div');
  textos.style.minWidth = '0';
  const nombre = document.createElement('b');
  nombre.textContent = info.dominio;
  const resumen = document.createElement('small');
  resumen.textContent = `${formatearFechaCorta(info.ultimaVisita)} · ${plural(info.numeroVisitas, 'visita', 'visitas')}`;
  textos.appendChild(nombre);
  textos.appendChild(resumen);
  textos.appendChild(crearBarraApilada(info.conteoPorCategoria, info.totalRastreadores));

  const total = document.createElement('span');
  total.className = 'n';
  total.textContent = info.totalRastreadores;
  total.setAttribute('aria-label', plural(info.totalRastreadores, 'rastreador', 'rastreadores'));

  summary.appendChild(textos);
  summary.appendChild(total);

  const cuerpo = document.createElement('div');
  cuerpo.className = 'dom-body';

  const meta = document.createElement('div');
  meta.className = 'meta';
  const numTerceros = (info.rastreadores || []).filter(esTercero).length;
  const datosMeta = [
    plural(info.totalRastreadores, 'rastreador', 'rastreadores'),
    numTerceros > 0 ? `${numTerceros} de terceros` : null,
    plural(info.numeroVisitas, 'visita', 'visitas'),
    `Primera visita: ${formatearFecha(info.primeraVisita)}`,
    `Última visita: ${formatearFecha(info.ultimaVisita)}`
  ];
  for (const texto of datosMeta.filter(Boolean)) {
    const span = document.createElement('span');
    span.textContent = texto;
    meta.appendChild(span);
  }

  const badges = document.createElement('div');
  badges.className = 'badges';
  for (const id of ORDEN_LISTA) {
    const count = (info.conteoPorCategoria && info.conteoPorCategoria[id]) || 0;
    if (count > 0) {
      const cat = CATEGORIA_POR_ID[id];
      badges.appendChild(crearBadgeCategoria(cat, `${cat.etiqueta}: ${count}`));
    }
  }

  const detalle = document.createElement('div');
  detalle.className = 'tbl-wrap';

  cuerpo.appendChild(meta);
  cuerpo.appendChild(badges);
  cuerpo.appendChild(detalle);

  // La tabla se construye la primera vez que se abre el desplegable.
  card.addEventListener('toggle', () => {
    if (card.open && !detalle.firstChild) {
      detalle.appendChild(crearTablaRastreadores(info.rastreadores || []));
    }
  });

  if (onHoverEnter) card.addEventListener('mouseenter', () => onHoverEnter(info, card));
  if (onHoverLeave) card.addEventListener('mouseleave', () => onHoverLeave(info, card));

  card.appendChild(summary);
  card.appendChild(cuerpo);
  return card;
}

function ordenarPorUltimaVisita(registro) {
  return Object.values(registro).sort((a, b) => b.ultimaVisita - a.ultimaVisita);
}

// Abre y cierra el diálogo de Ajustes (botón Ajustes, botón Cerrar, clic fuera del diálogo o tecla Escape).
function configurarPanelAjustes() {
  const btnAjustes = document.getElementById('btn-ajustes');
  const btnCerrarAjustes = document.getElementById('btn-cerrar-ajustes');
  const panelAjustes = document.getElementById('panel-ajustes');
  if (!panelAjustes) return;

  if (btnAjustes) {
    btnAjustes.addEventListener('click', () => {
      mostrarMensajeAjustes('', '');
      panelAjustes.showModal();
    });
  }
  if (btnCerrarAjustes) btnCerrarAjustes.addEventListener('click', () => panelAjustes.close());
  // El clic en el fondo oscuro llega al propio <dialog>.
  panelAjustes.addEventListener('click', (e) => {
    if (e.target === panelAjustes) panelAjustes.close();
  });
}

// Icono de Ajustes (el polígono de la pieza) y leyenda de categorías de la vista 3D.
function dibujarIconosYLeyenda() {
  const icono = document.getElementById('icono-ajustes');
  if (icono) {
    icono.setAttribute('points', ORDEN_VERTICES.map((_, k) =>
      `${(Math.cos(anguloVertice2D(k)) * 7).toFixed(2)},${(Math.sin(anguloVertice2D(k)) * 7).toFixed(2)}`).join(' '));
  }
  const leyenda = document.getElementById('leyenda');
  if (leyenda) {
    leyenda.innerHTML = ORDEN_LISTA
      .map(id => `<span>${glifoCategoria(id, 18)}${CATEGORIA_POR_ID[id].etiqueta}</span>`)
      .join('');
  }
}

// Controles de la sección Accesibilidad de Ajustes: cada cambio se aplica al momento y se guarda.
function configurarAccesibilidad(ajustes) {
  const actual = { ...ajustes };
  const cambiar = (clave, valor) => {
    actual[clave] = valor;
    aplicarAccesibilidad(actual);
    guardarAccesibilidad(actual);
  };
  for (const nombre of ['tema', 'fuente']) {
    document.querySelectorAll(`input[name="${nombre}"]`).forEach(r => {
      r.checked = r.value === actual[nombre];
      r.addEventListener('change', () => { if (r.checked) cambiar(nombre, r.value); });
    });
  }
  const tamano = document.getElementById('a-tamano');
  const textoTamano = document.getElementById('a-tamano-valor');
  tamano.value = actual.tamano;
  textoTamano.textContent = `${actual.tamano} %`;
  tamano.addEventListener('input', () => {
    textoTamano.textContent = `${tamano.value} %`;
    cambiar('tamano', Number(tamano.value));
  });
  for (const [id, clave] of [['a-patrones', 'patrones'], ['a-tabla', 'tabla'], ['a-sonorizar', 'sonorizar']]) {
    const interruptor = document.getElementById(id);
    interruptor.checked = !!actual[clave];
    interruptor.addEventListener('change', () => cambiar(clave, interruptor.checked));
  }
}

async function main() {
  configurarAccesibilidad(await iniciarAccesibilidad());
  const datos = await chrome.storage.local.get(CLAVE_REGISTRO);
  let registro = datos[CLAVE_REGISTRO] || {};

  let huboCambios = migrarRegistroADias(registro);
  if (typeof inicializarBaseDatos === 'function') {
    await inicializarBaseDatos();
    if (reclasificarRegistro(registro)) huboCambios = true;
  }
  if (huboCambios) {
    await chrome.storage.local.set({ [CLAVE_REGISTRO]: registro });
  }

  let todosLosDominios = ordenarPorUltimaVisita(registro);
  let diasConRegistro = agruparCapasPorDia(todosLosDominios);

  const resumen = document.getElementById('resumen-global');
  const contenedor = document.getElementById('lista-dominios');
  const chipDia = document.getElementById('chip-dia');
  const botonesFiltro = document.querySelectorAll('.filtro-fecha');

  dibujarIconosYLeyenda();

  const svgCalendario = document.getElementById('calendario-mojones');
  const calendario = svgCalendario ? new CalendarioMojones(svgCalendario, document.getElementById('tabla-mojones')) : null;
  if (calendario) calendario.vista.crearBotones(document.getElementById('h-mojones').parentElement);

  let filtroActivo = '7dias';
  let diaSeleccionado = null;   // clave AAAA-MM-DD del mojón pulsado, o null
  let dominioACard = new Map();
  let dominiosFiltradosActuales = [];

  // Un día entra en el filtro si alguna de sus webs se visitó dentro del periodo.
  function diaEnRango(clave, filtro = filtroActivo) {
    const desde = desdeParaFiltro(filtro);
    if (desde == null) return true;
    const dia = diasConRegistro.find(d => d.clave === clave);
    return !!dia && dia.capas.some(c => c.ultimaVisita >= desde);
  }

  function marcarFiltro(filtro) {
    filtroActivo = filtro;
    botonesFiltro.forEach(b => { b.checked = b.value === filtro; });
  }

  // Webs que se listan: las del día seleccionado (con sus datos de ese día) o las del filtro de fecha.
  function dominiosVisibles() {
    if (diaSeleccionado) {
      const dia = diasConRegistro.find(d => d.clave === diaSeleccionado);
      return dia ? [...dia.capas].sort((a, b) => b.ultimaVisita - a.ultimaVisita) : [];
    }
    return filtrarPorFecha(todosLosDominios, filtroActivo);
  }

  function actualizarCalendario() {
    if (!calendario) return;
    calendario.actualizar({
      enRango: (clave) => diaEnRango(clave),
      seleccionado: diaSeleccionado,
      hoy: claveDia(Date.now())
    });
  }

  function renderizar() {
    const dominios = dominiosVisibles();
    dominiosFiltradosActuales = dominios;

    const totalRastreadores = dominios.reduce((s, d) => s + d.totalRastreadores, 0);
    resumen.innerHTML = '';
    resumen.appendChild(crearKpi(dominios.length, dominios.length === 1 ? 'web' : 'webs'));
    resumen.appendChild(crearKpi(totalRastreadores.toLocaleString('es-ES'), 'rastreadores'));

    chipDia.innerHTML = '';
    if (diaSeleccionado) {
      const dia = diasConRegistro.find(d => d.clave === diaSeleccionado);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.textContent = `${formatearFechaCorta(dia.dia)} ✕`;
      chip.setAttribute('aria-label', `Quitar el filtro del día ${formatearFechaCorta(dia.dia)}`);
      chip.addEventListener('click', () => {
        diaSeleccionado = null;
        renderizar();
      });
      chipDia.appendChild(chip);
    }

    actualizarCalendario();

    contenedor.innerHTML = '';
    dominioACard = new Map();

    if (dominios.length === 0) {
      const mensaje = todosLosDominios.length === 0
        ? 'Todavía no hay ningún dominio registrado. Navega por algún sitio y vuelve a abrir esta página.'
        : `No hay ningún dominio registrado ${ETIQUETA_FILTRO[filtroActivo]}.`;
      contenedor.innerHTML = `<p class="vacio">${mensaje}</p>`;
      return;
    }

    for (const info of dominios) {
      const card = crearTarjetaDominio(info, {
        onHoverEnter: (info) => {
          card.classList.add('resaltada');
          if (calendario) calendario.resaltarDominio(info.dominio);
        },
        onHoverLeave: () => {
          card.classList.remove('resaltada');
          if (calendario) calendario.resaltarDominio(null);
        }
      });
      dominioACard.set(info.dominio, card);
      contenedor.appendChild(card);
    }
  }

  function dibujarCalendario() {
    if (calendario) calendario.establecerDias(diasConRegistro);
  }

  if (calendario) {
    // Pulsar un mojón filtra la lista por ese día; pulsarlo otra vez quita el filtro. Si el día queda
    // fuera del filtro de fecha, se amplía el filtro hasta que lo incluya.
    calendario.alPulsarDia = (clave) => {
      diaSeleccionado = diaSeleccionado === clave ? null : clave;
      if (diaSeleccionado) {
        const dia = diasConRegistro.find(d => d.clave === clave);
        if (dia) sonorizarDia(dia.dia, dia.capas);
      } else {
        Sonido.parar();
      }
      if (diaSeleccionado && !diaEnRango(clave)) {
        marcarFiltro(diaEnRango(clave, 'mes') ? 'mes' : 'historico');
      }
      renderizar();
    };

    // Al pasar por una piedra del calendario se resalta su web en la lista.
    calendario.alHoverDominio = (dominio) => {
      dominioACard.forEach(c => c.classList.remove('resaltada'));
      if (dominio) {
        const card = dominioACard.get(dominio);
        if (card) card.classList.add('resaltada');
      }
    };
  }

  botonesFiltro.forEach(boton => {
    boton.addEventListener('change', () => {
      if (!boton.checked || boton.value === filtroActivo) return;
      filtroActivo = boton.value;
      if (diaSeleccionado && !diaEnRango(diaSeleccionado)) diaSeleccionado = null;
      renderizar();
    });
  });

  const btnExportar = document.getElementById('btn-exportar-registro');
  const btnImportar = document.getElementById('btn-importar-registro');
  const inputImportar = document.getElementById('input-importar-registro');

  if (btnExportar) {
    btnExportar.addEventListener('click', () => exportarRegistro());
  }

  if (btnImportar && inputImportar) {
    btnImportar.addEventListener('click', () => inputImportar.click());
    inputImportar.addEventListener('change', async () => {
      const file = inputImportar.files && inputImportar.files[0];
      inputImportar.value = '';
      if (!file) return;

      await importarRegistroDesdeArchivo(file, (registroFusionado) => {
        registro = registroFusionado;
        todosLosDominios = ordenarPorUltimaVisita(registro);
        diasConRegistro = agruparCapasPorDia(todosLosDominios);
        diaSeleccionado = null;
        dibujarCalendario();
        renderizar();
        camino.establecer(diasConRegistro, semilla.semilla);
      });
    });
  }

  configurarPanelAjustes();

  const btnCopiarDesconocidas = document.getElementById('btn-exportar-desconocidas');
  if (btnCopiarDesconocidas) {
    btnCopiarDesconocidas.addEventListener('click', () => copiarDesconocidasAlPortapapeles(dominiosFiltradosActuales));
  }

  marcarFiltro(filtroActivo);
  dibujarCalendario();
  renderizar();

  // Camino: sendero con la semilla del navegador y, al lado, el mojón del día elegido.
  const semilla = await obtenerSemillaCamino();
  document.getElementById('semilla-camino').textContent = semillaEnTexto(semilla.semilla);
  const camino = new Camino({
    svgCamino: document.getElementById('camino-svg'),
    svgMojon: document.getElementById('mojon-svg'),
    titulo: document.getElementById('mojon-titulo'),
    subtitulo: document.getElementById('mojon-subtitulo'),
    rango: document.getElementById('camino-rango'),
    lista: document.getElementById('mojon-capas'),
    ficha: document.getElementById('mojon-ficha'),
    anterior: document.getElementById('mojon-anterior'),
    siguiente: document.getElementById('mojon-siguiente')
  });
  camino.vistaCamino.crearBotones(document.getElementById('h-camino').parentElement);
  camino.vistaMojon.crearBotones(document.getElementById('vista-mojon'));
  camino.establecer(diasConRegistro, semilla.semilla);

  // Impresión: estado y PARAR en la cabecera, y la pestaña con la cama, la cola y los ajustes.
  new PanelImpresion({ alIrAImpresion: () => elegirPestana('impresion', true) });
}

// Pestañas Panel, Camino e Impresión, con las flechas del teclado para moverse entre ellas.
// La última pestaña abierta se recuerda en este navegador.
const PESTANAS = ['panel', 'camino', 'impresion'];

function elegirPestana(nombre, darFoco) {
  PESTANAS.forEach(p => {
    const boton = document.getElementById('tab-' + p);
    const activa = p === nombre;
    boton.setAttribute('aria-selected', String(activa));
    boton.tabIndex = activa ? 0 : -1;
    document.getElementById('v-' + p).hidden = !activa;
  });
  try { localStorage.setItem('cairn-pestana', nombre); } catch (e) { /* sin almacenamiento local */ }
  if (darFoco) document.getElementById('tab-' + nombre).focus();
}

function configurarPestanas() {
  PESTANAS.forEach((p, i) => {
    const boton = document.getElementById('tab-' + p);
    boton.addEventListener('click', () => elegirPestana(p));
    boton.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const salto = e.key === 'ArrowRight' ? 1 : PESTANAS.length - 1;
      elegirPestana(PESTANAS[(i + salto) % PESTANAS.length], true);
    });
  });
  let guardada = null;
  try { guardada = localStorage.getItem('cairn-pestana'); } catch (e) { /* sin almacenamiento local */ }
  elegirPestana(PESTANAS.includes(guardada) ? guardada : 'panel');
}

configurarPestanas();
main();
