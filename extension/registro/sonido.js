// Sonorización de los mojones (ayuda de accesibilidad, sobre todo para personas ciegas). Al elegir un día
// suena un golpe por web, de la capa de abajo a la de arriba; al elegir una capa suena solo el golpe de
// esa web. Cada categoría tiene su timbre, la altura depende del número de cookies de la web y el volumen,
// de cuántas tiene respecto a la web con más cookies de ese día. Todo con Web Audio API, sin archivos.
// A la vez se escribe el resumen en una región aria-live para el lector de pantalla, suene o no.
// Solo suena por una acción de quien usa la página, nunca al cargarla, y con «Sonorizar al seleccionar»
// desactivado ni siquiera se crea el AudioContext. Esc lo para todo.

// Orden de los timbres y de los desempates: Necesarias, Seguridad, Analítica, Marketing, Desconocido, Preferencias.
const ORDEN_SONIDO = ['necesarias', 'seguridad', 'analitica', 'marketing', 'desconocido', 'personalizacion'];

const Sonido = (() => {
  let ctx = null, master = null, vivos = [];
  const VOLUMEN = 0.55;

  function ac() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
      master = ctx.createGain(); master.gain.value = VOLUMEN; master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function seguir(n) { vivos.push(n); n.onended = () => { vivos = vivos.filter(x => x !== n); }; return n; }
  function parar() { vivos.forEach(n => { try { n.stop(); } catch (e) { /* ya parado */ } }); vivos = []; }

  function env(t, pico, ataque, caida, destino = master) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(pico, 0.0002), t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ataque + caida);
    g.connect(destino); return g;
  }
  function osc(tipo, f, t, dur, destino) {
    const o = ctx.createOscillator(); o.type = tipo; o.frequency.value = f;
    o.connect(destino); o.start(t); o.stop(t + dur + 0.05); return seguir(o);
  }
  let bufRuido = null;
  function ruido(t, dur, destino) {
    if (!bufRuido) {
      bufRuido = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = bufRuido.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(); s.buffer = bufRuido; s.loop = true;
    s.connect(destino); s.start(t); s.stop(t + dur + 0.05); return seguir(s);
  }
  function filtro(tipo, f, q, destino) {
    const b = ctx.createBiquadFilter(); b.type = tipo; b.frequency.value = f; b.Q.value = q; b.connect(destino); return b;
  }

  // Un golpe con el timbre de la categoría (índice en ORDEN_SONIDO). v = volumen relativo, m = multiplicador de altura.
  function golpe(cat, t, v = 1, m = 1) {
    const p = 0.32 * v;
    if (cat === 0) { // Necesarias: piedra seca
      osc('sine', 140 * m, t, 0.16, env(t, p, 0.003, 0.14));
      ruido(t, 0.06, filtro('lowpass', 1600 * m, 0.7, env(t, p * 0.9, 0.002, 0.05)));
    } else if (cat === 1) { // Seguridad: madera
      osc('triangle', 760 * m, t, 0.1, env(t, p, 0.002, 0.08));
      osc('sine', 1980 * m, t, 0.05, env(t, p * 0.35, 0.001, 0.035));
    } else if (cat === 2) { // Analítica: campana metálica, parciales inarmónicos
      [[1, .5], [2.76, .28], [5.4, .16]].forEach(([k, a]) => osc('sine', 520 * k * m, t, 0.8, env(t, p * a, 0.003, 0.75)));
    } else if (cat === 3) { // Marketing: cascabel, dos destellos agudos
      [0, 0.035].forEach((o, i) => osc('sine', (i ? 2150 : 1650) * m, t + o, 0.22, env(t + o, p * 0.4, 0.002, 0.2)));
      ruido(t, 0.05, filtro('highpass', 5000 * m, 0.7, env(t, p * 0.25, 0.002, 0.04)));
    } else if (cat === 4) { // Desconocido: arena
      ruido(t, 0.18, filtro('bandpass', 3000 * m, 1.8, env(t, p * 1.1, 0.01, 0.16)));
    } else { // Preferencias: marimba
      osc('sine', 392 * m, t, 0.34, env(t, p * 0.8, 0.004, 0.32));
      osc('sine', 392 * 4 * m, t, 0.08, env(t, p * 0.25, 0.002, 0.06));
    }
  }

  const altura = n => Math.pow(2, (Math.min(n, 60) - 20) / 40);
  const total = c => c.reduce((a, b) => a + b, 0);
  const dominante = c => c.indexOf(Math.max(...c)); // empate: la primera
  const volumen = (n, max) => 0.55 + 0.45 * n / (max || 1);

  // capas: conteos por categoría en ORDEN_SONIDO, de abajo arriba
  function dia(capas) {
    parar(); if (!capas.length || !ac()) return;
    const t0 = ctx.currentTime + 0.05, max = Math.max(...capas.map(total));
    capas.forEach((c, i) => golpe(dominante(c), t0 + i * 0.24, volumen(total(c), max), altura(total(c))));
  }
  // c: conteos de la capa; capasDelDia: todas las capas de su día (para el volumen)
  function capa(c, capasDelDia) {
    parar(); if (!ac()) return;
    const max = Math.max(...capasDelDia.map(total));
    golpe(dominante(c), ctx.currentTime + 0.05, volumen(total(c), max), altura(total(c)));
  }

  document.addEventListener('keydown', e => { if (e.key === 'Escape') parar(); });
  return { dia, capa, parar, dominante };
})();

// --- Uso desde el Panel y el Camino ---

// Conteos de una capa en el orden de los timbres.
function conteosSonido(capa) {
  const conteo = capa.conteoPorCategoria || {};
  return ORDEN_SONIDO.map(id => conteo[id] || 0);
}

function sonorizacionActiva() {
  return document.documentElement.dataset.sonorizar !== 'no';
}

function anunciar(texto) {
  const region = document.getElementById('anuncio-sonoro');
  if (!region) return;
  // Se vacía antes para que el lector lo lea aunque el texto se repita.
  region.textContent = '';
  setTimeout(() => { region.textContent = texto; }, 30);
}

// Un día elegido por quien usa la página: texto para el lector de pantalla y, si está activado, un golpe por web.
// capas: las del día en orden cronológico (de abajo arriba en el mojón).
function sonorizarDia(dia, capas) {
  const conteos = capas.map(conteosSonido);
  const sumas = ORDEN_SONIDO.map((_, i) => conteos.reduce((s, c) => s + c[i], 0));
  const cookies = capas.reduce((s, c) => s + (c.totalRastreadores || 0), 0);
  const i = Sonido.dominante(sumas);
  anunciar(`${formatearFechaCorta(dia)}: ${capas.length} ${capas.length === 1 ? 'web' : 'webs'}, ${cookies} cookies. ` +
    `Predomina ${CATEGORIA_POR_ID[ORDEN_SONIDO[i]].etiqueta.toLowerCase()} (${sumas[i]}).`);
  if (sonorizacionActiva()) Sonido.dia(conteos);
}

// Una capa elegida: su golpe, idéntico al que tiene dentro del día, y su resumen.
function sonorizarCapa(dia, capas, n) {
  const capa = capas[n];
  const c = conteosSonido(capa);
  const detalle = ORDEN_SONIDO.map((id, i) => `${c[i]} de ${CATEGORIA_POR_ID[id].etiqueta.toLowerCase()}`).join(', ');
  anunciar(`${capa.dominio}, capa ${n + 1} de ${capas.length} del ${formatearFechaCorta(dia)}: ${capa.totalRastreadores || 0} cookies. ` +
    `Predomina ${CATEGORIA_POR_ID[ORDEN_SONIDO[Sonido.dominante(c)]].etiqueta.toLowerCase()}. ${detalle}.`);
  if (sonorizacionActiva()) Sonido.capa(c, capas.map(conteosSonido));
}
