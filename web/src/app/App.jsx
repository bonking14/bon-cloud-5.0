import { Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext.jsx';
import ProtectedRoute from '../auth/ProtectedRoute.jsx';
import { ProgresoProvider } from '../hooks/ProgresoContext.jsx';
import { ToastProvider } from '../components/Toast.jsx';
import Layout from './Layout.jsx';
import cargarModulo from './cargarModulo.js';
import ErrorPagina from './ErrorPagina.jsx';
import Landing from '../features/landing/Landing.jsx';

// Cada módulo se descarga solo cuando se abre
const Dashboard = cargarModulo(() => import('../features/dashboard/Dashboard.jsx'));
const Importacion = cargarModulo(() => import('../features/importacion/Importacion.jsx'));
const Exportacion = cargarModulo(() => import('../features/exportacion/Exportacion.jsx'));
const VistosBuenos = cargarModulo(() => import('../features/vistos-buenos/VistosBuenos.jsx'));
const Incoterms = cargarModulo(() => import('../features/incoterms/Incoterms.jsx'));
const Subpartidas = cargarModulo(() => import('../features/subpartidas/Subpartidas.jsx'));
const Formularios = cargarModulo(() => import('../features/formularios/Formularios.jsx'));
const Glosario = cargarModulo(() => import('../features/glosario/Glosario.jsx'));
const Curso = cargarModulo(() => import('../features/curso/Curso.jsx'));
const Simulador = cargarModulo(() => import('../features/simulador/Simulador.jsx'));
const SigloXXII = cargarModulo(() => import('../features/sigloxxii/SigloXXII.jsx'));
const Perfil = cargarModulo(() => import('../features/cuenta/Perfil.jsx'));
const Legal = cargarModulo(() => import('../features/legal/Legal.jsx'));
const Examenes = cargarModulo(() => import('../features/examen/Examenes.jsx'));
const Verificar = cargarModulo(() => import('../features/examen/Verificar.jsx'));
const Grupos = cargarModulo(() => import('../features/grupos/Grupos.jsx'));
const PanelGrupo = cargarModulo(() => import('../features/grupos/PanelGrupo.jsx'));
const Instituciones = cargarModulo(() => import('../features/cuenta/Instituciones.jsx'));
const AdminUsuarios = cargarModulo(() => import('../features/cuenta/AdminUsuarios.jsx'));
const Restablecer = cargarModulo(() => import('../features/cuenta/Restablecer.jsx'));
const VerificarCorreo = cargarModulo(() => import('../features/cuenta/VerificarCorreo.jsx'));

// HashRouter: GitHub Pages no sabe reescribir rutas, así recargar /#/glosario no da 404
export default function App() {
  return (
    <ErrorPagina>
    <AuthProvider>
      <ProgresoProvider>
        <ToastProvider>
          <HashRouter>
            <Routes>
              <Route path="/" element={<Landing />} />
              {/* Páginas que abren los enlaces de los correos: no piden sesión */}
              <Route path="/restablecer" element={<Suspense fallback={null}><Restablecer /></Suspense>} />
              <Route path="/terminos" element={<Suspense fallback={null}><Legal documento="terminos" /></Suspense>} />
              <Route path="/privacidad" element={<Suspense fallback={null}><Legal documento="privacidad" /></Suspense>} />
              <Route path="/verificar" element={<Suspense fallback={null}><Verificar /></Suspense>} />
              <Route path="/verificar/:codigo" element={<Suspense fallback={null}><Verificar /></Suspense>} />
              <Route path="/verificar-correo" element={<Suspense fallback={null}><VerificarCorreo /></Suspense>} />
              <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
                <Route path="/inicio" element={<Dashboard />} />
                <Route path="/curso" element={<Curso />} />
                <Route path="/importacion" element={<Navigate to="/importacion/ordinaria" replace />} />
                <Route path="/importacion/:modalidad" element={<Importacion />} />
                <Route path="/exportacion" element={<Navigate to="/exportacion/definitiva" replace />} />
                <Route path="/exportacion/:modalidad" element={<Exportacion />} />
                <Route path="/vistos-buenos" element={<VistosBuenos />} />
                <Route path="/incoterms" element={<Incoterms />} />
                <Route path="/subpartidas" element={<Subpartidas />} />
                <Route path="/formularios" element={<Formularios />} />
                <Route path="/formularios/:id" element={<Formularios />} />
                <Route path="/glosario" element={<Glosario />} />
                <Route path="/simulador" element={<Simulador />} />
                <Route path="/sigloxxii" element={<SigloXXII />} />
                <Route path="/perfil" element={<Perfil />} />
                <Route path="/admin/usuarios" element={<AdminUsuarios />} />
                <Route path="/admin/instituciones" element={<Instituciones />} />
                <Route path="/examen" element={<Examenes />} />
                <Route path="/grupos" element={<Grupos />} />
                <Route path="/grupos/:id" element={<PanelGrupo />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </HashRouter>
        </ToastProvider>
      </ProgresoProvider>
    </AuthProvider>
    </ErrorPagina>
  );
}
