const Datos = (function () {
  const LLAVE = 'asistencia_sistema_v1';
  const vacio = () => ({ usuarios: [], materias: [], asistencia: [], lecciones: [], notas: [] });
  let estado = vacio();

  function cargar() {
    try {
      estado = Object.assign(vacio(), JSON.parse(localStorage.getItem(LLAVE)) || {});
    } catch (e) {
      estado = vacio();
    }
  }

  function guardar() {
    localStorage.setItem(LLAVE, JSON.stringify(estado));
  }

  function nuevoId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  async function cifrar(usuario, clave) {
    const texto = usuario + ':' + clave;
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 5381;
    for (const c of texto) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
    return 'f' + h;
  }

  cargar();

  return {
    get e() { return estado; },
    guardar,
    nuevoId,
    cifrar,
    exportar() { return JSON.stringify(estado, null, 2); },
    reemplazar(datos) {
      estado = Object.assign(vacio(), datos);
      guardar();
    }
  };
})();
