const db = require('../config/database');

const TURNOS_VALIDOS = ['MANHA', 'TARDE', 'NOITE'];

function normalizarTurno(turno) {
    if (!turno) return null;
    const limpo = String(turno)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toUpperCase();

    return limpo || null;
}

class ViagemModel {
    static async criarViagem({ rota_id, veiculo_id = null, motorista_id, turno = null }) {
        const turnoNormalizado = normalizarTurno(turno);

        const query = `
            INSERT INTO viagens (rota_id, veiculo_id, motorista_id, data, turno, status, iniciada_em)
            VALUES (
                $1,
                COALESCE(
                    $2::int,
                    (SELECT id FROM veiculos WHERE status = 'ATIVO' ORDER BY id ASC LIMIT 1)
                ),
                $3,
                CURRENT_DATE,
                COALESCE(
                    $4,
                    UPPER(TRANSLATE((SELECT turno FROM rotas WHERE id = $1), 'ÁÀÃÂÉÊÍÓÔÕÚÇ', 'AAAAEEIOOOUC')),
                    'MANHA'
                ),
                'EM_ANDAMENTO',
                NOW()
            )
            RETURNING *;
        `;

        const result = await db.query(query, [
            rota_id,
            veiculo_id ? Number(veiculo_id) : null,
            motorista_id,
            turnoNormalizado
        ]);

        return result.rows[0];
    }

    static async findById(id) {
        const query = `
            SELECT v.*, r.nome AS rota_nome, COALESCE(v.turno, r.turno) AS turno
            FROM viagens v
            LEFT JOIN rotas r ON v.rota_id = r.id
            WHERE v.id = $1;
        `;
        const result = await db.query(query, [id]);
        return result.rows[0];
    }

    static async buscarViagensEmAndamentoPorRota(rotaId) {
        const query = `
            SELECT id, rota_id, veiculo_id, motorista_id, status, iniciada_em
            FROM viagens
            WHERE rota_id = $1
              AND status = 'EM_ANDAMENTO'
            ORDER BY iniciada_em DESC, id DESC;
        `;
        const result = await db.query(query, [rotaId]);
        return result.rows;
    }

    static async finalizarViagem(id) {
        const query = `
            UPDATE viagens
            SET status = 'FINALIZADA',
                finalizada_em = NOW()
            WHERE id = $1
              AND status = 'EM_ANDAMENTO'
            RETURNING *;
        `;
        const result = await db.query(query, [id]);
        return result.rows[0];
    }

    static async registrarPosicao(viagemId, { latitude, longitude, velocidade, heading }) {
        const query = `
            INSERT INTO posicoes_viagem (viagem_id, latitude, longitude, velocidade, heading)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING *;
        `;
        const result = await db.query(query, [
            viagemId,
            latitude,
            longitude,
            velocidade ?? null,
            heading ?? null
        ]);
        return result.rows[0];
    }

    static async registrarPresenca(viagemId, alunoId, tipo, { latitude, longitude }) {
        const client = await db.connect();
        try {
            await client.query('BEGIN');

            const queryPresenca = `
                INSERT INTO presencas_alunos (viagem_id, aluno_id, tipo, latitude, longitude)
                VALUES ($1, $2, $3, $4, $5)
                RETURNING *;
            `;
            const resPresenca = await client.query(queryPresenca, [
                viagemId,
                alunoId,
                tipo,
                latitude ?? null,
                longitude ?? null
            ]);

            const statusViagemAluno = tipo === 'EMBARQUE' ? 'EMBARCADO' : 'DESEMBARCADO';
            const campoTimestamp = tipo === 'EMBARQUE' ? 'embarcado_em = NOW()' : 'desembarcado_em = NOW()';

            await client.query(`
                UPDATE viagens_alunos
                SET status = $1,
                    ${campoTimestamp}
                WHERE viagem_id = $2
                  AND aluno_id = $3;
            `, [statusViagemAluno, viagemId, alunoId]);

            await client.query('COMMIT');
            return resPresenca.rows[0];
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }
}

module.exports = ViagemModel;