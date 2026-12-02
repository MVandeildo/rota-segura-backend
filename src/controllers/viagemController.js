const db = require('../config/database');
const ViagemModel = require('../models/viagemModel');
const fcmService = require('../services/fcmService');
const { calcularETA } = require('../services/etaService');

const idPositivo = (valor) => Number.isInteger(Number(valor)) && Number(valor) > 0;

async function persistirNotificacaoNoBanco({
    remetenteId = null,
    destinatarioId = null,
    rotaId = null,
    turmaId = null,
    titulo,
    mensagem,
    categoria = 'ALERTAS_TRANSPORTE',
    escopo = 'ROTA'
}) {
    try {
        await db.query(
            `INSERT INTO notificacoes
                (remetente_id, destinatario_id, escopo, rota_id, turma_id, categoria, titulo, mensagem, lida, criado_em)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, NOW())`,
            [
                remetenteId,
                destinatarioId,
                escopo,
                rotaId,
                turmaId,
                categoria,
                titulo,
                mensagem
            ]
        );
    } catch (err) {
        console.error('Erro ao persistir notificação na tabela notificacoes:', err.message);
    }
}

async function dispararNotificacaoRotaSegura(payload, opcoesBanco = {}) {
    await persistirNotificacaoNoBanco({
        remetenteId: opcoesBanco.remetenteId ?? null,
        destinatarioId: opcoesBanco.destinatarioId ?? null,
        rotaId: payload.rotaId ?? null,
        turmaId: opcoesBanco.turmaId ?? null,
        titulo: payload.titulo,
        mensagem: payload.mensagem,
        categoria: opcoesBanco.categoria || 'ALERTAS_TRANSPORTE',
        escopo: opcoesBanco.escopo || 'ROTA'
    });

    if (typeof fcmService?.notificarResponsaveisDaRota !== 'function') {
        return;
    }

    try {
        return await fcmService.notificarResponsaveisDaRota(payload);
    } catch (err) {
        console.warn('Falha ao notificar responsáveis da rota via FCM:', err.message);
    }
}

async function obterDestinoRota(rotaId, bodyDestino = {}) {
    if (
        bodyDestino.destino_lat != null &&
        bodyDestino.destino_lng != null &&
        Number.isFinite(Number(bodyDestino.destino_lat)) &&
        Number.isFinite(Number(bodyDestino.destino_lng))
    ) {
        return {
            destinoLat: Number(bodyDestino.destino_lat),
            destinoLng: Number(bodyDestino.destino_lng)
        };
    }

    if (!rotaId) return null;

    try {
        const res = await db.query(
            `SELECT destino_lat, destino_lng
             FROM rotas
             WHERE id = $1
               AND destino_lat IS NOT NULL
               AND destino_lng IS NOT NULL
             LIMIT 1`,
            [rotaId]
        );

        const row = res.rows?.[0];
        if (!row) return null;

        const lat = Number(row.destino_lat);
        const lng = Number(row.destino_lng);

        if (
            Number.isFinite(lat) && Number.isFinite(lng) &&
            lat >= -90 && lat <= 90 &&
            lng >= -180 && lng <= 180
        ) {
            return { destinoLat: lat, destinoLng: lng };
        }
    } catch (error) {
        console.warn('Erro ao buscar destino_lat/destino_lng da rota:', error.message);
    }

    return null;
}

async function verificarAlerta30MinDesembarque(
    viagem,
    { latitude, longitude, destino_lat, destino_lng, eta_minutos }
) {
    if (!viagem?.rota_id) {
        return;
    }

    let duracaoMinutos = null;

    if (eta_minutos !== undefined && eta_minutos !== null && Number.isFinite(Number(eta_minutos))) {
        duracaoMinutos = Number(eta_minutos);
    } else if (typeof calcularETA === 'function') {
        const destino = await obterDestinoRota(viagem.rota_id, { destino_lat, destino_lng });
        if (destino) {
            const etaInfo = await calcularETA(
                Number(latitude),
                Number(longitude),
                destino.destinoLat,
                destino.destinoLng
            );
            duracaoMinutos = etaInfo?.duracaoMinutos ?? null;
        }
    }

    if (duracaoMinutos === null || duracaoMinutos > 30) {
        return;
    }

    const jaNotificado = await db.query(
        `SELECT 1
         FROM notificacoes
         WHERE rota_id = $1
           AND titulo = 'Chegada próxima (30 min)'
           AND criado_em >= NOW() - INTERVAL '90 minutes'
         LIMIT 1`,
        [viagem.rota_id]
    );

    if (jaNotificado.rows.length > 0) {
        return;
    }

    const minutosArredondados = Math.max(1, Math.round(duracaoMinutos));
    await dispararNotificacaoRotaSegura(
        {
            rotaId: viagem.rota_id,
            titulo: 'Chegada próxima (30 min)',
            mensagem: `O transporte escolar está a aproximadamente ${minutosArredondados} minuto(s) do desembarque.`,
            tipo: 'PROXIMO_DESEMBARQUE',
            dadosExtras: { viagem_id: String(viagem.id) }
        },
        {
            remetenteId: viagem.motorista_id || null,
            destinatarioId: viagem.motorista_id || null,
            categoria: 'ALERTAS_TRANSPORTE',
            escopo: 'ROTA'
        }
    );
}

async function concluirViagemEAlertar(viagemId, req, res) {
    const viagem = await ViagemModel.finalizarViagem(Number(viagemId));
    if (!viagem) {
        return res.status(409).json({
            erro: 'A viagem já foi finalizada ou não está mais em andamento.'
        });
    }

    const motoristaId = viagem.motorista_id || req.usuario?.id || null;
    const nomeRota = viagem.rota_nome || `Rota #${viagem.rota_id}`;

    await dispararNotificacaoRotaSegura(
        {
            rotaId: viagem.rota_id,
            titulo: 'Trajeto finalizado',
            mensagem: `A viagem da rota "${nomeRota}" foi finalizada.`,
            tipo: 'FIM_ROTA',
            dadosExtras: { viagem_id: String(viagem.id) }
        },
        {
            remetenteId: motoristaId,
            destinatarioId: motoristaId,
            categoria: 'ALERTAS_TRANSPORTE',
            escopo: 'ROTA'
        }
    );

    const io = req.app.get('io');
    if (io) {
        io.to(`rota_${viagem.rota_id}`).emit('viagem_finalizada', viagem);
    }

    return res.status(200).json({
        mensagem: 'Viagem finalizada com sucesso.',
        viagem
    });
}

exports.iniciarViagem = async (req, res) => {
    const rotaIdRaw = req.body.rota_id ?? req.params.rotaId;
    const veiculoIdRaw = req.body.veiculo_id;
    const motoristaId = req.usuario?.id;

    if (!idPositivo(rotaIdRaw)) {
        return res.status(400).json({
            erro: 'Informe um ID válido para a rota.'
        });
    }

    if (
        veiculoIdRaw !== undefined &&
        veiculoIdRaw !== null &&
        veiculoIdRaw !== '' &&
        !idPositivo(veiculoIdRaw)
    ) {
        return res.status(400).json({
            erro: 'Informe um ID válido para o veículo.'
        });
    }

    if (!motoristaId || !idPositivo(motoristaId)) {
        return res.status(401).json({
            erro: 'Motorista não identificado na sessão.'
        });
    }

    try {
        const rotaId = Number(rotaIdRaw);
        const veiculoId = veiculoIdRaw ? Number(veiculoIdRaw) : null;

        if (typeof ViagemModel.buscarViagensEmAndamentoPorRota === 'function') {
            const emAndamento = await ViagemModel.buscarViagensEmAndamentoPorRota(rotaId);
            if (emAndamento.length > 0) {
                return res.status(409).json({
                    erro: 'Já existe uma viagem em andamento para esta rota.',
                    viagem: emAndamento[0]
                });
            }
        }

        const viagem = await ViagemModel.criarViagem({
            rota_id: rotaId,
            veiculo_id: veiculoId,
            motorista_id: Number(motoristaId),
            turno: req.body.turno
        });

        if (!viagem) {
            return res.status(500).json({
                erro: 'Não foi possível registrar a viagem.'
            });
        }

        const nomeRota = viagem.rota_nome || `Rota #${rotaId}`;
        await dispararNotificacaoRotaSegura(
            {
                rotaId,
                titulo: 'Trajeto iniciado',
                mensagem: `A viagem da rota "${nomeRota}" (${viagem.turno || 'MANHA'}) foi iniciada.`,
                tipo: 'INICIO_ROTA',
                dadosExtras: { viagem_id: String(viagem.id) }
            },
            {
                remetenteId: Number(motoristaId),
                destinatarioId: Number(motoristaId),
                categoria: 'ALERTAS_TRANSPORTE',
                escopo: 'ROTA'
            }
        );

        const io = req.app.get('io');
        if (io) {
            io.to(`rota_${rotaId}`).emit('viagem_iniciada', viagem);
        }

        return res.status(201).json({
            mensagem: 'Viagem iniciada com sucesso.',
            viagem
        });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({
                erro: 'Já existe uma viagem em andamento para esta rota.'
            });
        }
        console.error('Erro ao iniciar viagem:', error);
        return res.status(500).json({
            erro: 'Erro interno ao iniciar viagem.',
            detalhe: error.message
        });
    }
};

exports.finalizarViagem = async (req, res) => {
    const { id } = req.params;
    if (!idPositivo(id)) {
        return res.status(400).json({ erro: 'ID da viagem inválido.' });
    }

    try {
        const viagemExistente = await ViagemModel.findById(Number(id));
        if (!viagemExistente) {
            return res.status(404).json({
                erro: `Viagem com ID ${id} não encontrada.`
            });
        }

        return await concluirViagemEAlertar(Number(id), req, res);
    } catch (error) {
        console.error('Erro ao finalizar viagem:', error);
        return res.status(500).json({ erro: 'Erro interno ao finalizar viagem.' });
    }
};

exports.finalizarViagemPorRota = async (req, res) => {
    const rotaId = Number(req.params.rotaId);

    if (!idPositivo(rotaId)) {
        return res.status(400).json({
            erro: 'ID da rota inválido.'
        });
    }

    try {
        const viagens = await ViagemModel.buscarViagensEmAndamentoPorRota(rotaId);

        if (viagens.length === 0) {
            return res.status(404).json({
                erro: 'Não existe viagem em andamento para esta rota.'
            });
        }

        if (viagens.length > 1) {
            return res.status(409).json({
                erro: 'Existe mais de uma viagem em andamento para esta rota. Não foi possível identificar qual deve ser finalizada.'
            });
        }

        return await concluirViagemEAlertar(viagens[0].id, req, res);
    } catch (error) {
        console.error('Erro ao finalizar viagem por rota:', error);
        return res.status(500).json({
            erro: 'Erro interno ao finalizar viagem.'
        });
    }
};

exports.atualizarLocalizacao = async (req, res) => {
    const { id } = req.params;
    const { latitude, longitude, velocidade, heading, destino_lat, destino_lng, eta_minutos } = req.body;

    if (!idPositivo(id)) {
        return res.status(400).json({ erro: 'ID da viagem inválido.' });
    }

    if (
        latitude == null || longitude == null ||
        !Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude)) ||
        Number(latitude) < -90 || Number(latitude) > 90 ||
        Number(longitude) < -180 || Number(longitude) > 180
    ) {
        return res.status(400).json({ erro: 'Latitude e longitude inválidas.' });
    }

    try {
        const viagem = await ViagemModel.findById(Number(id));
        if (!viagem || viagem.status !== 'EM_ANDAMENTO') {
            return res.status(404).json({ erro: 'Viagem não encontrada ou não está em andamento.' });
        }

        const posicao = await ViagemModel.registrarPosicao(Number(id), {
            latitude: Number(latitude),
            longitude: Number(longitude),
            velocidade,
            heading
        });

        await verificarAlerta30MinDesembarque(viagem, {
            latitude,
            longitude,
            destino_lat,
            destino_lng,
            eta_minutos
        });

        const payloadGPS = {
            viagem_id: Number(id),
            rota_id: viagem.rota_id,
            latitude: Number(latitude),
            longitude: Number(longitude),
            velocidade: velocidade ?? null,
            heading: heading ?? null,
            timestamp: posicao.criado_em
        };

        const io = req.app.get('io');
        if (io) {
            io.to(`rota_${viagem.rota_id}`).emit('posicao_atualizada', payloadGPS);
        }

        return res.status(200).json({
            mensagem: 'Posição registrada com sucesso.',
            dados: payloadGPS
        });
    } catch (error) {
        console.error('Erro ao atualizar posição da viagem:', error);
        return res.status(500).json({ erro: 'Erro interno ao atualizar posição.' });
    }
};

exports.registrarPresenca = async (req, res) => {
    const { id } = req.params;
    const { aluno_id, tipo, latitude, longitude } = req.body;

    if (!idPositivo(id)) {
        return res.status(400).json({ erro: 'ID da viagem inválido.' });
    }

    if (!idPositivo(aluno_id) || !['EMBARQUE', 'DESEMBARQUE'].includes(tipo)) {
        return res.status(400).json({
            erro: 'aluno_id válido e tipo (EMBARQUE ou DESEMBARQUE) são obrigatórios.'
        });
    }

    try {
        const presenca = await ViagemModel.registrarPresenca(
            Number(id),
            Number(aluno_id),
            tipo,
            { latitude, longitude }
        );

        return res.status(201).json({
            mensagem: `Presença de ${tipo.toLowerCase()} registrada com sucesso.`,
            presenca
        });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({
                erro: `Este aluno já possui o registro de "${tipo}" nesta viagem.`
            });
        }
        console.error('Erro ao registrar presença:', error);
        return res.status(500).json({ erro: 'Erro interno ao registrar presença.' });
    }
};