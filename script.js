const CLAVE = 'mis-tareas';

// Atajos para buscar elementos del HTML
const $ = (selector) => document.querySelector(selector);

// Evita que alguien escriba código HTML dentro de una tarea
const limpiar = (texto) => String(texto).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Crea un id único para cada tarea
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- Estado de la app ----------
let tareas = [];          // lista de { id, texto, hecha }
let filtro = 'todas';     // 'todas' | 'pendientes' | 'completadas'
let editando = null;      // id de la tarea que se está editando
let respaldo = null;      // lo último que se borró (para "Deshacer")
let temporizador;

// ---------- Guardar y cargar ----------
function cargar() {
  try {
    const guardadas = JSON.parse(localStorage.getItem(CLAVE));
    if (Array.isArray(guardadas)) tareas = guardadas;
  } catch (e) { /* si falla, empieza con la lista vacía */ }
}

function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(tareas)); } catch (e) {}
}

// ---------- Fecha de hoy ----------
const hoy = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
$('#fecha').textContent = hoy.charAt(0).toUpperCase() + hoy.slice(1);

// ---------- Íconos ----------
const iconoX = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>';
const iconoLapiz = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3l3 3-9 9H3v-3z"/></svg>';

// ---------- Dibujar la pantalla ----------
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

  // Filtro activo
  document.querySelectorAll('.chip').forEach((chip) =>
    chip.setAttribute('aria-pressed', chip.dataset.filtro === filtro));

  // Tareas que se ven según el filtro
  const visibles = tareas.filter((t) =>
    filtro === 'todas' || (filtro === 'pendientes' ? !t.hecha : t.hecha));

  $('#lista').innerHTML = visibles.map((t) => `
    <li class="item ${t.hecha ? 'done' : ''}" data-id="${t.id}">
      <input type="checkbox" class="check" ${t.hecha ? 'checked' : ''} aria-label="Marcar ${limpiar(t.texto)}">
      ${editando === t.id
        ? `<input class="edit" value="${limpiar(t.texto)}" maxlength="140" aria-label="Editar tarea">`
        : `<span class="txt">${limpiar(t.texto)}</span>
           <button class="ico ed" aria-label="Editar ${limpiar(t.texto)}">${iconoLapiz}</button>`}
      <button class="ico del" aria-label="Eliminar ${limpiar(t.texto)}">${iconoX}</button>
    </li>`).join('');

  // Mensaje cuando la lista está vacía
  const vacio = $('#vacio');
  if (visibles.length === 0) {
    vacio.hidden = false;
    if (tareas.length === 0) vacio.innerHTML = '<strong>Empieza tu lista</strong>Escribe arriba tu primera tarea y presiona Agregar.';
    else if (filtro === 'pendientes') vacio.innerHTML = '<strong>¡Todo listo!</strong>No tienes tareas pendientes.';
    else vacio.innerHTML = '<strong>Nada completado aún</strong>Marca la casilla de una tarea para verla aquí.';
  } else {
    vacio.hidden = true;
  }

  // Si se está editando, pone el cursor en el campo
  const campo = document.querySelector('.edit');
  if (campo) { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); }

  guardar();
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
  tareas.unshift({ id: nuevoId(), texto, hecha: false });
  if (filtro === 'completadas') filtro = 'todas';
  dibujar();
}

function eliminar(id) {
  const i = tareas.findIndex((t) => t.id === id);
  if (i < 0) return;
  const [tarea] = tareas.splice(i, 1);
  editando = null;
  dibujar();
  avisar('Tarea eliminada', { tipo: 'una', tarea, i });
}

function guardarEdicion(id, texto) {
  editando = null;
  texto = texto.trim();
  if (!texto) return eliminar(id); // si la deja vacía, se borra (y se puede deshacer)
  const tarea = tareas.find((t) => t.id === id);
  if (tarea) tarea.texto = texto;
  dibujar();
}

// ---------- Eventos ----------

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
  editando = null;
  dibujar();
});

const lista = $('#lista');

// Marcar / desmarcar
lista.addEventListener('change', (e) => {
  if (!e.target.classList.contains('check')) return;
  const tarea = tareas.find((t) => t.id === e.target.closest('.item').dataset.id);
  if (tarea) { tarea.hecha = e.target.checked; dibujar(); }
});

// Botones de editar y eliminar
lista.addEventListener('click', (e) => {
  const item = e.target.closest('.item');
  if (!item) return;
  if (e.target.closest('.del')) eliminar(item.dataset.id);
  else if (e.target.closest('.ed')) { editando = item.dataset.id; dibujar(); }
});

// Doble clic en el texto para editar
lista.addEventListener('dblclick', (e) => {
  const item = e.target.closest('.item');
  if (item && e.target.closest('.txt')) { editando = item.dataset.id; dibujar(); }
});

// Enter guarda, Esc cancela
lista.addEventListener('keydown', (e) => {
  if (!e.target.classList.contains('edit')) return;
  if (e.key === 'Enter') guardarEdicion(e.target.closest('.item').dataset.id, e.target.value);
  if (e.key === 'Escape') { editando = null; dibujar(); }
});

// Si sale del campo de edición, también guarda
lista.addEventListener('focusout', (e) => {
  if (e.target.classList.contains('edit') && editando) {
    guardarEdicion(e.target.closest('.item').dataset.id, e.target.value);
  }
});

// Borrar todas las completadas
$('#borrarCompletadas').addEventListener('click', () => {
  const borradas = tareas.map((tarea, i) => ({ tarea, i })).filter((x) => x.tarea.hecha);
  if (!borradas.length) return;
  tareas = tareas.filter((t) => !t.hecha);
  dibujar();
  avisar(borradas.length === 1 ? '1 tarea borrada' : borradas.length + ' tareas borradas', { tipo: 'varias', borradas });
});

// Deshacer
$('#deshacer').addEventListener('click', () => {
  if (!respaldo) return;
  if (respaldo.tipo === 'una') tareas.splice(respaldo.i, 0, respaldo.tarea);
  else respaldo.borradas.forEach((x) => tareas.splice(x.i, 0, x.tarea));
  respaldo = null;
  $('#aviso').classList.remove('show');
  dibujar();
});

// ---------- Arrancar ----------
cargar();
dibujar();
