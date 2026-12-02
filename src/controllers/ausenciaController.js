const db = require('../config/database');
const ausenciaService = require('../services/ausenciaService');

async function obterEmailResponsavel(req) {
    const emailDireto = req.usuario?.email || req.user?.email || req.body?.email_responsavel;
    if (emailDireto && String(emailDireto).trim()) {
        return String(emailDireto).trim().toLowerCase();
    }

    const usuarioId = req.usuario?.id || req.userId;
    if (!usuarioId) {
        return null;
    }

    const res = await db.query(
        'SELECT email FROM usuarios WHERE id = $1 LIMIT 1',
        [usuarioId]
    );

    const emailBanco = res.rows[0]?.email;
    return emailBanco ? String(emailBanco).trim().toLowerCase() : null;
}

const criarAusencia = async (req, res) => {
    try {
        const { aluno_id, data_ausencia, turno } = req.body;
        const email_responsavel = await obterEmailResponsavel(req);

        if (!email_responsavel) {
            return res.status(401).json({
                erro: 'E-mail do responsável não identificado na sessão.'
            });
        }

        const novaAusencia = await ausenciaService.criarAusencia({
            aluno_id,
            data_ausencia,
            turno,
            email_responsavel
        });

        return res.status(201).json({
            message: 'Ausência registrada com sucesso!',
            dados: novaAusencia
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            erro: error.message
        });
    }
};

const listarAusenciasPorData = async (req, res) => {
    try {
        const { data } = req.query;

        if (!data) {
            return res.status(400).json({
                erro: 'Informe a data para consultar as ausências.'
            });
        }

        const ausencias = await ausenciaService.listarAusenciasPorData(data);

        return res.status(200).json(ausencias);
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            erro: error.message || 'Erro ao consultar ausências.'
        });
    }
};

const listarAusenciasPorAluno = async (req, res) => {
    try {
        const email_responsavel = await obterEmailResponsavel(req);

        if (!email_responsavel) {
            return res.status(401).json({
                erro: 'Usuário não autenticado.'
            });
        }

        const ausencias = await ausenciaService.listarAusenciasPorAluno(
            req.params.alunoId,
            email_responsavel
        );

        return res.status(200).json(ausencias);
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            erro: error.message || 'Erro ao consultar histórico.'
        });
    }
};

const cancelarAusencia = async (req, res) => {
    try {
        const email_responsavel = await obterEmailResponsavel(req);

        if (!email_responsavel) {
            return res.status(401).json({
                erro: 'Usuário não autenticado.'
            });
        }

        const ausencia = await ausenciaService.cancelarAusencia(
            req.params.id,
            email_responsavel
        );

        return res.status(200).json({
            mensagem: 'Ausência cancelada com sucesso.',
            ausencia
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({
            erro: error.message || 'Erro ao cancelar ausência.'
        });
    }
};

module.exports = {
    criarAusencia,
    listarAusenciasPorData,
    listarAusenciasPorAluno,
    cancelarAusencia
};