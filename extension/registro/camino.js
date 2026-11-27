// Camino (diseño Cairn): los mojones de todos los días siguen un sendero que se genera con la semilla
// del navegador (semilla.js). Cada día del calendario avanza una distancia fija con un giro aleatorio;
// si ese día hay registro se pone su mojón (en cono, como en el Panel) y si no, ese tramo queda vacío.
// Al lado, el mojón del día elegido entero, con la lista de sus capas (una por web, de 1 a n).

const PASO_CAMINO = 2.1;              // distancia fija entre un día y el siguiente
const GIRO_MAXIMO = 50 * Math.PI / 180;
const HUECO_CAMINO = 0.3;             // hueco mínimo entre las huellas de dos mojones del camino
const UN_DIA_MS = 24 * 60 * 60 * 1000;

// Radio de la huella de un mojón en el suelo (lo que más se aleja una piedra de su centro).
function radioHuella(huella) {
  return Math.max(-huella.minX, huella.maxX, -huella.minZ, huella.maxZ);
}

// Rectángulo que ocupa un mojón en pantalla, con su fecha debajo, respecto a la proyección de su centro.
function cajaPantallaMojon(dia) {
  const caja = { izq: -60, der: 60, arriba: 0, abajo: 0 };
  for (const p of dia.piedras) {
    const r = Math.max(...valoresVerticesDesde(p.capa.conteoPorCategoria).map(radioVerticeIso)) * ESCALA_ISO;
    const [sx, sy] = proyectarIso(p.dx, p.nivel * (GROSOR_PIEDRA + HUECO_PIEDRAS) + GROSOR_PIEDRA, p.dz);
    caja.izq = Math.min(caja.izq, sx - 0.87 * r);
    caja.der = Math.max(caja.der, sx + 0.87 * r);
    caja.arriba = Math.min(caja.arriba, sy - 0.5 * r - 12);   // el vértice más alto de la cara de arriba
    caja.abajo = Math.max(caja.abajo, sy + 0.5 * r + GROSOR_PIEDRA * ESCALA_ISO);
  }
  caja.abajo = Math.max(caja.abajo, yFechaCamino(dia) + 10);   // la fecha, con su letra de 30
  caja.arriba = Math.min(caja.arriba, yFechaCamino(dia) - 30);
  return caja;
}

// Altura de la fecha bajo el mojón, respecto a la proyección de su centro.
// (Se calcula con la vista de siempre, que es con la que se coloca el camino.)
function yFechaCamino(dia) {
  return 48 + conVista(VISTA_INICIAL, () => bajadaFecha(dia.piedras));
}

const HUECO_PANTALLA = 14;   // hueco mínimo en pantalla entre dos mojones (con sus fechas)

function cajasSeTocan(a, ax, ay, b, bx, by) {
  return !(ax + a.der + HUECO_PANTALLA <= bx + b.izq || bx + b.der + HUECO_PANTALLA <= ax + a.izq ||
           ay + a.abajo + HUECO_PANTALLA <= by + b.arriba || by + b.abajo + HUECO_PANTALLA <= ay + a.arriba);
}

// ¿Pasa el tramo de sendero (x1, y1)–(x2, y2) por encima del mojón con caja c centrado en (cx, cy)?
// Recorte de Liang-Barsky del segmento contra el rectángulo, con un pequeño margen.
function tramoPisaCaja(x1, y1, x2, y2, c, cx, cy) {
  const m = 6;
  const izq = cx + c.izq - m, der = cx + c.der + m, arriba = cy + c.arriba - m, abajo = cy + c.abajo + m;
  const dx = x2 - x1, dy = y2 - y1;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, x1 - izq], [dx, der - x1], [-dy, y1 - arriba], [dy, abajo - y1]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 <= t1;
}

// Recorrido: un punto por día, desde el primer día con registro hasta el último. El rumbo inicial y cada
// giro (como mucho ±50°) salen del generador con semilla; de varios giros candidatos se elige el que no se
// sale del encuadre. Un mojón nunca se coloca donde su dibujo o su fecha pisarían a otro ya puesto, ni
// encima de un tramo del sendero ya dibujado, y su propio tramo no puede pasar por encima de otro mojón
// (los tramos sí pueden cruzarse entre ellos). Si ningún giro sirve, se prueban todas las direcciones y,
// si hace falta, se alarga el tramo hasta que quepa.
function trazarCamino(dias, semilla) {
  if (!dias.length) return [];
  const azar = mulberry32(semilla);
  const porClave = new Map(dias.map(d => [d.clave, d]));
  const primero = dias[0].dia;
  const numDias = Math.round((dias[dias.length - 1].dia - primero) / UN_DIA_MS) + 1;
  const escala = Math.sqrt(Math.max(numDias, 30) / 30);
  const A = 9.5 * escala, B = 7.5 * escala;   // semiejes del encuadre, en pantalla

  const cajas = new Map(dias.map(d => [d.clave, cajaPantallaMojon(d)]));
  const puntos = [];
  const puestos = [];                           // mojones ya colocados: { sx, sy, caja }
  const fueraDelEncuadre = (nx, nz) => {
    const sx = (nx - nz) * 0.866, sy = (nx + nz) * 0.5;
    return Math.max(0, (sx / A) ** 2 + (sy / B) ** 2 - 1);
  };
  const tramos = [];                            // sendero ya dibujado: { x1, y1, x2, y2 } en pantalla
  const choca = (dia, nx, nz, conSendero = true) => {
    if (!dia) return false;
    const [sx, sy] = proyectarIso(nx, 0, nz);
    const caja = cajas.get(dia.clave);
    if (puestos.some(p => cajasSeTocan(caja, sx, sy, p.caja, p.sx, p.sy))) return true;
    if (!conSendero) return false;
    // El mojón no puede caer encima de un tramo ya dibujado...
    if (tramos.some(t => tramoPisaCaja(t.x1, t.y1, t.x2, t.y2, caja, sx, sy))) return true;
    // ...ni su tramo (desde el último mojón puesto) pasar por encima de otro mojón.
    const ultimo = puestos[puestos.length - 1];
    return !!ultimo && puestos.slice(0, -1).some(p => tramoPisaCaja(ultimo.sx, ultimo.sy, sx, sy, p.caja, p.sx, p.sy));
  };

  let x = 0, z = 0, rumbo = azar() * Math.PI * 2;
  for (let k = 0; k < numDias; k++) {
    const fecha = new Date(primero);
    fecha.setDate(fecha.getDate() + k);
    const dia = porClave.get(claveDia(fecha.getTime())) || null;
    puntos.push({ x, z, dia, fecha: fecha.getTime() });
    if (dia) {
      const [sx, sy] = proyectarIso(x, 0, z);
      const ultimo = puestos[puestos.length - 1];
      if (ultimo) tramos.push({ x1: ultimo.sx, y1: ultimo.sy, x2: sx, y2: sy });
      puestos.push({ sx, sy, caja: cajas.get(dia.clave) });
    }
    if (k === numDias - 1) break;

    // Siguiente punto: el tramo se alarga si este mojón y el siguiente no caben a la distancia fija.
    const siguiente = porClave.get(claveDia(fecha.getTime() + UN_DIA_MS * 1.5)) || null;
    const r = dia ? radioHuella(dia.huella) : 0;
    const rSiguiente = siguiente ? radioHuella(siguiente.huella) : 0;
    const paso = Math.max(PASO_CAMINO, r + rSiguiente + HUECO_CAMINO);

    let mejor = null;
    for (let intento = 0; intento < 12; intento++) {
      const giro = rumbo + (azar() - 0.5) * 2 * GIRO_MAXIMO;
      const nx = x + Math.cos(giro) * paso, nz = z + Math.sin(giro) * paso;
      if (choca(siguiente, nx, nz)) continue;
      const nota = fueraDelEncuadre(nx, nz);
      if (!mejor || nota < mejor.nota) mejor = { nota, giro, nx, nz };
      if (nota === 0) break;
    }
    // Ningún giro sirve: se prueban todas las direcciones, primero las más parecidas al rumbo, y se
    // alarga el tramo poco a poco hasta encontrar un sitio libre.
    // Si ni así cabe (muy raro), se renuncia a respetar el sendero pero nunca a no pisar otro mojón.
    for (const conSendero of [true, false]) {
      for (let factor = 1; !mejor && factor < 40; factor *= 1.25) {
        for (let i = 0; i < 24 && !mejor; i++) {
          const desvio = Math.ceil(i / 2) * (Math.PI / 12) * (i % 2 ? 1 : -1);
          const giro = rumbo + desvio;
          const nx = x + Math.cos(giro) * paso * factor, nz = z + Math.sin(giro) * paso * factor;
          if (!choca(siguiente, nx, nz, conSendero)) mejor = { giro, nx, nz };
        }
      }
    }
    rumbo = mejor.giro;
    x = mejor.nx;
    z = mejor.nz;
  }
  return puntos;
}

function radioRadar(valor, radioMax) {
  return radioVerticeIso(valor) / radioVerticeIso(30) * radioMax;
}

// Radar de las categorías de una web: el polígono de la pieza con el recuento de cada vértice.
function radarCapa(capa) {
  const R = 58;
  const valores = valoresVerticesDesde(capa.conteoPorCategoria);
  const dominante = categoriaDominante(capa.conteoPorCategoria);
  const punto = (j, r) => `${(Math.cos(anguloVertice2D(j)) * r).toFixed(1)},${(Math.sin(anguloVertice2D(j)) * r).toFixed(1)}`;
  const contorno = ORDEN_VERTICES.map((_, j) => punto(j, R)).join(' ');
  const forma = ORDEN_VERTICES.map((_, j) => punto(j, radioRadar(valores[j], R))).join(' ');
  const etiquetas = ORDEN_VERTICES.map((id, j) => {
    const x = Math.cos(anguloVertice2D(j)) * (R + 12), y = Math.sin(anguloVertice2D(j)) * (R + 12);
    const ancla = Math.abs(x) < 8 ? 'middle' : x > 0 ? 'start' : 'end';
    const dy = y < -40 ? -6 : y > 40 ? 14 : 4;
    return `<text x="${x.toFixed(0)}" y="${(y + dy).toFixed(0)}" text-anchor="${ancla}" class="radar-txt">` +
      `${CATEGORIA_POR_ID[id].etiqueta} <tspan font-weight="600">${valores[j]}</tspan></text>`;
  }).join('');
  const puntos = ORDEN_VERTICES.map((id, j) =>
    `<circle cx="${(Math.cos(anguloVertice2D(j)) * R).toFixed(1)}" cy="${(Math.sin(anguloVertice2D(j)) * R).toFixed(1)}" r="3.5" fill="${colorCategoriaCSS(id)}" stroke="var(--ink)" stroke-width=".6"/>`).join('');
  return `<svg viewBox="-165 -92 330 186" class="radar" aria-hidden="true">` +
    `<polygon points="${contorno}" fill="none" stroke="var(--line)"/>` +
    `<polygon points="${forma}" style="fill:${colorPiezaCSS(dominante)};stroke:color-mix(in srgb, ${colorCategoriaCSS(dominante)} 78%, var(--ink))" stroke-width="2"/>` +
    `${puntos}${etiquetas}</svg>`;
}

function horaDe(timestamp) {
  const d = new Date(timestamp);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

class Camino {
  constructor({ svgCamino, svgMojon, titulo, subtitulo, rango, lista, ficha, anterior, siguiente }) {
    Object.assign(this, { svgCamino, svgMojon, titulo, subtitulo, rango, lista, ficha, anterior, siguiente });
    this.dias = [];
    this.puntos = [];
    this.grupos = new Map();      // clave del día → <g> del mojón en el camino
    this.etiquetas = new Map();   // clave del día → <g> de su fecha
    this.seleccionado = null;     // clave del día abierto al lado
    this.capa = null;             // índice de la capa elegida en ese día
    this.piedrasMojon = [];       // <g> de cada piedra del mojón abierto, en orden cronológico
    this.semilla = 0;
    this.vistaCamino = new VistaInteractiva(svgCamino, () => this._dibujarCamino());
    this.vistaMojon = new VistaInteractiva(svgMojon, () => this._dibujarMojon());

    this.anterior.addEventListener('click', () => this._vecino(-1));
    this.siguiente.addEventListener('click', () => this._vecino(1));
    // En la lista de capas, las flechas arriba y abajo pasan a la capa de al lado.
    this.lista.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const botones = [...this.lista.querySelectorAll('button')];
      const i = botones.indexOf(document.activeElement);
      const j = i + (e.key === 'ArrowDown' ? 1 : -1);
      if (i === -1 || j < 0 || j >= botones.length) return;
      e.preventDefault();
      botones[j].focus();
      this.elegirCapa(+botones[j].dataset.capa, true);
    });
  }

  // dias: [{ clave, dia, capas }] en orden cronológico (los de agruparCapasPorDia).
  establecer(dias, semilla) {
    this.dias = dias.map(d => {
      const piedras = colocarMojon(d.capas, hashTexto(d.clave));
      return { ...d, piedras, huella: huellaMojon(piedras) };
    });
    this.semilla = semilla;
    this.puntos = conVista(VISTA_INICIAL, () => trazarCamino(this.dias, semilla));
    this.vistaCamino.redibujar();

    const sigue = this.seleccionado && this.dias.some(d => d.clave === this.seleccionado);
    if (this.dias.length) this.abrirDia(sigue ? this.seleccionado : this.dias[this.dias.length - 1].clave, sigue ? this.capa : null);
    else this._vaciarMojon();
  }

  // Dibuja el camino con la vista actual (la llama la vista interactiva al girar).
  _dibujarCamino() {
    const semilla = this.semilla;
    const svg = this.svgCamino;
    svg.innerHTML = '';
    this.grupos = new Map();
    this.etiquetas = new Map();
    if (!this.dias.length) {
      svg.removeAttribute('viewBox');
      this.rango.textContent = '';
      return;
    }
    this.rango.textContent = `${formatearFechaCorta(this.dias[0].dia)} – ${formatearFechaCorta(this.dias[this.dias.length - 1].dia)}`;

    const caja = [Infinity, Infinity, -Infinity, -Infinity];
    const ampliar = ([x, y]) => {
      caja[0] = Math.min(caja[0], x); caja[1] = Math.min(caja[1], y);
      caja[2] = Math.max(caja[2], x); caja[3] = Math.max(caja[3], y);
    };
    const fondo = elementoSVG('g', {}, svg);
    const capaMojones = elementoSVG('g', {}, svg);
    const capaFechas = elementoSVG('g', {}, svg);

    // Mojones de atrás hacia delante; los días sin registro no dibujan nada.
    const conMojon = this.puntos.filter(p => p.dia);
    for (const p of [...conMojon].sort((a, b) => profundidadIso(a.x, a.z) - profundidadIso(b.x, b.z))) {
      const d = p.dia;
      const g = elementoSVG('g', {
        class: 'cairn', tabindex: '0', role: 'button', 'data-dia': d.clave,
        'aria-label': `${fechaLargaDia(d.dia)}: ${d.capas.length} ${d.capas.length === 1 ? 'web' : 'webs'}. Pulsa para ver el mojón con sus capas.`
      }, capaMojones);
      piedrasEnOrdenDeDibujo(d.piedras).forEach(pi => dibujarPiedra(g, p.x + pi.dx, p.z + pi.dz, pi.capa, pi.nivel, ampliar));
      g.addEventListener('click', () => this.abrirDia(d.clave, null, true));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.abrirDia(d.clave, null, true);
        }
      });
      this.grupos.set(d.clave, g);
    }
    // Las fechas, en orden cronológico y en una capa aparte para que ninguna piedra las tape.
    const hoy = claveDia(Date.now());
    for (const p of conMojon) {
      const [lx, ly0] = proyectarIso(p.x, 0, p.z);
      const ly = ly0 + 48 * vistaIso.inclinacion / 0.5 + bajadaFecha(p.dia.piedras);
      const etiqueta = elementoSVG('g', { class: 'lbl' + (p.dia.clave === hoy ? ' today' : ''), 'aria-hidden': 'true' }, capaFechas);
      elementoSVG('text', { x: lx, y: ly, 'text-anchor': 'middle', 'font-size': 30 }, etiqueta).textContent = formatearFechaCorta(p.dia.dia);
      ampliar([lx - 60, ly + 8]);
      ampliar([lx + 60, ly + 8]);
      this.etiquetas.set(p.dia.clave, etiqueta);
    }

    const margen = 14;
    const vb = [caja[0] - margen, caja[1] - margen, caja[2] - caja[0] + 2 * margen, caja[3] - caja[1] + 2 * margen];
    svg.setAttribute('viewBox', vb.map(n => n.toFixed(0)).join(' '));

    // El sendero: una línea discontinua roja que une los días con registro.
    const sendero = conMojon.map(p => proyectarIso(p.x, 0, p.z).map(n => n.toFixed(0)).join(',')).join(' L');
    if (conMojon.length > 1) {
      elementoSVG('path', { d: 'M' + sendero, class: 'sendero' }, fondo);
    }
    // Curvas de nivel de fondo, también con la semilla, para que el terreno sea siempre el mismo.
    const azar = mulberry32(semilla ^ 0x5bd1e995);
    for (let k = 0; k < 14; k++) {
      const y0 = vb[1] + vb[3] * (k / 13);
      const fase = azar() * 6, amplitud = 10 + azar() * 22;
      let d = `M${vb[0].toFixed(0)},${y0.toFixed(0)}`;
      for (let i = 1; i <= 16; i++) {
        const X = vb[0] + i * vb[2] / 16;
        d += ` L${X.toFixed(0)},${(y0 + Math.sin(i * 0.6 + fase) * amplitud + Math.cos(i * 0.23 + k) * amplitud * 0.6).toFixed(0)}`;
      }
      elementoSVG('path', { d, class: 'curva' + (k % 5 === 0 ? ' maestra' : '') }, fondo).setAttribute('aria-hidden', 'true');
      fondo.insertBefore(fondo.lastChild, fondo.firstChild);
    }
    this._marcarSeleccionado();
  }

  _marcarSeleccionado() {
    const clave = this.seleccionado;
    this.grupos.forEach((g, k) => { g.classList.toggle('sel', k === clave); g.setAttribute('aria-pressed', String(k === clave)); });
    this.etiquetas.forEach((g, k) => g.classList.toggle('sel', k === clave));
  }

  _vecino(direccion) {
    const i = this.dias.findIndex(d => d.clave === this.seleccionado);
    const j = i + direccion;
    if (i !== -1 && j >= 0 && j < this.dias.length) this.abrirDia(this.dias[j].clave, null, true);
  }

  _vaciarMojon() {
    this.seleccionado = null;
    this.svgMojon.innerHTML = '';
    this.svgMojon.removeAttribute('viewBox');
    this.titulo.textContent = 'Mojón';
    this.subtitulo.textContent = '';
    this.lista.innerHTML = '';
    this.ficha.innerHTML = '<p class="vacio">Todavía no hay ningún día registrado.</p>';
    this.anterior.disabled = true;
    this.siguiente.disabled = true;
  }

  // Abre al lado el mojón de un día, entero, con la lista de sus capas. porUsuario: lo ha elegido quien
  // usa la página (clic, Intro, Anterior/Siguiente), así que suena; al cargar no suena nada.
  abrirDia(clave, capa = null, porUsuario = false) {
    const i = this.dias.findIndex(d => d.clave === clave);
    if (i === -1) return;
    const d = this.dias[i];
    this.seleccionado = clave;

    this._marcarSeleccionado();

    const total = d.capas.reduce((s, c) => s + (c.totalRastreadores || 0), 0);
    this.titulo.textContent = `Mojón del ${fechaLargaDia(d.dia)}`;
    this.subtitulo.textContent = `${d.capas.length} ${d.capas.length === 1 ? 'capa' : 'capas'} · ${total} rastreadores`;
    this.anterior.disabled = i === 0;
    this.siguiente.disabled = i === this.dias.length - 1;

    this.vistaMojon.redibujar();
    this._escribirCapas(d, capa);
    if (porUsuario) sonorizarDia(d.dia, d.capas);
  }

  // Dibuja el mojón abierto, entero y centrado, con la vista actual; el viewBox lo reduce si no cabe.
  _dibujarMojon() {
    const d = this.dias.find(x => x.clave === this.seleccionado);
    const svg = this.svgMojon;
    svg.innerHTML = '';
    if (!d) return;
    const caja = [Infinity, Infinity, -Infinity, -Infinity];
    const ampliar = ([x, y]) => {
      caja[0] = Math.min(caja[0], x); caja[1] = Math.min(caja[1], y);
      caja[2] = Math.max(caja[2], x); caja[3] = Math.max(caja[3], y);
    };
    const indice = new Map(d.capas.map((c, n) => [c, n]));
    this.piedrasMojon = [];
    for (const p of piedrasEnOrdenDeDibujo(d.piedras)) {
      const n = indice.get(p.capa);
      const g = dibujarPiedra(svg, p.dx, p.dz, p.capa, p.nivel, ampliar);
      const dominante = categoriaDominante(p.capa.conteoPorCategoria);
      g.style.setProperty('--hl', `color-mix(in srgb, ${colorCategoriaCSS(dominante)} 78%, var(--ink))`);
      g.classList.add('layer');
      g.addEventListener('click', () => this.elegirCapa(n, true));
      this.piedrasMojon[n] = g;
    }
    const margen = 30;
    svg.setAttribute('viewBox', `${(caja[0] - margen).toFixed(0)} ${(caja[1] - margen).toFixed(0)} ` +
      `${(caja[2] - caja[0] + 2 * margen).toFixed(0)} ${(caja[3] - caja[1] + 2 * margen).toFixed(0)}`);
    this._resaltarPiedra();
  }

  _resaltarPiedra() {
    this.svgMojon.classList.toggle('has-hl', this.capa != null);
    this.piedrasMojon.forEach((g, k) => g && g.classList.toggle('hl', k === this.capa));
  }

  _escribirCapas(d, capa) {
    // Lista de capas: una por web, numerada de 1 a n en el orden en que se visitaron. Va de arriba abajo,
    // como el mojón: primero la capa n (la de arriba del todo) y al final la 1.
    this.lista.innerHTML = '';
    d.capas.map((c, n) => [c, n]).reverse().forEach(([c, n]) => {
      const li = document.createElement('li');
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.dataset.capa = n;
      boton.setAttribute('aria-pressed', 'false');
      const dominante = categoriaDominante(c.conteoPorCategoria);
      boton.style.setProperty('--hl', `color-mix(in srgb, ${colorCategoriaCSS(dominante)} 78%, var(--ink))`);
      boton.innerHTML = `<span class="k">${n + 1}</span><span class="capa-nombre"></span><span class="k">${c.totalRastreadores || 0}</span>`;
      boton.querySelector('.capa-nombre').textContent = c.dominio;
      boton.addEventListener('click', () => this.elegirCapa(n, true));
      li.appendChild(boton);
      this.lista.appendChild(li);
    });

    const elegida = capa != null && capa < d.capas.length ? capa : d.capas.length - 1;
    this.elegirCapa(elegida);
  }

  // Resalta la piedra de la capa n con su color, oscurece el resto y muestra su ficha. Si la ha elegido
  // quien usa la página, suena su golpe y se anuncia.
  elegirCapa(n, porUsuario = false) {
    const d = this.dias.find(x => x.clave === this.seleccionado);
    if (!d || !d.capas[n]) return;
    if (porUsuario) sonorizarCapa(d.dia, d.capas, n);
    this.capa = n;
    const c = d.capas[n];

    this._resaltarPiedra();
    this.lista.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.capa === n)));
    const boton = this.lista.querySelector(`button[data-capa="${n}"]`);
    if (boton) boton.scrollIntoView({ block: 'nearest' });

    const terceros = [...new Set((c.rastreadores || []).filter(esTercero).map(r => r.dominioTercero).filter(Boolean))];
    this.ficha.innerHTML = '';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = `Capa ${n + 1} de ${d.capas.length} · ${horaDe(c.primeraVisita || c.ultimaVisita)}`;
    const nombre = document.createElement('h3');
    nombre.textContent = c.dominio;
    const datos = document.createElement('p');
    datos.innerHTML = `<b class="cifra"></b> rastreadores · <span class="visitas"></span>`;
    datos.querySelector('.cifra').textContent = c.totalRastreadores || 0;
    datos.querySelector('.visitas').textContent = plural(c.numeroVisitas || 1, 'visita', 'visitas');
    const radar = document.createElement('div');
    radar.innerHTML = radarCapa(c);
    const textoTerceros = document.createElement('p');
    textoTerceros.className = 'terceros';
    textoTerceros.textContent = terceros.length ? `Terceros: ${terceros.join(', ')}` : 'Sin terceros detectados';
    this.ficha.append(eyebrow, nombre, datos, radar, textoTerceros);
  }
}
