const alunoService = require('../services/alunoService');
const UsuarioModel = require('../models/UsuarioModel');

const PERFIS_PERMITIDOS_CADASTRO = ['MOTORISTA'];

const obterPerfilNormalizado = async (req) => {
    const u = req.usuario || req.user || {};
    const usuarioId = u.id || u.usuarioId || u.userId;

    if (usuarioId) {
        const usuarioDb = await UsuarioModel.findById(Number(usuarioId));
        if (usuarioDb?.perfil) {
            return String(usuarioDb.perfil).trim().toUpperCase();
        }
    }

    const perfilBruto = u.perfil || u.role || u.tipo || u.perfil_usuario || '';
    return String(perfilBruto).trim().toUpperCase();
};

const criarAluno = async (req, res) => {
    try {
        const perfilNormalizado = await obterPerfilNormalizado(req);

        console.log('[criarAluno] req.usuario:', req.usuario, '| perfilNormalizado:', perfilNormalizado);
        if (!PERFIS_PERMITIDOS_CADASTRO.includes(perfilNormalizado)) {
            return res.status(403).json({
                erro: 'Acesso negado. Apenas usuários com perfil Motorista podem cadastrar estudantes.'
            });
        }

        const { matricula, email_responsavel, responsavel_id, ...restoBody } = req.body;

        const emailResponsavelInformado =
            typeof email_responsavel === 'string' && email_responsavel.trim() !== ''
                ? email_responsavel.trim().toLowerCase()
                : null;

        let emailResponsavelValidado = null;
        let responsavelIdValidado = responsavel_id ? Number(responsavel_id) : null;

        if (emailResponsavelInformado) {
            const usuarioResponsavel = await UsuarioModel.findByEmail(emailResponsavelInformado);

            if (!usuarioResponsavel) {
                return res.status(400).json({
                    erro: 'Não existe nenhum usuário cadastrado com este e-mail de responsável.'
                });
            }

            emailResponsavelValidado = usuarioResponsavel.email;
            if (!responsavelIdValidado && usuarioResponsavel.id) {
                responsavelIdValidado = Number(usuarioResponsavel.id);
            }
        }

        const usuarioId = req.usuario?.id ? Number(req.usuario.id) : null;

        const dadosAluno = {
            ...restoBody,
            matricula: matricula ? String(matricula).trim() : null,
            email_responsavel: emailResponsavelValidado,
            responsavel_id: responsavelIdValidado,
            usuario_id: usuarioId
        };

        const aluno = await alunoService.criarAluno(dadosAluno);

        return res.status(201).json({
            mensagem: 'Aluno cadastrado com sucesso.',
            aluno
        });
    } catch (error) {
        console.error('Erro ao criar aluno:', error);
        return res.status(400).json({
            erro: error.message
        });
    }
};

const listarAlunos = async (req, res) => {
    try {
        const usuarioId = req.usuario?.id;
        const userPerfil = obterPerfilNormalizado(req);

        let alunos = [];

        if (userPerfil === 'RESPONSAVEL') {
            alunos = usuarioId
                ? await alunoService.listarAlunosPorResponsavel(Number(usuarioId))
                : [];
        } else {
            alunos = await alunoService.listarAlunos();
        }

        return res.status(200).json({
            type: 'success',
            alunos
        });
    } catch (error) {
        return res.status(400).json({
            erro: error.message
        });
    }
};

const buscarAlunoPorId = async (req, res) => {
    try {
        const aluno = await alunoService.buscarAlunoPorId(req.params.id);

        return res.status(200).json(aluno);
    } catch (error) {
        return res.status(404).json({
            erro: error.message
        });
    }
};

const atualizarAluno = async (req, res) => {
    try {
        const perfilNormalizado = await obterPerfilNormalizado(req);

        if (!PERFIS_PERMITIDOS_CADASTRO.includes(perfilNormalizado)) {
            return res.status(403).json({
                erro: 'Acesso negado. Apenas usuários com perfil Motorista podem editar estudantes.'
            });
        }

        const dadosAtualizacao = { ...req.body };
        if (dadosAtualizacao.matricula) {
            dadosAtualizacao.matricula = String(dadosAtualizacao.matricula).trim();
        }

        const aluno = await alunoService.atualizarAluno(
            req.params.id,
            dadosAtualizacao
        );

        return res.status(200).json({
            mensagem: 'Aluno atualizado com sucesso.',
            aluno
        });
    } catch (error) {
        return res.status(error.statusCode || 400).json({
            erro: error.message
        });
    }
};

const removerAluno = async (req, res) => {
    try {
        const perfilNormalizado = await obterPerfilNormalizado(req);

        if (!PERFIS_PERMITIDOS_CADASTRO.includes(perfilNormalizado)) {
            return res.status(403).json({
                erro: 'Acesso negado. Apenas usuários com perfil Motorista podem remover estudantes.'
            });
        }

        const aluno = await alunoService.removerAluno(req.params.id);

        return res.status(200).json({
            mensagem: 'Aluno inativado com sucesso.',
            aluno
        });
    } catch (error) {
        return res.status(error.statusCode || 404).json({
            erro: error.message
        });
    }
};

module.exports = {
    criarAluno,
    listarAlunos,
    buscarAlunoPorId,
    atualizarAluno,
    removerAluno
};