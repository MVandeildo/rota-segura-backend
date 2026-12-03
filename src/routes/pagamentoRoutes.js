const express = require('express');
const router = express.Router();
const pagamentoController = require('../controllers/pagamentoController');
// const authMiddleware = require('../middlewares/authMiddleware'); // use o mesmo middleware das outras rotas

router.get('/', pagamentoController.listar);
router.post('/:id/gerar-pix', pagamentoController.gerarPix);
router.post('/:id/confirmar', pagamentoController.confirmarPagamento);

module.exports = router;