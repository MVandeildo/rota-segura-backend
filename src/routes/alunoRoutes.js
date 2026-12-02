const express = require('express');

const router = express.Router();

const alunoController = require('../controllers/alunoController');

const { authMiddleware } = require('../utils/protected');

router.post('/', authMiddleware, alunoController.criarAluno);


router.get('/', authMiddleware, alunoController.listarAlunos);


router.get('/:id', authMiddleware,  alunoController.buscarAlunoPorId);


router.put('/:id', authMiddleware, alunoController.atualizarAluno);


router.delete('/:id', authMiddleware, alunoController.removerAluno);


module.exports = router;