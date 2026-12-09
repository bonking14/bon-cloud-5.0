import { useCallback, useEffect, useRef, useState } from 'react';
import { pedir } from '../auth/api.js';
import css from './Adjuntos.module.css';

export const TIPOS_ADJUNTO = ['application/pdf', 'image/jpeg', 'image/png'];
export const MAX_BYTES_ADJUNTO = 3 * 1024 * 1024;

export const tamanoLegible = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

// Abre un documento guardado. El servidor pide la sesión, así que se baja con el token y se
// muestra desde el navegador. La pestaña se abre antes de esperar, para que no la bloqueen.
export async function abrirAdjunto(doc, tokenApi) {
  const ventana = window.open('', '_blank');
  try {
    const blob = await pedir(`/documentos/${doc.id}/archivo`, { token: tokenApi, comoArchivo: true });
    const url = URL.createObjectURL(new Blob([blob], { type: doc.tipo }));
    if (ventana) ventana.location.href = url;
    else {
      const a = document.createElement('a');
      a.href = url; a.download = doc.nombre; a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) {
    if (ventana) ventana.close();
    throw err;
  }
}

export function ListaAdjuntos({ documentos, tokenApi, onQuitar, onError }) {
  if (!documentos.length) return null;
  const ver = (d) => abrirAdjunto(d, tokenApi).catch((err) => onError?.(err.message));
  return (
    <ul className={css.lista}>
      {documentos.map((d) => (
        <li key={d.id}>
          <span className={css.nombre} title={d.nombre}>{d.tipo === 'application/pdf' ? '📄' : '🖼️'} {d.nombre}</span>
          <small>{tamanoLegible(d.tamano)}</small>
          <button type="button" className={css.boton} onClick={() => ver(d)} aria-label={`Ver ${d.nombre}`}>Ver</button>
          {onQuitar && <button type="button" className={css.boton} onClick={() => onQuitar(d)} aria-label={`Quitar ${d.nombre}`}>Quitar</button>}
        </li>
      ))}
    </ul>
  );
}

// El estudiante adjunta a su práctica los documentos que le entregó el profesor
export default function Adjuntos({ practica, tokenApi }) {
  const [docs, setDocs] = useState([]);
  const [msg, setMsg] = useState(null);
  const [subiendo, setSubiendo] = useState(false);
  const entrada = useRef(null);

  const cargar = useCallback(() => {
    if (!tokenApi) return;
    pedir(`/documentos?practica=${practica}`, { token: tokenApi })
      .then((d) => setDocs(d.documentos || []))
      .catch((err) => setMsg({ texto: err.message, error: true }));
  }, [practica, tokenApi]);
  useEffect(cargar, [cargar]);

  if (!tokenApi) {
    return <p className={css.ayuda}>Con una cuenta puedes adjuntar aquí los documentos que te entregue tu profesor (PDF o fotos), y él los ve en el panel de su grupo. Como invitado no se guardan.</p>;
  }

  const elegir = async (e) => {
    const archivos = [...e.target.files];
    e.target.value = '';
    if (!archivos.length) return;
    setSubiendo(true);
    const malos = [];
    let subidos = 0;
    for (const f of archivos) {
      if (!TIPOS_ADJUNTO.includes(f.type)) { malos.push(`${f.name}: solo PDF, JPG o PNG`); continue; }
      if (f.size > MAX_BYTES_ADJUNTO) { malos.push(`${f.name}: pesa más de 3 MB`); continue; }
      try {
        const d = await pedir(`/documentos?practica=${practica}&nombre=${encodeURIComponent(f.name)}`, { metodo: 'POST', token: tokenApi, archivo: f });
        setDocs((x) => [...x, d.documento]);
        subidos += 1;
      } catch (err) { malos.push(`${f.name}: ${err.message}`); }
    }
    setSubiendo(false);
    setMsg(malos.length
      ? { texto: `${subidos ? `Se adjuntaron ${subidos}. ` : ''}No se pudo adjuntar: ${malos.join(' · ')}`, error: true }
      : { texto: subidos === 1 ? 'Documento adjuntado.' : `Se adjuntaron ${subidos} documentos.` });
  };

  const quitar = async (d) => {
    if (!window.confirm(`¿Quitar ${d.nombre}?`)) return;
    try {
      await pedir(`/documentos/${d.id}`, { metodo: 'DELETE', token: tokenApi });
      setDocs((x) => x.filter((y) => y.id !== d.id));
      setMsg({ texto: 'Documento quitado.' });
    } catch (err) { setMsg({ texto: err.message, error: true }); }
  };

  return (
    <div className={css.caja} data-testid="adjuntos">
      <p className={css.ayuda}>Adjunta los documentos que te entregó tu profesor (factura, documento de transporte, lista de empaque…). Tu profesor los ve en el panel de su grupo. PDF, JPG o PNG, hasta 3 MB cada uno y 10 por práctica.</p>
      <ListaAdjuntos documentos={docs} tokenApi={tokenApi} onQuitar={quitar} onError={(t) => setMsg({ texto: t, error: true })} />
      <input ref={entrada} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple hidden onChange={elegir} aria-label="Elegir documentos para adjuntar" />
      <button type="button" className="btn-card" disabled={subiendo} onClick={() => entrada.current?.click()}>{subiendo ? 'Adjuntando…' : 'Adjuntar documentos'}</button>
      {msg && <p className={msg.error ? css.error : css.ok} role="status">{msg.texto}</p>}
    </div>
  );
}
