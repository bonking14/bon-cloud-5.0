import { lazy } from 'react';

// Después de publicar una versión nueva, una pestaña que quedó abierta pide archivos que ya
// no existen y la página quedaba en blanco. Si un módulo no carga, se recarga la página una
// vez (para bajar la versión nueva); si vuelve a fallar, el error lo muestra ErrorPagina.
const MARCA = 'boncloud-recarga';

export function recargarUnaVez() {
  try {
    if (sessionStorage.getItem(MARCA)) return false;
    sessionStorage.setItem(MARCA, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export default function cargarModulo(importar) {
  return lazy(() => importar().then(
    (m) => { try { sessionStorage.removeItem(MARCA); } catch { /* sin almacenamiento */ } return m; },
    (err) => (recargarUnaVez() ? new Promise(() => {}) : Promise.reject(err)),
  ));
}
