// Vista interactiva de los dibujos en 3D (calendario del Panel, camino y mojón individual): se pueden
// girar, acercar, alejar y desplazar, y volver a la vista de siempre.
//   · Arrastrar: gira (de lado a lado) e inclina (arriba y abajo).
//   · Mayús + arrastrar, botón derecho o botón central: desplaza.
//   · Rueda del ratón: acerca o aleja hacia el puntero.
//   · Teclado, con el foco en el dibujo: flechas para desplazar, + y − para acercar y alejar,
//     [ y ] para girar, y 0 para restablecer.
// Girar o inclinar vuelve a dibujar con otra proyección (conVista); acercar y desplazar solo cambian el
// viewBox del SVG, así que son instantáneos.

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 8;
const INCLINACION_MIN = 0.2;
const INCLINACION_MAX = 0.9;
const UMBRAL_ARRASTRE_PX = 4;
const PASO_GIRO = Math.PI / 12;

class VistaInteractiva {
  // dibujar: función que dibuja todo el SVG con la vista actual y deja en él el viewBox que lo encuadra.
  constructor(svg, dibujar) {
    this.svg = svg;
    this.dibujar = dibujar;
    this.vista = { ...VISTA_INICIAL };
    this.zoom = 1;
    this.desplazamiento = [0, 0];   // en unidades del SVG, respecto al centro del encuadre
    this.base = null;               // viewBox que encuadra el dibujo: [x, y, ancho, alto]
    this._pendiente = false;
    // El propio dibujo puede recibir el foco para moverlo con el teclado.
    if (!svg.hasAttribute('tabindex')) svg.setAttribute('tabindex', '0');
    const etiqueta = svg.getAttribute('aria-label') || '';
    svg.setAttribute('aria-label', `${etiqueta} Flechas para desplazar, + y − para acercar y alejar, [ y ] para girar y 0 para restablecer la vista.`.trim());
    this._configurarRaton();
    this._configurarTeclado();
  }

  // Vuelve a dibujar con la vista actual y aplica el acercamiento y el desplazamiento.
  redibujar() {
    conVista(this.vista, () => this.dibujar());
    const vb = this.svg.getAttribute('viewBox');
    this.base = vb ? vb.split(/[\s,]+/).map(Number) : null;
    this._aplicar();
  }

  restablecer() {
    this.vista = { ...VISTA_INICIAL };
    this.zoom = 1;
    this.desplazamiento = [0, 0];
    this.redibujar();
  }

  girar(angulo) {
    this.vista.giro += angulo;
    this._redibujarPronto();
  }

  inclinar(delta) {
    this.vista.inclinacion = Math.min(INCLINACION_MAX, Math.max(INCLINACION_MIN, this.vista.inclinacion + delta));
    this._redibujarPronto();
  }

  // Acerca (factor > 1) o aleja (factor < 1) manteniendo quieto el punto del dibujo (px, py), si se da.
  acercar(factor, punto) {
    if (!this.base) return;
    const nuevo = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.zoom * factor));
    if (punto) {
      const [cx, cy] = this._centro();
      const real = nuevo / this.zoom;
      this.desplazamiento[0] += (punto[0] - cx) * (1 - 1 / real);
      this.desplazamiento[1] += (punto[1] - cy) * (1 - 1 / real);
    }
    this.zoom = nuevo;
    this._aplicar();
  }

  desplazar(dx, dy) {
    this.desplazamiento[0] += dx;
    this.desplazamiento[1] += dy;
    this._aplicar();
  }

  // Botones de la vista (girar, acercar, alejar y restablecer) en el contenedor que se indique.
  crearBotones(contenedor) {
    const botones = document.createElement('div');
    botones.className = 'vista-botones';
    botones.setAttribute('role', 'group');
    botones.setAttribute('aria-label', 'Vista');
    const datos = [
      ['↺', 'Girar a la izquierda', () => this.girar(-PASO_GIRO)],
      ['↻', 'Girar a la derecha', () => this.girar(PASO_GIRO)],
      ['+', 'Acercar', () => this.acercar(1.25)],
      ['−', 'Alejar', () => this.acercar(1 / 1.25)],
      ['Restablecer vista', 'Volver a la vista de siempre', () => this.restablecer()]
    ];
    for (const [texto, ayuda, accion] of datos) {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'btn small';
      boton.textContent = texto;
      boton.title = ayuda;
      if (texto !== 'Restablecer vista') boton.setAttribute('aria-label', ayuda);
      boton.addEventListener('click', accion);
      botones.appendChild(boton);
    }
    contenedor.appendChild(botones);
    return botones;
  }

  _centro() {
    const [x, y, w, h] = this.base;
    return [x + w / 2 + this.desplazamiento[0], y + h / 2 + this.desplazamiento[1]];
  }

  _aplicar() {
    if (!this.base) return;
    const [, , w, h] = this.base;
    const [cx, cy] = this._centro();
    const ancho = w / this.zoom, alto = h / this.zoom;
    this.svg.setAttribute('viewBox', `${(cx - ancho / 2).toFixed(1)} ${(cy - alto / 2).toFixed(1)} ${ancho.toFixed(1)} ${alto.toFixed(1)}`);
  }

  // Girar redibuja todo: se hace como mucho una vez por fotograma.
  _redibujarPronto() {
    if (this._pendiente) return;
    this._pendiente = true;
    const ahora = () => {
      if (!this._pendiente) return;
      this._pendiente = false;
      this.redibujar();
    };
    requestAnimationFrame(ahora);
    setTimeout(ahora, 50);   // por si la pestaña no está a la vista y no hay fotogramas
  }

  // Punto del SVG (en unidades del viewBox) que hay bajo unas coordenadas de pantalla.
  _puntoSVG(clientX, clientY) {
    const matriz = this.svg.getScreenCTM();
    if (!matriz) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(matriz.inverse());
    return [p.x, p.y];
  }

  // Unidades del SVG que hay en un píxel de pantalla.
  _unidadesPorPixel() {
    const matriz = this.svg.getScreenCTM();
    return matriz ? 1 / matriz.a : 1;
  }

  _configurarRaton() {
    const svg = this.svg;
    let inicio = null;

    svg.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button > 2) return;
      const desplazar = e.button === 1 || e.button === 2 || e.shiftKey;
      inicio = { x: e.clientX, y: e.clientY, ultimoX: e.clientX, ultimoY: e.clientY, desplazar, arrastrando: false };
      if (e.button === 1) e.preventDefault();
    });

    window.addEventListener('pointermove', (e) => {
      if (!inicio) return;
      if (!inicio.arrastrando && Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) < UMBRAL_ARRASTRE_PX) return;
      inicio.arrastrando = true;
      svg.classList.add('arrastrando');
      const dx = e.clientX - inicio.ultimoX, dy = e.clientY - inicio.ultimoY;
      inicio.ultimoX = e.clientX;
      inicio.ultimoY = e.clientY;
      if (inicio.desplazar) {
        const u = this._unidadesPorPixel();
        this.desplazar(-dx * u, -dy * u);
      } else {
        this.vista.giro += dx * 0.01;
        this.vista.inclinacion = Math.min(INCLINACION_MAX, Math.max(INCLINACION_MIN, this.vista.inclinacion + dy * 0.003));
        this._redibujarPronto();
      }
    });

    window.addEventListener('pointerup', () => {
      if (!inicio) return;
      if (inicio.arrastrando) {
        // El clic que llega al soltar no debe seleccionar un mojón o una piedra.
        const anular = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
        window.addEventListener('click', anular, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', anular, { capture: true }), 0);
      }
      svg.classList.remove('arrastrando');
      inicio = null;
    });

    svg.addEventListener('contextmenu', (e) => e.preventDefault());

    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.acercar(Math.exp(-e.deltaY * 0.0015), this._puntoSVG(e.clientX, e.clientY));
    }, { passive: false });
  }

  _configurarTeclado() {
    this.svg.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const paso = 40 * this._unidadesPorPixel();
      const acciones = {
        ArrowLeft: () => this.desplazar(-paso, 0),
        ArrowRight: () => this.desplazar(paso, 0),
        ArrowUp: () => this.desplazar(0, -paso),
        ArrowDown: () => this.desplazar(0, paso),
        '+': () => this.acercar(1.25),
        '=': () => this.acercar(1.25),
        '-': () => this.acercar(1 / 1.25),
        '[': () => this.girar(-PASO_GIRO),
        ']': () => this.girar(PASO_GIRO),
        '0': () => this.restablecer()
      };
      if (acciones[e.key]) {
        e.preventDefault();
        acciones[e.key]();
      }
    });
  }
}
