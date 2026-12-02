const db = require('../config/database');

class AusenciaModel {
    static async create({ aluno_id, email_responsavel, data_ausencia, turno = null }) {
        const emailLimpo = email_responsavel
            ? String(email_responsavel).trim().toLowerCase()
            : null;

        const result = await db.query(
            `INSERT INTO ausencias_alunos (
                aluno_id,
                email_responsavel,
                data_ausencia,
                data,
                turno
            )
            VALUES ($1, $2, $3, $3, $4)
            RETURNING *`,
            [aluno_id, emailLimpo, data_ausencia, turno]
        );

        return result.rows[0];
    }

    static async findById(id) {
        const result = await db.query(
            `SELECT *
             FROM ausencias_alunos
             WHERE id = $1`,
            [id]
        );

        return result.rows[0];
    }

    static async findByDate(data_ausencia) {
        const result = await db.query(
            `SELECT
                aa.id,
                aa.aluno_id,
                aa.email_responsavel,
                aa.data_ausencia,
                aa.data,
                aa.turno,
                aa.created_at,
                a.nome AS aluno_nome,
                a.email_responsavel AS aluno_email_responsavel,
                a.rota_id
             FROM ausencias_alunos aa
             INNER JOIN alunos a
                ON a.id = aa.aluno_id
             WHERE aa.data_ausencia = $1
               AND COALESCE(a.ativo, TRUE) = TRUE
             ORDER BY a.nome ASC`,
            [data_ausencia]
        );

        return result.rows;
    }

    static async findByAlunoId(aluno_id) {
        const result = await db.query(
            `SELECT *
             FROM ausencias_alunos
             WHERE aluno_id = $1
             ORDER BY data_ausencia DESC, id DESC`,
            [aluno_id]
        );

        return result.rows;
    }

    static async exists(aluno_id, data_ausencia) {
        const result = await db.query(
            `SELECT id
             FROM ausencias_alunos
             WHERE aluno_id = $1
               AND data_ausencia = $2`,
            [aluno_id, data_ausencia]
        );

        return result.rows.length > 0;
    }

    static async delete(id) {
        const result = await db.query(
            `DELETE FROM ausencias_alunos
             WHERE id = $1
             RETURNING *`,
            [id]
        );

        return result.rows[0];
    }
}

module.exports = AusenciaModel;