const $ = (s, b = document) => b.querySelector(s);
const $$ = (s, b = document) => Array.from(b.querySelectorAll(s));
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const raiz = $('#app');
const ROLES = { admin: 'Administrador', docente: 'Docente', estudiante: 'Estudiante' };
const MENUS = {
  admin: [['usuarios', 'Usuarios'], ['materias', 'Materias'], ['respaldo', 'Informes'], ['cuenta', 'Mi cuenta']],
  docente: [['asistencia', 'Asistencia'], ['lecciones', 'Lecciones y notas'], ['cuenta', 'Mi cuenta']],
  estudiante: [['resumen', 'Mi asistencia'], ['lecciones', 'Lecciones y notas'], ['boleta', 'Boleta final'], ['cuenta', 'Mi cuenta']]
};

let actual = null;
let vista = '';
const sel = { materia: '', fecha: '' };

const hoy = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
const normalizar = t => t.trim().replace(/\s+/g, ' ').toUpperCase();
const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');
const fmt = n => (n == null ? '-' : n.toFixed(2));
const promedio = lista => {
  const v = lista.filter(n => n !== '' && n != null && !isNaN(n)).map(Number);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

function avisar(texto, error) {
  const a = $('#aviso');
  a.textContent = texto;
  a.className = 'aviso visible' + (error ? ' error' : '');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => { a.className = 'aviso'; }, 3200);
}

function materiasDe(u) {
  const todas = Datos.e.materias;
  if (u.rol === 'docente') return todas.filter(m => m.docenteId === u.id);
  if (u.rol === 'estudiante') return todas.filter(m => m.curso === u.curso);
  return todas;
}
const estudiantesDe = m => Datos.e.usuarios.filter(u => u.rol === 'estudiante' && u.curso === m.curso).sort(porNombre);
const nombreMateria = id => { const m = Datos.e.materias.find(x => x.id === id); return m ? m.nombre : '-'; };
const notasDe = (materiaId, estudianteId) =>
  Datos.e.lecciones
    .filter(l => l.materiaId === materiaId && l.notas && l.notas[estudianteId] != null)
    .map(l => l.notas[estudianteId]);

function estadoNota(p, completo) {
  if (p == null || !completo) return ['En curso', ''];
  if (p >= 7) return ['Aprobado', 'ok'];
  if (p >= 4) return ['Supletorio', 'just'];
  return ['Reprobado', 'mal'];
}

Datos.alError = mensaje => avisar(mensaje, true);

async function iniciar() {
  const u = await Datos.sesionActual();
  if (!u) return pantallaAcceso();
  entrar(u);
}

function entrar(u) {
  actual = u;
  vista = MENUS[u.rol][0][0];
  marco();
}

async function salir() {
  await Datos.salir();
  actual = null;
  pantallaAcceso();
}

async function pantallaAcceso() {
  raiz.innerHTML = '<p style="padding:1.2rem">Cargando...</p>';
  let primero = false;
  try {
    primero = !(await Datos.inicializado());
  } catch (err) {
    raiz.innerHTML = `<section class="tarjeta" style="margin:1rem"><p class="vacio">No se pudo conectar con Firebase. Revisa tu internet y que la base de datos esté creada.<br><small>${esc(err.message)}</small></p></section>`;
    return;
  }
  raiz.innerHTML = `<main class="acceso"><form id="formAcceso" class="tarjeta">
    <h1>Control de Asistencia</h1>
    <p class="sub">${primero ? 'Primer uso: crea la cuenta del administrador.' : 'Ingresa con tu cédula y tu clave.'}</p>
    ${primero ? '<label>Nombre completo<input name="nombre" required></label>' : ''}
    <label>Cédula<input name="cedula" inputmode="numeric" pattern="[0-9]{6,13}" title="Solo números, de 6 a 13 dígitos" required></label>
    <label>Clave<input name="clave" type="password" minlength="6" required></label>
    ${primero ? '<label>Repetir clave<input name="clave2" type="password" minlength="6" required></label>' : ''}
    <button class="boton">${primero ? 'Crear administrador' : 'Ingresar'}</button>
  </form></main>`;

  $('#formAcceso').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const cedula = f.get('cedula').trim();
    const clave = f.get('clave');
    try {
      if (primero) {
        if (clave !== f.get('clave2')) return avisar('Las claves no coinciden', true);
        entrar(await Datos.crearAdmin(f.get('nombre').trim(), cedula, clave));
      } else {
        entrar(await Datos.entrar(cedula, clave));
      }
    } catch (err) {
      avisar(err.message, true);
    }
  });
}

function marco() {
  const menu = MENUS[actual.rol].map(([k, t]) => `<button data-vista="${k}" class="${k === vista ? 'activo' : ''}">${t}</button>`).join('');
  raiz.innerHTML = `<header class="barra">
    <div><strong>Control de Asistencia</strong><span>${esc(actual.nombre)} · ${ROLES[actual.rol]}</span></div>
    <button id="salir" class="boton claro">Salir</button></header>
    <nav class="menu">${menu}</nav><main id="contenido" class="contenido"></main>`;
  $('#salir').onclick = salir;
  $$('.menu button').forEach(b => b.onclick = async () => {
    vista = b.dataset.vista;
    await Datos.cargar().catch(() => {});
    marco();
  });
  VISTAS[vista]();
}

function sinDatos(texto) {
  $('#contenido').innerHTML = `<section class="tarjeta"><p class="vacio">${texto}</p></section>`;
}

function vistaUsuarios() {
  const e = Datos.e;
  const lista = e.usuarios.slice().sort((a, b) => a.rol.localeCompare(b.rol) || porNombre(a, b));
  $('#contenido').innerHTML = `<section class="tarjeta"><h2>Nuevo usuario</h2>
    <form id="formUsuario" class="rejilla">
      <label>Tipo<select name="rol"><option value="estudiante">Estudiante</option><option value="docente">Docente</option><option value="admin">Administrador</option></select></label>
      <label>Cédula (será su usuario)<input name="cedula" inputmode="numeric" pattern="[0-9]{6,13}" required></label>
      <label class="ancho">Nombre completo<input name="nombre" required></label>
      <label id="campoCurso">Curso<input name="curso" placeholder="Ej: 3RO BT A"></label>
      <label>Clave inicial<input name="clave" minlength="6" required></label>
      <div class="ancho"><button class="boton">Crear usuario</button></div>
    </form></section>
    <section class="tarjeta"><h2>Usuarios registrados (${lista.length})</h2><div class="tabla"><table>
    <thead><tr><th>Nombre</th><th>Cédula</th><th>Tipo</th><th>Curso</th><th></th></tr></thead><tbody>
    ${lista.map(u => `<tr><td>${esc(u.nombre)}</td><td>${esc(u.cedula)}</td><td>${ROLES[u.rol]}</td><td>${esc(u.curso || '-')}</td>
      <td class="acciones">${u.id !== actual.id ? `<button class="mini peligro" data-borrar="${u.id}">Borrar</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div></section>`;

  const form = $('#formUsuario');
  const alternarCurso = () => { $('#campoCurso').style.display = form.elements.rol.value === 'estudiante' ? '' : 'none'; };
  form.elements.rol.onchange = alternarCurso;
  alternarCurso();

  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = new FormData(form);
    const rol = f.get('rol');
    const datos = {
      rol,
      cedula: f.get('cedula').trim(),
      nombre: f.get('nombre').trim(),
      clave: f.get('clave'),
      curso: rol === 'estudiante' ? normalizar(f.get('curso')) : ''
    };
    if (rol === 'estudiante' && !datos.curso) return avisar('Escribe el curso del estudiante', true);
    try {
      await Datos.crearUsuario(datos);
      avisar('Usuario creado');
      vistaUsuarios();
    } catch (err) {
      avisar(err.message, true);
    }
  });

  $$('[data-borrar]').forEach(b => b.onclick = () => {
    if (!confirm('¿Eliminar este usuario y sus registros?')) return;
    const id = b.dataset.borrar;
    const borrado = e.usuarios.find(u => u.id === id);
    if (borrado) Datos.borrarAcceso(borrado.cedula);
    e.usuarios = e.usuarios.filter(u => u.id !== id);
    e.asistencia = e.asistencia.filter(a => a.estudianteId !== id);
    e.lecciones.forEach(l => { if (l.notas) delete l.notas[id]; });
    e.materias.forEach(m => { if (m.docenteId === id) m.docenteId = ''; });
    Datos.guardar();
    vistaUsuarios();
  });
}

function vistaMaterias() {
  const e = Datos.e;
  const docentes = e.usuarios.filter(u => u.rol === 'docente').sort(porNombre);
  const nombreDocente = id => (e.usuarios.find(u => u.id === id) || { nombre: 'Sin asignar' }).nombre;
  $('#contenido').innerHTML = `<section class="tarjeta"><h2>Nueva materia</h2>
    <form id="formMateria" class="rejilla">
      <label>Materia<input name="nombre" required></label>
      <label>Curso<input name="curso" placeholder="Ej: 3RO BT A" required></label>
      <label class="ancho">Docente<select name="docente" required>
        ${docentes.length ? docentes.map(d => `<option value="${d.id}">${esc(d.nombre)}</option>`).join('') : '<option value="">Primero crea un docente</option>'}
      </select></label>
      <div class="ancho"><button class="boton">Guardar materia</button></div>
    </form></section>
    <section class="tarjeta"><h2>Materias (${e.materias.length})</h2>
    ${e.materias.length ? `<div class="tabla"><table><thead><tr><th>Materia</th><th>Curso</th><th>Docente</th><th></th></tr></thead><tbody>
      ${e.materias.map(m => `<tr><td>${esc(m.nombre)}</td><td>${esc(m.curso)}</td><td>${esc(nombreDocente(m.docenteId))}</td>
      <td><button class="mini peligro" data-borrar="${m.id}">Borrar</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="vacio">Aún no hay materias.</p>'}
    </section>`;

  $('#formMateria').addEventListener('submit', ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    if (!f.get('docente')) return avisar('Crea un docente antes de registrar materias', true);
    e.materias.push({ id: Datos.nuevoId(), nombre: f.get('nombre').trim(), curso: normalizar(f.get('curso')), docenteId: f.get('docente') });
    Datos.guardar();
    avisar('Materia guardada');
    vistaMaterias();
  });

  $$('[data-borrar]').forEach(b => b.onclick = () => {
    if (!confirm('¿Eliminar la materia con su asistencia, lecciones y notas?')) return;
    const id = b.dataset.borrar;
    e.materias = e.materias.filter(m => m.id !== id);
    e.asistencia = e.asistencia.filter(a => a.materiaId !== id);
    e.lecciones = e.lecciones.filter(l => l.materiaId !== id);
    Datos.guardar();
    vistaMaterias();
  });
}

function datosInforme() {
  const e = Datos.e;
  const persona = id => e.usuarios.find(u => u.id === id) || { nombre: '(eliminado)', cedula: '' };
  const materia = id => e.materias.find(m => m.id === id) || { nombre: '(eliminada)', curso: '' };
  const estados = { P: 'Presente', F: 'Falta', J: 'Justificada' };

  const usuarios = e.usuarios.slice()
    .sort((a, b) => a.rol.localeCompare(b.rol) || porNombre(a, b))
    .map(u => [u.nombre, u.cedula, ROLES[u.rol], u.curso || '']);

  const asistencia = e.asistencia.slice()
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || materia(a.materiaId).nombre.localeCompare(materia(b.materiaId).nombre, 'es'))
    .map(a => {
      const m = materia(a.materiaId);
      const u = persona(a.estudianteId);
      return [a.fecha, m.curso, m.nombre, u.nombre, u.cedula, estados[a.estado] || a.estado];
    });

  const notas = [];
  e.lecciones.slice().sort((a, b) => b.fecha.localeCompare(a.fecha)).forEach(l => {
    const m = materia(l.materiaId);
    Object.keys(l.notas || {}).forEach(id => {
      notas.push([m.nombre, m.curso, l.titulo, l.fecha, persona(id).nombre, Number(l.notas[id]).toFixed(2)]);
    });
  });

  const resultados = [];
  e.materias.forEach(m => estudiantesDe(m).forEach(u => {
    const p = promedio(notasDe(m.id, u.id));
    resultados.push([m.nombre, m.curso, u.nombre, p == null ? '-' : p.toFixed(2), p == null ? 'Sin notas' : estadoNota(p, true)[0]]);
  }));

  return [
    { clave: 'usuarios', titulo: 'Usuarios', cols: ['Nombre', 'Cédula', 'Tipo', 'Curso'], filas: usuarios },
    { clave: 'asistencia', titulo: 'Asistencia', cols: ['Fecha', 'Curso', 'Materia', 'Estudiante', 'Cédula', 'Estado'], filas: asistencia },
    { clave: 'notas', titulo: 'Notas por lección', cols: ['Materia', 'Curso', 'Lección', 'Fecha', 'Estudiante', 'Nota'], filas: notas },
    { clave: 'resultados', titulo: 'Resultados finales', cols: ['Materia', 'Curso', 'Estudiante', 'Promedio', 'Estado'], filas: resultados }
  ];
}

function descargarCSV(nombre, cols, filas) {
  const celda = v => {
    let s = String(v == null ? '' : v);
    if (/^[=+@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const texto = '\uFEFF' + [cols].concat(filas).map(f => f.map(celda).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre + '-' + hoy() + '.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function vistaRespaldo() {
  const tablas = datosInforme();
  $('#contenido').innerHTML = `<section class="tarjeta"><h2>Informes de los datos</h2>
    <p>La información está guardada en línea y se comparte entre todos los dispositivos. Aquí puedes ver el informe completo, descargar cada tabla para abrirla en Excel o imprimirla y guardarla en PDF.</p>
    <button class="boton noimprimir" onclick="window.print()">Imprimir o guardar como PDF</button></section>
    ${tablas.map((t, i) => `<section class="tarjeta"><h2>${t.titulo} (${t.filas.length})</h2>
      <p class="noimprimir"><button class="mini" data-csv="${i}">Descargar para Excel</button></p>
      ${t.filas.length ? `<div class="tabla"><table><thead><tr>${t.cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>
        ${t.filas.map(f => `<tr>${f.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="vacio">Sin registros todavía.</p>'}</section>`).join('')}`;

  $$('[data-csv]').forEach(b => b.onclick = () => {
    const t = tablas[b.dataset.csv];
    descargarCSV(t.clave, t.cols, t.filas);
  });
}

function vistaCuenta() {
  $('#contenido').innerHTML = `<section class="tarjeta"><h2>Mi cuenta</h2>
    <p><strong>${esc(actual.nombre)}</strong><br>Cédula: ${esc(actual.cedula)}${actual.curso ? '<br>Curso: ' + esc(actual.curso) : ''}</p>
    <form id="formCuenta"><h2>Cambiar clave</h2>
      <label>Clave actual<input type="password" name="vieja" required></label>
      <label>Clave nueva<input type="password" name="nueva" minlength="6" required></label>
      <label>Repetir clave nueva<input type="password" name="nueva2" minlength="6" required></label>
      <button class="boton">Actualizar clave</button></form></section>`;

  $('#formCuenta').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    if (f.get('nueva') !== f.get('nueva2')) return avisar('Las claves nuevas no coinciden', true);
    try {
      await Datos.cambiarClave(f.get('vieja'), f.get('nueva'));
      ev.target.reset();
      avisar('Clave actualizada');
    } catch (err) {
      avisar(err.message, true);
    }
  });
}

function selectorMateria(ms) {
  if (!ms.some(m => m.id === sel.materia)) sel.materia = ms[0].id;
  return `<label>Materia<select id="selMateria">${ms.map(m => `<option value="${m.id}" ${m.id === sel.materia ? 'selected' : ''}>${esc(m.nombre)} - ${esc(m.curso)}</option>`).join('')}</select></label>`;
}

function vistaAsistencia() {
  const ms = materiasDe(actual);
  if (!ms.length) return sinDatos('Todavía no tienes materias asignadas. Pídele al administrador que te asigne una.');
  if (!sel.fecha) sel.fecha = hoy();
  const head = selectorMateria(ms);
  const m = ms.find(x => x.id === sel.materia);
  const alumnos = estudiantesDe(m);
  const reg = {};
  Datos.e.asistencia.filter(a => a.materiaId === m.id && a.fecha === sel.fecha).forEach(a => { reg[a.estudianteId] = a.estado; });

  $('#contenido').innerHTML = `<section class="tarjeta"><h2>Tomar asistencia</h2>
    <div class="rejilla">${head}<label>Fecha<input type="date" id="selFecha" value="${sel.fecha}" max="${hoy()}"></label></div>
    ${alumnos.length ? `<form id="formAsistencia"><ul class="lista">
      ${alumnos.map((a, i) => `<li><span>${i + 1}. ${esc(a.nombre)}</span><div class="opciones">
        ${[['P', 'Presente'], ['F', 'Falta'], ['J', 'Justificada']].map(([v, t]) => `<label class="op ${v}"><input type="radio" name="e_${a.id}" value="${v}" ${(reg[a.id] || 'P') === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}
      </div></li>`).join('')}</ul>
      <button class="boton">Guardar asistencia</button></form>` : '<p class="vacio">No hay estudiantes registrados en este curso.</p>'}
    </section>`;

  $('#selMateria').onchange = ev => { sel.materia = ev.target.value; vistaAsistencia(); };
  $('#selFecha').onchange = ev => { sel.fecha = ev.target.value || hoy(); vistaAsistencia(); };
  const form = $('#formAsistencia');
  if (form) form.addEventListener('submit', ev => {
    ev.preventDefault();
    const e = Datos.e;
    e.asistencia = e.asistencia.filter(a => !(a.materiaId === m.id && a.fecha === sel.fecha));
    alumnos.forEach(a => e.asistencia.push({ id: m.id + '_' + sel.fecha + '_' + a.id, materiaId: m.id, fecha: sel.fecha, estudianteId: a.id, estado: new FormData(form).get('e_' + a.id) }));
    Datos.guardar();
    avisar('Asistencia guardada');
  });
}

let editandoLeccion = null;

function vistaLecciones() {
  const ms = materiasDe(actual);
  if (actual.rol === 'estudiante') return leccionesEstudiante(ms);
  if (!ms.length) return sinDatos('Todavía no tienes materias asignadas. Pídele al administrador que te asigne una.');
  const e = Datos.e;
  const head = selectorMateria(ms);
  const m = ms.find(x => x.id === sel.materia);
  const alumnos = estudiantesDe(m);
  const propias = e.lecciones.filter(l => l.materiaId === m.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const previa = propias.find(l => l.id === editandoLeccion) || null;
  if (!previa) editandoLeccion = null;
  const notas = previa ? previa.notas || {} : {};

  $('#contenido').innerHTML = `<section class="tarjeta"><div class="rejilla">${head}</div></section>
    <section class="tarjeta"><h2>${previa ? 'Editar lección' : 'Nueva lección'}</h2>
    <form id="formLeccion">
      <label>Título de la lección<input name="titulo" value="${esc(previa ? previa.titulo : '')}" required></label>
      <label>Contenido (opcional)<textarea name="texto">${esc(previa ? previa.texto : '')}</textarea></label>
      ${alumnos.length ? `<div class="tabla"><table><thead><tr><th>Estudiante</th><th>Nota (0 a 10)</th></tr></thead><tbody>
        ${alumnos.map(a => `<tr><td>${esc(a.nombre)}</td><td><input type="number" min="0" max="10" step="0.01" inputmode="decimal" name="n_${a.id}" value="${notas[a.id] == null ? '' : notas[a.id]}"></td></tr>`).join('')}
        </tbody></table></div><p class="datos">Si dejas una nota vacía, el estudiante aparece como sin calificar.</p>` : '<p class="vacio">No hay estudiantes registrados en este curso.</p>'}
      <button class="boton">${previa ? 'Guardar cambios' : 'Publicar lección'}</button>
      ${previa ? '<button type="button" class="mini" id="cancelar">Cancelar</button>' : ''}
    </form></section>
    <section class="tarjeta"><h2>Lecciones publicadas (${propias.length})</h2>
    ${propias.length ? propias.map(l => `<article class="leccion"><strong>${esc(l.titulo)}</strong><br>
      <small>${esc(l.fecha)} · Promedio del curso: ${fmt(promedio(Object.values(l.notas || {})))}</small>
      ${l.texto ? `<p>${esc(l.texto)}</p>` : ''}
      <button class="mini" data-editar="${l.id}">Editar</button> <button class="mini peligro" data-borrar="${l.id}">Borrar</button></article>`).join('') : '<p class="vacio">Aún no has publicado lecciones en esta materia.</p>'}</section>`;

  $('#selMateria').onchange = ev => { sel.materia = ev.target.value; editandoLeccion = null; vistaLecciones(); };
  const cancelar = $('#cancelar');
  if (cancelar) cancelar.onclick = () => { editandoLeccion = null; vistaLecciones(); };

  $('#formLeccion').addEventListener('submit', ev => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const calif = {};
    for (const a of alumnos) {
      const v = f.get('n_' + a.id);
      if (v === null || v === '') continue;
      const n = Number(v);
      if (n < 0 || n > 10) return avisar('Las notas deben estar entre 0 y 10', true);
      calif[a.id] = n;
    }
    const datos = { titulo: f.get('titulo').trim(), texto: f.get('texto').trim(), notas: calif };
    if (previa) Object.assign(previa, datos);
    else e.lecciones.push(Object.assign({ id: Datos.nuevoId(), materiaId: m.id, fecha: hoy() }, datos));
    Datos.guardar();
    avisar(previa ? 'Lección actualizada' : 'Lección publicada');
    editandoLeccion = null;
    vistaLecciones();
  });

  $$('[data-editar]').forEach(b => b.onclick = () => {
    editandoLeccion = b.dataset.editar;
    vistaLecciones();
    window.scrollTo(0, 0);
  });
  $$('[data-borrar]').forEach(b => b.onclick = () => {
    if (!confirm('¿Borrar esta lección con sus notas?')) return;
    e.lecciones = e.lecciones.filter(l => l.id !== b.dataset.borrar);
    Datos.guardar();
    vistaLecciones();
  });
}

function leccionesEstudiante(ms) {
  if (!ms.length) return sinDatos('Aún no hay materias registradas para tu curso.');
  $('#contenido').innerHTML = ms.map(m => {
    const ls = Datos.e.lecciones.filter(l => l.materiaId === m.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const p = promedio(notasDe(m.id, actual.id));
    return `<section class="tarjeta"><h2>${esc(m.nombre)}</h2>
      <p><strong>Promedio actual: ${fmt(p)}</strong></p>
      ${ls.length ? ls.map(l => {
        const n = (l.notas || {})[actual.id];
        const clase = n == null ? '' : n >= 7 ? 'ok' : n >= 4 ? 'just' : 'mal';
        return `<article class="leccion"><strong>${esc(l.titulo)}</strong><br><small>${esc(l.fecha)}</small>
          ${l.texto ? `<p>${esc(l.texto)}</p>` : ''}
          <span class="etiqueta ${clase}">${n == null ? 'Sin calificar' : 'Tu nota: ' + Number(n).toFixed(2)}</span></article>`;
      }).join('') : '<p class="vacio">Todavía no hay lecciones publicadas.</p>'}</section>`;
  }).join('');
}

function vistaResumen() {
  const ms = materiasDe(actual);
  if (!ms.length) return sinDatos('Aún no hay materias registradas para tu curso.');
  $('#contenido').innerHTML = `<div class="resumen">${ms.map(m => {
    const regs = Datos.e.asistencia.filter(a => a.materiaId === m.id && a.estudianteId === actual.id);
    const p = regs.filter(r => r.estado === 'P').length;
    const f = regs.filter(r => r.estado === 'F');
    const j = regs.filter(r => r.estado === 'J').length;
    const pct = regs.length ? Math.round((p + j) / regs.length * 100) : null;
    return `<section class="tarjeta"><h2>${esc(m.nombre)}</h2>
      ${pct == null ? '<p class="datos">Sin registros todavía</p>' : `<strong>${pct}% de asistencia</strong>
      <div class="barra-pct"><i style="width:${pct}%"></i></div>
      <p class="datos">Presente: ${p} · Faltas: ${f.length} · Justificadas: ${j}</p>
      ${f.length ? `<p class="datos">Fechas de falta: ${f.map(x => esc(x.fecha)).sort().join(', ')}</p>` : ''}`}
    </section>`;
  }).join('')}</div>`;
}

function vistaBoleta() {
  const ms = materiasDe(actual).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (!ms.length) return sinDatos('Aún no hay materias registradas para tu curso.');
  const filas = ms.map(m => {
    const lecciones = Datos.e.lecciones
      .filter(l => l.materiaId === m.id && l.notas && l.notas[actual.id] != null)
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
    return { m, lecciones, p: promedio(lecciones.map(l => l.notas[actual.id])) };
  });
  const general = promedio(filas.filter(f => f.p != null).map(f => f.p));
  const [textoFinal, claseFinal] = estadoNota(general, true);

  $('#contenido').innerHTML = `<section class="tarjeta"><h2>Boleta final</h2>
    <p><strong>${esc(actual.nombre)}</strong><br>Curso: ${esc(actual.curso)}</p>
    <div class="tabla"><table><thead><tr><th>Materia</th><th>Lecciones calificadas</th><th>Promedio</th><th>Estado</th></tr></thead><tbody>
    ${filas.map(f => { const [txt, c] = estadoNota(f.p, true); return `<tr><td>${esc(f.m.nombre)}</td><td>${f.lecciones.length}</td><td>${fmt(f.p)}</td><td><span class="etiqueta ${c}">${txt}</span></td></tr>`; }).join('')}
    </tbody></table></div>
    <p><strong>Resultado final: ${fmt(general)}</strong> <span class="etiqueta ${claseFinal}">${textoFinal}</span></p>
    <h2>Detalle de notas</h2>
    ${filas.map(f => `<p class="datos"><strong>${esc(f.m.nombre)}:</strong> ${f.lecciones.length ? f.lecciones.map(l => esc(l.titulo) + ' (' + Number(l.notas[actual.id]).toFixed(2) + ')').join(' · ') : 'sin notas todavía'}</p>`).join('')}
    <button class="boton noimprimir" onclick="window.print()">Imprimir boleta</button></section>`;
}

const VISTAS = {
  usuarios: vistaUsuarios,
  materias: vistaMaterias,
  respaldo: vistaRespaldo,
  cuenta: vistaCuenta,
  asistencia: vistaAsistencia,
  lecciones: vistaLecciones,
  resumen: vistaResumen,
  boleta: vistaBoleta
};

iniciar();
