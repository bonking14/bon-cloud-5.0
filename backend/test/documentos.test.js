const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { app, db, reiniciarDb } = require('./helpers');

const sesion = (datos = {}) => `Bearer ${jwt.sign({ id: 7, email: 'ana@example.com', nombre: 'Ana', rol: 'estudiante', ...datos }, process.env.JWT_SECRET)}`;
const sql = (patron) => db.consultas.filter((c) => patron.test(c.sql));
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 0x20)]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const fila = { id: 5, practica: 'sigloxxii-importacion', nombre: 'factura.pdf', tipo: 'application/pdf', tamano: PDF.length, subido_en: '2026-12-09T00:00:00.000Z' };

beforeEach(reiniciarDb);

const subir = (cuerpo, { practica = 'sigloxxii-importacion', nombre = 'factura.pdf', tipo = 'application/pdf', auth = sesion() } = {}) => {
  const r = request(app).post(`/api/documentos?practica=${encodeURIComponent(practica)}&nombre=${encodeURIComponent(nombre)}`).set('Content-Type', tipo);
  return (auth ? r.set('Authorization', auth) : r).send(cuerpo);
};

describe('documentos adjuntos a una práctica', () => {
  test('sin sesión → 401 (el invitado no adjunta)', async () => {
    assert.equal((await subir(PDF, { auth: null })).status, 401);
    assert.equal((await request(app).get('/api/documentos')).status, 401);
  });

  test('sube un PDF a nombre de quien tiene la sesión, con topes en la misma consulta', async () => {
    db.responder = async (s) => (/^INSERT INTO documentos_practica/.test(s.trim()) ? { rows: [fila] } : { rows: [] });
    const res = await subir(PDF);
    assert.equal(res.status, 201);
    assert.equal(res.body.documento.nombre, 'factura.pdf');
    const [ins] = sql(/^INSERT INTO documentos_practica/);
    assert.deepEqual(ins.params.slice(0, 5), [7, 'sigloxxii-importacion', 'factura.pdf', 'application/pdf', PDF.length]);
    assert.ok(Buffer.isBuffer(ins.params[5]));
    assert.match(ins.sql, /COUNT\(\*\)/);
    assert.match(ins.sql, /SUM\(tamano\)/);
  });

  test('el tipo se revisa por el contenido: un .pdf que no es PDF se rechaza', async () => {
    const res = await subir(Buffer.from('MZ esto es un ejecutable'), { nombre: 'factura.pdf' });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /PDF, JPG o PNG/);
    assert.equal(sql(/INSERT/).length, 0);
  });

  test('una imagen PNG se guarda como image/png aunque el navegador diga otra cosa', async () => {
    db.responder = async (s, p) => (/^INSERT/.test(s.trim()) ? { rows: [{ ...fila, tipo: p[3] }] } : { rows: [] });
    const res = await subir(PNG, { nombre: 'foto.png', tipo: 'application/octet-stream' });
    assert.equal(res.status, 201);
    assert.equal(sql(/^INSERT/)[0].params[3], 'image/png');
  });

  test('práctica desconocida, sin nombre o archivo vacío → 400; el nombre se limpia', async () => {
    assert.equal((await subir(PDF, { practica: 'otra' })).status, 400);
    assert.equal((await subir(PDF, { nombre: '' })).status, 400);
    assert.equal((await subir(Buffer.alloc(0))).status, 400);
    db.responder = async (s) => (/^INSERT/.test(s.trim()) ? { rows: [fila] } : { rows: [] });
    await subir(PDF, { nombre: '../../etc/"fac<tu>ra".pdf' });
    assert.equal(sql(/^INSERT/)[0].params[2], 'factura.pdf');
  });

  test('pasar el tope de cantidad o de espacio → 400 con el motivo', async () => {
    db.responder = async () => ({ rows: [] });
    const res = await subir(PDF);
    assert.equal(res.status, 400);
    assert.match(res.body.error, /máximo 10 documentos por práctica y 30 MB/);
  });

  test('un archivo de más de 3 MB se corta con 413', async () => {
    const grande = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(3 * 1024 * 1024 + 10)]);
    assert.equal((await subir(grande)).status, 413);
    assert.equal(sql(/INSERT/).length, 0);
  });

  test('lista solo los propios y sin el contenido', async () => {
    db.responder = async () => ({ rows: [fila] });
    const res = await request(app).get('/api/documentos?practica=sigloxxii-importacion').set('Authorization', sesion());
    assert.equal(res.status, 200);
    assert.equal(res.body.documentos[0].datos, undefined);
    assert.deepEqual(sql(/FROM documentos_practica/)[0].params, [7, 'sigloxxii-importacion']);
    assert.doesNotMatch(sql(/FROM documentos_practica/)[0].sql, /datos/);
  });

  test('quitar solo borra los propios', async () => {
    const res = await request(app).delete('/api/documentos/5').set('Authorization', sesion());
    assert.equal(res.status, 404);
    assert.deepEqual(sql(/^DELETE FROM documentos_practica/)[0].params, [5, 7]);
  });

  test('descargar: el permiso (dueño, administrador o profesor de su grupo) se revisa en la base', async () => {
    db.responder = async () => ({ rows: [{ nombre: 'factura de ñandú.pdf', tipo: 'application/pdf', datos: PDF }] });
    const res = await request(app).get('/api/documentos/5/archivo').set('Authorization', sesion({ rol: 'administrador' }));
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'application/pdf');
    assert.match(res.headers['content-disposition'], /filename\*=UTF-8''factura%20de%20%C3%B1and%C3%BA\.pdf/);
    assert.match(res.headers['content-security-policy'], /sandbox/);
    const [q] = sql(/FROM documentos_practica d/);
    assert.deepEqual(q.params, [5, 7], 'el rol del token no se usa');
    assert.match(q.sql, /yo\.rol = 'administrador'/);
    assert.match(q.sql, /g\.profesor_id = \$2/);
    db.responder = async () => ({ rows: [] });
    assert.equal((await request(app).get('/api/documentos/5/archivo').set('Authorization', sesion())).status, 404);
  });

  test('el profesor ve la lista de documentos de un estudiante de su grupo; de otro grupo no', async () => {
    db.responder = async (s) => {
      if (/^SELECT rol, bloqueado/.test(s.trim())) return { rows: [{ rol: 'profesor', bloqueado: false }] };
      if (/FROM grupos g JOIN grupo_miembros/.test(s)) return { rows: [] };
      return { rows: [fila] };
    };
    const ajeno = await request(app).get('/api/grupos/3/miembros/9/documentos').set('Authorization', sesion());
    assert.equal(ajeno.status, 404);
    db.responder = async (s) => (/^SELECT rol, bloqueado/.test(s.trim()) ? { rows: [{ rol: 'profesor', bloqueado: false }] } : { rows: [fila] });
    const propio = await request(app).get('/api/grupos/3/miembros/9/documentos').set('Authorization', sesion());
    assert.equal(propio.status, 200);
    assert.equal(propio.body.documentos[0].nombre, 'factura.pdf');
    db.responder = async (s) => (/^SELECT rol, bloqueado/.test(s.trim()) ? { rows: [{ rol: 'estudiante', bloqueado: false }] } : { rows: [fila] });
    assert.equal((await request(app).get('/api/grupos/3/miembros/9/documentos').set('Authorization', sesion())).status, 403);
  });
});
