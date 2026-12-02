const usuarioService = require('../services/usuarioService');

const responderErro = (res, error, mensagem) => {
    return res.status(error.statusCode || 500).json({
        erro: error.statusCode ? error.message : mensagem,
        message: error.statusCode ? error.message : mensagem,
        type: 'error'
    });
};

const criarUsuario = async (req, res) => {
    try {
        const usuario = await usuarioService.criarUsuario(req.body);

        return res.status(201).json({
            mensagem: 'Usuário cadastrado com sucesso.',
            message: 'Usuário cadastrado com sucesso.',
            type: 'success',
            usuario
        });
    } catch (error) {
        return responderErro(res, error, 'Erro ao cadastrar usuário.');
    }
};

const definirPerfil = async (req, res) => {
    try {
        const usuarioId = req.params.id || req.usuario?.id;
        const perfil = req.body?.perfil;

        const usuario = typeof usuarioService.definirPerfil === 'function'
            ? await usuarioService.definirPerfil(usuarioId, req.usuario, perfil)
            : await usuarioService.atualizarUsuario(usuarioId, req.usuario, { perfil });

        return res.status(200).json({
            mensagem: 'Perfil definido com sucesso.',
            message: 'Perfil definido com sucesso.',
            type: 'success',
            usuario,
            user: usuario
        });
    } catch (error) {
        return responderErro(res, error, 'Erro ao definir o perfil do usuário.');
    }
};

const listarUsuarios = async (req, res) => {
    try {
        const usuarios = await usuarioService.listarUsuarios(req.usuario);

        return res.status(200).json(usuarios);
    } catch (error) {
        return responderErro(res, error, 'Erro ao listar usuários.');
    }
};

const buscarUsuario = async (req, res) => {
    try {
        const usuario = await usuarioService.buscarUsuarioPorId(
            req.params.id,
            req.usuario
        );

        return res.status(200).json(usuario);
    } catch (error) {
        return responderErro(res, error, 'Erro ao buscar usuário.');
    }
};

const atualizarUsuario = async (req, res) => {
    try {
        const usuario = await usuarioService.atualizarUsuario(
            req.params.id,
            req.usuario,
            req.body
        );

        return res.status(200).json({
            mensagem: 'Usuário atualizado com sucesso.',
            message: 'Usuário atualizado com sucesso.',
            type: 'success',
            usuario
        });
    } catch (error) {
        return responderErro(res, error, 'Erro ao atualizar usuário.');
    }
};

const removerUsuario = async (req, res) => {
    try {
        const usuario = await usuarioService.removerUsuario(
            req.params.id,
            req.usuario
        );

        return res.status(200).json({
            mensagem: 'Usuário removido com sucesso.',
            message: 'Usuário removido com sucesso.',
            type: 'success',
            usuario
        });
    } catch (error) {
        return responderErro(res, error, 'Erro ao remover usuário.');
    }
};

module.exports = {
    criarUsuario,
    definirPerfil,
    listarUsuarios,
    buscarUsuario,
    atualizarUsuario,
    removerUsuario
};