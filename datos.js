import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
  onAuthStateChanged, updatePassword, reauthenticateWithCredential, EmailAuthProvider
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore, collection, getDocs, getDoc, setDoc, deleteDoc, doc, writeBatch
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const COLECCIONES = ['usuarios', 'materias', 'asistencia', 'lecciones'];
const estado = { usuarios: [], materias: [], asistencia: [], lecciones: [] };
let base = { usuarios: new Map(), materias: new Map(), asistencia: new Map(), lecciones: new Map() };

const correoLegado = cedula => cedula + '@asistencia.local';
const correoNuevo = cedula => cedula + '.' + Math.random().toString(36).slice(2, 8) + '@asistencia.local';

function traducir(err) {
  const c = err && (err.code || '');
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return 'Cédula o clave incorrectas';
  if (/email-already-in-use/.test(c)) return 'Esa cédula ya tiene una cuenta';
  if (/weak-password/.test(c)) return 'La clave debe tener al menos 6 caracteres';
  if (/network-request-failed/.test(c)) return 'Sin conexión a internet';
  if (/too-many-requests/.test(c)) return 'Demasiados intentos, espera unos minutos';
  if (/permission-denied/.test(c)) return 'No tienes permiso para hacer eso';
  return (err && err.message) || 'Ocurrió un error';
}

async function cargar() {
  await Promise.all(COLECCIONES.map(async nombre => {
    const snap = await getDocs(collection(db, nombre));
    estado[nombre] = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    base[nombre] = new Map(estado[nombre].map(x => [x.id, JSON.stringify(x)]));
  }));
}

async function guardar() {
  const ops = [];
  for (const nombre of COLECCIONES) {
    const ahora = new Map(estado[nombre].map(x => [x.id, JSON.stringify(x)]));
    ahora.forEach((json, id) => {
      if (base[nombre].get(id) !== json) ops.push(['set', nombre, id, JSON.parse(json)]);
    });
    base[nombre].forEach((json, id) => {
      if (!ahora.has(id)) ops.push(['del', nombre, id]);
    });
    base[nombre] = ahora;
  }
  try {
    for (let i = 0; i < ops.length; i += 400) {
      const lote = writeBatch(db);
      ops.slice(i, i + 400).forEach(([tipo, nombre, id, datos]) => {
        if (tipo === 'set') lote.set(doc(db, nombre, id), datos);
        else lote.delete(doc(db, nombre, id));
      });
      await lote.commit();
    }
  } catch (err) {
    await cargar().catch(() => {});
    if (api.alError) api.alError(traducir(err));
  }
}

const perfilLocal = id => estado.usuarios.find(u => u.id === id) || null;

const api = {
  get e() { return estado; },
  alError: null,
  guardar,
  cargar,
  nuevoId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },

  async inicializado() {
    const s = await getDoc(doc(db, 'config', 'inicio'));
    return s.exists();
  },

  async crearAdmin(nombre, cedula, clave) {
    try {
      const correoAcceso = correoNuevo(cedula);
      const cred = await createUserWithEmailAndPassword(auth, correoAcceso, clave);
      const perfil = { id: cred.user.uid, rol: 'admin', cedula, nombre };
      const lote = writeBatch(db);
      lote.set(doc(db, 'usuarios', perfil.id), perfil);
      lote.set(doc(db, 'accesos', cedula), { correo: correoAcceso });
      lote.set(doc(db, 'config', 'inicio'), { creado: true });
      await lote.commit();
      await cargar();
      return perfilLocal(perfil.id);
    } catch (err) {
      throw new Error(traducir(err));
    }
  },

  async entrar(cedula, clave) {
    try {
      const acceso = await getDoc(doc(db, 'accesos', cedula));
      const correoAcceso = acceso.exists() ? acceso.data().correo : correoLegado(cedula);
      const cred = await signInWithEmailAndPassword(auth, correoAcceso, clave);
      const s = await getDoc(doc(db, 'usuarios', cred.user.uid));
      if (!s.exists()) {
        await signOut(auth);
        throw new Error('Esta cuenta ya no está habilitada. Consulta con el administrador.');
      }
      if (!acceso.exists() && s.data().cedula === cedula) {
        await setDoc(doc(db, 'accesos', cedula), { correo: correoAcceso }).catch(() => {});
      }
      await cargar();
      return perfilLocal(cred.user.uid);
    } catch (err) {
      throw new Error(traducir(err));
    }
  },

  async sesionActual() {
    return new Promise(resolver => {
      const quitar = onAuthStateChanged(auth, async user => {
        quitar();
        if (!user) return resolver(null);
        try {
          const s = await getDoc(doc(db, 'usuarios', user.uid));
          if (!s.exists()) { await signOut(auth); return resolver(null); }
          await cargar();
          resolver(perfilLocal(user.uid));
        } catch (err) {
          resolver(null);
        }
      });
    });
  },

  async salir() { await signOut(auth); },

  async crearUsuario(d) {
    const secundaria = initializeApp(firebaseConfig, 'secundaria' + Date.now());
    try {
      const ocupada = estado.usuarios.some(u => u.cedula === d.cedula)
        || (await getDoc(doc(db, 'accesos', d.cedula))).exists();
      if (ocupada) throw new Error('Esa cédula ya está registrada');
      const correoAcceso = correoNuevo(d.cedula);
      const cred = await createUserWithEmailAndPassword(getAuth(secundaria), correoAcceso, d.clave);
      const u = { id: cred.user.uid, rol: d.rol, cedula: d.cedula, nombre: d.nombre };
      if (d.curso) u.curso = d.curso;
      const lote = writeBatch(db);
      lote.set(doc(db, 'usuarios', u.id), u);
      lote.set(doc(db, 'accesos', d.cedula), { correo: correoAcceso });
      await lote.commit();
      estado.usuarios.push(u);
      base.usuarios.set(u.id, JSON.stringify(u));
      return u;
    } catch (err) {
      throw new Error(traducir(err));
    } finally {
      await signOut(getAuth(secundaria)).catch(() => {});
      await deleteApp(secundaria).catch(() => {});
    }
  },

  async borrarAcceso(cedula) {
    await deleteDoc(doc(db, 'accesos', cedula)).catch(() => {});
  },

  async cambiarClave(vieja, nueva) {
    try {
      const u = auth.currentUser;
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, vieja));
      await updatePassword(u, nueva);
    } catch (err) {
      throw new Error(traducir(err));
    }
  },

  exportar() { return JSON.stringify(estado, null, 2); }
};

window.Datos = api;
