const express = require('express');
const usuarioController = require('../controllers/usuarioController');
const { authMiddleware } = require('../utils/protected');

const router = express.Router();

router.use(authMiddleware);

router.post('/', usuarioController.criarUsuario);
router.get('/', usuarioController.listarUsuarios);
router.get('/:id', usuarioController.buscarUsuario);
router.put('/:id', usuarioController.atualizarUsuario);
router.patch('/:id', usuarioController.atualizarUsuario);
router.patch('/:id/perfil', usuarioController.definirPerfil);
router.delete('/:id', usuarioController.removerUsuario);

module.exports = router;