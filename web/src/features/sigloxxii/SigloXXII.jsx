import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '../../components/Modal.jsx';
import { TABLAS, buscarCodigo } from '../../lib/codigosAduana.js';
import { clavePrecarga } from '../formularios/EditorFormulario.jsx';
import { pedir } from '../../auth/api.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import {
  ADMINISTRACION, CASO, CODIGOS_EMPRESA, CREDENCIALES, DEPARTAMENTOS, FORMAS_PAGO, PRACTICA, RUTA_MENU, TASA_SEMANA, TIPOS_IMPORTACION,
  ACEPTACION, CASO_ROP, LEVANTE, PRACTICA_ROP, ROP, RUTA_ROP, aFormulario500, solucionLevante, solucionPago, totalPagado,
  validarLevante, validarPago, validarRop, dvImportador, liquidar, opcionesMenu, solucionSoporte, solucionTotales, usuarioDePractica,
  validarDescripcion, validarEncabezado, validarSoporte, validarSubpartida, validarTotales,
  ACEPTACION_CORRECCION, PRACTICA_CORRECCION, TIPOS_INSPECCION, datosCorreccion, generarCaso, semillaDe, solucionInspeccion,
  validarDeclaracionAnterior, validarInspeccion,
} from '../../lib/sigloxxii.js';
import { Descripcion, Informar, Inspeccion, Levante, Pago, Soporte, Totales } from './Partes.jsx';
import { RopIngresar, RopRecibos } from './Rop.jsx';
import Adjuntos from '../../components/Adjuntos.jsx';
import css from './SigloXXII.module.css';

// SIGLO XXII: el estudiante hace, paso a paso, el trámite de una declaración de importación
// como en el sistema informático aduanero: ingresa con usuario y contraseña, recorre el menú,
// llena el encabezado y la subpartida, autoliquida y guarda. El recorrido y los campos son los
// del sistema real; la apariencia es moderna. Es un simulador: no se conecta con la DIAN y
// todos los datos son ficticios.
const PASOS = [
  ['login', 'Ingreso'],
  ['menu', 'Menú'],
  ['previos', 'Parámetros previos'],
  ['encabezado', 'Encabezado'],
  ['subpartida', 'Ítem'],
  ['descripcion', 'Descripción'],
  ['totales', 'Totales'],
  ['soporte', 'Doc. soporte'],
  ['informar', 'Informar'],
  ['pago', 'Pago'],
  ['levante', 'Levante'],
  ['fin', 'Terminada'],
];
// Práctica 2: recibo oficial de pago de un saldo pendiente
const PASOS_ROP = [
  ['login', 'Ingreso'],
  ['menu', 'Menú'],
  ['rop', 'Recibo oficial'],
  ['roplista', 'Preinformar'],
  ['fin', 'Terminada'],
];
// Práctica 3: corrección de una declaración ya aceptada (el flete real fue mayor)
const PASOS_CORRECCION = [
  ['login', 'Ingreso'],
  ['menu', 'Menú'],
  ['previos', 'Parámetros previos'],
  ['subpartida', 'Ítem'],
  ['totales', 'Totales'],
  ['informar', 'Informar'],
  ['fin', 'Terminada'],
];
// Cada práctica: pasos, ruta del menú, primera pantalla, identificador y documentos del caso
const PRACTICAS = {
  importacion: { nombre: 'Declaración de importación', pasos: PASOS, ruta: RUTA_MENU, primera: 'previos', id: PRACTICA, tipo: 'Inicial', documentos: (c) => c.documentos },
  rop: { nombre: 'Recibo oficial de pago', pasos: PASOS_ROP, ruta: RUTA_ROP, primera: 'rop', id: PRACTICA_ROP, documentos: () => CASO_ROP.documentos },
  correccion: { nombre: 'Declaración de corrección', pasos: PASOS_CORRECCION, ruta: RUTA_MENU, primera: 'previos', id: PRACTICA_CORRECCION, tipo: 'Corrección', documentos: (c) => datosCorreccion(c).documentos },
};
// Pantallas donde se puede pedir la solución y donde salen las inconsistencias
const CON_SOLUCION = ['encabezado', 'subpartida', 'descripcion', 'totales', 'soporte', 'pago', 'levante', 'inspeccion', 'rop'];
// Número de radicación de práctica que el sistema asigna al guardar el encabezado
const RADICACION = '48000457';
const AYUDA = {
  login: 'En el sistema real, el usuario lo asigna la DIAN a cada agencia de aduanas o usuario aduanero.',
  previos: 'Antes del encabezado el sistema pregunta el tipo de declaración (Inicial), el departamento del importador y el documento que respalda la importación (el documento de transporte).',
  encabezado: 'Revisa el inventario del documento de transporte y llena el encabezado con los documentos del caso. Los documentos traen nombres, no códigos: búscalos con «Buscar código» junto a cada campo o en las tablas de abajo. Al guardar, el sistema te dirá qué no coincide y dónde mirar.',
  subpartida: 'Llena los datos de la mercancía y los valores; los códigos se buscan en las tablas. Escribe los porcentajes de arancel e IVA y pulsa «Autoliquidar» para que el sistema calcule los tributos. Después, «Guardar».',
  declaracion: 'El encabezado quedó guardado y el sistema le asignó un número de radicación. Desde aquí se completa la declaración por partes, en orden: ítem, descripción, totales y documentos soporte. Con todo guardado se puede «Informar».',
  descripcion: 'Describe la mercancía de modo que cualquiera la identifique sin ver otros documentos: qué es, tipo, uso, marca, referencia, seriales y cantidad. Los datos están en la factura.',
  totales: 'El sistema trae los totales liquidados. Tú llenas lo que se paga con esta declaración, las sanciones si las hay y la forma de pago, según la instrucción de pago del importador. El código del banco se busca en la tabla de bancos.',
  soporte: 'Para cada documento de la lista elige si se presentó, no se presentó o no se requiere. Si se presentó, anota su número y su fecha. Revisa quién firma y la clasificación del caso antes de marcar «No requerido».',
  informar: 'Revisa la declaración completa. Al confirmar, el sistema da el número de aceptación y la declaración ya no se puede modificar.',
  pago: 'La declaración quedó aceptada. Ahora se paga en el banco: el banco recibe la declaración aceptada y el valor de la casilla 73 con la forma de pago de la instrucción del importador.',
  levante: 'El banco puso el autoadhesivo y transmitió el pago a la DIAN. Pide el levante con los números y fechas de la aceptación y del autoadhesivo.',
  rop: 'Un recibo oficial de pago sirve para pagar lo que quedó pendiente de una declaración ya aceptada. Mira el estado de cuenta: solo se paga el saldo, con sus intereses de mora.',
  roplista: 'El recibo quedó radicado. Revísalo y, si está bien, preinfórmalo: la DIAN le da un número de aceptación y ya no se puede cambiar.',
  inspeccion: 'La DIAN seleccionó tu declaración para inspección. Preséntale al funcionario solo los documentos soporte de la declaración y, si es física, revisa el acta dato por dato contra lo que declaraste.',
  previos_correccion: 'Una declaración de corrección corrige una ya aceptada. El tipo es «Corrección» y el respaldo es la declaración anterior: el sistema pide su número de aceptación y su fecha.',
  subpartida_correccion: 'El sistema trajo el ítem de la declaración anterior. Busca en los documentos qué cambió, corrígelo, vuelve a autoliquidar y guarda.',
  totales_correccion: 'La casilla 67 trae lo que ya se pagó. Con la corrección se paga solo la diferencia, más la sanción, en la forma de pago que indica la instrucción.',
  informar_correccion: 'Revisa la corrección. Al confirmar, el sistema le da su propio número de aceptación.',
  fin: 'Terminaste el recorrido.',
};
const pesos = (n) => Math.round(n || 0).toLocaleString('es-CO');
const HOY = new Date();
// Del mensaje de validación («Rótulo: falta. Pista») queda lo que va debajo del campo
const sinRotulo = (m) => m.replace(/^[^:]+:\s*/, '').replace(/^./, (c) => c.toUpperCase());

function Campo({ nombre, rotulo, v, poner, malos, ancho = 1, soloLectura, valor, opciones, placeholder, tabla, onBuscar }) {
  const id = `sx-${nombre}`;
  const error = malos?.get(nombre);
  return (
    <div className={`${css.campo}${error ? ` ${css.mal}` : ''}`} style={{ gridColumn: `span ${ancho}` }}>
      <span className={css.rotulo}>
        <label htmlFor={id}>{rotulo}</label>
        {tabla && onBuscar && (
          <button type="button" className={css.buscar} onClick={() => onBuscar(tabla, nombre, poner)} aria-label={`Buscar código: ${rotulo}`}>Buscar código</button>
        )}
      </span>
      {opciones ? (
        <select id={id} value={v[nombre] ?? ''} aria-invalid={Boolean(error)} onChange={(e) => poner(nombre, e.target.value)}>
          <option value="">Selecciona…</option>
          {opciones.map(([c, t]) => <option key={c} value={c}>{t}</option>)}
        </select>
      ) : (
        <input id={id} type="text" autoComplete="off" placeholder={placeholder} readOnly={soloLectura} aria-invalid={Boolean(error)}
          value={soloLectura ? valor ?? '' : v[nombre] ?? ''} onChange={soloLectura ? undefined : (e) => poner(nombre, e.target.value)} />
      )}
      {error && <small className={css.errorCampo}>{error}</small>}
    </div>
  );
}

// Consulta de códigos: busca en una tabla y, si se abrió desde un campo, lo llena con el código elegido
function Consulta({ consulta, onCerrar }) {
  const [q, setQ] = useState('');
  const tabla = consulta && TABLAS[consulta.tabla];
  const filas = consulta ? buscarCodigo(consulta.tabla, q) : [];
  return (
    <Modal abierto={Boolean(consulta)} onCerrar={onCerrar} claseCaja={`sp-modal ${css.cajaConsulta}`} etiqueta={tabla ? `Consulta de códigos: ${tabla.titulo}` : 'Consulta de códigos'}>
      {tabla && (
        <div className={css.consulta}>
          <h2>{tabla.titulo}</h2>
          <p className={css.suave}>{tabla.nota}{tabla.ficticia ? ' Son datos de práctica.' : ''}</p>
          <input type="search" className={css.filtro} placeholder="Busca por código o nombre…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar en la tabla" autoFocus />
          <div className={css.scroll}>
            <table className={css.liq}>
              <thead><tr><th scope="col">Código</th><th scope="col">Nombre</th>{consulta.campo && <th scope="col"><span className={css.oculto}>Usar</span></th>}</tr></thead>
              <tbody>
                {filas.map(([codigo, nombre]) => (
                  <tr key={codigo}>
                    <td className={css.codigo}>{codigo}</td>
                    <td>{nombre}</td>
                    {consulta.campo && <td><button type="button" className={css.secundario} onClick={() => { consulta.poner(consulta.campo, codigo); onCerrar(); }}>Usar</button></td>}
                  </tr>
                ))}
                {!filas.length && <tr><td colSpan={3}>No hay códigos que coincidan.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Seccion({ titulo, children }) {
  return (
    <fieldset className={css.seccion}>
      <legend>{titulo}</legend>
      <div className={css.rejilla}>{children}</div>
    </fieldset>
  );
}

export default function SigloXXII() {
  const { usuario, tokenApi, rol } = useAuth();
  // La solución de cada pantalla solo la ven profesores y administradores, para revisar los casos
  const puedeVerSolucion = rol === 'profesor' || rol === 'administrador';
  // Cada cuenta tiene su propio usuario del simulador; el invitado usa el de ejemplo
  const miUsuario = usuarioDePractica(usuario);
  // Lo que se le reporta al profesor: pantallas devueltas con errores y si usó la solución
  const [errores, setErrores] = useState(0);
  const [conSolucion, setConSolucion] = useState(false);
  const [registro, setRegistro] = useState(null); // null | 'guardando' | 'ok' | 'fallo'
  const enviado = useRef(false);
  const [paso, setPaso] = useState('login');
  const [ruta, setRuta] = useState([]);
  const [mensaje, setMensaje] = useState(null); // { texto, errores?, tipo }
  const [acceso, setAcceso] = useState({ usuario: '', clave: '' });
  const [previos, setPrevios] = useState({ etapa: 1, tipo: 'Inicial', departamento: '', respaldo: 'DOCUMENTO DE TRANSPORTE' });
  const [enc, setEnc] = useState({});
  const [sub, setSub] = useState({ cuotas: '0', otros: '0', ajuste: '0' });
  const [liq, setLiq] = useState(null);
  const [itemGuardado, setItemGuardado] = useState(false);
  const [desc, setDesc] = useState('');
  const [tot, setTot] = useState({});
  const [sop, setSop] = useState({});
  // Partes guardadas de la declaración radicada
  const [hechas, setHechas] = useState({ descripcion: false, totales: false, soporte: false });
  const [pago, setPago] = useState({});
  const [lev, setLev] = useState({});
  const [rop, setRop] = useState({ sanciones: '0', otros: '0' });
  const [practica, setPractica] = useState('importacion');
  const P = PRACTICAS[practica];
  const [insp, setInsp] = useState({});
  // El caso de cada cuenta sale de su número; «otro caso» cambia de caso sin cambiar de cuenta
  const [otro, setOtro] = useState(0);
  const semilla = semillaDe(usuario, otro);
  const caso = useMemo(() => generarCaso(semilla), [semilla]);
  const corr = useMemo(() => datosCorreccion(caso), [caso]);
  const enCorreccion = practica === 'correccion';
  // En la corrección, el ítem correcto es el de la declaración anterior con el flete real
  const casoItem = enCorreccion ? corr.caso : caso;
  const opTotales = enCorreccion ? { anteriores: corr.anteriores, sancion: corr.sancion, forma: 'EF' } : {};
  const administracion = practica === 'rop' ? ADMINISTRACION : caso.administracion;
  const listaRef = useRef(null);
  const [malos, setMalos] = useState(new Map());
  const avisoRef = useRef(null);
  const navigate = useNavigate();
  const [consulta, setConsulta] = useState(null); // { tabla, campo?, poner? }
  const buscar = (tabla, campo, poner) => setConsulta({ tabla, campo, poner });
  // Un error lleva la vista al aviso, que puede quedar arriba del formulario largo
  useEffect(() => { if (mensaje?.tipo === 'error') avisoRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }); }, [mensaje]);

  const ir = (p) => { setPaso(p); setMensaje(null); setMalos(new Map()); };
  const ponerEnc = (k, val) => setEnc((x) => ({ ...x, [k]: val }));
  const ponerSub = (k, val) => { setSub((x) => ({ ...x, [k]: val })); setLiq(null); };
  const fallo = (m) => { setErrores((n) => n + 1); setMensaje(m); };
  const reiniciar = () => {
    setErrores(0); setConSolucion(false); setRegistro(null); enviado.current = false;
    setRuta([]); setAcceso({ usuario: '', clave: '' }); setPrevios({ etapa: 1, tipo: 'Inicial', departamento: '', respaldo: 'DOCUMENTO DE TRANSPORTE' });
    setPago({}); setLev({}); setInsp({}); setRop({ sanciones: '0', otros: '0' });
    setItemGuardado(false); setDesc(''); setTot({}); setSop({}); setHechas({ descripcion: false, totales: false, soporte: false }); setEnc({}); setSub({ cuotas: '0', otros: '0', ajuste: '0' }); setLiq(null); ir('login');
  };

  const entrar = (e) => {
    e.preventDefault();
    if (acceso.usuario.trim().toUpperCase() !== miUsuario || acceso.clave !== CREDENCIALES.clave) {
      fallo({ tipo: 'error', texto: `Usuario o contraseña incorrectos. Tu usuario de práctica es ${miUsuario} y la contraseña es ${CREDENCIALES.clave}.` });
      return;
    }
    ir('menu');
  };

  const elegir = (opcion) => {
    const esperado = P.ruta[ruta.length];
    if (opcion !== esperado) {
      fallo({ tipo: 'error', texto: `«${opcion}» no hace parte de esta práctica. Para ingresar una declaración sigue por «${esperado}».` });
      return;
    }
    const nueva = [...ruta, opcion];
    setRuta(nueva);
    setMensaje(null);
    if (nueva.length === P.ruta.length) ir(P.primera);
  };

  const marcar = (faltas) => setMalos(new Map(faltas.map((x) => [x.campo, sinRotulo(x.mensaje)])));
  const salvarEncabezado = () => {
    const faltas = validarEncabezado(enc, caso);
    marcar(faltas);
    if (faltas.length) { fallo({ tipo: 'error', texto: `Tiene ${faltas.length} ${faltas.length === 1 ? 'inconsistencia' : 'inconsistencias'}: el encabezado no se puede guardar todavía.`, errores: faltas.map((x) => x.mensaje) }); return; }
    ir('declaracion');
  };

  const autoliquidar = () => { setLiq(liquidar(sub)); setMensaje(null); };
  const salvarSubpartida = () => {
    const faltas = validarSubpartida(sub, casoItem);
    marcar(faltas);
    if (faltas.length) { fallo({ tipo: 'error', texto: `Tiene ${faltas.length} ${faltas.length === 1 ? 'inconsistencia' : 'inconsistencias'}: la subpartida no se puede guardar todavía.`, errores: faltas.map((x) => x.mensaje) }); return; }
    if (!liq) { fallo({ tipo: 'error', texto: 'Falta la autoliquidación: pulsa «Autoliquidar» para calcular los tributos antes de guardar.' }); return; }
    setItemGuardado(true);
    if (enCorreccion) {
      ir('totales');
      setMensaje({ texto: 'El ítem corregido quedó guardado. Sigue con los totales: el sistema trae lo que ya se pagó.' });
      return;
    }
    // Si el ítem cambia, los totales que ya se habían guardado hay que revisarlos otra vez
    const habiaTotales = hechas.totales;
    setHechas((h) => ({ ...h, totales: false }));
    ir('declaracion');
    setMensaje({ texto: habiaTotales ? 'El ítem quedó guardado. Cambió la liquidación: vuelve a guardar los totales.' : 'El ítem quedó guardado. Sigue con la descripción de la mercancía.' });
  };

  // Descripción, totales y documentos soporte se guardan igual: si hay inconsistencias, se listan
  const salvarParte = (parte, faltas, siguiente) => {
    marcar(faltas);
    if (faltas.length) { fallo({ tipo: 'error', texto: `Tiene ${faltas.length} ${faltas.length === 1 ? 'inconsistencia' : 'inconsistencias'}: no se puede guardar todavía.`, errores: faltas.map((x) => x.mensaje) }); return; }
    setHechas((h) => ({ ...h, [parte]: true }));
    ir('declaracion');
    setMensaje({ texto: `Los datos de su documento han sido almacenados con éxito. ${siguiente}` });
  };
  const ponerTot = (k, val) => setTot((x) => ({ ...x, [k]: val }));
  const ponerSop = (k, val) => setSop((x) => ({ ...x, [k]: val }));
  const todoListo = itemGuardado && hechas.descripcion && hechas.totales && hechas.soporte;

  // Lleva la declaración al formulario 500, desde donde se imprime o se guarda en PDF
  const generarFormulario = () => {
    try {
      sessionStorage.setItem(clavePrecarga('500'), JSON.stringify({
        valores: aFormulario500(enc, sub, desc),
        mensaje: 'Esta es la declaración que hiciste en SIGLO XXII. Revísala y pulsa «Imprimir o guardar PDF»; en la ventana de impresión elige «Guardar como PDF».',
      }));
    } catch { /* sin almacenamiento: se abre el formulario vacío */ }
    navigate('/formularios/500');
  };

  const verSolucion = () => {
    if (paso === 'encabezado') setEnc({ ...caso.encabezado });
    else if (paso === 'subpartida') { setSub({ ...casoItem.subpartida }); setLiq(null); }
    else if (paso === 'descripcion') setDesc(caso.descripcion);
    else if (paso === 'totales') setTot(solucionTotales(liq, caso, opTotales));
    else if (paso === 'soporte') setSop(solucionSoporte(caso));
    else if (paso === 'pago') setPago(solucionPago(totalPagado(tot), caso));
    else if (paso === 'inspeccion') setInsp(solucionInspeccion(caso));
    else if (paso === 'levante') setLev(solucionLevante());
    else if (paso === 'rop') setRop({ ...CASO_ROP.solucion });
    setConSolucion(true);
    setMalos(new Map());
    setMensaje({ texto: 'Se llenó la pantalla con los datos del caso. Revísalos contra los documentos y continúa.' });
  };

  // Al llegar al final, la práctica se registra una sola vez a nombre de la cuenta
  useEffect(() => {
    if (paso !== 'fin' || !tokenApi || enviado.current) return;
    enviado.current = true;
    setRegistro('guardando');
    pedir('/practicas', { metodo: 'POST', token: tokenApi, cuerpo: { practica: P.id, errores, conSolucion } })
      .then(() => setRegistro('ok'))
      .catch(() => setRegistro('fallo'));
  }, [paso, tokenApi, errores, conSolucion, P.id]);

  // Cambiar de práctica empieza de nuevo
  const cambiarPractica = (id) => { if (id !== practica) { setPractica(id); reiniciar(); } };
  const otroCaso = () => { setOtro((n) => n + 1); reiniciar(); };
  // Parámetros previos: el tipo de declaración y el respaldo dependen de la práctica
  const continuarPrevios = () => {
    if (previos.departamento !== caso.importador.departamento) {
      fallo({ tipo: 'error', texto: `El importador del caso está en ${caso.importador.ciudad}: su departamento es ${caso.importador.departamentoNombre} (${caso.importador.departamento}).` });
      return;
    }
    if (!enCorreccion) {
      if (previos.respaldo !== 'DOCUMENTO DE TRANSPORTE') { fallo({ tipo: 'error', texto: 'La mercancía llegó con un B/L: el respaldo es el documento de transporte.' }); return; }
      setEnc((x) => ({ ...x, imp_departamento: previos.departamento }));
      ir('encabezado');
      return;
    }
    if (previos.respaldo !== 'DECLARACIÓN ANTERIOR') { fallo({ tipo: 'error', texto: 'Una corrección se respalda en la declaración que se corrige: el respaldo es la declaración anterior.' }); return; }
    const faltas = validarDeclaracionAnterior(previos.anterior, previos.anteriorFecha);
    if (faltas.length) { marcar(faltas); fallo({ tipo: 'error', texto: faltas.map((x) => x.mensaje).join(' ') }); return; }
    // El sistema trae el encabezado y el ítem de la declaración anterior
    setEnc({ ...caso.encabezado });
    setSub({ ...caso.subpartida });
    setLiq(null);
    ir('subpartida');
    setMensaje({ texto: 'El sistema trajo los datos de la declaración anterior. Corrige lo que cambió, vuelve a autoliquidar y guarda.' });
  };
  // Pago, levante y recibo oficial: si hay inconsistencias se listan; si no, sigue a la pantalla indicada
  const salvarYSeguir = (faltas, siguiente, texto) => {
    marcar(faltas);
    if (faltas.length) { fallo({ tipo: 'error', texto: `Tiene ${faltas.length} ${faltas.length === 1 ? 'inconsistencia' : 'inconsistencias'}: no se puede continuar todavía.`, errores: faltas.map((x) => x.mensaje) }); return; }
    ir(siguiente);
    if (texto) setMensaje({ texto });
  };

  // La pantalla de la declaración radicada cae en la parte que sigue pendiente
  const pendiente = !itemGuardado ? 'subpartida' : ['descripcion', 'totales', 'soporte'].find((p) => !hechas[p]) || 'informar';
  const pasoVisible = paso === 'declaracion' ? pendiente : paso === 'inspeccion' ? 'levante' : paso;
  const indice = P.pasos.findIndex(([id]) => id === pasoVisible);
  const r = liq || {};
  const gastos = (parseFloat(sub.fletes) || 0) + (parseFloat(sub.seguros) || 0) + (parseFloat(sub.otros) || 0);
  const conSesion = paso !== 'login';

  return (
    <>
      <div className="dashboard-header">
        <div className="modal-header-info">
          <span className="modal-badge">Simulador</span>
          <div>
            <h1>SIGLO XXII</h1>
            <p>Practica, paso a paso, cómo se ingresa una declaración de importación en el sistema informático aduanero</p>
          </div>
        </div>
      </div>

      <div className={css.practicas} role="group" aria-label="Práctica">
        <span>Práctica:</span>
        {Object.entries(PRACTICAS).map(([id, x], i) => (
          <button key={id} type="button" aria-pressed={practica === id} onClick={() => cambiarPractica(id)}>{i + 1}. {x.nombre}</button>
        ))}
      </div>
      <ol className={css.pasos} aria-label="Pasos de la práctica">
        {P.pasos.map(([id, texto], i) => (
          <li key={id} className={paso === 'fin' ? css.hecho : i === indice ? css.actual : i < indice ? css.hecho : undefined} aria-current={i === indice ? 'step' : undefined}>
            <span className={css.numPaso}>{i < indice || paso === 'fin' ? '✓' : i + 1}</span>{texto}
          </li>
        ))}
      </ol>

      <div className={css.envoltura}>
        <section className={css.app} aria-label="Pantalla del sistema">
          <header className={css.barra}>
            <div className={css.marca}><span className={css.logo} aria-hidden="true">XXII</span>SIGLO XXII <small>· Importaciones</small></div>
            {conSesion && (
              <div className={css.sesion}>
                <span className={css.chip}>Adm. {administracion.codigo} · {administracion.nombre}</span>
                <span className={css.chip}>TRM semana ${TASA_SEMANA.toLocaleString('es-CO')}</span>
                <span className={css.usuario} aria-label="Usuario">{miUsuario}</span>
              </div>
            )}
          </header>
          {conSesion && ruta.length > 0 && (
            <nav className={css.migas} aria-label="Ruta del menú">
              {ruta.map((o, i) => <span key={o}>{i > 0 && <span aria-hidden="true"> › </span>}{o}</span>)}
            </nav>
          )}
          <div className={css.aviso}>Simulador educativo de BonCloud. No es un sistema de la DIAN ni se conecta con ella; todos los datos son ficticios.</div>

          <div className={css.cuerpo}>
            {mensaje && (
              <div ref={avisoRef} className={`${css.mensaje}${mensaje.tipo === 'error' ? ` ${css.error}` : ''}`} role={mensaje.tipo === 'error' ? 'alert' : 'status'}>
                <strong>{mensaje.texto}</strong>
                {mensaje.errores && (
                  <> <button type="button" className={css.buscar} onClick={() => listaRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })}>Ver lista abajo</button></>
                )}
              </div>
            )}

            {paso === 'login' && (
              <form className={css.login} onSubmit={entrar}>
                <div className={css.loginLogo} aria-hidden="true">XXII</div>
                <h2>Iniciar sesión</h2>
                <p className={css.suave}>Para entrar a la aplicación, usted deberá estar registrado y autorizado.</p>
                <div className={css.campo}>
                  <label htmlFor="sx-usuario">Nombre</label>
                  <input id="sx-usuario" autoComplete="off" placeholder="Tu usuario" value={acceso.usuario} onChange={(e) => setAcceso({ ...acceso, usuario: e.target.value })} />
                </div>
                <div className={css.campo}>
                  <label htmlFor="sx-clave">Contraseña</label>
                  <input id="sx-clave" type="password" autoComplete="off" placeholder="••••••••" value={acceso.clave} onChange={(e) => setAcceso({ ...acceso, clave: e.target.value })} />
                </div>
                <button type="submit" className={css.primario}>Entrar</button>
                <p className={css.suave}>Administración {administracion.codigo} · {administracion.nombre}</p>
              </form>
            )}

            {paso === 'menu' && (
              <>
                <div className={css.bienvenida}>
                  <div>
                    <h2>Bienvenido, {miUsuario}</h2>
                    <p className={css.suave}>Módulo de importaciones · Hora de entrada {HOY.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                  </div>
                </div>
                <h3 className={css.subtitulo}>{ruta.length ? ruta[ruta.length - 1] : 'Módulos'}</h3>
                <div className={css.menu} role="menu" aria-label="Menú">
                  {opcionesMenu(ruta).filter((o) => o !== 'SIGLOXXII').map((o) => (
                    <button key={o} type="button" role="menuitem" aria-label={o} className={css.opcion} onClick={() => elegir(o)}>
                      <span className={css.opcionIcono} aria-hidden="true">{o.charAt(0)}</span>
                      <span>{o}</span>
                      <span className={css.flecha} aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
                {ruta.length > 0 && <button type="button" className={css.secundario} onClick={() => { setRuta(ruta.slice(0, -1)); setMensaje(null); }}>← Volver</button>}
              </>
            )}

            {paso === 'previos' && (
              <div className={css.tarjeta}>
                <h2>Declaración de importación</h2>
                <p className={css.suave}>Parámetros previos a la captura del encabezado de la declaración</p>
                <div className={css.rejilla}>
                  <div className={css.campo} style={{ gridColumn: 'span 2' }}>
                    <label htmlFor="sx-tipo">Tipo de declaración</label>
                    <select id="sx-tipo" value={previos.tipo} disabled={previos.etapa === 2} onChange={(e) => setPrevios({ ...previos, tipo: e.target.value })}>
                      {['Inicial', 'Corrección', 'Modificación', 'Legalización'].map((t) => <option key={t}>{t}</option>)}
                    </select>
                  </div>
                  {previos.etapa === 2 && (
                    <>
                      <div className={css.campo} style={{ gridColumn: 'span 2' }}>
                        <label htmlFor="sx-depto">Departamento importador</label>
                        <select id="sx-depto" value={previos.departamento} onChange={(e) => setPrevios({ ...previos, departamento: e.target.value })}>
                          <option value="">Selecciona…</option>
                          {DEPARTAMENTOS.map(([c, n]) => <option key={c} value={c}>{n} · Cód. {c}</option>)}
                        </select>
                      </div>
                      <div className={css.campo} style={{ gridColumn: 'span 2' }}>
                        <label htmlFor="sx-respaldo">Tipo de documento respaldo de la importación</label>
                        <select id="sx-respaldo" value={previos.respaldo} onChange={(e) => setPrevios({ ...previos, respaldo: e.target.value })}>
                          {['DOCUMENTO DE TRANSPORTE', 'DECLARACIÓN ANTERIOR', 'PLANILLA DE ENVÍO'].map((t) => <option key={t}>{t}</option>)}
                        </select>
                      </div>
                      {previos.respaldo === 'DECLARACIÓN ANTERIOR' && (
                        <>
                          <div className={css.campo} style={{ gridColumn: 'span 2' }}>
                            <label htmlFor="sx-anterior">No. de aceptación de la declaración anterior</label>
                            <input id="sx-anterior" autoComplete="off" value={previos.anterior ?? ''} aria-invalid={Boolean(malos.get('anterior'))} onChange={(e) => setPrevios({ ...previos, anterior: e.target.value })} />
                          </div>
                          <div className={css.campo} style={{ gridColumn: 'span 2' }}>
                            <label htmlFor="sx-anterior-fecha">Fecha de aceptación de la declaración anterior</label>
                            <input id="sx-anterior-fecha" autoComplete="off" placeholder="AAAA-MM-DD" value={previos.anteriorFecha ?? ''} aria-invalid={Boolean(malos.get('anterior_fecha'))} onChange={(e) => setPrevios({ ...previos, anteriorFecha: e.target.value })} />
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
                <div className={css.acciones}>
                  {previos.etapa === 1 ? (
                    <button type="button" className={css.primario} onClick={() => {
                      if (previos.tipo !== P.tipo) {
                        fallo({ tipo: 'error', texto: enCorreccion ? 'Se va a corregir una declaración ya aceptada: el tipo es «Corrección».' : 'En el caso se presenta por primera vez la declaración: el tipo es «Inicial».' });
                        return;
                      }
                      setMensaje(null); setPrevios({ ...previos, etapa: 2 });
                    }}>Siguiente</button>
                  ) : (
                    <button type="button" className={css.primario} onClick={() => {
                      continuarPrevios();
                    }}>Continuar</button>
                  )}
                </div>
              </div>
            )}

            {paso === 'encabezado' && (
              <>
                <Inventario i={caso.inventario} />
                <Encabezado v={enc} poner={ponerEnc} malos={malos} onSalvar={salvarEncabezado} onBuscar={buscar} />
              </>
            )}

            {paso === 'declaracion' && (
              <div className={css.tarjeta}>
                <div className={css.radicada}>
                  <span className={css.exitoIcono} aria-hidden="true">✓</span>
                  <div>
                    <h2>Encabezado declaración de importación</h2>
                    <p className={css.suave}>Número de radicación <strong className={css.codigo}>{RADICACION}</strong> · Los datos de su documento han sido almacenados con éxito.</p>
                  </div>
                </div>
                <div className={css.scroll}>
                  <table className={css.secciones}>
                    <thead><tr><th scope="col">Parte de la declaración</th><th scope="col">Estado</th><th scope="col"><span className={css.oculto}>Acción</span></th></tr></thead>
                    <tbody>
                      <tr>
                        <td><b>Encabezado</b><small>Importador, documentos de transporte y lugares</small></td>
                        <td><span className={`${css.estadoSec} ${css.listo}`}>Guardado</span></td>
                        <td><button type="button" className={css.secundario} onClick={() => ir('encabezado')}>Modificar</button></td>
                      </tr>
                      <tr>
                        <td><b>Ítem</b><small>Subpartida, valores y autoliquidación</small></td>
                        <td><span className={`${css.estadoSec} ${itemGuardado ? css.listo : css.pendiente}`}>{itemGuardado ? 'Guardado' : 'Pendiente'}</span></td>
                        <td><button type="button" className={itemGuardado ? css.secundario : css.primario} onClick={() => ir('subpartida')}>{itemGuardado ? 'Modificar ítem' : 'Ingresar ítem'}</button></td>
                      </tr>
                      {[
                        ['descripcion', 'Descripción', 'Casilla 43: marcas, seriales y demás datos de la mercancía', itemGuardado, 'Primero el ítem', 'Ingresar descripción', 'Modificar descripción'],
                        ['totales', 'Totales', 'Casillas 67 a 76: lo que se paga y la forma de pago', itemGuardado, 'Primero el ítem', 'Ingresar totales', 'Modificar totales'],
                        ['soporte', 'Doc. soporte', 'Radicar los documentos que respaldan la importación', true, '', 'Radicar', 'Modificar documentos'],
                      ].map(([id, nombre, detalle, abierta, bloqueo, ingresar, modificar]) => (
                        <tr key={id} className={abierta ? undefined : css.atenuada}>
                          <td><b>{nombre}</b><small>{detalle}</small></td>
                          <td><span className={`${css.estadoSec} ${hechas[id] ? css.listo : abierta ? css.pendiente : ''}`}>{hechas[id] ? 'Guardado' : abierta ? 'Pendiente' : bloqueo}</span></td>
                          <td><button type="button" className={hechas[id] || pendiente !== id ? css.secundario : css.primario} disabled={!abierta} onClick={() => ir(id)}>{hechas[id] ? modificar : ingresar}</button></td>
                        </tr>
                      ))}
                      <tr>
                        <td><b>Informar</b><small>Presenta la declaración a la DIAN y da el número de aceptación</small></td>
                        <td><span className={`${css.estadoSec} ${todoListo ? css.pendiente : ''}`}>{todoListo ? 'Listo para informar' : 'Faltan partes'}</span></td>
                        <td><button type="button" className={css.primario} disabled={!todoListo} onClick={() => ir('informar')}>Informar</button></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {paso === 'subpartida' && (
              <div className={css.tarjeta}>
                <div className={css.cabecera}>
                  <h2>Subpartida de la declaración</h2>
                  <span className={css.chip}>Inicial · TRM {TASA_SEMANA.toLocaleString('es-CO')}</span>
                </div>
                <Seccion titulo="Mercancía">
                  <Campo nombre="modalidad" rotulo="Modalidad" v={sub} poner={ponerSub} malos={malos} tabla="modalidades" onBuscar={buscar} />
                  <Campo nombre="cuotas" rotulo="No. cuotas o meses" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="subpartida" rotulo="Subpartida arancelaria" v={sub} poner={ponerSub} malos={malos} ancho={2} />
                  <Campo nombre="pais_origen" rotulo="País origen" v={sub} poner={ponerSub} malos={malos} tabla="paises" onBuscar={buscar} />
                  <Campo nombre="acuerdo" rotulo="Acuerdo" soloLectura valor="No aplica" v={sub} />
                  <Campo nombre="pais_compra" rotulo="País de compra" v={sub} poner={ponerSub} malos={malos} tabla="paises" onBuscar={buscar} />
                  <Campo nombre="unidad_comercial" rotulo="Unidad comercial" v={sub} poner={ponerSub} malos={malos} tabla="unidades" onBuscar={buscar} />
                  <Campo nombre="forma_pago" rotulo="Forma de pago importación" v={sub} poner={ponerSub} malos={malos} ancho={2} opciones={FORMAS_PAGO.map(([c, t]) => [c, `${c} · ${t}`])} />
                  <Campo nombre="tipo_importacion" rotulo="Tipo de importación" v={sub} poner={ponerSub} malos={malos} ancho={2} opciones={TIPOS_IMPORTACION.map(([c, t]) => [c, `${c} · ${t}`])} />
                </Seccion>
                <Seccion titulo="Bultos y pesos">
                  <Campo nombre="peso_bruto" rotulo="Peso bruto kg" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="peso_neto" rotulo="Peso neto kg" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="embalaje" rotulo="Embalaje" v={sub} poner={ponerSub} malos={malos} tabla="embalajes" onBuscar={buscar} />
                  <Campo nombre="bultos" rotulo="Bultos" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="subpartidas" rotulo="Subpartidas" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="cantidad" rotulo="Cantidad" v={sub} poner={ponerSub} malos={malos} />
                </Seccion>
                <Seccion titulo="Valores en dólares">
                  <Campo nombre="fob" rotulo="Valor FOB" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="fletes" rotulo="Fletes" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="seguros" rotulo="Seguros" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="otros" rotulo="Otros gastos" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="sumatoria" rotulo="Fletes, seguros y otros" soloLectura valor={gastos ? gastos.toLocaleString('es-CO') : '0'} v={sub} />
                  <Campo nombre="ajuste" rotulo="Ajuste valor" v={sub} poner={ponerSub} malos={malos} />
                  <Campo nombre="valor_aduana" rotulo="Valor en aduana" soloLectura valor={liq ? r.aduanaUSD.toLocaleString('es-CO') : ''} placeholder="Se calcula al autoliquidar" v={sub} ancho={2} />
                </Seccion>

                <fieldset className={css.seccion}>
                  <legend>Autoliquidación</legend>
                  <div className={css.tasas}>
                    <Campo nombre="arancel" rotulo="Arancel %" v={sub} poner={ponerSub} malos={malos} />
                    <Campo nombre="iva" rotulo="IVA %" v={sub} poner={ponerSub} malos={malos} />
                    <button type="button" className={css.secundario} onClick={autoliquidar}>Autoliquidar</button>
                  </div>
                  <div className={css.scroll}>
                    <table className={css.liq}>
                      <thead><tr><th scope="col">Concepto</th><th scope="col">%</th><th scope="col">Base $</th><th scope="col">Subtotal $</th></tr></thead>
                      <tbody>
                        <tr><td>Arancel</td><td>{sub.arancel || '—'}</td><td>{liq ? pesos(r.baseArancel) : '—'}</td><td>{liq ? pesos(r.arancel) : '—'}</td></tr>
                        <tr><td>IVA</td><td>{sub.iva || '—'}</td><td>{liq ? pesos(r.baseIVA) : '—'}</td><td>{liq ? pesos(r.iva) : '—'}</td></tr>
                        {['Salvaguardia', 'Derechos compensatorios', 'Antidumping', 'Rescate', 'Sanción'].map((c) => <tr key={c} className={css.cero}><td>{c}</td><td>0</td><td>0</td><td>0</td></tr>)}
                      </tbody>
                      <tfoot><tr><td colSpan={3}>Total</td><td data-testid="sx-total">{liq ? pesos(r.total) : '—'}</td></tr></tfoot>
                    </table>
                  </div>
                </fieldset>
                <div className={css.acciones}><button type="button" className={css.primario} onClick={salvarSubpartida}>Guardar</button></div>
              </div>
            )}

            {paso === 'descripcion' && (
              <Descripcion texto={desc} poner={(t) => { setDesc(t); setMalos(new Map()); }} malos={malos} subpartida={sub.subpartida} radicacion={RADICACION}
                onSalvar={() => salvarParte('descripcion', validarDescripcion(desc, caso), 'Sigue con los totales.')} />
            )}
            {paso === 'totales' && liq && (
              <Totales t={tot} poner={ponerTot} malos={malos} liq={liq} onBuscar={buscar} radicacion={RADICACION}
                tipo={P.tipo} anteriores={enCorreccion ? corr.anteriores : null}
                onSalvar={() => (enCorreccion
                  ? salvarYSeguir(validarTotales(tot, liq, caso, opTotales), 'informar', 'Los datos de su documento han sido almacenados con éxito. Revisa y confirma la corrección.')
                  : salvarParte('totales', validarTotales(tot, liq, caso), 'Sigue con los documentos soporte.'))} />
            )}
            {paso === 'soporte' && (
              <Soporte s={sop} poner={ponerSop} malos={malos} radicacion={RADICACION} soportes={caso.soportes}
                onSalvar={() => salvarParte('soporte', validarSoporte(sop, caso), 'Los datos quedaron radicados.')} />
            )}
            {paso === 'informar' && (
              <Informar enc={enc} sub={sub} liq={liq} t={tot} radicacion={RADICACION} onVolver={() => ir(enCorreccion ? 'totales' : 'declaracion')} onConfirmar={() => ir(enCorreccion ? 'fin' : 'pago')} />
            )}
            {paso === 'pago' && (
              <Pago v={pago} poner={(k, val) => setPago((x) => ({ ...x, [k]: val }))} malos={malos} onBuscar={buscar}
                onSalvar={() => salvarYSeguir(validarPago(pago, totalPagado(tot), caso), 'levante', 'El banco recibió el pago, puso el autoadhesivo en la declaración y transmitió el pago a la DIAN.')} />
            )}
            {paso === 'levante' && (
              <Levante v={lev} poner={(k, val) => setLev((x) => ({ ...x, [k]: val }))} malos={malos}
                onSalvar={() => (caso.inspeccion === 'automatico'
                  ? salvarYSeguir(validarLevante(lev), 'fin')
                  : salvarYSeguir(validarLevante(lev), 'inspeccion', `El sistema seleccionó la declaración para ${TIPOS_INSPECCION[caso.inspeccion].toLowerCase()}. El levante lo autoriza el funcionario cuando termine.`))} />
            )}
            {paso === 'inspeccion' && (
              <Inspeccion tipo={caso.inspeccion} hallazgos={caso.hallazgos} v={insp} poner={(k, val) => setInsp((x) => ({ ...x, [k]: val }))} malos={malos}
                onSalvar={() => salvarYSeguir(validarInspeccion(insp, caso), 'fin')} />
            )}
            {paso === 'rop' && (
              <RopIngresar v={rop} poner={(k, val) => setRop((x) => ({ ...x, [k]: val }))} malos={malos}
                onSalvar={() => salvarYSeguir(validarRop(rop), 'roplista', `Los datos de su documento han sido almacenados con éxito. Número de radicación del recibo oficial: ${ROP.radicacion}.`)} />
            )}
            {paso === 'roplista' && <RopRecibos v={rop} onModificar={() => ir('rop')} onPreinformar={() => ir('fin')} />}

            {mensaje?.errores && CON_SOLUCION.includes(paso) && (
              <section ref={listaRef} className={css.inconsistencias} aria-label="Lista de inconsistencias a corregir">
                <h3>Lista de inconsistencias a corregir</h3>
                <table>
                  <thead><tr><th scope="col">No.</th><th scope="col">Descripción de la inconsistencia</th></tr></thead>
                  <tbody>{mensaje.errores.map((x, i) => <tr key={x}><td>{i + 1}</td><td>{x}</td></tr>)}</tbody>
                </table>
              </section>
            )}

            {paso === 'fin' && practica === 'rop' && (
              <div className={css.tarjeta}>
                <div className={css.exito} role="status"><span aria-hidden="true">✓</span> Recibo oficial de pago preinformado</div>
                <p>Número de aceptación del recibo: <strong className={css.codigo} data-testid="sx-aceptacion-rop">{ROP.aceptacion}</strong> · Radicación {ROP.radicacion}</p>
                <div className={css.cifras}>
                  <div><span>IVA pendiente</span><strong>${pesos(Number(String(rop.iva).replace(/\D/g, '')))}</strong></div>
                  <div><span>Intereses de mora</span><strong>${pesos(Number(String(rop.mora).replace(/\D/g, '')))}</strong></div>
                  <div className={css.destacada}><span>Total pagado</span><strong>${pesos(Number(String(rop.total).replace(/\D/g, '')))}</strong></div>
                </div>
                <p className={css.suave}>En el sistema real se imprime el recibo y se lleva al banco con el pago. Con eso queda saldada la declaración {rop.declaracion}.</p>
                <Registro tokenApi={tokenApi} registro={registro} conSolucion={conSolucion} errores={errores} />
                <div className={css.acciones}>
                  <button type="button" className={css.primario} onClick={reiniciar}>Hacer la práctica otra vez</button>
                  <button type="button" className={css.secundario} onClick={() => cambiarPractica('importacion')}>Ir a la práctica 1</button>
                </div>
              </div>
            )}

            {paso === 'fin' && enCorreccion && (
              <div className={css.tarjeta}>
                <div className={css.exito} role="status"><span aria-hidden="true">✓</span> Declaración de corrección aceptada</div>
                <div className={css.cifras}>
                  <div><span>Aceptación de la corrección</span><strong data-testid="sx-aceptacion-correccion">{ACEPTACION_CORRECCION.numero}</strong><small>{ACEPTACION_CORRECCION.fecha}</small></div>
                  <div><span>Mayor valor de tributos</span><strong>${pesos(corr.mayorValor)}</strong></div>
                  <div><span>Sanción</span><strong>${pesos(corr.sancion)}</strong></div>
                  <div className={css.destacada}><span>Total pagado con la corrección</span><strong>${pesos(totalPagado(tot))}</strong></div>
                </div>
                <p className={css.suave}>Corrige la declaración {ACEPTACION.numero}. El valor en aduana subió por el flete real, así que se pagó la diferencia de arancel e IVA más la sanción. La sanción del caso es un dato de práctica: la real depende del régimen sancionatorio vigente.</p>
                <Registro tokenApi={tokenApi} registro={registro} conSolucion={conSolucion} errores={errores} />
                <div className={css.acciones}>
                  <button type="button" className={css.primario} onClick={otroCaso}>Practicar con otro caso</button>
                  <button type="button" className={css.secundario} onClick={reiniciar}>Hacer la práctica otra vez</button>
                </div>
              </div>
            )}

            {paso === 'fin' && practica === 'importacion' && (
              <div className={css.tarjeta}>
                <div className={css.exito} role="status"><span aria-hidden="true">✓</span> Declaración guardada, pagada y con levante</div>
                <div className={css.cifras}>
                  <div><span>80. Aceptación</span><strong data-testid="sx-aceptacion">{ACEPTACION.numero}</strong><small>{ACEPTACION.fecha}</small></div>
                  <div className={css.destacada}><span>81. Levante</span><strong data-testid="sx-levante">{LEVANTE.numero}</strong><small>{LEVANTE.fecha}</small></div>
                </div>
                <p className={css.suave}>{caso.inspeccion === 'automatico' ? 'El sistema dio levante automático.' : `El levante lo autorizó el funcionario después de la ${TIPOS_INSPECCION[caso.inspeccion].toLowerCase()}.`} Radicación {RADICACION}, aceptación y levante de práctica. Con el levante, la mercancía se puede retirar del depósito. En el borrador del formulario el número de formulario aparece «por generar»: en el sistema real lo asigna la DIAN.</p>
                <div className={css.cifras}>
                  <div><span>Valor en aduana</span><strong>USD {r.aduanaUSD?.toLocaleString('es-CO')}</strong></div>
                  <div><span>Arancel</span><strong>${pesos(r.arancel)}</strong></div>
                  <div><span>IVA</span><strong>${pesos(r.iva)}</strong></div>
                  <div className={css.destacada}><span>Total a pagar</span><strong>${pesos(r.total)}</strong></div>
                </div>
                <p>Resumen: {sub.cantidad} {sub.unidad_comercial === 'M' ? 'metros' : 'unidades'} de la subpartida {sub.subpartida}, modalidad {String(sub.modalidad).toUpperCase()}; total a pagar ${pesos(r.total)}.</p>
                <Registro tokenApi={tokenApi} registro={registro} conSolucion={conSolucion} errores={errores} />
                <div className={css.acciones}>
                  <button type="button" className={css.primario} onClick={generarFormulario}>Generar el formulario 500 (PDF)</button>
                  <button type="button" className={css.secundario} onClick={reiniciar}>Hacer la práctica otra vez</button>
                  <button type="button" className={css.secundario} onClick={otroCaso}>Practicar con otro caso</button>
                  <button type="button" className={css.secundario} onClick={() => cambiarPractica('correccion')}>Ir a la práctica 3: corregirla</button>
                </div>
              </div>
            )}
          </div>
        </section>

        <aside className={css.guia} aria-label="Guía de la práctica">
          <h3>Guía de la práctica</h3>
          <p className={css.ayuda}>
            {paso === 'login' && <>Tu usuario de práctica es <strong>{miUsuario}</strong> y la contraseña es <strong>{CREDENCIALES.clave}</strong>. {tokenApi ? 'Es solo tuyo: al terminar, la práctica queda registrada a tu nombre. ' : 'Como invitado usas el usuario de ejemplo y la práctica no queda registrada. '}</>}
            {paso === 'menu' ? `Para ${practica === 'rop' ? 'ingresar un recibo oficial de pago' : 'abrir una declaración'} sigue esta ruta: ${P.ruta.join(' → ')}.` : AYUDA[`${paso}_${practica}`] ?? AYUDA[paso]}
          </p>
          {CON_SOLUCION.includes(paso) && puedeVerSolucion && (
            <>
              <button type="button" className="btn-card" onClick={verSolucion}>Ver la solución de esta pantalla</button>
              <p className={css.ayuda} style={{ marginTop: 6 }}>Solo la ven profesores y administradores, para revisar el caso. Los estudiantes no tienen este botón.</p>
            </>
          )}
          <h3>Tablas de códigos</h3>
          <div className={css.tablas}>
            {Object.entries(TABLAS).map(([id, t]) => (
              <button key={id} type="button" className={css.tablaBoton} onClick={() => buscar(id)}>{t.titulo}</button>
            ))}
          </div>
          <h3>Documentos del caso</h3>
          <p className={css.ayuda}>
            Como en la agencia, trabaja con los documentos abiertos al lado. <a href={`#/formularios/001?caso=1${semilla && practica !== 'rop' ? `&semilla=${semilla}` : ''}`} target="_blank" rel="noopener noreferrer">Abrir el RUT del importador (formulario 001)</a> en otra pestaña.
          </p>
          <p className={css.ayuda}>{practica === 'rop'
            ? 'HidroColombia presentó una declaración de sellos y empaques y solo pagó el arancel: ahora paga el IVA pendiente con sus intereses de mora.'
            : `${enCorreccion ? 'Ya se declaró, se pagó y tuvo levante. ' : ''}${caso.resumen}`}</p>
          {practica !== 'rop' && <p className={css.ayuda} data-testid="sx-caso">Caso No. {semilla}{!semilla ? ' (caso de ejemplo)' : tokenApi ? ' (es solo tuyo)' : ' (caso de práctica)'}</p>}
          {P.documentos(caso).map((d) => (
            <details key={d.titulo} className={css.doc}>
              <summary>{d.titulo}</summary>
              <dl>{d.datos.map(([k, val]) => [<dt key={`${k}t`}>{k}</dt>, <dd key={`${k}d`}>{val}</dd>])}</dl>
            </details>
          ))}
          <h3>Tus documentos</h3>
          <Adjuntos key={P.id} practica={P.id} tokenApi={tokenApi} />
        </aside>
      </div>
      <Consulta key={consulta ? `${consulta.tabla}-${consulta.campo || ''}` : 'cerrada'} consulta={consulta} onCerrar={() => setConsulta(null)} />
    </>
  );
}

// Lo que se le dice al estudiante sobre el registro de su práctica
function Registro({ tokenApi, registro, conSolucion, errores }) {
  return (
    <p className={css.suave} aria-live="polite" data-testid="sx-registro">
      {!tokenApi && 'Entraste como invitado: esta práctica no queda registrada. Con una cuenta, tu profesor puede ver que la terminaste.'}
      {tokenApi && registro === 'guardando' && 'Registrando tu práctica…'}
      {tokenApi && registro === 'ok' && `Tu práctica quedó registrada${conSolucion ? ' (usaste la solución en alguna pantalla)' : ''}: el sistema te devolvió ${errores} ${errores === 1 ? 'pantalla' : 'pantallas'} con errores. Tu profesor puede verla en el panel de su grupo.`}
      {tokenApi && registro === 'fallo' && 'No se pudo registrar la práctica en el servidor. Revisa la conexión y vuelve a hacerla.'}
    </p>
  );
}

// Consulta de inventario por documento de transporte: con qué peso y bultos cuenta la carga en el depósito
function Inventario({ i }) {
  return (
    <details className={css.inventario} open>
      <summary>Consulta de inventario por documento de transporte</summary>
      <p className={css.suave}>No. manifiesto {i.manifiesto} · No. documento de transporte {i.documento}</p>
      <dl className={css.datosInv}>
        <div><dt>1. Transportador / representante</dt><dd>{i.transportador}</dd></div>
        <div><dt>2. Depósito</dt><dd>{i.deposito}</dd></div>
        <div><dt>3. Consignatario</dt><dd>{i.consignatario}</dd></div>
        <div><dt>4. Fecha y hora del manifiesto</dt><dd>{i.fechaManifiesto}</dd></div>
        <div><dt>5. Vencimiento de términos</dt><dd>{i.vencimiento}</dd></div>
        <div><dt>6. Incluye prórroga</dt><dd>{i.prorroga}</dd></div>
        <div><dt>7. Ubicación</dt><dd>{i.ubicacion}</dd></div>
        <div><dt>8. Peso disponible</dt><dd>{i.peso.toLocaleString('es-CO', { minimumFractionDigits: 2 })} kg</dd></div>
        <div><dt>9. Cantidad disponible</dt><dd>{i.cantidad.toLocaleString('es-CO', { minimumFractionDigits: 2 })} ({i.embalaje})</dd></div>
      </dl>
      <p className={css.suave}>La consulta trae los nombres; los códigos del depósito y del transportador se buscan en las tablas. La declaración no puede amparar más peso ni más bultos de los disponibles.</p>
    </details>
  );
}

// Campos del encabezado cuyo código se busca en una tabla
const TABLA_DE = {
  administracion: 'administraciones', lugar_ingreso: 'lugares', deposito: 'depositos', imp_ciudad: 'ciudades', exp_pais: 'paises',
  pais_procedencia: 'paises', modo_transporte: 'modos', bandera: 'paises', depto_destino: 'departamentos', transportadora: 'transportadores',
};

function Encabezado({ v, poner, malos, onSalvar, onBuscar }) {
  const c = (nombre, rotulo, extra = {}) => <Campo nombre={nombre} rotulo={rotulo} v={v} poner={poner} malos={malos} tabla={TABLA_DE[nombre]} onBuscar={onBuscar} {...extra} />;
  return (
    <div className={css.tarjeta}>
      <div className={css.cabecera}>
        <h2>Encabezado de la declaración</h2>
        <span className={css.chip}>Tipo de declaración: Inicial</span>
      </div>
      <Seccion titulo="Administración y lugar de ingreso">
        {c('administracion', 'Administración (cód.)')}
        {c('lugar_ingreso', 'Lugar de ingreso (cód.)')}
        {c('deposito', 'Depósito', { ancho: 2 })}
      </Seccion>
      <Seccion titulo="Manifiesto de carga y documento de transporte">
        {c('manifiesto', 'Manifiesto: número')}
        {c('manifiesto_fecha', 'Manifiesto: fecha', { placeholder: 'AAAA-MM-DD' })}
        {c('doc_transporte', 'Documento de transporte: número')}
        {c('doc_transporte_fecha', 'Documento de transporte: fecha', { placeholder: 'AAAA-MM-DD' })}
      </Seccion>
      <Seccion titulo="Declarante">
        <Campo nombre="declarante" rotulo="Declarante autorizado" soloLectura valor="HidroColombia S.A.S. (actúa directamente)" v={v} ancho={2} />
        {c('signatario_doc', 'Documento del signatario')}
        {c('signatario_nombre', 'Apellidos y nombres del signatario')}
      </Seccion>
      <Seccion titulo="Importador">
        {c('imp_nit', 'NIT importador')}
        <Campo nombre="imp_dv" rotulo="DV" soloLectura valor={dvImportador(v.imp_nit)} v={v} />
        {c('imp_nombre', 'Nombre', { ancho: 2 })}
        {c('imp_direccion', 'Dirección', { ancho: 3 })}
        {c('imp_telefono', 'Teléfono')}
        {c('imp_ciudad', 'Ciudad (cód.)')}
        {c('imp_departamento', 'Departamento', { opciones: DEPARTAMENTOS.map(([cod, n]) => [cod, `${n} · Cód. ${cod}`]), ancho: 2 })}
        {c('imp_codigo', 'Código', { opciones: CODIGOS_EMPRESA.map((t) => [t, t]) })}
      </Seccion>
      <Seccion titulo="Exportador o proveedor en el exterior">
        {c('exp_nombre', 'Exportador o proveedor', { ancho: 2 })}
        {c('exp_ciudad', 'Ciudad')}
        {c('exp_pais', 'País exportador (cód.)')}
        {c('exp_direccion', 'Dirección', { ancho: 2 })}
        {c('factura', 'No. de factura')}
        {c('factura_fecha', 'Fecha de factura', { placeholder: 'AAAA-MM-DD' })}
      </Seccion>
      <Seccion titulo="Transporte">
        {c('pais_procedencia', 'País procedencia (cód.)')}
        {c('modo_transporte', 'Modo de transporte (cód.)')}
        {c('bandera', 'Bandera (cód.)')}
        {c('depto_destino', 'Depto. destino (cód.)')}
        {c('transportadora', 'Empresa transportadora (cód.)', { ancho: 2 })}
        <Campo nombre="tasa" rotulo="Tasa de cambio" soloLectura valor={TASA_SEMANA.toLocaleString('es-CO')} v={v} ancho={2} />
      </Seccion>
      <div className={css.acciones}><button type="button" className={css.primario} onClick={onSalvar}>Guardar</button></div>
    </div>
  );
}
