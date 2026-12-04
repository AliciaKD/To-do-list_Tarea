// =====================================================
//  Mis tareas — lógica de la app
//  Las tareas se guardan en el navegador (localStorage),
//  así cada persona tiene su propia lista.
// =====================================================

const CLAVE = 'mis-tareas';

// Atajo para buscar elementos del HTML
const $ = (selector) => document.querySelector(selector);

// Evita que alguien escriba código HTML dentro de una tarea
const limpiar = (texto) => String(texto).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Crea un id único para cada tarea
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Manda un evento a PostHog (si PostHog no está conectado, no hace nada)
function registrar(evento, datos = {}) {
  try { if (window.posthog && window.posthog.capture) window.posthog.capture(evento, datos); } catch (e) {}
}

// Niveles de importancia (orden: 0 = la más importante)
const IMPORTANCIA = {
  alta:  { nombre: 'Alta',  orden: 0 },
  media: { nombre: 'Media', orden: 1 },
  baja:  { nombre: 'Baja',  orden: 2 },
};

// ---------- Estado de la app ----------
// Cada tarea: { id, texto, desc, prioridad, fecha, subtareas: [{id, texto, hecha}], hecha, creada }
let tareas = [];
let filtro = 'todas';      // 'todas' | 'pendientes' | 'completadas'
let orden = 'recientes';   // 'recientes' | 'fecha' | 'importancia'
let abierta = null;        // id de la tarea abierta en el panel
let respaldo = null;       // lo último que se borró (para "Deshacer")
let recien = null;
let descAlAbrir = '';       // descripción al abrir el panel (para saber si cambió)         // id de la tarea recién agregada (para animarla)
let temporizador;

// Completa los datos que falten (por ejemplo, tareas guardadas con la versión anterior)
function normalizar(t) {
  return {
    id: t.id || nuevoId(),
    texto: String(t.texto || ''),
    desc: String(t.desc || ''),
    prioridad: IMPORTANCIA[t.prioridad] ? t.prioridad : '',
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(t.fecha || '') ? t.fecha : '',
    subtareas: Array.isArray(t.subtareas)
      ? t.subtareas.map((s) => ({ id: s.id || nuevoId(), texto: String(s.texto || ''), hecha: !!s.hecha }))
      : [],
    hecha: !!t.hecha,
    creada: t.creada || Date.now(),
  };
}

// ---------- Guardar y cargar ----------
function cargar() {
  try {
    const guardadas = JSON.parse(localStorage.getItem(CLAVE));
    if (Array.isArray(guardadas)) tareas = guardadas.map(normalizar);
    const o = localStorage.getItem(CLAVE + '-orden');
    if (['recientes', 'fecha', 'importancia'].includes(o)) orden = o;
  } catch (e) { /* si falla, empieza con la lista vacía */ }
}

function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(tareas));
    localStorage.setItem(CLAVE + '-orden', orden);
  } catch (e) {}
}

const buscar = (id) => tareas.find((t) => t.id === id);

// ---------- Fechas ----------
// Convierte '2026-12-05' en una fecha local (sin problemas de zona horaria)
function aFecha(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
}

// Cuántos días faltan (negativo = ya pasó)
function diasHasta(iso) {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  return Math.round((aFecha(iso) - hoy) / 86400000);
}

// Texto corto para la etiqueta: "Hoy", "Mañana", "Vencida · 2 dic", "5 dic"
function etiquetaFecha(t) {
  const f = aFecha(t.fecha);
  const mismoAnio = f.getFullYear() === new Date().getFullYear();
  const corta = f.toLocaleDateString('es-MX', mismoAnio
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '');
  const n = diasHasta(t.fecha);
  if (t.hecha) return { texto: corta, clase: '' };
  if (n < 0) return { texto: 'Vencida · ' + corta, clase: 'vencida' };
  if (n === 0) return { texto: 'Hoy', clase: 'hoy' };
  if (n === 1) return { texto: 'Mañana', clase: '' };
  return { texto: corta, clase: '' };
}

// ---------- Fecha de hoy en el encabezado ----------
const hoyTexto = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
$('#fecha').textContent = hoyTexto.charAt(0).toUpperCase() + hoyTexto.slice(1);

// ---------- Íconos ----------
const icono = {
  flecha: '<svg class="flecha" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M7 4l5 5-5 5"/></svg>',
  calendario: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="1.5" y="2.5" width="11" height="10" rx="2"/><path d="M1.5 6h11M4.5 1v3M9.5 1v3"/></svg>',
  subtareas: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 3.5l1.5 1.5L6 2.5M2 9.5l1.5 1.5L6 8.5M8 4h4.5M8 10h4.5"/></svg>',
  nota: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 3.5h9M2.5 7h9M2.5 10.5h5.5"/></svg>',
  x: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>',
};

// ---------- Ordenar ----------
function ordenar(lista) {
  const copia = [...lista];
  copia.sort((a, b) => {
    // Las pendientes siempre van antes que las completadas
    if (a.hecha !== b.hecha) return a.hecha ? 1 : -1;

    if (orden === 'fecha') {
      if (a.fecha && b.fecha && a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
      if (a.fecha && !b.fecha) return -1;   // las que tienen fecha, primero
      if (!a.fecha && b.fecha) return 1;
    }
    if (orden === 'importancia') {
      const pa = a.prioridad ? IMPORTANCIA[a.prioridad].orden : 3;
      const pb = b.prioridad ? IMPORTANCIA[b.prioridad].orden : 3;
      if (pa !== pb) return pa - pb;
    }
    return b.creada - a.creada; // desempate: la más nueva primero
  });
  return copia;
}

// ---------- Dibujar la lista ----------
function dibujar() {
  const pendientes = tareas.filter((t) => !t.hecha).length;
  const completadas = tareas.length - pendientes;

  // Contadores
  $('#cTodas').textContent = tareas.length;
  $('#cPendientes').textContent = pendientes;
  $('#cCompletadas').textContent = completadas;
  $('#porcentaje').textContent = (tareas.length ? Math.round(completadas / tareas.length * 100) : 0) + '%';
  $('#pendientesTexto').textContent = pendientes === 1 ? '1 tarea pendiente' : pendientes + ' tareas pendientes';
  $('#borrarCompletadas').disabled = completadas === 0;
  $('#orden').value = orden;

  // Filtro activo
  document.querySelectorAll('.chip').forEach((chip) =>
    chip.setAttribute('aria-pressed', chip.dataset.filtro === filtro));

  // Tareas que se ven según el filtro, ya ordenadas
  const visibles = ordenar(tareas.filter((t) =>
    filtro === 'todas' || (filtro === 'pendientes' ? !t.hecha : t.hecha)));

  $('#lista').innerHTML = visibles.map((t) => {
    // Etiquetas pequeñas debajo del título
    const etiquetas = [];
    if (t.prioridad) {
      etiquetas.push(`<span class="tag ${t.prioridad}"><i class="dot"></i>${IMPORTANCIA[t.prioridad].nombre}</span>`);
    }
    if (t.fecha) {
      const f = etiquetaFecha(t);
      etiquetas.push(`<span class="tag ${f.clase}">${icono.calendario}${limpiar(f.texto)}</span>`);
    }
    if (t.subtareas.length) {
      const hechas = t.subtareas.filter((s) => s.hecha).length;
      etiquetas.push(`<span class="tag">${icono.subtareas}${hechas}/${t.subtareas.length}</span>`);
    }
    if (t.desc.trim()) etiquetas.push(`<span class="tag" title="Tiene descripción">${icono.nota}Nota</span>`);

    return `
    <li class="item ${t.hecha ? 'done' : ''} ${t.id === recien ? 'nuevo' : ''}" data-id="${t.id}">
      <input type="checkbox" class="check" ${t.hecha ? 'checked' : ''} aria-label="Marcar ${limpiar(t.texto)}">
      <button class="abrir" aria-label="Ver detalles de ${limpiar(t.texto)}">
        <span class="cuerpo">
          <span class="txt">${limpiar(t.texto)}</span>
          ${etiquetas.length ? `<span class="meta">${etiquetas.join('')}</span>` : ''}
        </span>
        ${icono.flecha}
      </button>
    </li>`;
  }).join('');
  recien = null;

  // Mensaje cuando la lista está vacía
  const vacio = $('#vacio');
  if (visibles.length === 0) {
    vacio.hidden = false;
    if (tareas.length === 0) vacio.innerHTML = '<strong>Empieza tu lista</strong>Escribe arriba tu primera tarea y presiona el botón +.';
    else if (filtro === 'pendientes') vacio.innerHTML = '<strong>¡Todo listo!</strong>No tienes tareas pendientes.';
    else vacio.innerHTML = '<strong>Nada completado aún</strong>Marca la casilla de una tarea para verla aquí.';
  } else {
    vacio.hidden = true;
  }

  guardar();
}

// ---------- Panel de detalles ----------
const panel = $('#panel');

function abrirPanel(id) {
  const t = buscar(id);
  if (!t) return;
  abierta = id;
  $('#pTexto').value = t.texto;
  $('#pDesc').value = t.desc;
  descAlAbrir = t.desc;
  $('#pFecha').value = t.fecha;
  document.querySelectorAll('input[name=prioridad]').forEach((r) => { r.checked = r.value === t.prioridad; });
  $('#pNuevaSub').value = '';
  dibujarSubtareas();
  registrar('detalles_abiertos');
  if (panel.showModal) panel.showModal(); else panel.setAttribute('open', '');
  $('#pTexto').focus();
}

function cerrarPanel() {
  if (panel.close) panel.close(); else { panel.removeAttribute('open'); alCerrar(); }
}

// Al cerrar el panel se vuelve a dibujar la lista
function alCerrar() {
  const t = buscar(abierta);
  if (t && t.desc !== descAlAbrir && t.desc.trim()) registrar('descripcion_agregada');
  abierta = null;
  dibujar();
}

function dibujarSubtareas() {
  const t = buscar(abierta);
  if (!t) return;
  const hechas = t.subtareas.filter((s) => s.hecha).length;
  $('#pSubProg').textContent = t.subtareas.length ? `${hechas} de ${t.subtareas.length}` : '';
  $('#pSubs').innerHTML = t.subtareas.map((s) => `
    <li class="sub ${s.hecha ? 'hecha' : ''}" data-sub="${s.id}">
      <input type="checkbox" class="check" ${s.hecha ? 'checked' : ''} aria-label="Marcar subtarea ${limpiar(s.texto)}">
      <input class="subTxt" value="${limpiar(s.texto)}" maxlength="140" aria-label="Editar subtarea">
      <button class="ico borrarSub" type="button" aria-label="Eliminar subtarea ${limpiar(s.texto)}">${icono.x}</button>
    </li>`).join('');
}

function agregarSubtarea() {
  const t = buscar(abierta);
  const campo = $('#pNuevaSub');
  const texto = campo.value.trim();
  if (!t || !texto) { campo.focus(); return; }
  t.subtareas.push({ id: nuevoId(), texto, hecha: false });
  registrar('subtarea_agregada');
  campo.value = '';
  dibujarSubtareas();
  guardar();
  campo.focus();
}

// ---------- Aviso con "Deshacer" ----------
function avisar(mensaje, datos) {
  respaldo = datos;
  $('#avisoTexto').textContent = mensaje;
  $('#aviso').classList.add('show');
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { $('#aviso').classList.remove('show'); respaldo = null; }, 5000);
}

// ---------- Acciones ----------
function agregar(texto) {
  const nueva = normalizar({ texto });
  tareas.push(nueva);
  recien = nueva.id;
  registrar('tarea_agregada', { total_tareas: tareas.length });
  if (filtro === 'completadas') filtro = 'todas';
  dibujar();
}

function eliminar(id) {
  const i = tareas.findIndex((t) => t.id === id);
  if (i < 0) return;
  const [tarea] = tareas.splice(i, 1);
  registrar('tarea_eliminada');
  dibujar();
  avisar('Tarea eliminada', { tipo: 'una', tarea, i });
}

// ---------- Eventos de la lista ----------

// Agregar
$('#formAgregar').addEventListener('submit', (e) => {
  e.preventDefault();
  const campo = $('#nuevaTarea');
  const texto = campo.value.trim();
  if (!texto) {
    // Si está vacío, sacude el campo para avisar
    const form = $('#formAgregar');
    form.classList.remove('error'); void form.offsetWidth; form.classList.add('error');
    campo.focus();
    return;
  }
  agregar(texto);
  campo.value = '';
  campo.focus();
});

// Filtros
document.querySelector('.filters').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  filtro = chip.dataset.filtro;
  registrar('filtro_cambiado', { filtro });
  dibujar();
});

// Orden
$('#orden').addEventListener('change', (e) => {
  orden = e.target.value;
  registrar('orden_cambiado', { orden });
  dibujar();
});

const lista = $('#lista');

// Marcar / desmarcar
lista.addEventListener('change', (e) => {
  if (!e.target.classList.contains('check')) return;
  const tarea = buscar(e.target.closest('.item').dataset.id);
  if (tarea) {
    tarea.hecha = e.target.checked;
    registrar(tarea.hecha ? 'tarea_completada' : 'tarea_desmarcada');
    dibujar();
  }
});

// Tocar una tarea abre sus detalles
lista.addEventListener('click', (e) => {
  const boton = e.target.closest('.abrir');
  if (boton) abrirPanel(boton.closest('.item').dataset.id);
});

// Borrar todas las completadas
$('#borrarCompletadas').addEventListener('click', () => {
  const borradas = tareas.map((tarea, i) => ({ tarea, i })).filter((x) => x.tarea.hecha);
  if (!borradas.length) return;
  tareas = tareas.filter((t) => !t.hecha);
  registrar('completadas_borradas', { cantidad: borradas.length });
  dibujar();
  avisar(borradas.length === 1 ? '1 tarea borrada' : borradas.length + ' tareas borradas', { tipo: 'varias', borradas });
});

// Deshacer
$('#deshacer').addEventListener('click', () => {
  if (!respaldo) return;
  if (respaldo.tipo === 'una') tareas.splice(respaldo.i, 0, respaldo.tarea);
  else respaldo.borradas.forEach((x) => tareas.splice(x.i, 0, x.tarea));
  respaldo = null;
  registrar('deshacer_usado');
  $('#aviso').classList.remove('show');
  dibujar();
});

// ---------- Eventos del panel ----------
// Los cambios se guardan al momento, sin botón "Guardar"

$('#pTexto').addEventListener('input', (e) => {
  const t = buscar(abierta);
  if (t && e.target.value.trim()) { t.texto = e.target.value.trim(); guardar(); }
});

$('#pDesc').addEventListener('input', (e) => {
  const t = buscar(abierta);
  if (t) { t.desc = e.target.value; guardar(); }
});

$('#pPrioridad').addEventListener('change', (e) => {
  const t = buscar(abierta);
  if (t) { t.prioridad = e.target.value; registrar('importancia_asignada', { importancia: t.prioridad || 'ninguna' }); guardar(); }
});

$('#pFecha').addEventListener('change', (e) => {
  const t = buscar(abierta);
  if (t) { t.fecha = e.target.value; if (t.fecha) registrar('fecha_asignada'); guardar(); }
});

$('#quitarFecha').addEventListener('click', () => {
  const t = buscar(abierta);
  if (t) { t.fecha = ''; $('#pFecha').value = ''; guardar(); }
});

// Subtareas: agregar
$('#agregarSub').addEventListener('click', agregarSubtarea);
$('#pNuevaSub').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); agregarSubtarea(); }
});

// Subtareas: marcar o cambiar texto
$('#pSubs').addEventListener('change', (e) => {
  const t = buscar(abierta);
  const fila = e.target.closest('.sub');
  if (!t || !fila) return;
  const s = t.subtareas.find((x) => x.id === fila.dataset.sub);
  if (!s) return;
  if (e.target.classList.contains('check')) {
    s.hecha = e.target.checked;
    dibujarSubtareas();
  } else if (e.target.classList.contains('subTxt')) {
    const texto = e.target.value.trim();
    if (texto) s.texto = texto; else e.target.value = s.texto;
  }
  guardar();
});

// Subtareas: eliminar
$('#pSubs').addEventListener('click', (e) => {
  const boton = e.target.closest('.borrarSub');
  const t = buscar(abierta);
  if (!boton || !t) return;
  const id = boton.closest('.sub').dataset.sub;
  t.subtareas = t.subtareas.filter((s) => s.id !== id);
  dibujarSubtareas();
  guardar();
});

// Eliminar la tarea completa
$('#eliminarTarea').addEventListener('click', () => {
  const id = abierta;
  cerrarPanel();
  eliminar(id);
});

// Cerrar el panel
$('#listo').addEventListener('click', cerrarPanel);
$('#cerrarPanel').addEventListener('click', cerrarPanel);
panel.addEventListener('close', alCerrar);
// Tocar fuera del panel también lo cierra
panel.addEventListener('click', (e) => { if (e.target === panel) cerrarPanel(); });

// ---------- Arrancar ----------
cargar();
dibujar();
