// Exportar e importar el registro de rastreo como JSON (panel de Ajustes). Al importar, el registro
// del archivo se combina con el actual sin perder datos.

function fusionarRastreadores(existentes, nuevos) {
  const claveDe = r => `${r.tipo}|${r.dominioCookie || ''}|${r.nombre}`;
  const mapa = new Map((existentes || []).map(r => [claveDe(r), r]));
  for (const r of (nuevos || [])) {
    mapa.set(claveDe(r), r);
  }
  return [...mapa.values()];
}

// Combina dos capturas (de un dominio completo o de un solo día) sumando visitas y uniendo rastreadores.
function fusionarCapturas(existente, entrante) {
  const rastreadores = fusionarRastreadores(existente.rastreadores, entrante.rastreadores);
  return {
    primeraVisita: Math.min(existente.primeraVisita, entrante.primeraVisita),
    ultimaVisita: Math.max(existente.ultimaVisita, entrante.ultimaVisita),
    numeroVisitas: (existente.numeroVisitas || 0) + (entrante.numeroVisitas || 0),
    totalRastreadores: rastreadores.length,
    conteoPorCategoria: contarPorCategoria(rastreadores),
    conteoTerceros: contarTercerosPorCategoria(rastreadores),
    rastreadores
  };
}

function fusionarDias(diasExistentes, diasEntrantes) {
  const resultado = { ...diasExistentes };
  for (const clave of Object.keys(diasEntrantes || {})) {
    const entrante = diasEntrantes[clave];
    const existente = resultado[clave];
    resultado[clave] = existente
      ? { dia: existente.dia, ...fusionarCapturas(existente, entrante) }
      : entrante;
  }
  return resultado;
}

function fusionarRegistros(registroActual, registroImportado) {
  // Los registros exportados con el formato antiguo (sin capturas por día) se migran antes de combinarlos.
  migrarRegistroADias(registroActual);
  migrarRegistroADias(registroImportado);

  const resultado = { ...registroActual };

  for (const dominio of Object.keys(registroImportado)) {
    const entrante = registroImportado[dominio];
    const existente = resultado[dominio];

    if (!existente) {
      resultado[dominio] = entrante;
      continue;
    }

    resultado[dominio] = {
      dominio,
      ...fusionarCapturas(existente, entrante),
      dias: fusionarDias(existente.dias, entrante.dias)
    };
  }

  return resultado;
}

function validarRegistroImportado(datos) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return false;
  return Object.values(datos).every(info =>
    info && typeof info === 'object' &&
    typeof info.dominio === 'string' &&
    Array.isArray(info.rastreadores)
  );
}

function mostrarMensajeAjustes(texto, tipo) {
  const el = document.getElementById('mensaje-import-export');
  if (!el) return;
  el.textContent = texto;
  el.className = 'mensaje-import-export' + (tipo ? ` ${tipo}` : '');
}

async function exportarRegistro() {
  const datos = await chrome.storage.local.get(CLAVE_REGISTRO);
  const registro = datos[CLAVE_REGISTRO] || {};

  const blob = new Blob([JSON.stringify(registro, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const fecha = new Date().toISOString().slice(0, 10);

  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `registro-rastreo-${fecha}.json`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);

  mostrarMensajeAjustes('Registro exportado correctamente.', 'exito');
}

async function importarRegistroDesdeArchivo(file, alTerminar) {
  try {
    const texto = await file.text();
    const registroImportado = JSON.parse(texto);

    if (!validarRegistroImportado(registroImportado)) {
      mostrarMensajeAjustes('El archivo no tiene el formato de registro esperado.', 'error');
      return;
    }

    const datos = await chrome.storage.local.get(CLAVE_REGISTRO);
    const registroActual = datos[CLAVE_REGISTRO] || {};
    const registroFusionado = fusionarRegistros(registroActual, registroImportado);

    if (typeof clasificarCookie === 'function') {
      reclasificarRegistro(registroFusionado);
    }

    await chrome.storage.local.set({ [CLAVE_REGISTRO]: registroFusionado });

    const numDominios = Object.keys(registroImportado).length;
    mostrarMensajeAjustes(`Registro importado: ${numDominios} dominio${numDominios === 1 ? '' : 's'} combinado${numDominios === 1 ? '' : 's'}.`, 'exito');

    if (alTerminar) alTerminar(registroFusionado);
  } catch (e) {
    console.warn('No se pudo importar el registro', e);
    mostrarMensajeAjustes('No se pudo leer el archivo. Comprueba que sea un JSON válido exportado desde esta extensión.', 'error');
  }
}
