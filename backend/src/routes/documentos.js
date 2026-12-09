const express = require('express');
const verificarToken = require('../middleware/auth');
const d = require('../controllers/documentosController');

const router = express.Router();
router.use(verificarToken);
router.get('/', d.listar);
// El archivo viaja crudo (sin base64); lo que pase del tope se corta con 413
router.post('/', express.raw({ type: () => true, limit: d.MAX_BYTES }), d.subir);
router.get('/:id/archivo', d.descargar);
router.delete('/:id', d.eliminar);

module.exports = router;
