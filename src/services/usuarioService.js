const bcrypt = require('bcrypt');
const UsuarioModel = require('../models/UsuarioModel');

const PERFIS_VALIDOS = [
    'MOTORISTA',
    'RESPONSAVEL'
];

const criarErro = (mensagem, statusCode) => {
    const error = new Error(mensagem);
    error.statusCode = statusCode;
    return error;
};

const emailValido = (email) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const normalizarPerfil = (perfil) =>
    typeof perfil === 'string' ? perfil.trim().toUpperCase() : '';

const validarId = (id) => {
    const idNumerico = Number(id);

    if (!Number.isInteger(idNumerico) || idNumerico <= 0) {
        throw criarErro('ID de usuário inválido.', 400);
    }

    return idNumerico;
};

const exigirAutenticado = (solicitante) => {
    if (!solicitante || !solicitante.id) {
        throw criarErro('Usuário não autenticado.', 401);
    }
};

const verificarMesmoUsuario = (solicitante, idAlvo) => {
    exigirAutenticado(solicitante);

    if (Number(solicitante.id) !== idAlvo) {
        throw criarErro('Você não tem permissão para acessar ou alterar este usuário.', 403);
    }
};

const definirPerfil = async (id, solicitante, novoPerfil) => {
    const idNumerico = validarId(id ?? solicitante?.id);
    verificarMesmoUsuario(solicitante, idNumerico);

    const perfilNormalizado = normalizarPerfil(novoPerfil);

    if (!PERFIS_VALIDOS.includes(perfilNormalizado)) {
        throw criarErro(
            'Perfil inválido. Escolha MOTORISTA ou RESPONSAVEL.',
            400
        );
    }

    const usuarioExistente = await UsuarioModel.findById(idNumerico);

    if (!usuarioExistente) {
        throw criarErro('Usuário não encontrado.', 404);
    }

    if (typeof UsuarioModel.updatePerfil === 'function') {
        return UsuarioModel.updatePerfil(idNumerico, perfilNormalizado);
    }

    return UsuarioModel.update(idNumerico, { perfil: perfilNormalizado });
};

const criarUsuario = async (dados = {}) => {
    const nome = typeof dados.nome === 'string'
        ? dados.nome.trim()
        : '';

    const email = typeof dados.email === 'string'
        ? dados.email.trim().toLowerCase()
        : '';

    const senha = dados.senha ?? dados.password;
    const perfil = normalizarPerfil(dados.perfil || 'RESPONSAVEL');

    const telefone = typeof dados.telefone === 'string'
        ? dados.telefone.trim() || null
        : null;

    if (!nome || !email || !senha) {
        throw criarErro(
            'Nome, e-mail e senha são obrigatórios.',
            400
        );
    }

    if (!emailValido(email)) {
        throw criarErro('Informe um e-mail válido.', 400);
    }

    if (typeof senha !== 'string' || senha.length < 8) {
        throw criarErro('A senha deve possuir pelo menos 8 caracteres.', 400);
    }

    if (!PERFIS_VALIDOS.includes(perfil)) {
        throw criarErro(
            'Perfil inválido. Escolha MOTORISTA ou RESPONSAVEL.',
            400
        );
    }

    try {
        const emailExistente = await UsuarioModel.findByEmail(email);

        if (emailExistente) {
            throw criarErro(
                'Já existe um usuário cadastrado com este e-mail.',
                409
            );
        }

        const senhaCriptografada = await bcrypt.hash(senha, 10);

        return await UsuarioModel.create({
            nome,
            email,
            senha: senhaCriptografada,
            perfil,
            telefone
        });
    } catch (error) {
        if (error.code === '23505') {
            throw criarErro(
                'Já existe um usuário cadastrado com este e-mail.',
                409
            );
        }

        throw error;
    }
};

const listarUsuarios = async (solicitante) => {
    exigirAutenticado(solicitante);
    return UsuarioModel.findAll();
};

const buscarUsuarioPorId = async (id, solicitante) => {
    const idNumerico = validarId(id);
    verificarMesmoUsuario(solicitante, idNumerico);

    const usuario = await UsuarioModel.findById(idNumerico);

    if (!usuario) {
        throw criarErro('Usuário não encontrado.', 404);
    }

    return usuario;
};

const atualizarUsuario = async (id, solicitante, dados = {}) => {
    const idNumerico = validarId(id);
    verificarMesmoUsuario(solicitante, idNumerico);

    const usuarioExistente = await UsuarioModel.findById(idNumerico);

    if (!usuarioExistente) {
        throw criarErro('Usuário não encontrado.', 404);
    }

    const dadosAtualizados = {};

    if (Object.prototype.hasOwnProperty.call(dados, 'nome')) {
        if (typeof dados.nome !== 'string' || !dados.nome.trim()) {
            throw criarErro('Nome não pode ser vazio.', 400);
        }

        dadosAtualizados.nome = dados.nome.trim();
    }

    if (Object.prototype.hasOwnProperty.call(dados, 'email')) {
        const email = typeof dados.email === 'string'
            ? dados.email.trim().toLowerCase()
            : '';

        if (!emailValido(email)) {
            throw criarErro('Informe um e-mail válido.', 400);
        }

        const emailExistente = await UsuarioModel.findByEmail(email);

        if (emailExistente && emailExistente.id !== usuarioExistente.id) {
            throw criarErro(
                'Já existe outro usuário cadastrado com este e-mail.',
                409
            );
        }

        dadosAtualizados.email = email;
    }

    if (Object.prototype.hasOwnProperty.call(dados, 'perfil')) {
        const novoPerfil = normalizarPerfil(dados.perfil);

        if (!PERFIS_VALIDOS.includes(novoPerfil)) {
            throw criarErro(
                'Perfil inválido. Escolha MOTORISTA ou RESPONSAVEL.',
                400
            );
        }

        dadosAtualizados.perfil = novoPerfil;
    }

    if (
        Object.prototype.hasOwnProperty.call(dados, 'senha') ||
        Object.prototype.hasOwnProperty.call(dados, 'password')
    ) {
        const senhaBruta = dados.senha ?? dados.password;

        if (typeof senhaBruta !== 'string' || senhaBruta.length < 8) {
            throw criarErro(
                'A senha deve possuir pelo menos 8 caracteres.',
                400
            );
        }

        dadosAtualizados.senha = await bcrypt.hash(senhaBruta, 10);
    }

    if (Object.prototype.hasOwnProperty.call(dados, 'telefone')) {
        dadosAtualizados.telefone =
            typeof dados.telefone === 'string'
                ? dados.telefone.trim() || null
                : null;
    }

    if (Object.keys(dadosAtualizados).length === 0) {
        throw criarErro(
            'Informe ao menos um campo válido para atualizar.',
            400
        );
    }

    try {
        return await UsuarioModel.update(
            idNumerico,
            dadosAtualizados
        );
    } catch (error) {
        if (error.code === '23505') {
            throw criarErro(
                'Já existe outro usuário cadastrado com este e-mail.',
                409
            );
        }

        throw error;
    }
};

const removerUsuario = async (id, solicitante) => {
    const idNumerico = validarId(id);
    verificarMesmoUsuario(solicitante, idNumerico);

    try {
        const usuario = await UsuarioModel.delete(idNumerico);

        if (!usuario) {
            throw criarErro('Usuário não encontrado.', 404);
        }

        return usuario;
    } catch (error) {
        if (error.code === '23503') {
            throw criarErro(
                'Usuário vinculado a outros registros não pode ser removido.',
                409
            );
        }

        throw error;
    }
};

module.exports = {
    definirPerfil,
    criarUsuario,
    listarUsuarios,
    buscarUsuarioPorId,
    atualizarUsuario,
    removerUsuario
};