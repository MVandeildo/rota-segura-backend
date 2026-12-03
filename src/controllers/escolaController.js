const EscolaModel = require('../models/EscolaModel');

const obterUsuarioAutenticado = (req) => req.usuario || req.user || null;

const isMotorista = (req) => {
    const usuario = obterUsuarioAutenticado(req);
    const perfil = String(usuario?.perfil || usuario?.role || '').trim().toUpperCase();
    return perfil === 'MOTORISTA';
};

const horarioValido = (valor) =>
    typeof valor === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(valor.trim());

const listarEscolas = async (req, res) => {
    try {
        const escolas = await EscolaModel.findAll();
        return res.status(200).json({ type: 'success', escolas });
    } catch (error) {
        console.error('Erro ao listar escolas:', error);
        return res.status(500).json({ erro: 'Não foi possível carregar as escolas.' });
    }
};

const criarEscola = async (req, res) => {
    try {
        if (!isMotorista(req)) {
            return res.status(403).json({
                erro: 'Acesso negado. Apenas motoristas podem cadastrar escolas.',
            });
        }

        const { nome, endereco, telefone, horario_chegada, horario_saida } = req.body || {};

        if (!nome || !String(nome).trim()) {
            return res.status(400).json({ erro: 'O nome da escola é obrigatório.' });
        }

        const chegada = horario_chegada ? String(horario_chegada).trim() : '07:00';
        const saida = horario_saida ? String(horario_saida).trim() : '12:00';

        if (!horarioValido(chegada) || !horarioValido(saida)) {
            return res.status(400).json({
                erro: 'Horário de chegada ou saída inválido. Use o formato HH:MM.',
            });
        }

        const usuarioAuth = obterUsuarioAutenticado(req);

        const escola = await EscolaModel.create({
            nome: String(nome).trim(),
            endereco: endereco && String(endereco).trim() ? String(endereco).trim() : null,
            telefone: telefone && String(telefone).trim() ? String(telefone).trim() : null,
            horario_chegada: chegada,
            horario_saida: saida,
            criado_por: usuarioAuth?.id ? Number(usuarioAuth.id) : null,
        });

        return res.status(201).json({
            mensagem: 'Escola cadastrada com sucesso.',
            escola,
        });
    } catch (error) {
        console.error('Erro ao criar escola:', error);

        if (error.code === '42P01') {
            return res.status(500).json({
                erro: 'Tabela de escolas não encontrada no banco de dados.',
            });
        }

        return res.status(500).json({
            erro: 'Não foi possível cadastrar a escola.',
        });
    }
};

const atualizarEscola = async (req, res) => {
    try {
        if (!isMotorista(req)) {
            return res.status(403).json({
                erro: 'Acesso negado. Apenas motoristas podem editar escolas.',
            });
        }

        const { nome, endereco, telefone, horario_chegada, horario_saida } = req.body || {};

        if (!nome || !String(nome).trim()) {
            return res.status(400).json({ erro: 'O nome da escola é obrigatório.' });
        }

        const chegada = horario_chegada ? String(horario_chegada).trim() : '07:00';
        const saida = horario_saida ? String(horario_saida).trim() : '12:00';

        if (!horarioValido(chegada) || !horarioValido(saida)) {
            return res.status(400).json({
                erro: 'Horário de chegada ou saída inválido. Use o formato HH:MM.',
            });
        }

        const escola = await EscolaModel.update(Number(req.params.id), {
            nome: String(nome).trim(),
            endereco: endereco && String(endereco).trim() ? String(endereco).trim() : null,
            telefone: telefone && String(telefone).trim() ? String(telefone).trim() : null,
            horario_chegada: chegada,
            horario_saida: saida,
        });

        if (!escola) {
            return res.status(404).json({ erro: 'Escola não encontrada.' });
        }

        return res.status(200).json({
            mensagem: 'Escola atualizada com sucesso.',
            escola,
        });
    } catch (error) {
        console.error('Erro ao atualizar escola:', error);
        return res.status(500).json({ erro: 'Não foi possível atualizar a escola.' });
    }
};

const removerEscola = async (req, res) => {
    try {
        if (!isMotorista(req)) {
            return res.status(403).json({
                erro: 'Acesso negado. Apenas motoristas podem remover escolas.',
            });
        }

        const removida = await EscolaModel.delete(Number(req.params.id));
        if (!removida) {
            return res.status(404).json({ erro: 'Escola não encontrada.' });
        }

        return res.status(200).json({ mensagem: 'Escola removida com sucesso.' });
    } catch (error) {
        console.error('Erro ao remover escola:', error);
        return res.status(500).json({ erro: 'Não foi possível remover a escola.' });
    }
};

module.exports = {
    listarEscolas,
    criarEscola,
    atualizarEscola,
    removerEscola,
};