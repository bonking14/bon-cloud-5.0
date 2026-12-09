const pool = require('../config/db');
const { PRACTICAS } = require('./practicasController');

// Documentos que el estudiante adjunta a una práctica: los que le entregó el profesor
// (factura, documento de transporte, lista de empaque…), en PDF o foto.
const MB = 1024 * 1024;
const MAX_BYTES = 3 * MB;
const MAX_POR_PRACTICA = 10;
const MAX_TOTAL = 30 * MB;

// Solo PDF, JPG y PNG, y se revisa el contenido: no basta con el nombre o el tipo que diga el navegador
const TIPOS = [
  { tipo: 'application/pdf', firma: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { tipo: 'image/png', firma: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { tipo: 'image/jpeg', firma: [0xff, 0xd8, 0xff] },
];
const tipoDe = (buf) => TIPOS.find((t) => buf.length >= t.firma.length && t.firma.every((b, i) => buf[i] === b))?.tipo;

const idDe = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
// Sin rutas ni caracteres de control; se conserva la extensión si hay que recortar
const limpiarNombre = (n) => {
  const base = String(n || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"<>|*?:]/g, '').trim();
  if (!base) return null;
  if (base.length <= 120) return base;
  const punto = base.lastIndexOf('.');
  const ext = punto > 0 && base.length - punto <= 6 ? base.slice(punto) : '';
  return base.slice(0, 120 - ext.length) + ext;
};

const publico = (d) => ({ id: d.id, practica: d.practica, nombre: d.nombre, tipo: d.tipo, tamano: d.tamano, subidoEn: d.subido_en });
const COLUMNAS = 'id, practica, nombre, tipo, tamano, subido_en';

// Los míos, de una práctica o de todas
const listar = async (req, res) => {
  const practica = req.query.practica;
  if (practica !== undefined && !PRACTICAS.includes(practica)) return res.status(400).json({ error: 'Práctica inválida.' });
  const r = await pool.query(
    `SELECT ${COLUMNAS} FROM documentos_practica WHERE usuario_id = $1 AND ($2::text IS NULL OR practica = $2) ORDER BY id`,
    [req.usuario.id, practica ?? null]
  );
  res.json({ documentos: r.rows.map(publico), limites: { maxBytes: MAX_BYTES, maxPorPractica: MAX_POR_PRACTICA } });
};

// El archivo llega tal cual en el cuerpo; el nombre y la práctica, en la dirección
const subir = async (req, res) => {
  const { practica } = req.query;
  const nombre = limpiarNombre(req.query.nombre);
  if (!PRACTICAS.includes(practica)) return res.status(400).json({ error: 'Práctica inválida.' });
  if (!nombre) return res.status(400).json({ error: 'Falta el nombre del archivo.' });
  const datos = Buffer.isBuffer(req.body) ? req.body : null;
  if (!datos || !datos.length) return res.status(400).json({ error: 'Solo se pueden adjuntar archivos PDF, JPG o PNG.' });
  const tipo = tipoDe(datos);
  if (!tipo) return res.status(400).json({ error: 'Solo se pueden adjuntar archivos PDF, JPG o PNG.' });

  // Los topes van en la misma consulta: dos envíos a la vez no los pasan
  const r = await pool.query(
    `INSERT INTO documentos_practica (usuario_id, practica, nombre, tipo, tamano, datos)
     SELECT $1, $2, $3, $4, $5, $6
      WHERE (SELECT COUNT(*) FROM documentos_practica WHERE usuario_id = $1 AND practica = $2) < $7
        AND (SELECT COALESCE(SUM(tamano), 0) FROM documentos_practica WHERE usuario_id = $1) + $5 <= $8
  RETURNING ${COLUMNAS}`,
    [req.usuario.id, practica, nombre, tipo, datos.length, datos, MAX_POR_PRACTICA, MAX_TOTAL]
  );
  if (!r.rows.length) {
    return res.status(400).json({ error: `Llegaste al límite: máximo ${MAX_POR_PRACTICA} documentos por práctica y ${MAX_TOTAL / MB} MB en total. Quita alguno para adjuntar otro.` });
  }
  res.status(201).json({ mensaje: 'Documento adjuntado.', documento: publico(r.rows[0]) });
};

const eliminar = async (req, res) => {
  const id = idDe(req.params.id);
  const r = id ? await pool.query('DELETE FROM documentos_practica WHERE id = $1 AND usuario_id = $2 RETURNING id', [id, req.usuario.id]) : { rows: [] };
  if (!r.rows.length) return res.status(404).json({ error: 'Documento no encontrado.' });
  res.json({ mensaje: 'Documento quitado.' });
};

// Lo ve el dueño, el administrador, o el profesor de un grupo al que pertenece el dueño.
// Si no puede verlo responde 404, para no revelar qué documentos existen.
const descargar = async (req, res) => {
  const id = idDe(req.params.id);
  // El rol de quien pide se lee de la base, no del token: quitarle el rol surte efecto de inmediato
  const r = id ? await pool.query(
    `SELECT d.nombre, d.tipo, d.datos
       FROM documentos_practica d
       JOIN usuarios yo ON yo.id = $2 AND NOT yo.bloqueado
      WHERE d.id = $1
        AND (d.usuario_id = $2
             OR yo.rol = 'administrador'
             OR (yo.rol = 'profesor' AND EXISTS (
                   SELECT 1 FROM grupo_miembros m JOIN grupos g ON g.id = m.grupo_id
                    WHERE m.usuario_id = d.usuario_id AND g.profesor_id = $2)))`,
    [id, req.usuario.id]
  ) : { rows: [] };
  const d = r.rows[0];
  if (!d) return res.status(404).json({ error: 'Documento no encontrado.' });
  res.set({
    'Content-Type': d.tipo,
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(d.nombre)}`,
    'Content-Security-Policy': "sandbox; default-src 'none'",
    'Cache-Control': 'private, no-store',
  });
  res.send(d.datos);
};

// Para el panel del profesor: los documentos de un estudiante de su grupo
const deEstudiante = async (req, res) => {
  const grupoId = idDe(req.params.id);
  const usuarioId = idDe(req.params.usuarioId);
  const r = grupoId && usuarioId ? await pool.query(
    `SELECT 1 FROM grupos g JOIN grupo_miembros m ON m.grupo_id = g.id
      WHERE g.id = $1 AND m.usuario_id = $2 AND (g.profesor_id = $3 OR $4)`,
    [grupoId, usuarioId, req.usuario.id, req.usuario.rol === 'administrador']
  ) : { rows: [] };
  if (!r.rows.length) return res.status(404).json({ error: 'Ese estudiante no está en el grupo.' });
  const docs = await pool.query(`SELECT ${COLUMNAS} FROM documentos_practica WHERE usuario_id = $1 ORDER BY practica, id`, [usuarioId]);
  res.json({ documentos: docs.rows.map(publico) });
};

module.exports = { listar, subir, eliminar, descargar, deEstudiante, MAX_BYTES, tipoDe };
