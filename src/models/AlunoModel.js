const db = require('../config/database');

const CAMPOS_ATUALIZAVEIS = [
    'matricula',
    'nome',
    'data_nascimento',
    'serie',
    'endereco_embarque',
    'endereco_desembarque',
    'numero',
    'bairro',
    'cidade',
    'estado',
    'cep',
    'rota_id',
    'usuario_id',
    'turno',
    'dias_semana',
    'observacoes_medicas',
    'status_financeiro',
    'mensalidade',
    'dia_vencimento',
    'foto_url',
];

function normalizarTexto(valor) {
    if (valor === undefined || valor === null) return null;
    const texto = String(valor).trim();
    return texto === '' ? null : texto;
}

function normalizarMensalidade(valor) {
    if (valor === undefined || valor === null || valor === '') return 0;
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;

    const limpo = String(valor).replace(/[^\d,.-]/g, '').replace(',', '.');
    const numero = Number(limpo);
    return Number.isFinite(numero) ? numero : 0;
}

function normalizarDiasSemana(dias) {
    if (!Array.isArray(dias) || dias.length === 0) {
        return ['SEG', 'TER', 'QUA', 'QUI', 'SEX'];
    }
    return dias.map((d) => String(d).trim().toUpperCase()).filter(Boolean);
}

function normalizarValorCampo(campo, valor) {
    if (valor === undefined) return undefined;

    switch (campo) {
        case 'matricula':
        case 'nome':
        case 'serie':
        case 'endereco_embarque':
        case 'endereco_desembarque':
        case 'numero':
        case 'bairro':
        case 'cidade':
        case 'cep':
        case 'observacoes_medicas':
        case 'foto_url':
            return normalizarTexto(valor);
        case 'estado':
            return valor ? String(valor).trim().toUpperCase() : null;
        case 'turno':
            return valor ? String(valor).trim().toUpperCase() : 'MANHA';
        case 'status_financeiro':
            return valor ? String(valor).trim().toUpperCase() : 'ATIVO';
        case 'dias_semana':
            return normalizarDiasSemana(valor);
        case 'mensalidade':
            return normalizarMensalidade(valor);
        case 'dia_vencimento':
            return Number(valor) || 5;
        case 'rota_id':
        case 'usuario_id':
            return valor ? Number(valor) : null;
        default:
            return valor;
    }
}

function extrairEmailResponsavel(dados = {}) {
    return normalizarTexto(
        dados.email_responsavel ?? dados.responsavel_email ?? dados.emailResponsavel
    );
}

async function anexarResponsaveis(queryable, alunos) {
    if (!Array.isArray(alunos) || alunos.length === 0) return alunos;

    const alunoIds = alunos.map((a) => a.id);
    const respResult = await queryable.query(
        `SELECT ra.aluno_id, u.id, u.nome, u.email, ra.parentesco, ra.principal
         FROM responsaveis_alunos ra
         JOIN usuarios u ON ra.usuario_id = u.id
         WHERE ra.aluno_id = ANY($1::int[])`,
        [alunoIds]
    );

    const responsaveisPorAluno = respResult.rows.reduce((acc, curr) => {
        if (!acc[curr.aluno_id]) acc[curr.aluno_id] = [];
        acc[curr.aluno_id].push({
            id: curr.id,
            nome: curr.nome,
            email: curr.email,
            parentesco: curr.parentesco,
            principal: curr.principal,
        });
        return acc;
    }, {});

    for (const aluno of alunos) {
        aluno.responsaveis = responsaveisPorAluno[aluno.id] || [];
        if (aluno.responsaveis.length > 0 && !aluno.email_responsavel) {
            aluno.email_responsavel = aluno.responsaveis[0].email;
        }
    }

    return alunos;
}

async function verificarMatriculaDuplicada(client, matricula, idIgnorado = null) {
    const matriculaLimpa = normalizarTexto(matricula);
    if (!matriculaLimpa) return;

    const params = idIgnorado ? [matriculaLimpa, idIgnorado] : [matriculaLimpa];
    const sql = idIgnorado
        ? 'SELECT id FROM alunos WHERE matricula = $1 AND id <> $2'
        : 'SELECT id FROM alunos WHERE matricula = $1';

    const existente = await client.query(sql, params);
    if (existente.rows.length > 0) {
        throw new Error(
            `Já existe um estudante cadastrado com a matrícula "${matriculaLimpa}".`
        );
    }
}

async function vincularResponsavelPorEmail(client, alunoId, emailBruto, parentesco = 'Responsável') {
    const emailNormalizado = normalizarTexto(emailBruto)?.toLowerCase();
    if (!emailNormalizado) return;

    const resUsuario = await client.query(
        'SELECT id FROM usuarios WHERE LOWER(email) = LOWER($1)',
        [emailNormalizado]
    );

    if (resUsuario.rows.length === 0) {
        throw new Error(
            `Responsável com o e-mail "${emailNormalizado}" não foi encontrado na tabela de usuários.`
        );
    }

    const usuarioIdResponsavel = resUsuario.rows[0].id;

    await client.query(
        `INSERT INTO responsaveis_alunos (usuario_id, aluno_id, parentesco, principal)
         VALUES ($1, $2, $3, TRUE)
         ON CONFLICT (usuario_id, aluno_id) DO UPDATE
         SET parentesco = EXCLUDED.parentesco`,
        [usuarioIdResponsavel, alunoId, parentesco]
    );
}

class AlunoModel {
    static async findAll() {
        const result = await db.query(`
            SELECT DISTINCT alunos.*,
                   rotas.nome AS rota_nome,
                   est.email AS email_estudante
            FROM alunos
            LEFT JOIN rotas ON alunos.rota_id = rotas.id
            LEFT JOIN usuarios est ON alunos.usuario_id = est.id
            WHERE alunos.ativo = TRUE
            ORDER BY alunos.id ASC
        `);

        return anexarResponsaveis(db, result.rows);
    }

    static async findById(id) {
        const result = await db.query(
            `SELECT alunos.*,
                    rotas.nome AS rota_nome,
                    est.email AS email_estudante
             FROM alunos
             LEFT JOIN rotas ON alunos.rota_id = rotas.id
             LEFT JOIN usuarios est ON alunos.usuario_id = est.id
             WHERE alunos.id = $1`,
            [id]
        );

        if (result.rows.length === 0) return null;

        const [aluno] = await anexarResponsaveis(db, [result.rows[0]]);
        return aluno;
    }

    static async findByResponsavel(responsavelId) {
        const result = await db.query(
            `SELECT alunos.*
             FROM alunos
             JOIN responsaveis_alunos ra ON alunos.id = ra.aluno_id
             WHERE ra.usuario_id = $1 AND alunos.ativo = TRUE
             ORDER BY alunos.id ASC`,
            [responsavelId]
        );

        return result.rows;
    }

    static async create(dados = {}) {
        const {
            matricula,
            nome,
            data_nascimento,
            serie,
            endereco_embarque,
            endereco_desembarque,
            numero,
            bairro,
            cidade,
            estado,
            cep,
            rota_id,
            usuario_id,
            parentesco = 'Responsável',
            turno = 'MANHA',
            dias_semana = ['SEG', 'TER', 'QUA', 'QUI', 'SEX'],
            observacoes_medicas = null,
            status_financeiro = 'ATIVO',
            mensalidade = 0,
            dia_vencimento = 5,
            foto_url = null,
        } = dados;

        const emailParaBusca = extrairEmailResponsavel(dados);
        const enderecoEmbarqueLimpo = normalizarTexto(endereco_embarque);
        const enderecoDesembarqueLimpo =
            normalizarTexto(endereco_desembarque) || enderecoEmbarqueLimpo;

        const client = await db.connect();
        try {
            await client.query('BEGIN');

            await verificarMatriculaDuplicada(client, matricula);

            const queryAluno = `
                INSERT INTO alunos (
                    matricula,
                    nome,
                    data_nascimento,
                    serie,
                    endereco_embarque,
                    endereco_desembarque,
                    numero,
                    bairro,
                    cidade,
                    estado,
                    cep,
                    email_responsavel,
                    rota_id,
                    usuario_id,
                    turno,
                    dias_semana,
                    observacoes_medicas,
                    status_financeiro,
                    mensalidade,
                    dia_vencimento,
                    foto_url,
                    ativo
                ) VALUES (
                    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                    $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
                    $21, TRUE
                )
                RETURNING *
            `;

            const valoresAluno = [
                normalizarTexto(matricula),
                normalizarTexto(nome),
                data_nascimento,
                normalizarTexto(serie),
                enderecoEmbarqueLimpo,
                enderecoDesembarqueLimpo,
                normalizarTexto(numero),
                normalizarTexto(bairro),
                normalizarTexto(cidade),
                estado ? String(estado).trim().toUpperCase() : null,
                normalizarTexto(cep),
                emailParaBusca ? emailParaBusca.toLowerCase() : null,
                rota_id ? Number(rota_id) : null,
                usuario_id ? Number(usuario_id) : null,
                String(turno || 'MANHA').trim().toUpperCase(),
                normalizarDiasSemana(dias_semana),
                normalizarTexto(observacoes_medicas),
                String(status_financeiro || 'ATIVO').trim().toUpperCase(),
                normalizarMensalidade(mensalidade),
                Number(dia_vencimento) || 5,
                normalizarTexto(foto_url),
            ];

            const resultAluno = await client.query(queryAluno, valoresAluno);
            const alunoCriado = resultAluno.rows[0];

            await vincularResponsavelPorEmail(
                client,
                alunoCriado.id,
                emailParaBusca,
                parentesco
            );

            await client.query('COMMIT');
            return await this.findById(alunoCriado.id);
        } catch (error) {
            await client.query('ROLLBACK');
            if (error.code === '23505') {
                throw new Error(
                    'A matrícula informada já pertence a outro aluno cadastrado.'
                );
            }
            throw error;
        } finally {
            client.release();
        }
    }

    static async update(id, dados = {}) {
        const client = await db.connect();
        try {
            await client.query('BEGIN');

            if (
                Object.prototype.hasOwnProperty.call(dados, 'matricula') &&
                dados.matricula !== undefined
            ) {
                await verificarMatriculaDuplicada(client, dados.matricula, id);
            }

            const campos = CAMPOS_ATUALIZAVEIS.filter(
                (campo) =>
                    Object.prototype.hasOwnProperty.call(dados, campo) &&
                    dados[campo] !== undefined
            );

            if (campos.length > 0) {
                const atribuicoes = campos.map(
                    (campo, indice) => `${campo} = $${indice + 1}`
                );
                const valores = campos.map((campo) =>
                    normalizarValorCampo(campo, dados[campo])
                );
                valores.push(id);

                await client.query(
                    `UPDATE alunos SET ${atribuicoes.join(', ')} WHERE id = $${valores.length}`,
                    valores
                );
            }

            const temEmail =
                Object.prototype.hasOwnProperty.call(dados, 'email_responsavel') ||
                Object.prototype.hasOwnProperty.call(dados, 'responsavel_email') ||
                Object.prototype.hasOwnProperty.call(dados, 'emailResponsavel');

            if (temEmail) {
                const emailParaBusca = extrairEmailResponsavel(dados);
                if (emailParaBusca) {
                    await vincularResponsavelPorEmail(
                        client,
                        id,
                        emailParaBusca,
                        dados.parentesco || 'Responsável'
                    );
                }
            }

            await client.query('COMMIT');
            return await this.findById(id);
        } catch (error) {
            await client.query('ROLLBACK');
            if (error.code === '23505') {
                throw new Error('A matrícula informada já pertence a outro aluno.');
            }
            throw error;
        } finally {
            client.release();
        }
    }

    static async deactivate(id) {
        const result = await db.query(
            'UPDATE alunos SET ativo = FALSE WHERE id = $1 RETURNING *',
            [id]
        );
        return result.rows[0];
    }
}

module.exports = AlunoModel;