// Calendario isométrico de mojones (diseño Cairn), dibujado en SVG: un mojón por día con registro,
// en filas de 7 y sin los días vacíos. Cada mojón tiene una piedra por web visitada ese día y nunca pasa
// de 20 capas: si hay más webs, las de más se colocan en corro en las capas de abajo y el mojón se
// ensancha en forma de cono, como un cairn de verdad. Debajo va la fecha («29 sep»): hoy en azul y el
// día seleccionado en rojo.

const SVG_NS = 'http://www.w3.org/2000/svg';
const ESCALA_ISO = 100;            // unidades del SVG por unidad del plano
const GROSOR_PIEDRA = 0.11;
const HUECO_PIEDRAS = 0.035;
const ALTURA_MAX = 20;             // capas como mucho por mojón
const MOJONES_POR_FILA = 7;

// Radio de un vértice: la misma escala que la silueta 2D (siluetaPieza), en unidades del plano.
function radioVerticeIso(valor) {
  return 0.22 + 0.11 * Math.sqrt(Math.min(Math.max(valor || 0, 0), 30));
}

// Radio máximo que puede tener una piedra; con él, el hueco entre dos mojones de una sola piedra de
// ancho es el de siempre (1,9 entre centros).
const RADIO_MAXIMO_PIEDRA = radioVerticeIso(30);
const HUECO_ENTRE_MOJONES = 1.9 - 2 * RADIO_MAXIMO_PIEDRA;

function elementoSVG(etiqueta, atributos, padre) {
  const el = document.createElementNS(SVG_NS, etiqueta);
  for (const k in atributos) el.setAttribute(k, atributos[k]);
  if (padre) padre.appendChild(el);
  return el;
}

// Vista de la proyección: giro alrededor del eje vertical (en radianes) e inclinación (de 0,2, casi a ras
// de suelo, a 0,9, casi desde arriba; 0,5 es la isométrica de siempre). La cambia vista3d.js al girar.
const VISTA_INICIAL = Object.freeze({ giro: 0, inclinacion: 0.5 });
let vistaIso = VISTA_INICIAL;

// Dibuja con una vista concreta y deja después la de siempre (la usan los cálculos de colocación).
function conVista(vista, dibujar) {
  const anterior = vistaIso;
  vistaIso = vista;
  try { return dibujar(); } finally { vistaIso = anterior; }
}

function girarPlano(x, z) {
  const c = Math.cos(vistaIso.giro), s = Math.sin(vistaIso.giro);
  return [x * c - z * s, x * s + z * c];
}

// Proyección de un punto (x, altura y, z) del plano a coordenadas del SVG, con la vista actual.
function proyectarIso(x, y, z) {
  const [xr, zr] = girarPlano(x, z);
  const k = vistaIso.inclinacion;
  const alto = Math.sqrt(1 - k * k) / 0.866;   // con la inclinación de siempre, 1
  return [(xr - zr) * 0.866 * ESCALA_ISO, (xr + zr) * k * ESCALA_ISO - y * alto * ESCALA_ISO];
}

// Lo cerca que está un punto del suelo de quien mira: lo que está delante se dibuja después.
function profundidadIso(x, z) {
  const [xr, zr] = girarPlano(x, z);
  return xr + zr;
}

// Cuánto baja la fecha de un mojón ancho respecto a uno de una sola piedra, con la vista actual.
function bajadaFecha(piedras) {
  const delante = Math.max(0, ...piedras.map(p => profundidadIso(p.dx, p.dz)));
  return delante * vistaIso.inclinacion * ESCALA_ISO;
}

function fechaLargaDia(timestamp) {
  return new Date(timestamp).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
}

// Generador pseudoaleatorio con semilla (mulberry32) y hash de un texto (FNV-1a) para la semilla de cada día:
// así el mismo día sale siempre con el mismo mojón.
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashTexto(texto) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Cuántas piedras lleva cada capa, de abajo arriba. Hasta 20 webs, una por capa. Con más, cada capa
// tiene 1 más una parte de las sobrantes proporcional a (20 − i)² (perfil de cono), repartida por el
// método del mayor resto y ordenada de mayor a menor: ninguna capa tiene menos que la de encima.
function piedrasPorCapa(n) {
  if (n <= ALTURA_MAX) return Array(n).fill(1);
  const sobran = n - ALTURA_MAX;
  const peso = [...Array(ALTURA_MAX)].map((_, i) => (ALTURA_MAX - i) ** 2);
  const total = peso.reduce((a, b) => a + b, 0);
  const exacto = peso.map(p => p / total * sobran);
  const c = exacto.map(Math.floor);
  const quedan = sobran - c.reduce((a, b) => a + b, 0);
  exacto.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0])
    .slice(0, quedan).forEach(([, i]) => c[i]++);
  return c.map(x => x + 1).sort((a, b) => b - a);
}

// Posición de cada piedra respecto al centro del mojón. Las capas se llenan de abajo arriba en orden
// cronológico (la primera web del día abajo). En una capa: 1 piedra en el centro; de 2 a 6 en corro,
// tocándose sin atravesarse; más de 6, una en el centro y el resto en corro. Cada capa gira un poco
// respecto a la de abajo, con un pequeño desorden, siempre igual para el mismo día.
function colocarMojon(capas, semilla) {
  const azar = mulberry32(semilla);
  const reparto = piedrasPorCapa(capas.length);
  const piedras = [];
  let k = 0;
  reparto.forEach((c, nivel) => {
    const grupo = capas.slice(k, k + c);
    k += c;
    // Radio típico de la capa: media entre el radio máximo y el medio de cada piedra.
    const r = grupo.reduce((a, capa) => {
      const radios = valoresVerticesDesde(capa.conteoPorCategoria).map(radioVerticeIso);
      return a + (Math.max(...radios) + radios.reduce((s, x) => s + x, 0) / NUM_VERTICES) / 2;
    }, 0) / c;
    const giro = nivel * 0.9 + azar() * 0.6;
    const enCorro = c > 6 ? c - 1 : c;
    const rho = c === 1 ? 0 : Math.max(c > 6 ? 2 * r : 0, r / Math.sin(Math.PI / Math.max(enCorro, 2)));
    grupo.forEach((capa, j) => {
      let dx = (azar() - 0.5) * 0.06, dz = (azar() - 0.5) * 0.06;
      if (c > 1 && !(c > 6 && j === 0)) {
        const a = giro + (c > 6 ? j - 1 : j) * 2 * Math.PI / enCorro;
        dx += Math.cos(a) * rho;
        dz += Math.sin(a) * rho;
      }
      piedras.push({ capa, nivel, dx, dz });
    });
  });
  return piedras;
}

// Huella del mojón en el suelo, respecto a su centro. Como mínimo, la de una piedra de radio máximo,
// para que los días de 20 webs o menos queden a la separación de siempre.
function huellaMojon(piedras) {
  const R = RADIO_MAXIMO_PIEDRA;
  const h = { minX: -R, maxX: R, minZ: -R, maxZ: R };
  for (const p of piedras) {
    const r = Math.max(...valoresVerticesDesde(p.capa.conteoPorCategoria).map(radioVerticeIso));
    h.minX = Math.min(h.minX, p.dx - r); h.maxX = Math.max(h.maxX, p.dx + r);
    h.minZ = Math.min(h.minZ, p.dz - r); h.maxZ = Math.max(h.maxZ, p.dz + r);
  }
  return h;
}

// Coloca los días en filas de MOJONES_POR_FILA, como siempre. La distancia a un vecino depende del ancho
// de la base de los dos mojones: los de una piedra de ancho quedan a la separación de siempre y los conos
// anchos dejan más hueco, para que ningún mojón pise a otro.
function colocarDias(dias) {
  const mojones = dias.map(d => {
    const piedras = colocarMojon(d.capas, hashTexto(d.clave));
    return { ...d, piedras, huella: huellaMojon(piedras) };
  });

  let zFila = 0;
  for (let inicio = 0; inicio < mojones.length; inicio += MOJONES_POR_FILA) {
    const fila = mojones.slice(inicio, inicio + MOJONES_POR_FILA);
    if (inicio > 0) {
      const anterior = mojones.slice(inicio - MOJONES_POR_FILA, inicio);
      zFila += Math.max(...anterior.map(m => m.huella.maxZ)) + HUECO_ENTRE_MOJONES +
        Math.max(...fila.map(m => -m.huella.minZ));
    }
    let x = 0;
    fila.forEach((m, n) => {
      if (n > 0) x += fila[n - 1].huella.maxX + HUECO_ENTRE_MOJONES - m.huella.minX;
      m.x = x;
      m.z = zFila;
    });
  }
  return mojones;
}

// Una piedra: el polígono de la web (un vértice por categoría) extruido, con la cara de arriba
// del color de su categoría dominante y las caras laterales más oscuras según hacia dónde miran.
// La usan el calendario, el camino y el mojón individual.
function dibujarPiedra(g, x, z, capa, nivel, ampliar) {
  const y0 = nivel * (GROSOR_PIEDRA + HUECO_PIEDRAS);
  const valores = valoresVerticesDesde(capa.conteoPorCategoria);
  const dominante = categoriaDominante(capa.conteoPorCategoria);
  const piedra = elementoSVG('g', {
    class: 'piece', 'data-dominio': capa.dominio,
    style: `--f:${colorPiezaCSS(dominante)}`
  }, g);

  const arriba = [], abajo = [];
  for (let i = 0; i < NUM_VERTICES; i++) {
    const r = radioVerticeIso(valores[i]);
    const c = Math.cos(anguloVertice2D(i)), s = Math.sin(anguloVertice2D(i));
    arriba.push(proyectarIso(x + c * r, y0 + GROSOR_PIEDRA, z + s * r));
    abajo.push(proyectarIso(x + c * r, y0, z + s * r));
  }

  const lados = [];
  for (let i = 0; i < NUM_VERTICES; i++) {
    const j = (i + 1) % NUM_VERTICES;
    const medio = anguloVertice2D(i) + Math.PI / NUM_VERTICES + vistaIso.giro;
    const cara = (Math.cos(medio) + Math.sin(medio)) / Math.SQRT2;
    if (cara < -0.05) continue; // cara de espaldas: no se ve
    lados.push({
      puntos: [arriba[i], arriba[j], abajo[j], abajo[i]],
      clase: cara > 0.66 ? 's1' : cara > 0.25 ? 's2' : 's3',
      profundidad: cara
    });
  }

  const trazado = (puntos) => 'M' + puntos.map(p => { ampliar(p); return p.map(n => n.toFixed(1)).join(','); }).join('L') + 'Z';
  lados.sort((a, b) => a.profundidad - b.profundidad)
    .forEach(l => elementoSVG('path', { d: trazado(l.puntos), class: 'side ' + l.clase }, piedra));
  const cara = trazado(arriba);
  elementoSVG('path', { d: cara, class: 'top' }, piedra);
  // Trama de su categoría, visible solo con «Patrones además del color».
  elementoSVG('path', { d: cara, class: 'pat', fill: `url(#patron-${dominante})` }, piedra);

  return piedra;
}

// Piedras de un mojón en el orden de dibujo: por capas de abajo arriba y, en cada capa, de atrás adelante.
function piedrasEnOrdenDeDibujo(piedras) {
  return [...piedras].sort((a, b) => a.nivel - b.nivel || profundidadIso(a.dx, a.dz) - profundidadIso(b.dx, b.dz));
}

class CalendarioMojones {
  // tabla (opcional): contenedor donde se escribe la alternativa en tabla, para «Mojones como tabla».
  constructor(svg, tabla = null) {
    this.svg = svg;
    this.tabla = tabla;
    this.filas = new Map();       // clave del día → <tr> de la tabla
    this.alPulsarDia = null;      // (clave) => void
    this.alHoverDominio = null;   // (dominio | null) => void
    this.mojones = new Map();     // clave del día → <g> del mojón
    this.etiquetas = new Map();   // clave del día → <g> de la fecha
    this.dias = [];
    this.estado = null;           // lo último que se pasó a actualizar(), para repetirlo al redibujar
    this.vista = new VistaInteractiva(svg, () => this._dibujar());
  }

  // dias: [{ clave, dia, capas }] en orden cronológico; cada capa es la captura de un dominio ese día,
  // y las capas de un día van en orden cronológico.
  establecerDias(dias) {
    this.dias = dias;
    this._escribirTabla(dias);
    this.vista.redibujar();
  }

  // Dibuja el calendario con la vista actual (la llama la vista interactiva al girar).
  _dibujar() {
    const dias = this.dias;
    const svg = this.svg;
    svg.innerHTML = '';
    this.mojones = new Map();
    this.etiquetas = new Map();

    const caja = [Infinity, Infinity, -Infinity, -Infinity];
    const ampliar = ([x, y]) => {
      caja[0] = Math.min(caja[0], x); caja[1] = Math.min(caja[1], y);
      caja[2] = Math.max(caja[2], x); caja[3] = Math.max(caja[3], y);
    };

    const capaMojones = elementoSVG('g', {}, svg);
    const capaFechas = elementoSVG('g', {}, svg);

    // Los mojones se dibujan de atrás hacia delante (x + z del centro); dentro de cada uno, por capas
    // de abajo arriba y, en cada capa, de atrás adelante.
    const mojones = conVista(VISTA_INICIAL, () => colocarDias(dias));
    for (const m of [...mojones].sort((a, b) => profundidadIso(a.x, a.z) - profundidadIso(b.x, b.z))) {
      const g = elementoSVG('g', {
        class: 'cairn', tabindex: '0', role: 'button', 'data-dia': m.clave,
        'aria-label': this._descripcionDia(m)
      }, capaMojones);
      this.mojones.set(m.clave, g);

      piedrasEnOrdenDeDibujo(m.piedras).forEach(p => this._dibujarPiedra(g, m.x + p.dx, m.z + p.dz, p.capa, p.nivel, ampliar));

      g.addEventListener('click', () => this._pulsar(m.clave));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this._pulsar(m.clave);
        }
      });
    }

    // Fecha centrada bajo el mojón, en una capa aparte al final para que nada la tape. Con una sola
    // piedra de ancho queda donde siempre; un cono ancho la baja hasta debajo de su base.
    for (const m of mojones) {
      const [lx, ly0] = proyectarIso(m.x, 0, m.z);
      const ly = ly0 + 44 * vistaIso.inclinacion / 0.5 + bajadaFecha(m.piedras);
      const etiqueta = elementoSVG('g', { class: 'lbl', 'aria-hidden': 'true' }, capaFechas);
      elementoSVG('text', { x: lx, y: ly, 'text-anchor': 'middle', 'font-size': 24 }, etiqueta).textContent = formatearFechaCorta(m.dia);
      ampliar([lx - 50, ly + 6]);
      ampliar([lx + 50, ly + 6]);
      this.etiquetas.set(m.clave, etiqueta);
    }

    if (!dias.length) {
      svg.removeAttribute('viewBox');
      return;
    }
    const margen = 20;
    svg.setAttribute('viewBox', `${(caja[0] - margen).toFixed(0)} ${(caja[1] - margen).toFixed(0)} ` +
      `${(caja[2] - caja[0] + 2 * margen).toFixed(0)} ${(caja[3] - caja[1] + 2 * margen).toFixed(0)}`);
    if (this.estado) this.actualizar(this.estado);
  }

  // Una piedra del calendario: al pasar el ratón por ella se resalta su web en la lista.
  _dibujarPiedra(g, x, z, capa, nivel, ampliar) {
    const piedra = dibujarPiedra(g, x, z, capa, nivel, ampliar);
    piedra.addEventListener('mouseenter', () => { if (this.alHoverDominio) this.alHoverDominio(capa.dominio); });
    piedra.addEventListener('mouseleave', () => { if (this.alHoverDominio) this.alHoverDominio(null); });
  }

  // Los mojones como tabla, del día más reciente al más antiguo: día, webs, rastreadores, categoría que
  // predomina y un botón para ver sus webs, que hace lo mismo que pulsar el mojón.
  _escribirTabla(dias) {
    this.filas = new Map();
    if (!this.tabla) return;
    this.tabla.innerHTML = '';
    if (!dias.length) return;
    const tabla = document.createElement('table');
    tabla.className = 'mini';
    tabla.innerHTML = '<caption class="eyebrow">Mojones por día</caption><thead><tr><th scope="col">Día</th>' +
      '<th scope="col">Webs</th><th scope="col">Rastreadores</th><th scope="col">Predomina</th><th scope="col">Acción</th></tr></thead>';
    const cuerpo = document.createElement('tbody');
    for (const d of [...dias].reverse()) {
      const conteo = crearConteoVacio();
      d.capas.forEach(c => CATEGORIAS.forEach(({ id }) => { conteo[id] += (c.conteoPorCategoria && c.conteoPorCategoria[id]) || 0; }));
      const total = d.capas.reduce((s, c) => s + (c.totalRastreadores || 0), 0);
      const dominante = categoriaDominante(conteo);
      const fila = document.createElement('tr');
      fila.innerHTML = `<th scope="row"></th><td>${d.capas.length}</td><td>${total}</td>` +
        `<td><span class="badge">${glifoCategoria(dominante, 14)}${CATEGORIA_POR_ID[dominante].etiqueta}</span></td>` +
        '<td><button class="btn small" type="button">Ver webs</button></td>';
      fila.querySelector('th').textContent = fechaLargaDia(d.dia);
      const boton = fila.querySelector('button');
      boton.setAttribute('aria-label', `Ver las webs del ${fechaLargaDia(d.dia)}`);
      boton.addEventListener('click', () => this._pulsar(d.clave));
      cuerpo.appendChild(fila);
      this.filas.set(d.clave, fila);
    }
    tabla.appendChild(cuerpo);
    this.tabla.appendChild(tabla);
  }

  _descripcionDia(d) {
    const total = d.capas.reduce((s, c) => s + (c.totalRastreadores || 0), 0);
    const conteo = crearConteoVacio();
    d.capas.forEach(c => CATEGORIAS.forEach(({ id }) => { conteo[id] += (c.conteoPorCategoria && c.conteoPorCategoria[id]) || 0; }));
    const dominante = CATEGORIA_POR_ID[categoriaDominante(conteo)].etiqueta.toLowerCase();
    return `${fechaLargaDia(d.dia)}: ${d.capas.length} ${d.capas.length === 1 ? 'web' : 'webs'}, ` +
      `${total} rastreadores. Predomina ${dominante}.`;
  }

  _pulsar(clave) {
    if (this.alPulsarDia) this.alPulsarDia(clave);
  }

  // Atenúa los días fuera del filtro y marca hoy y el día seleccionado, en el mojón entero.
  actualizar({ enRango, seleccionado, hoy }) {
    this.estado = { enRango, seleccionado, hoy };
    this.filas.forEach((fila, clave) => {
      fila.classList.toggle('dim', !enRango(clave));
      fila.classList.toggle('sel', clave === seleccionado);
      fila.querySelector('button').setAttribute('aria-pressed', String(clave === seleccionado));
    });
    this.mojones.forEach((g, clave) => {
      g.classList.toggle('dim', !enRango(clave));
      g.classList.toggle('sel', clave === seleccionado);
      g.setAttribute('aria-pressed', String(clave === seleccionado));
    });
    this.etiquetas.forEach((g, clave) => {
      g.classList.toggle('dim', !enRango(clave));
      g.classList.toggle('sel', clave === seleccionado);
      g.classList.toggle('today', clave === hoy);
    });
  }

  // Resalta las piedras de una web (al pasar el ratón por ella en la lista) y apaga el resto.
  resaltarDominio(dominio) {
    this.svg.classList.toggle('has-hl', !!dominio);
    this.svg.querySelectorAll('.piece').forEach(p => p.classList.toggle('hl', !!dominio && p.dataset.dominio === dominio));
  }
}
