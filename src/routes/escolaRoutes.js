const express = require('express');
const router = express.Router();
const escolaController = require('../controllers/escolaController');
const { authMiddleware } = require('../utils/protected');

router.get('/', authMiddleware, escolaController.listarEscolas);
router.post('/', authMiddleware, escolaController.criarEscola);
router.put('/:id', authMiddleware, escolaController.atualizarEscola);
router.delete('/:id', authMiddleware, escolaController.removerEscola);

module.exports = router;