const db = require('../config/database');

class RelatorioModel {
    static async listarViagens(filtros = {}) {
    const condicoes = [];
    const parametros = [];

    if (filtros.dataInicio) {
        parametros.push(filtros.dataInicio);
        condicoes.push(`v.data >= $${parametros.length}::date`);
    }

    if (filtros.dataFim) {
        parametros.push(filtros.dataFim);
        condicoes.push(`v.data <= $${parametros.length}::date`);
    }

    if (filtros.rotaId) {
        parametros.push(filtros.rotaId);
        condicoes.push(`v.rota_id = $${parametros.length}`);
    }

    if (filtros.motoristaId) {
        parametros.push(filtros.motoristaId);
        condicoes.push(`v.motorista_id = $${parametros.length}`);
    }

    if (filtros.diaSemana) {
        parametros.push(Number(filtros.diaSemana));
        condicoes.push(`EXTRACT(ISODOW FROM v.data)::int = $${parametros.length}`);
    }

    if (filtros.responsavelId) {
        parametros.push(filtros.responsavelId);
        condicoes.push(`
            EXISTS (
                SELECT 1
                FROM viagens_alunos va
                INNER JOIN alunos a ON a.id = va.aluno_id
                WHERE va.viagem_id = v.id
                  AND a.responsavel_id = $${parametros.length}
                  AND a.ativo = TRUE
            )
        `);
    }

    const where = condicoes.length
        ? `WHERE ${condicoes.join(' AND ')}`
        : '';

    const result = await db.query(`
        SELECT
            v.id AS viagem_id,
            v.rota_id,
            r.nome AS rota_nome,
            v.veiculo_id,
            v.motorista_id,
            m.nome AS motorista_nome,
            v.data,
            EXTRACT(ISODOW FROM v.data)::int AS dia_semana_iso,
            v.turno,
            v.status,
            v.iniciada_em,
            v.finalizada_em,
            v.created_at,
            COUNT(va.aluno_id)::int AS total_alunos_viagem,
            COUNT(va.embarcado_em)::int AS total_embarcados,
            COUNT(va.desembarcado_em)::int AS total_desembarcados
        FROM viagens v
        LEFT JOIN rotas r ON r.id = v.rota_id
        LEFT JOIN usuarios m ON m.id = v.motorista_id
        LEFT JOIN viagens_alunos va ON va.viagem_id = v.id
        ${where}
        GROUP BY
            v.id,
            v.rota_id,
            r.nome,
            v.veiculo_id,
            v.motorista_id,
            m.nome,
            v.data,
            v.turno,
            v.status,
            v.iniciada_em,
            v.finalizada_em,
            v.created_at
        ORDER BY v.data DESC, v.id DESC
    `, parametros);

    return result.rows;
    }

    static async obterResumoFinanceiro(filtros = {}) {
        const condicoes = ['a.ativo = TRUE'];
        const parametros = [];

        if (filtros.rotaId) {
            parametros.push(filtros.rotaId);
            condicoes.push(`a.rota_id = $${parametros.length}`);
        }

        if (filtros.responsavelId) {
            parametros.push(filtros.responsavelId);
            condicoes.push(`a.responsavel_id = $${parametros.length}`);
        }

        if (filtros.statusFinanceiro) {
            parametros.push(String(filtros.statusFinanceiro).trim().toUpperCase());
            condicoes.push(`UPPER(COALESCE(a.status_financeiro, 'PENDENTE')) = $${parametros.length}`);
        }

        const where = `WHERE ${condicoes.join(' AND ')}`;

        const [resumoResult, listaResult] = await Promise.all([
            db.query(`
                SELECT
                    COUNT(*)::int AS total_alunos,
                    COALESCE(SUM(COALESCE(a.mensalidade, 0)), 0)::numeric(10, 2) AS receita_prevista,
                    COALESCE(SUM(CASE WHEN UPPER(COALESCE(a.status_financeiro, '')) IN ('PAGO', 'EM_DIA') THEN COALESCE(a.mensalidade, 0) ELSE 0 END), 0)::numeric(10, 2) AS total_em_dia,
                    COALESCE(SUM(CASE WHEN UPPER(COALESCE(a.status_financeiro, 'PENDENTE')) = 'PENDENTE' THEN COALESCE(a.mensalidade, 0) ELSE 0 END), 0)::numeric(10, 2) AS total_pendente,
                    COALESCE(SUM(CASE WHEN UPPER(COALESCE(a.status_financeiro, '')) = 'ATRASADO' THEN COALESCE(a.mensalidade, 0) ELSE 0 END), 0)::numeric(10, 2) AS total_atrasado,
                    COUNT(CASE WHEN UPPER(COALESCE(a.status_financeiro, '')) IN ('PAGO', 'EM_DIA') THEN 1 END)::int AS qtd_em_dia,
                    COUNT(CASE WHEN UPPER(COALESCE(a.status_financeiro, 'PENDENTE')) = 'PENDENTE' THEN 1 END)::int AS qtd_pendente,
                    COUNT(CASE WHEN UPPER(COALESCE(a.status_financeiro, '')) = 'ATRASADO' THEN 1 END)::int AS qtd_atrasado
                FROM alunos a
                ${where}
            `, parametros),
            db.query(`
                SELECT
                    a.id AS aluno_id,
                    a.nome AS aluno_nome,
                    a.matricula,
                    a.rota_id,
                    r.nome AS rota_nome,
                    u.nome AS responsavel_nome,
                    COALESCE(a.mensalidade, 0)::numeric(10, 2) AS mensalidade,
                    a.dia_vencimento,
                    COALESCE(a.status_financeiro, 'PENDENTE') AS status_financeiro
                FROM alunos a
                LEFT JOIN rotas r ON r.id = a.rota_id
                LEFT JOIN usuarios u ON u.id = a.responsavel_id
                ${where}
                ORDER BY
                    CASE UPPER(COALESCE(a.status_financeiro, 'PENDENTE'))
                        WHEN 'ATRASADO' THEN 1
                        WHEN 'PENDENTE' THEN 2
                        ELSE 3
                    END,
                    a.dia_vencimento ASC NULLS LAST,
                    a.nome ASC
            `, parametros)
        ]);

        return {
            indicadores: resumoResult.rows[0] || {
                total_alunos: 0,
                receita_prevista: '0.00',
                total_em_dia: '0.00',
                total_pendente: '0.00',
                total_atrasado: '0.00',
                qtd_em_dia: 0,
                qtd_pendente: 0,
                qtd_atrasado: 0
            },
            alunos: listaResult.rows
        };
    }
}

module.exports = RelatorioModel;