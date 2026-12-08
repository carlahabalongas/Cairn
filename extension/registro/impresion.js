// Impresión (diseño Cairn): conecta la página de registro con el programa de impresión
// (impresora/impresion_hexagonos.py), que escucha en http://127.0.0.1:8033. En la cabecera, siempre a
// la vista, el estado de la impresora en una frase y el botón PARAR. En la pestaña Impresión, el mapa
// de la cama con las piezas reales, la impresora, la cola, los ajustes y el registro de órdenes.
// Sin animaciones, sin barra de progreso y sin porcentajes de avance.

const URL_PROGRAMA_IMPRESION = 'http://127.0.0.1:8033';
const CAMA_MM = 180;                  // Prusa MINI: 180 × 180 mm
const INTERVALO_ESTADO_MS = 1000;

// Ajustes del programa que se pueden cambiar desde la pestaña: [clave, texto, unidad, paso, mínimo, máximo].
const AJUSTES_PIEZA = [
  ['radio_maximo', 'Tamaño (forma como en pantalla)', 'mm del vértice más largo (30 cookies o más)', 0.5, 5, 40],
  ['escala', 'Tamaño (forma lineal)', 'mm de radio por cookie', 0.1, 0.5, 5],
  ['separacion', 'Separación entre piezas', 'mm', 0.5, 0, 20],
  ['perimetros', 'Contornos por pieza', '', 1, 1, 10],
  ['capas', 'Capas', 'cada capa extra sube 0,2 mm (con 6, 1,15 mm de alto)', 1, 1, 30]
];
const AJUSTES_IMPRESION = [
  ['altura', 'Altura de la primera capa', 'mm (Z)', 0.01, 0, 1],
  ['flujo', 'Cantidad de plástico (1.ª capa)', '×', 0.1, 0.5, 4],
  ['flujo_capas', 'Cantidad de plástico (resto de capas)', '×', 0.1, 0.5, 4],
  ['capa_minima', 'Tiempo mínimo por capa', 's (las piezas pequeñas esperan a que enfríe)', 1, 0, 60],
  ['velocidad_linea', 'Velocidad al dibujar', 'mm/s', 1, 2, 60],
  ['retraccion', 'Recoger filamento', 'mm', 0.1, 0, 8],
  ['salto_z', 'Subida al moverse', 'mm', 0.5, 0, 10],
  ['temp_boquilla', 'Temperatura de la boquilla', '°C (170 mientras mide la cama)', 1, 170, 250],
  ['temp_cama', 'Temperatura de la cama', '°C', 1, 0, 100],
  ['temp_espera', 'Boquilla en reposo', '°C', 5, 0, 180],
  ['margen', 'Margen al borde', 'mm', 1, 0, 30]
];

// Radio de cada vértice como lo imprime el programa (radios_pieza en impresion_hexagonos.py). Con la forma
// «pantalla», el mismo que en los mojones: 0,22 + 0,11 × √n (n como mucho 30), escalado para que el vértice
// más largo mida radio_maximo mm. Con la «lineal» (y en las piezas sin forma guardada): (cookies, como mucho
// 10) + 1, por la escala.
function radiosPieza(valores, { forma, escala, radio_maximo } = {}) {
  if (forma === 'pantalla') {
    const maximo = 0.22 + 0.11 * Math.sqrt(30);
    return valores.map(v => (radio_maximo || 22) * (0.22 + 0.11 * Math.sqrt(Math.min(Math.max(v || 0, 0), 30))) / maximo);
  }
  return valores.map(v => (Math.min(Math.max(Math.floor(v) || 0, 0), 10) + 1) * (escala || 2));
}

// Contornos de una pieza como los imprime el programa: un vértice por categoría, con
// los radios de radiosPieza y varios contornos concéntricos hacia dentro.
function contornosPieza(valores, forma, perimetros, flujo) {
  const radios = radiosPieza(valores, forma);
  const paso = 0.4 * Math.max(1, flujo) * 0.85;
  const contornos = [];
  for (let k = 0; k < perimetros; k++) {
    const meter = k * paso / Math.cos(Math.PI / 6);
    if (Math.min(...radios) - meter < paso / 2) break;
    contornos.push(radios.map((r, i) => [(r - meter) * Math.cos(2 * Math.PI * i / 6), (r - meter) * Math.sin(2 * Math.PI * i / 6)]));
  }
  return contornos;
}

function hexagonoMini(valores, tamano = 22, forma = { forma: 'pantalla' }) {
  const c = contornosPieza(valores, forma, 1, 1)[0] || [];
  const f = 8.6 / Math.max(1e-6, ...c.map(([x, y]) => Math.hypot(x, y)));
  const puntos = c.map(([x, y]) => `${(x * f).toFixed(2)},${(-y * f).toFixed(2)}`).join(' ');
  return `<svg width="${tamano}" height="${tamano}" viewBox="-10 -10 20 20" aria-hidden="true">` +
    `<polygon points="${puntos}" fill="none" stroke="var(--ink)" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
}

// Estado en una frase, con su explicación y el color del punto de la cabecera.
function fraseEstado(e) {
  if (!e) return ['off', 'Programa de impresión cerrado', 'Abre impresion_hexagonos.py en la Terminal para imprimir las webs que registras.'];
  const n = (e.cola || e.pendientes || []).length;
  const esperan = n ? ` ${n === 1 ? '1 web espera' : n + ' webs esperan'} en la cola.` : '';
  if (!e.conectado) return e.conectando
    ? ['off', 'Conectando…', 'Un momento.']
    : ['off', 'Sin conectar', `Elige el puerto y conecta.${esperan}`];
  if (e.imprimiendo) return ['busy', `Imprimiendo ${e.imprimiendo}`, e.pausada ? 'En pausa: termina esta pieza y las siguientes esperan.' : (esperan.trim() || 'No hay más webs en la cola.')];
  if (e.ocupado) return ['busy', e.ocupado, 'No toques la cama mientras tanto.'];
  if (!e.preparada) return ['warn', 'Conectada, sin preparar', `Prepárala una vez por sesión: calienta la cama, la mide y calienta la boquilla.${esperan}`];
  if (e.cama_llena) return ['bad', 'Cama llena', `Retira las piezas y pulsa «He vaciado la cama».${esperan}`];
  if (e.pausada) return ['warn', 'En pausa', esperan.trim() || 'Las webs nuevas esperarán en la cola.'];
  return ['ok', 'Lista', 'Cada web que registre la extensión se imprimirá aquí.'];
}

class PanelImpresion {
  constructor({ alIrAImpresion }) {
    this.$ = id => document.getElementById(id);
    this.estado = null;
    this.desde = 0;
    this.registro = [];
    this.ajustesCreados = false;
    this.firmaCola = '';
    this.firmaCama = '';

    this.$('pp').addEventListener('click', () => alIrAImpresion && alIrAImpresion());
    this.$('p-stop').addEventListener('click', () => this._post('/emergencia'));
    this.$('p-conn').addEventListener('click', () => {
      if (this.estado && this.estado.conectado) this._post('/desconectar');
      else this._post('/conectar', { puerto: this.$('p-port').value || null });
    });
    this.$('p-prep').addEventListener('click', () => this._accion('preparar'));
    this.$('p-pause').addEventListener('click', () => this._accion('pausar', { pausada: !(this.estado && this.estado.pausada) }));
    this.$('p-rest').addEventListener('click', () => this._accion('reposo'));
    this.$('p-off').addEventListener('click', () => this._accion('apagar'));
    this.$('p-park').addEventListener('click', () => this._accion('aparcar'));
    this.$('p-clearq').addEventListener('click', () => this._accion('vaciar_cola'));
    this.$('p-empty').addEventListener('click', () => {
      if (confirm('¿Has retirado todas las piezas de la cama?')) this._accion('cama_vacia');
    });
    this.$('p-port').addEventListener('focus', () => this._cargarPuertos());

    this._refrescar().then(() => this._programarRefresco());
  }

  async _post(ruta, datos) {
    try {
      await fetch(URL_PROGRAMA_IMPRESION + ruta, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos || {})
      });
    } catch (e) {
      // El programa no está abierto: el estado ya lo dice.
    }
    this._refrescar();
  }

  _accion(nombre, extra) {
    return this._post('/accion', Object.assign({ accion: nombre }, extra || {}));
  }

  async _cargarPuertos() {
    if (this.estado && this.estado.conectado) return;
    try {
      const { puertos } = await (await fetch(URL_PROGRAMA_IMPRESION + '/puertos')).json();
      const select = this.$('p-port');
      const elegido = select.value;
      select.innerHTML = '';
      if (!puertos.length) select.appendChild(new Option(this.estado && this.estado.demo ? 'demo' : 'No veo la impresora', ''));
      puertos.forEach(p => select.appendChild(new Option(p, p, false, p === elegido)));
    } catch (e) {
      // Sin programa no hay puertos que mostrar.
    }
  }

  async _refrescar() {
    if (this._pidiendo) return;
    this._pidiendo = true;
    try {
      const respuesta = await fetch(`${URL_PROGRAMA_IMPRESION}/estado?desde=${this.desde}`, { signal: AbortSignal.timeout(2500) });
      const e = await respuesta.json();
      for (const l of e.log || []) {
        this.desde = Math.max(this.desde, l.id);
        if (l.tipo !== 'gcode') this.registro.push(l);
      }
      this.registro = this.registro.slice(-200);
      const acabaDeAbrirse = !this.estado;
      this.estado = e;
      if (acabaDeAbrirse) this._cargarPuertos();
    } catch (err) {
      this.estado = null;
    } finally {
      this._pidiendo = false;
    }
    this._pintar();
  }

  // Pregunta el estado cada segundo; con el programa cerrado, cada 5 s para no llenar la consola de errores.
  _programarRefresco() {
    clearTimeout(this._temporizador);
    this._temporizador = setTimeout(async () => {
      await this._refrescar();
      this._programarRefresco();
    }, this.estado ? INTERVALO_ESTADO_MS : 5 * INTERVALO_ESTADO_MS);
  }

  _pintar() {
    const e = this.estado;
    const [clase, titulo, explicacion] = fraseEstado(e);
    this.$('pp-dot').className = 'dot ' + clase;
    this.$('pp-txt').textContent = titulo;
    this.$('pp').setAttribute('aria-label', `Impresora: ${titulo}. Ir a Impresión`);
    this.$('p-state').textContent = titulo;
    this.$('p-sub').textContent = explicacion;

    const conectada = !!(e && e.conectado);
    const ocupada = !!(e && e.ocupado);
    this.$('p-stop').disabled = !conectada;
    this.$('p-conn').disabled = !e || e.conectando;
    this.$('p-conn').textContent = conectada ? 'Desconectar' : 'Conectar';
    this.$('p-port').disabled = !e || conectada;
    if (conectada && this.$('p-port').value !== e.puerto) {
      this.$('p-port').innerHTML = '';
      this.$('p-port').appendChild(new Option(e.puerto, e.puerto, true, true));
    }
    this.$('p-prep').disabled = !conectada || ocupada;
    this.$('p-prep').classList.toggle('solid', conectada && !e.preparada);
    this.$('p-prep').textContent = e && e.preparada ? 'Volver a preparar' : 'Preparar impresora';
    this.$('p-pause').disabled = !e;
    this.$('p-pause').textContent = e && e.pausada ? 'Reanudar' : 'Pausar';
    ['p-rest', 'p-off', 'p-park'].forEach(id => { this.$(id).disabled = !conectada || ocupada; });
    this.$('p-clearq').disabled = !e || !(e.cola || []).length;
    this.$('p-empty').disabled = !e || !(e.piezas || []).length;
    this.$('h-bed').textContent = e && e.demo ? 'Prusa MINI (demo)' : 'Prusa MINI';

    this._pintarTemperaturas(e);
    this._pintarCola(e);
    this._pintarCama(e);
    this._pintarRegistro();
    if (e && !this.ajustesCreados) this._crearAjustes(e.ajustes);
  }

  _pintarTemperaturas(e) {
    const fila = (texto, actual, objetivo, maximo) =>
      `<span>${texto}</span><span class="b" role="img" aria-label="${texto}: ${actual == null ? 'sin dato' : Math.round(actual) + ' grados'}${objetivo ? ', objetivo ' + Math.round(objetivo) : ''}">` +
      `<i style="width:${actual == null ? 0 : Math.min(100, actual / maximo * 100)}%"></i>${objetivo ? `<s style="left:${Math.min(100, objetivo / maximo * 100)}%"></s>` : ''}</span>` +
      `<span class="v">${actual == null ? '–' : Math.round(actual) + ' °C'}${objetivo ? ' → ' + Math.round(objetivo) : ' · apagada'}</span>`;
    const t = (e && e.conectado && e.temps) || {};
    this.$('p-temps').innerHTML = fila('Boquilla', t.boquilla, t.boquilla_obj, 260) + fila('Cama', t.cama, t.cama_obj, 100);
  }

  _pintarCola(e) {
    const cola = (e && e.cola) || [];
    const ahora = e && e.imprimiendo_pieza;
    const firma = JSON.stringify([!!e, ahora && ahora.dominio, cola.map(c => c.dominio), e && e.cama_llena]);
    if (firma === this.firmaCola) return;
    this.firmaCola = firma;

    const lista = this.$('p-queue');
    lista.innerHTML = '';
    if (ahora) {
      const li = document.createElement('li');
      li.className = 'now';
      li.innerHTML = `${hexagonoMini(ahora.valores, 26, ahora)}<span><small>Imprimiendo ahora</small><b></b></span>`;
      li.querySelector('b').textContent = ahora.dominio;
      lista.appendChild(li);
    }
    cola.forEach((c, i) => {
      const li = document.createElement('li');
      li.innerHTML = `${hexagonoMini(c.valores, 22, e.ajustes)}<span><small></small><b></b></span><button class="btn small" type="button">Quitar</button>`;
      li.querySelector('small').textContent = i === 0 && e.cama_llena ? 'No cabe: espera a que vacíes la cama' : `En espera · ${i + 1}ª`;
      li.querySelector('b').textContent = c.dominio;
      const quitar = li.querySelector('button');
      quitar.setAttribute('aria-label', `Quitar ${c.dominio} de la cola`);
      quitar.addEventListener('click', () => this._accion('quitar', { indice: i }));
      lista.appendChild(li);
    });
    if (!ahora && !cola.length) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="empty">${e ? 'No hay webs en la cola. Cada web que registre la extensión aparecerá aquí.' : 'Sin programa de impresión no hay cola.'}</span>`;
      lista.appendChild(li);
    }
  }

  // Mapa de la cama visto desde arriba, con los hexágonos reales: la última pieza impresa en rojo y la
  // que se está imprimiendo, en rojo discontinuo.
  _pintarCama(e) {
    const piezas = (e && e.piezas) || [];
    const ahora = e && e.imprimiendo_pieza;
    const ajustes = (e && e.ajustes) || { margen: 8, perimetros: 2, flujo: 2 };
    const firma = JSON.stringify([piezas.length, piezas[piezas.length - 1], ahora, ajustes.margen, ajustes.perimetros, ajustes.flujo]);
    if (firma === this.firmaCama) return;
    this.firmaCama = firma;

    const svg = this.$('bed');
    svg.setAttribute('viewBox', '-14 -6 208 204');
    svg.innerHTML = '';
    elementoSVG('rect', { class: 'plate', x: 0, y: 0, width: CAMA_MM, height: CAMA_MM }, svg);
    for (let g = 20; g < CAMA_MM; g += 20) {
      elementoSVG('line', { class: 'grid', x1: g, x2: g, y1: 0, y2: CAMA_MM }, svg);
      elementoSVG('line', { class: 'grid', x1: 0, x2: CAMA_MM, y1: g, y2: g }, svg);
    }
    const m = ajustes.margen;
    elementoSVG('rect', { class: 'margin', x: m, y: m, width: CAMA_MM - 2 * m, height: CAMA_MM - 2 * m }, svg);
    elementoSVG('text', { class: 'bl', x: CAMA_MM / 2, y: CAMA_MM + 9, 'text-anchor': 'middle' }, svg).textContent = 'FRENTE';
    elementoSVG('text', { class: 'bl', x: -3, y: CAMA_MM + 9, 'text-anchor': 'start' }, svg).textContent = '↗ empieza aquí';
    elementoSVG('text', { class: 'bl', x: CAMA_MM + 3, y: CAMA_MM, 'text-anchor': 'start', transform: `rotate(-90 ${CAMA_MM + 7} ${CAMA_MM})` }, svg).textContent = '180 mm';

    const info = this.$('bed-info');
    const pista = 'Pasa el ratón o el tabulador por una pieza para ver de qué web es.';
    const todas = piezas.map((p, i) => ({ p, clase: i === piezas.length - 1 ? 'pz last' : 'pz' }));
    if (ahora) todas.push({ p: ahora, clase: 'pz now' });
    for (const { p, clase } of todas) {
      const etiqueta = clase.includes('now') ? `${p.dominio}, imprimiéndose` : `${p.dominio}, impresa el ${p.fecha || ''}`.trim();
      const g = elementoSVG('g', { class: clase, tabindex: '0', role: 'img', 'aria-label': etiqueta }, svg);
      const [x0, y0, x1, y1] = p.caja;
      elementoSVG('rect', { class: 'hit', x: x0, y: CAMA_MM - y1, width: x1 - x0, height: y1 - y0 }, g);
      for (const contorno of contornosPieza(p.valores, p, Math.max(1, ajustes.perimetros), ajustes.flujo)) {
        const puntos = contorno.map(([x, y]) => `${(p.centro[0] + x).toFixed(2)},${(CAMA_MM - (p.centro[1] + y)).toFixed(2)}`).join(' ');
        elementoSVG('polygon', { points: puntos }, g);
      }
      const detalle = ORDEN_VERTICES.map((id, i) => p.valores[i] ? `${CATEGORIA_POR_ID[id].etiqueta} ${p.valores[i]}` : '').filter(Boolean).join(', ');
      const mostrar = () => { info.textContent = `${etiqueta} · ${detalle || 'sin cookies'}`; };
      const ocultar = () => { info.textContent = pista; };
      g.addEventListener('mouseenter', mostrar);
      g.addEventListener('focus', mostrar);
      g.addEventListener('mouseleave', ocultar);
      g.addEventListener('blur', ocultar);
    }
    info.textContent = pista;
    this.$('bed-occ').textContent = e ? `${piezas.length} ${piezas.length === 1 ? 'pieza' : 'piezas'} en la cama` : 'Sin datos de la cama';
  }

  _pintarRegistro() {
    const lista = this.$('p-log');
    const ultimo = this.registro.length ? this.registro[this.registro.length - 1].id : 0;
    if (lista.dataset.ultimo === String(ultimo)) return;
    lista.dataset.ultimo = ultimo;
    lista.innerHTML = '';
    for (const l of [...this.registro].reverse()) {
      const li = document.createElement('li');
      li.className = l.tipo;
      const hora = document.createElement('time');
      hora.textContent = l.hora;
      li.append(hora, document.createTextNode(l.texto));
      lista.appendChild(li);
    }
  }

  _crearAjustes(ajustes) {
    if (!ajustes) return;
    this.ajustesCreados = true;
    const fila = ([k, texto, unidad, paso, minimo, maximo]) => {
      const label = document.createElement('label');
      label.className = 'num';
      label.innerHTML = `<span><span class="num-t"></span>${unidad ? '<small></small>' : ''}</span>` +
        `<input type="number" step="${paso}" min="${minimo}" max="${maximo}">`;
      label.querySelector('.num-t').textContent = texto;
      if (unidad) label.querySelector('small').textContent = unidad;
      const input = label.querySelector('input');
      input.value = ajustes[k];
      input.addEventListener('change', () => {
        const valor = parseFloat(String(input.value).replace(',', '.'));
        if (!Number.isNaN(valor)) this._post('/ajustes', { [k]: valor });
      });
      return label;
    };
    const pieza = this.$('set-piece');
    pieza.innerHTML = '';
    // Forma de la pieza: como en pantalla (por defecto) o lineal (para terminar una serie empezada con ella).
    const forma = document.createElement('label');
    forma.className = 'num';
    forma.innerHTML = '<span>Forma de la pieza<small>«Lineal» sirve para terminar una serie empezada con ella</small></span>' +
      '<select><option value="pantalla">Como en pantalla</option><option value="lineal">Lineal</option></select>';
    const elegirForma = forma.querySelector('select');
    elegirForma.value = ajustes.forma || 'pantalla';
    elegirForma.addEventListener('change', () => this._post('/ajustes', { forma: elegirForma.value }));
    pieza.appendChild(forma);
    AJUSTES_PIEZA.forEach(a => pieza.appendChild(fila(a)));
    const repetir = document.createElement('div');
    repetir.className = 'opt';
    repetir.innerHTML = '<label for="p-rep">Repetir webs<small>Imprimir otra vez una web que ya está en la cama</small></label>' +
      '<input class="switch" type="checkbox" id="p-rep">';
    repetir.querySelector('input').checked = !!ajustes.repetir;
    repetir.querySelector('input').addEventListener('change', (ev) => this._post('/ajustes', { repetir: ev.target.checked }));
    pieza.appendChild(repetir);

    const impresion = this.$('set-print');
    impresion.innerHTML = '';
    AJUSTES_IMPRESION.forEach(a => impresion.appendChild(fila(a)));
  }
}
