'use strict';

const VERSION = '0.9';   // debe coincidir con version.txt; sube con cada cambio
const $ = id => document.getElementById(id);

/* =====================================================================
   DATOS — se guardan solo en este dispositivo (localStorage)
   Importes en céntimos para evitar errores de redondeo.
   ===================================================================== */
const CLAVE = 'clases-datos';
const DATOS_INICIALES = {
  formato: 1,
  ajustes: { precioHoraCent: 2000 },
  alumnos: [],   // { id, nombre, precioHoraCent (null = precio general) }
  clases: []     // { id, uid, alumnoId, inicio 'AAAA-MM-DDTHH:MM', duracionPrevistaMin,
                 //   duracionMin, precioHoraCent, importeCent, terminadaEn, cobradaEn }
};

function cargar() {
  try {
    const texto = localStorage.getItem(CLAVE);
    if (texto) return Object.assign(structuredClone(DATOS_INICIALES), JSON.parse(texto));
  } catch (e) { console.error('No se pudieron leer los datos', e); }
  return structuredClone(DATOS_INICIALES);
}
let datos = cargar();

function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(datos));
  } catch (e) {
    alert('¡No se han podido guardar los datos! ' + e.message);
  }
  pintar();
}

const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* =====================================================================
   FORMATOS
   ===================================================================== */
const euros = cent => (cent / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

function textoDuracion(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return (h ? h + ' h' : '') + (h && m ? ' ' : '') + (m ? m + ' min' : '');
}

// '2026-12-05T17:00' -> Date en hora local
function aFecha(inicio) {
  const [f, h] = inicio.split('T');
  const [y, mo, d] = f.split('-').map(Number);
  const [hh, mm] = h.split(':').map(Number);
  return new Date(y, mo - 1, d, hh, mm);
}
const fmtDia = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtFechaCorta = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtHora =new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
function textoFechaClase(clase) {
  const ini = aFecha(clase.inicio);
  const fin = new Date(ini.getTime() + clase.duracionPrevistaMin * 60000);
  return fmtDia.format(ini) + ' · ' + fmtHora.format(ini) + '–' + fmtHora.format(fin);
}

// "22,5" -> 2250 ; vacío -> null ; inválido -> NaN
function leerPrecio(texto) {
  const t = texto.trim().replace('€', '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : NaN;
}

const alumnoPorId = id => datos.alumnos.find(a => a.id === id);
const precioDeAlumno = a => a.precioHoraCent ?? datos.ajustes.precioHoraCent;

// Crea un elemento HTML de forma segura (sin interpretar el texto como HTML)
function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  hijos.forEach(h => e.append(h));
  return e;
}

/* =====================================================================
   CALENDARIO (.ics) — método A: enlace de descarga, comprobado en iPhone
   ===================================================================== */
const pad = n => String(n).padStart(2, '0');
const utc = d => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' +
                 pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z';
const escaparIcs = s => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

function crearIcs(clase) {
  const alumno = alumnoPorId(clase.alumnoId);
  const ini = aFecha(clase.inicio);
  const fin = new Date(ini.getTime() + clase.duracionPrevistaMin * 60000);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Clases particulares//ES', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + clase.uid,
    'SEQUENCE:' + (clase.secuencia || 0),
    'DTSTAMP:' + utc(new Date()),
    'DTSTART:' + utc(ini),
    'DTEND:' + utc(fin),
    'SUMMARY:' + escaparIcs('Clase ' + (alumno ? alumno.nombre : '')),
    'END:VEVENT', 'END:VCALENDAR', ''
  ].join('\r\n');
}

// Prepara un enlace para que, al pulsarlo, descargue el .ics de esa clase
function enlaceCalendario(a, clase) {
  a.addEventListener('click', () => {
    const blob = new Blob([crearIcs(clase)], { type: 'text/calendar;charset=utf-8' });
    a.href = URL.createObjectURL(blob);
    a.download = 'clase-' + clase.inicio.slice(0, 10) + '.ics';
  });
}

/* =====================================================================
   PINTAR PANTALLAS
   ===================================================================== */
function pintar() {
  const ahora = new Date();

  // --- Total pendiente (clases terminadas y no cobradas) ---
  const sinCobrar = datos.clases
    .filter(c => c.importeCent != null && !c.cobradaEn)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const pendiente = sinCobrar.reduce((s, c) => s + c.importeCent, 0);
  $('totalPendiente').textContent = euros(pendiente);
  $('numPendientes').textContent = sinCobrar.length
    ? sinCobrar.length + (sinCobrar.length === 1 ? ' clase' : ' clases') : '';

  // --- Lista "Sin cobrar" con casillas ---
  [...seleccion].forEach(id => { if (!sinCobrar.some(c => c.id === id)) seleccion.delete(id); });
  $('bloqueSinCobrar').hidden = !sinCobrar.length;
  const ls = $('listaSinCobrar');
  ls.replaceChildren();
  sinCobrar.forEach(c => {
    const al = alumnoPorId(c.alumnoId);
    const casilla = el('input', { type: 'checkbox', className: 'marca', checked: seleccion.has(c.id) });
    casilla.addEventListener('change', () => {
      casilla.checked ? seleccion.add(c.id) : seleccion.delete(c.id);
      pintarBotonCobrar(sinCobrar);
    });
    ls.append(el('label', { className: 'fila' }, casilla,
      el('div', { className: 'filaTexto' },
        el('div', { textContent: 'Clase ' + (al ? al.nombre : '?') }),
        el('div', { className: 'sub', textContent: fmtDia.format(aFecha(c.inicio)) + ' · ' + textoDuracion(c.duracionMin) })),
      el('span', { className: 'cifra', textContent: euros(c.importeCent) })));
  });
  pintarBotonCobrar(sinCobrar);

  // --- Historial: clases terminadas, la más reciente primero ---
  const hechas = datos.clases
    .filter(c => c.duracionMin != null)
    .sort((a, b) => b.inicio.localeCompare(a.inicio));
  const lh = $('listaHistorial');
  lh.replaceChildren();
  if (!hechas.length) lh.append(el('div', { className: 'vacio', textContent: 'Aún no hay clases terminadas.' }));
  hechas.forEach(c => {
    const al = alumnoPorId(c.alumnoId);
    const estado = c.cobradaEn
      ? el('div', { className: 'sub estado-cobrada', textContent: '✓ Cobrada el ' + fmtFechaCorta.format(new Date(c.cobradaEn)) })
      : el('div', { className: 'sub estado-pendiente', textContent: 'Pendiente de cobro' });
    const fila = el('button', { className: 'fila tocable', type: 'button' },
      el('div', { className: 'filaTexto' },
        el('div', { textContent: 'Clase ' + (al ? al.nombre : '?') }),
        el('div', { className: 'sub', textContent: fmtFechaCorta.format(aFecha(c.inicio)) + ' · ' +
          textoDuracion(c.duracionMin) + ' · ' + euros(c.precioHoraCent) + '/h' }),
        estado),
      el('span', { className: 'cifra', textContent: euros(c.importeCent) }));
    fila.addEventListener('click', () => tocarHistorial(c));
    lh.append(fila);
  });

  // --- Clases programadas (aún sin terminar), por fecha ---
  const programadas = datos.clases
    .filter(c => c.duracionMin == null)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));

  const proxima = programadas.find(c => aFecha(c.inicio) >= ahora);
  const caja = $('proximaClase');
  caja.replaceChildren();
  if (proxima) {
    const al = alumnoPorId(proxima.alumnoId);
    caja.append(el('div', { className: 'proxNombre', textContent: 'Clase ' + (al ? al.nombre : '?') }),
                el('div', { className: 'proxFecha', textContent: textoFechaClase(proxima) }));
  } else {
    caja.append(el('div', { className: 'vacio', textContent: 'No hay clases programadas' }));
  }

  const lista = $('listaProgramadas');
  lista.replaceChildren();
  if (!programadas.length) {
    lista.append(el('div', { className: 'vacio', textContent: 'Ninguna. Pulsa «+ Nueva clase».' }));
  }
  programadas.forEach(c => {
    const al = alumnoPorId(c.alumnoId);
    const cal = el('a', { className: 'mini', href: '#', textContent: '📅', title: 'Añadir al calendario' });
    enlaceCalendario(cal, c);
    const yaPaso = aFecha(c.inicio) < ahora;
    const texto = el('button', { className: 'filaTexto tocable', type: 'button' },
      el('div', { textContent: 'Clase ' + (al ? al.nombre : '?') }),
      el('div', { className: 'sub', textContent: textoFechaClase(c) + ' · ' + textoDuracion(c.duracionPrevistaMin) }),
      ...(yaPaso ? [el('div', { className: 'sub', textContent: 'Toca para registrar la duración' })] : []));
    texto.addEventListener('click', () => abrirTerminar(c));
    lista.append(el('div', { className: 'fila' + (yaPaso ? ' pasada' : '') }, texto, cal));
  });

  // --- Alumnos ---
  const la = $('listaAlumnos');
  la.replaceChildren();
  if (!datos.alumnos.length) la.append(el('div', { className: 'vacio', textContent: 'Aún no hay alumnos.' }));
  [...datos.alumnos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).forEach(a => {
    const fila = el('button', { className: 'fila tocable' },
      el('div', { className: 'filaTexto' },
        el('div', { textContent: a.nombre }),
        el('div', { className: 'sub', textContent: euros(precioDeAlumno(a)) + '/h' +
          (a.precioHoraCent == null ? ' (general)' : '') })),
      el('span', { className: 'flecha', textContent: '›' }));
    fila.addEventListener('click', () => abrirAlumno(a));
    la.append(fila);
  });

  // --- Ajustes ---
  if (document.activeElement !== $('precioGeneral')) {
    $('precioGeneral').value = String(datos.ajustes.precioHoraCent / 100).replace('.', ',');
  }
  document.querySelectorAll('.precioGeneralTxt').forEach(s => s.textContent = euros(datos.ajustes.precioHoraCent) + '/h');
  pintarCopia();
}

/* =====================================================================
   VENTANAS
   ===================================================================== */
document.querySelectorAll('[data-cerrar]').forEach(b =>
  b.addEventListener('click', () => b.closest('dialog').close()));

// --- Alumno (nuevo o editar) ---
let alumnoEditando = null;
function abrirAlumno(alumno) {
  alumnoEditando = alumno;
  $('tituloAlumno').textContent = alumno ? 'Editar alumno' : 'Nuevo alumno';
  $('alNombre').value = alumno ? alumno.nombre : '';
  $('alPrecio').value = alumno && alumno.precioHoraCent != null
    ? String(alumno.precioHoraCent / 100).replace('.', ',') : '';
  $('dlgAlumno').showModal();
}
$('btnNuevoAlumno').addEventListener('click', () => abrirAlumno(null));

$('formAlumno').addEventListener('submit', e => {
  e.preventDefault();
  const nombre = $('alNombre').value.trim();
  const precio = leerPrecio($('alPrecio').value);
  if (!nombre) return alert('Escribe el nombre.');
  if (Number.isNaN(precio)) return alert('El precio no es válido. Ejemplo: 20 o 22,50');
  if (alumnoEditando) {
    alumnoEditando.nombre = nombre;
    alumnoEditando.precioHoraCent = precio;
  } else {
    datos.alumnos.push({ id: nuevoId(), nombre, precioHoraCent: precio });
  }
  guardar();
  $('dlgAlumno').close();
  // si veníamos de "Nueva clase" sin alumnos, seguimos con la clase
  if (volverANuevaClase) { volverANuevaClase = false; abrirNuevaClase(); }
});

// --- Nueva clase ---
let volverANuevaClase = false;
function pintarDuracionClase() { $('clDurTexto').textContent = textoDuracion($('clDuracion').value * 30); }
$('clDuracion').addEventListener('input', pintarDuracionClase);

let claseEditando = null;   // null = nueva clase; si no, la clase programada que se cambia

function rellenarAlumnos() {
  $('clAlumno').replaceChildren(...[...datos.alumnos]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    .map(a => el('option', { value: a.id, textContent: a.nombre })));
}

function abrirNuevaClase() {
  if (!datos.alumnos.length) {
    alert('Primero añade un alumno.');
    volverANuevaClase = true;
    return abrirAlumno(null);
  }
  claseEditando = null;
  $('clTitulo').textContent = 'Nueva clase';
  rellenarAlumnos();
  const manana = new Date(); manana.setDate(manana.getDate() + 1);
  $('clFecha').value = manana.getFullYear() + '-' + pad(manana.getMonth() + 1) + '-' + pad(manana.getDate());
  $('clHora').value = '17:00';
  $('clDuracion').value = 2;
  pintarDuracionClase();
  $('dlgClase').showModal();
}
$('btnNuevaClase').addEventListener('click', abrirNuevaClase);

function abrirCambiarClase(clase) {
  claseEditando = clase;
  $('clTitulo').textContent = 'Cambiar clase';
  rellenarAlumnos();
  $('clAlumno').value = clase.alumnoId;
  $('clFecha').value = clase.inicio.slice(0, 10);
  $('clHora').value = clase.inicio.slice(11, 16);
  $('clDuracion').value = clase.duracionPrevistaMin / 30;
  pintarDuracionClase();
  $('dlgClase').showModal();
}

// Muestra la ventana con el botón "Añadir al calendario" (y un aviso si es un cambio)
function ofrecerCalendario(clase, titulo, aviso) {
  const al = alumnoPorId(clase.alumnoId);
  $('calTitulo').textContent = titulo;
  $('calResumen').textContent = 'Clase ' + (al ? al.nombre : '?') + ' · ' + textoFechaClase(clase);
  $('calAviso').hidden = !aviso;
  $('calAviso').textContent = aviso || '';
  const viejo = $('calEnlace'), nuevo = viejo.cloneNode(true);   // quita el clic anterior
  viejo.replaceWith(nuevo);
  enlaceCalendario(nuevo, clase);
  nuevo.addEventListener('click', () => setTimeout(() => $('dlgCalendario').close(), 500));
  $('dlgCalendario').showModal();
}

$('formClase').addEventListener('submit', e => {
  e.preventDefault();
  if (!$('clFecha').value || !$('clHora').value) return alert('Indica fecha y hora.');
  const valores = {
    alumnoId: $('clAlumno').value,
    inicio: $('clFecha').value + 'T' + $('clHora').value.slice(0, 5),
    duracionPrevistaMin: $('clDuracion').value * 30
  };

  if (claseEditando) {
    const c = claseEditando;
    const cambio = c.alumnoId !== valores.alumnoId || c.inicio !== valores.inicio ||
                   c.duracionPrevistaMin !== valores.duracionPrevistaMin;
    Object.assign(c, valores);
    c.secuencia = (c.secuencia || 0) + 1;
    guardar();
    $('dlgClase').close();
    if (cambio) {
      ofrecerCalendario(c, 'Clase cambiada',
        '⚠️ Revisa el calendario del iPhone: borra el evento antiguo de esta clase y añade el nuevo con el botón de abajo.');
    }
    return;
  }

  const clase = Object.assign({
    id: nuevoId(),
    uid: nuevoId() + '@clases',
    duracionMin: null, precioHoraCent: null, importeCent: null,
    terminadaEn: null, cobradaEn: null
  }, valores);
  datos.clases.push(clase);
  guardar();
  $('dlgClase').close();
  ofrecerCalendario(clase, 'Clase guardada', '');
});

// Borrar (cancelar) una clase, con aviso para revisar el calendario
function borrarClase(c) {
  const al = alumnoPorId(c.alumnoId);
  const desc = 'Clase ' + (al ? al.nombre : '?') + ' · ' + textoFechaClase(c);
  if (!confirm('¿Borrar esta clase?\n\n' + desc + '\n\nNo se puede deshacer.')) return false;
  datos.clases = datos.clases.filter(x => x.id !== c.id);
  seleccion.delete(c.id);
  guardar();
  alert('Clase borrada.\n\n⚠️ Revisa el calendario del iPhone y borra el evento «' + desc + '» si lo tenías añadido.');
  return true;
}

// --- Terminar clase: duración real e importe ---
// Importe = precio/hora × minutos / 60, redondeado al céntimo. 1 h 30 min a 20 € = 30 €.
const calcularImporte = (precioHoraCent, minutos) => Math.round(precioHoraCent * minutos / 60);

let claseTerminando = null;
function pintarTerminar() {
  const al = alumnoPorId(claseTerminando.alumnoId);
  const precio = al ? precioDeAlumno(al) : datos.ajustes.precioHoraCent;
  const min = $('terDuracion').value * 30;
  $('terDurTexto').textContent = textoDuracion(min);
  $('terPrecio').textContent = 'A ' + euros(precio) + '/h';
  $('terImporte').textContent = euros(calcularImporte(precio, min));
}
$('terDuracion').addEventListener('input', pintarTerminar);

function abrirTerminar(clase) {
  claseTerminando = clase;
  const al = alumnoPorId(clase.alumnoId);
  $('terTitulo').textContent = 'Clase ' + (al ? al.nombre : '?');
  $('terFecha').textContent = textoFechaClase(clase);
  $('terDuracion').value = clase.duracionPrevistaMin / 30;
  pintarTerminar();
  $('dlgTerminar').showModal();
}

$('formTerminar').addEventListener('submit', e => {
  e.preventDefault();
  const c = claseTerminando, al = alumnoPorId(c.alumnoId);
  c.duracionMin = $('terDuracion').value * 30;
  c.precioHoraCent = al ? precioDeAlumno(al) : datos.ajustes.precioHoraCent;   // precio congelado
  c.importeCent = calcularImporte(c.precioHoraCent, c.duracionMin);
  c.terminadaEn = new Date().toISOString();
  guardar();
  $('dlgTerminar').close();
});

$('btnTerCambiar').addEventListener('click', () => {
  $('dlgTerminar').close();
  abrirCambiarClase(claseTerminando);
});
$('btnTerBorrar').addEventListener('click', () => {
  if (borrarClase(claseTerminando)) $('dlgTerminar').close();
});

// --- Cobros ---
const seleccion = new Set();   // ids de clases marcadas en "Sin cobrar"

function pintarBotonCobrar(sinCobrar) {
  const elegidas = sinCobrar.filter(c => seleccion.has(c.id));
  const total = elegidas.reduce((s, c) => s + c.importeCent, 0);
  $('btnCobrar').hidden = !elegidas.length;
  $('btnCobrar').textContent = 'Marcar como cobrado · ' + euros(total);
  $('btnSelTodas').textContent = elegidas.length === sinCobrar.length ? 'Quitar selección' : 'Seleccionar todas';
}

$('btnSelTodas').addEventListener('click', () => {
  const sinCobrar = datos.clases.filter(c => c.importeCent != null && !c.cobradaEn);
  const todas = sinCobrar.every(c => seleccion.has(c.id));
  seleccion.clear();
  if (!todas) sinCobrar.forEach(c => seleccion.add(c.id));
  pintar();
});

$('btnCobrar').addEventListener('click', () => {
  const elegidas = datos.clases.filter(c => seleccion.has(c.id) && !c.cobradaEn);
  if (!elegidas.length) return;
  const total = elegidas.reduce((s, c) => s + c.importeCent, 0);
  const n = elegidas.length;
  if (!confirm('¿Marcar ' + n + (n === 1 ? ' clase como cobrada' : ' clases como cobradas') +
               ' (' + euros(total) + ')?')) return;
  const hoy = new Date().toISOString();
  elegidas.forEach(c => c.cobradaEn = hoy);
  seleccion.clear();
  guardar();
});

// --- Detalle de una clase terminada (desde el historial) ---
let claseDetalle = null;

function pintarDetalle() {
  const c = claseDetalle;
  const min = $('detDuracion').value * 30;
  $('detDurTexto').textContent = textoDuracion(min);
  $('detPrecio').textContent = 'A ' + euros(c.precioHoraCent) + '/h (precio de esta clase)';
  $('detImporte').textContent = euros(calcularImporte(c.precioHoraCent, min));
  $('btnDetGuardar').hidden = min === c.duracionMin;
}
$('detDuracion').addEventListener('input', pintarDetalle);

function tocarHistorial(c) {
  claseDetalle = c;
  const al = alumnoPorId(c.alumnoId);
  $('detTitulo').textContent = 'Clase ' + (al ? al.nombre : '?');
  $('detFecha').textContent = textoFechaClase(c);
  $('detEstado').className = 'sub ' + (c.cobradaEn ? 'estado-cobrada' : 'estado-pendiente');
  $('detEstado').textContent = c.cobradaEn
    ? '✓ Cobrada el ' + fmtFechaCorta.format(new Date(c.cobradaEn)) : 'Pendiente de cobro';
  $('detDuracion').value = c.duracionMin / 30;
  $('btnDetCobro').textContent = c.cobradaEn ? 'Deshacer cobro' : 'Marcar como cobrada';
  $('btnDetReabrir').hidden = !!c.cobradaEn;
  pintarDetalle();
  $('dlgDetalle').showModal();
}

$('btnDetGuardar').addEventListener('click', () => {
  const c = claseDetalle;
  const min = $('detDuracion').value * 30;
  let msg = '¿Corregir la duración a ' + textoDuracion(min) + '?\nNuevo importe: ' +
            euros(calcularImporte(c.precioHoraCent, min));
  if (c.cobradaEn) msg += '\n\nOjo: esta clase ya está marcada como cobrada.';
  if (!confirm(msg)) return;
  c.duracionMin = min;
  c.importeCent = calcularImporte(c.precioHoraCent, min);
  guardar();
  $('dlgDetalle').close();
});

$('btnDetCobro').addEventListener('click', () => {
  const c = claseDetalle;
  if (c.cobradaEn) {
    if (!confirm('¿Deshacer el cobro? La clase volverá a quedar pendiente de cobro.')) return;
    c.cobradaEn = null;
  } else {
    c.cobradaEn = new Date().toISOString();
  }
  guardar();
  $('dlgDetalle').close();
});

// Por si se marcó como terminada por error: vuelve a "Programadas"
$('btnDetReabrir').addEventListener('click', () => {
  const c = claseDetalle;
  if (!confirm('¿Volver a poner esta clase como programada? Se quitará su importe.')) return;
  Object.assign(c, { duracionMin: null, precioHoraCent: null, importeCent: null, terminadaEn: null, cobradaEn: null });
  guardar();
  $('dlgDetalle').close();
});

$('btnDetBorrar').addEventListener('click', () => {
  if (borrarClase(claseDetalle)) $('dlgDetalle').close();
});

// --- Copia de seguridad ---
const CLAVE_ULTIMA_COPIA = 'clases-ultima-copia';
const CLAVE_ANTERIOR = 'clases-datos-antes-de-importar';
const DIAS_AVISO_COPIA = 30;

const hoyTexto = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const nombreCopia = () => 'clases-copia-' + hoyTexto() + '.json';
const textoCopia = () => JSON.stringify(Object.assign({ app: 'clases-particulares', exportadaEn: new Date().toISOString() }, datos), null, 2);

function leerUltimaCopia() { try { return localStorage.getItem(CLAVE_ULTIMA_COPIA); } catch (e) { return null; } }
function apuntarCopia() {
  try { localStorage.setItem(CLAVE_ULTIMA_COPIA, new Date().toISOString()); } catch (e) {}
  pintarCopia();
}

function pintarCopia() {
  const ultima = leerUltimaCopia();
  $('ultimaCopia').textContent = ultima
    ? 'Última copia exportada: ' + fmtFechaCorta.format(new Date(ultima))
    : 'Aún no has exportado ninguna copia.';
  const hayDatos = datos.clases.length > 0;
  const dias = ultima ? (Date.now() - new Date(ultima)) / 86400000 : Infinity;
  $('avisoCopia').hidden = !hayDatos || dias < DIAS_AVISO_COPIA;
  $('avisoCopia').textContent = ultima
    ? '💾 Hace más de ' + DIAS_AVISO_COPIA + ' días que no haces copia de seguridad. Toca aquí.'
    : '💾 Aún no has hecho ninguna copia de seguridad. Toca aquí.';
}
$('avisoCopia').addEventListener('click', () => document.querySelector('[data-pantalla=ajustes]').click());

// Exportar con el menú Compartir (permite "Guardar en Archivos")
$('btnExportar').addEventListener('click', async () => {
  const archivo = new File([textoCopia()], nombreCopia(), { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo] });
      apuntarCopia();
      alert('Copia exportada. Comprueba que la has guardado en Archivos (iCloud Drive).');
    } catch (err) {
      if (err.name !== 'AbortError') alert('No se pudo exportar: ' + err.message + '\nPrueba con «Descargar copia».');
    }
  } else {
    alert('Este dispositivo no permite compartir archivos. Usa «Descargar copia».');
  }
});

// Alternativa: enlace de descarga (el mismo método que el calendario)
$('btnDescargar').addEventListener('click', () => {
  const a = $('btnDescargar');
  a.href = URL.createObjectURL(new Blob([textoCopia()], { type: 'application/json' }));
  a.download = nombreCopia();
  setTimeout(apuntarCopia, 500);
});

// Comprueba que un archivo es una copia válida de esta app
function validarCopia(obj) {
  if (!obj || typeof obj !== 'object') return 'El archivo no es una copia de esta app.';
  if (obj.app !== 'clases-particulares') return 'El archivo no es una copia de esta app.';
  if (!Array.isArray(obj.alumnos) || !Array.isArray(obj.clases) || !obj.ajustes) return 'La copia está incompleta o dañada.';
  if (typeof obj.ajustes.precioHoraCent !== 'number') return 'La copia está dañada (precio).';
  for (const a of obj.alumnos) if (!a.id || typeof a.nombre !== 'string') return 'La copia está dañada (alumnos).';
  for (const c of obj.clases) {
    if (!c.id || !c.alumnoId || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(c.inicio || '') ||
        typeof c.duracionPrevistaMin !== 'number') return 'La copia está dañada (clases).';
  }
  return null;
}

$('btnImportar').addEventListener('click', () => { $('archivoImportar').value = ''; $('archivoImportar').click(); });
$('archivoImportar').addEventListener('change', async () => {
  const archivo = $('archivoImportar').files[0];
  if (!archivo) return;
  let obj;
  try { obj = JSON.parse(await archivo.text()); }
  catch (e) { return alert('No se puede leer el archivo. ¿Seguro que es una copia de esta app (.json)?'); }
  const error = validarCopia(obj);
  if (error) return alert(error);

  const fecha = obj.exportadaEn ? fmtFechaCorta.format(new Date(obj.exportadaEn)) : 'fecha desconocida';
  if (!confirm('¿Restaurar esta copia?\n\nCopia del ' + fecha + ': ' + obj.alumnos.length + ' alumnos, ' +
               obj.clases.length + ' clases.\nAhora tienes: ' + datos.alumnos.length + ' alumnos, ' +
               datos.clases.length + ' clases.\n\nLos datos actuales se sustituirán por los de la copia.')) return;

  try { localStorage.setItem(CLAVE_ANTERIOR, JSON.stringify(datos)); } catch (e) {}   // por si acaso
  delete obj.app; delete obj.exportadaEn;
  datos = Object.assign(structuredClone(DATOS_INICIALES), obj);
  seleccion.clear();
  guardar();
  alert('Copia restaurada.');
});

// --- Precio general ---
$('formPrecio').addEventListener('submit', e => {
  e.preventDefault();
  const p = leerPrecio($('precioGeneral').value);
  if (p == null || Number.isNaN(p)) return alert('El precio no es válido. Ejemplo: 20 o 22,50');
  datos.ajustes.precioHoraCent = p;
  $('precioGeneral').blur();
  guardar();
  alert('Precio general guardado: ' + euros(p) + '/h');
});

/* =====================================================================
   NAVEGACIÓN, MODO ICONO, SIN CONEXIÓN
   ===================================================================== */
$('version').textContent = VERSION;

const desdeIcono = window.navigator.standalone === true ||
                   matchMedia('(display-mode: standalone)').matches;
$('avisoSafari').hidden = desdeIcono;

document.querySelectorAll('.pestanas button').forEach(boton => {
  boton.addEventListener('click', () => {
    const destino = boton.dataset.pantalla;
    document.querySelectorAll('.pantalla').forEach(p => p.hidden = p.id !== destino);
    document.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activa', b === boton));
    document.querySelector('main').scrollTop = 0;
  });
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('Sin modo offline:', err));
}
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}

// ---- ¿Hay una versión nueva publicada? ----
async function comprobarVersion() {
  try {
    const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const publicada = (await r.text()).trim();
    if (publicada && publicada !== VERSION) {
      $('nuevaVersionNum').textContent = publicada;
      $('avisoVersion').hidden = false;
    }
  } catch (e) { /* sin conexión: no pasa nada */ }
}
$('btnActualizar').addEventListener('click', async () => {
  $('btnActualizar').textContent = 'Actualizando…';
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.update();
  } catch (e) {}
  location.reload();
});

// Al volver a la app (p. ej. al día siguiente): refrescar "próxima clase" y buscar versión nueva
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { pintar(); comprobarVersion(); }
});
comprobarVersion();

pintar();
