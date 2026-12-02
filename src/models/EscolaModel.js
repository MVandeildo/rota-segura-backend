const pool = require('../config/database');

const EscolaModel = {
    async findAll() {
        const result = await pool.query(
            `SELECT id, nome, endereco, telefone, horario_chegada, horario_saida, criado_por, criado_em
             FROM escolas
             ORDER BY nome ASC`
        );
        return result.rows;
    },

    async findById(id) {
        const result = await pool.query(
            `SELECT id, nome, endereco, telefone, horario_chegada, horario_saida, criado_por, criado_em
             FROM escolas
             WHERE id = $1`,
            [id]
        );
        return result.rows[0] || null;
    },

    // No EscolaModel.js
    async create({ nome, endereco, telefone, horario_chegada, horario_saida, criado_por }) {
        const result = await pool.query(
            `INSERT INTO escolas (nome, endereco, telefone, horario_chegada, horario_saida, criado_por)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id, nome, endereco, telefone, horario_chegada, horario_saida, criado_por, criado_em`,
            [
                nome,
                endereco || null,
                telefone || null,
                horario_chegada || '07:00',
                horario_saida || '12:00',
                criado_por || null,
            ]
        );
        return result.rows[0];
    },

    async update(id, { nome, endereco, telefone, horario_chegada, horario_saida }) {
        const result = await pool.query(
            `UPDATE escolas
             SET nome = $1,
                 endereco = $2,
                 telefone = $3,
                 horario_chegada = $4,
                 horario_saida = $5,
                 atualizado_em = CURRENT_TIMESTAMP
             WHERE id = $6
             RETURNING id, nome, endereco, telefone, horario_chegada, horario_saida, criado_por, criado_em`,
            [
                nome,
                endereco || null,
                telefone || null,
                horario_chegada || '07:00',
                horario_saida || '12:00',
                id,
            ]
        );
        return result.rows[0] || null;
    },

    async delete(id) {
        const result = await pool.query(
            `DELETE FROM escolas WHERE id = $1 RETURNING id`,
            [id]
        );
        return result.rows[0] || null;
    },
};

module.exports = EscolaModel;