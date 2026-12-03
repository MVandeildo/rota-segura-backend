const RelatorioModel = require('../models/RelatorioModel');

const dataValida = (valor) => {
    if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
        return false;
    }

    const [ano, mes, dia] = valor.split('-').map(Number);
    const bissexto = ano % 4 === 0 && (ano % 100 !== 0 || ano % 400 === 0);
    const diasNoMes = [31, bissexto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

    return ano > 0 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasNoMes[mes - 1];
};

const idValido = (valor) =>
    typeof valor === 'string' &&
    /^\d+$/.test(valor) &&
    Number.isSafeInteger(Number(valor)) &&
    Number(valor) > 0 &&
    Number(valor) <= 2147483647;

const escaparCsv = (valor) => {
    if (valor === null || valor === undefined) {
        return '';
    }

    let texto = valor instanceof Date ? valor.toISOString() : String(valor);
    if (typeof valor === 'string' && /^[\s]*[=+\-@]/.test(texto)) {
        texto = `'${texto}`;
    }

    return `"${texto.replace(/"/g, '""')}"`;
};

const montarCsv = (tipo, payload) => {
    let cabecalho = [];
    let linhas = [];

    if (tipo === 'por_aluno') {
        cabecalho = [
            'ID do aluno',
            'Nome do aluno',
            'Matrícula',
            'Escola',
            'Rota',
            'Turno',
            'Dias da semana',
            'Endereço de embarque',
            'Endereço de desembarque',
            'Responsável',
            'Total de viagens da rota',
            'Viagens finalizadas',
            'Última viagem'
        ];

        linhas = (payload.alunos || []).map((item) => [
            item.aluno_id,
            item.aluno_nome,
            item.matricula,
            item.escola,
            item.rota_nome,
            item.turno,
            Array.isArray(item.dias_semana) ? item.dias_semana.join(', ') : item.dias_semana,
            item.endereco_embarque,
            item.endereco_desembarque,
            item.responsavel_nome,
            item.total_viagens_rota,
            item.viagens_finalizadas,
            item.ultima_viagem_data
        ]);
    } else if (tipo === 'financeiro') {
        cabecalho = [
            'ID do aluno',
            'Nome do aluno',
            'Matrícula',
            'Rota',
            'Responsável',
            'Mensalidade',
            'Dia de vencimento',
            'Status financeiro'
        ];

        linhas = (payload.alunos || []).map((item) => [
            item.aluno_id,
            item.aluno_nome,
            item.matricula,
            item.rota_nome,
            item.responsavel_nome,
            item.mensalidade,
            item.dia_vencimento,
            item.status_financeiro
        ]);
    } else {
        cabecalho = [
            'ID da viagem',
            'Data',
            'Turno',
            'ID da rota',
            'Nome da rota',
            'ID do motorista',
            'Nome do motorista',
            'ID do veículo',
            'Status',
            'Início',
            'Término'
        ];

        linhas = (payload.viagens || []).map((registro) => [
            registro.viagem_id,
            registro.data,
            registro.turno,
            registro.rota_id,
            registro.rota_nome,
            registro.motorista_id,
            registro.motorista_nome,
            registro.veiculo_id,
            registro.status,
            registro.iniciada_em,
            registro.finalizada_em
        ]);
    }

    return `\uFEFF${[cabecalho, ...linhas]
        .map((linha) => linha.map(escaparCsv).join(';'))
        .join('\r\n')}`;
};

exports.auditoria = async (req, res) => {
    const {
        data_inicio,
        data_fim,
        rota_id,
        motorista_id,
        status_financeiro,
        tipo = 'viagens',
        formato = 'json'
    } = req.query;

    if (data_inicio !== undefined && !dataValida(data_inicio)) {
        return res.status(400).json({
            erro: 'data_inicio deve estar no formato YYYY-MM-DD e ser uma data válida.'
        });
    }

    if (data_fim !== undefined && !dataValida(data_fim)) {
        return res.status(400).json({
            erro: 'data_fim deve estar no formato YYYY-MM-DD e ser uma data válida.'
        });
    }

    if (data_inicio && data_fim && data_inicio > data_fim) {
        return res.status(400).json({
            erro: 'data_inicio não pode ser posterior a data_fim.'
        });
    }

    if (rota_id !== undefined && rota_id !== '' && !idValido(rota_id)) {
        return res.status(400).json({ erro: 'rota_id deve ser um inteiro positivo.' });
    }

    if (motorista_id !== undefined && motorista_id !== '' && !idValido(motorista_id)) {
        return res.status(400).json({ erro: 'motorista_id deve ser um inteiro positivo.' });
    }

    if (!['viagens', 'por_aluno', 'financeiro'].includes(tipo)) {
        return res.status(400).json({ erro: 'tipo deve ser viagens, por_aluno ou financeiro.' });
    }

    if (!['json', 'csv'].includes(formato)) {
        return res.status(400).json({ erro: 'formato deve ser json ou csv.' });
    }

    try {
        const perfilUsuario = req.usuario?.perfil ? String(req.usuario.perfil).trim().toUpperCase() : '';
        const responsavelId = perfilUsuario === 'RESPONSAVEL' ? req.usuario?.id : undefined;

        const filtros = {
            dataInicio: data_inicio,
            dataFim: data_fim,
            rotaId: rota_id ? Number(rota_id) : undefined,
            motoristaId: motorista_id ? Number(motorista_id) : undefined,
            statusFinanceiro: status_financeiro || undefined,
            responsavelId
        };

        let dadosResposta = {};

        if (tipo === 'por_aluno') {
            const alunos = await RelatorioModel.listarResumoPorAluno(filtros);
            dadosResposta = {
                total_registros: alunos.length,
                alunos
            };
        } else if (tipo === 'financeiro') {
            const financeiro = await RelatorioModel.obterResumoFinanceiro(filtros);
            dadosResposta = {
                total_registros: financeiro.alunos.length,
                indicadores: financeiro.indicadores,
                alunos: financeiro.alunos
            };
        } else {
            const viagens = await RelatorioModel.listarViagens(filtros);
            dadosResposta = {
                total_registros: viagens.length,
                viagens
            };
        }

        if (formato === 'csv') {
            const nomeArquivo = `relatorio-${tipo}-${new Date().toISOString().slice(0, 10)}.csv`;
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
            return res.status(200).send(montarCsv(tipo, dadosResposta));
        }

        return res.status(200).json({
            tipo,
            filtros: {
                data_inicio: data_inicio || null,
                data_fim: data_fim || null,
                rota_id: rota_id ? Number(rota_id) : null,
                motorista_id: motorista_id ? Number(motorista_id) : null,
                status_financeiro: status_financeiro || null
            },
            ...dadosResposta
        });
    } catch (error) {
        console.error('Erro ao gerar relatório:', error);
        return res.status(500).json({ erro: 'Erro ao gerar relatório.' });
    }
};