const db = require('../config/database');
const { gerarPixCopiaECola } = require('../services/pixService');

const idPositivo = (valor) => Number.isInteger(Number(valor)) && Number(valor) > 0;

function obterUsuario(req) {
    return req.usuario || req.user || {};
}

async function resolverDestinatarioId(responsavelId, emailResponsavel) {
    if (responsavelId && idPositivo(responsavelId)) {
        return Number(responsavelId);
    }
    if (!emailResponsavel) return null;

    try {
        const res = await db.query(
            `SELECT id FROM usuarios WHERE LOWER(TRIM(email)) = LOWER(TRIM($1)) LIMIT 1`,
            [emailResponsavel]
        );
        return res.rows?.[0]?.id ?? null;
    } catch {
        return null;
    }
}

async function criarNotificacaoPagamento({
    destinatarioId,
    titulo,
    mensagem,
    categoria = 'PENDENCIAS'
}) {
    try {
        await db.query(
            `INSERT INTO notificacoes
                (remetente_id, destinatario_id, escopo, rota_id, turma_id, categoria, titulo, mensagem, lida, criado_em)
             VALUES (NULL, $1, 'INDIVIDUAL', NULL, NULL, $2, $3, $4, FALSE, NOW())`,
            [destinatarioId, categoria, titulo, mensagem]
        );
    } catch (err) {
        console.warn('Erro ao inserir notificação de pagamento:', err.message);
    }
}

async function sincronizarAtrasosENotificar(filtroEmail = null, filtroUsuarioId = null) {
    const condicoes = [
        `m.status = 'PENDENTE'`,
        `m.vencimento < CURRENT_DATE`
    ];
    const params = [];

    if (filtroUsuarioId || filtroEmail) {
        const subCondicoes = [];
        if (filtroUsuarioId) {
            params.push(Number(filtroUsuarioId));
            subCondicoes.push(`m.responsavel_id = $${params.length}`);
        }
        if (filtroEmail) {
            params.push(String(filtroEmail).trim().toLowerCase());
            subCondicoes.push(`LOWER(TRIM(COALESCE(m.responsavel_email, a.email_responsavel, ''))) = $${params.length}`);
        }
        condicoes.push(`(${subCondicoes.join(' OR ')})`);
    }

    const query = `
        UPDATE mensalidades m
        SET status = 'ATRASADO',
            atualizado_em = NOW()
        FROM alunos a
        WHERE a.id = m.aluno_id
          AND ${condicoes.join(' AND ')}
        RETURNING
            m.id,
            m.aluno_id,
            m.responsavel_id,
            COALESCE(m.responsavel_email, a.email_responsavel) AS responsavel_email,
            m.competencia,
            m.descricao,
            m.valor,
            m.vencimento,
            a.nome AS aluno_nome
    `;

    const res = await db.query(query, params);

    for (const row of res.rows) {
        const destId = await resolverDestinatarioId(row.responsavel_id, row.responsavel_email);
        const titulo = 'Pagamento em atraso';
        const refLabel = row.descricao || `Mensalidade ${row.competencia}`;
        const mensagem = `A mensalidade "${refLabel}" do aluno ${row.aluno_nome || `#${row.aluno_id}`} (R$ ${Number(row.valor).toFixed(2)}) está em atraso desde o vencimento.`;

        const jaExisteHoje = await db.query(
            `SELECT 1
             FROM notificacoes
             WHERE titulo = $1
               AND mensagem = $2
               AND criado_em >= CURRENT_DATE
             LIMIT 1`,
            [titulo, mensagem]
        );

        if (jaExisteHoje.rows.length === 0) {
            await criarNotificacaoPagamento({
                destinatarioId: destId,
                titulo,
                mensagem,
                categoria: 'PENDENCIAS'
            });
        }
    }
}

exports.listar = async (req, res) => {
    const usuario = obterUsuario(req);
    const perfil = String(usuario.perfil || '').toUpperCase();

    try {
        if (perfil === 'RESPONSAVEL') {
            await sincronizarAtrasosENotificar(usuario.email, usuario.id);
        } else {
            await sincronizarAtrasosENotificar(null, null);
        }

        let query = `
            SELECT
                m.*,
                a.nome AS aluno_nome,
                r.nome AS rota_nome
            FROM mensalidades m
            JOIN alunos a ON a.id = m.aluno_id
            LEFT JOIN rotas r ON r.id = a.rota_id
        `;
        const params = [];

        if (perfil === 'RESPONSAVEL') {
            params.push(usuario.id || null, usuario.email || null);
            query += `
                WHERE (
                    ($1::int IS NOT NULL AND m.responsavel_id = $1::int)
                    OR (
                        $2::text IS NOT NULL
                        AND LOWER(TRIM(COALESCE(m.responsavel_email, a.email_responsavel, ''))) = LOWER(TRIM($2::text))
                    )
                )
            `;
        }

        query += ` ORDER BY CASE WHEN m.status = 'ATRASADO' THEN 0 WHEN m.status = 'PENDENTE' THEN 1 ELSE 2 END, m.vencimento DESC, m.id DESC`;

        const result = await db.query(query, params);
        return res.status(200).json({ mensalidades: result.rows });
    } catch (error) {
        console.error('Erro ao listar mensalidades:', error);
        return res.status(500).json({ erro: 'Erro ao carregar mensalidades.' });
    }
};

exports.gerarPix = async (req, res) => {
    const { id } = req.params;
    if (!idPositivo(id)) {
        return res.status(400).json({ erro: 'ID da mensalidade inválido.' });
    }

    try {
        const busca = await db.query(
            `SELECT m.*, a.nome AS aluno_nome
             FROM mensalidades m
             JOIN alunos a ON a.id = m.aluno_id
             WHERE m.id = $1
             LIMIT 1`,
            [Number(id)]
        );

        const mensalidade = busca.rows?.[0];
        if (!mensalidade) {
            return res.status(404).json({ erro: 'Mensalidade não encontrada.' });
        }

        if (mensalidade.status === 'PAGO') {
            return res.status(400).json({ erro: 'Esta mensalidade já foi paga.' });
        }

        const txid = mensalidade.pix_txid || `MENS${mensalidade.id}A${mensalidade.aluno_id}`.slice(0, 25);
        const pixCopiaECola = gerarPixCopiaECola({
            valor: mensalidade.valor,
            txid,
            descricao: mensalidade.descricao || `Mensalidade ${mensalidade.competencia}`
        });

        const atualizada = await db.query(
            `UPDATE mensalidades
             SET pix_txid = $1,
                 pix_copia_cola = $2,
                 pix_gerado_em = COALESCE(pix_gerado_em, NOW()),
                 atualizado_em = NOW()
             WHERE id = $3
             RETURNING *`,
            [txid, pixCopiaECola, Number(id)]
        );

        return res.status(200).json({
            mensagem: 'Código Pix gerado com sucesso.',
            mensalidade: {
                ...atualizada.rows[0],
                aluno_nome: mensalidade.aluno_nome
            },
            pix_copia_cola: pixCopiaECola,
            pix_txid: txid
        });
    } catch (error) {
        console.error('Erro ao gerar Pix:', error);
        return res.status(500).json({ erro: 'Erro ao gerar código Pix.' });
    }
};

exports.confirmarPagamento = async (req, res) => {
    const { id } = req.params;
    if (!idPositivo(id)) {
        return res.status(400).json({ erro: 'ID da mensalidade inválido.' });
    }

    try {
        const busca = await db.query(
            `SELECT m.*, a.nome AS aluno_nome, COALESCE(m.responsavel_email, a.email_responsavel) AS email_ref
             FROM mensalidades m
             JOIN alunos a ON a.id = m.aluno_id
             WHERE m.id = $1
             LIMIT 1`,
            [Number(id)]
        );

        const mensalidade = busca.rows?.[0];
        if (!mensalidade) {
            return res.status(404).json({ erro: 'Mensalidade não encontrada.' });
        }

        if (mensalidade.status === 'PAGO') {
            return res.status(200).json({
                mensagem: 'Pagamento já estava confirmado.',
                mensalidade
            });
        }

        const atualizada = await db.query(
            `UPDATE mensalidades
             SET status = 'PAGO',
                 pago_em = NOW(),
                 atualizado_em = NOW()
             WHERE id = $1
             RETURNING *`,
            [Number(id)]
        );

        const usuario = obterUsuario(req);
        const destId = await resolverDestinatarioId(
            mensalidade.responsavel_id || usuario.id,
            mensalidade.email_ref || usuario.email
        );

        const refLabel = mensalidade.descricao || `Mensalidade ${mensalidade.competencia}`;
        await criarNotificacaoPagamento({
            destinatarioId: destId,
            titulo: 'Pagamento efetuado',
            mensagem: `O pagamento da "${refLabel}" do aluno ${mensalidade.aluno_nome || `#${mensalidade.aluno_id}`} (R$ ${Number(mensalidade.valor).toFixed(2)}) foi confirmado como Pago.`,
            categoria: 'PENDENCIAS'
        });

        return res.status(200).json({
            mensagem: 'Pagamento confirmado com sucesso!',
            mensalidade: {
                ...atualizada.rows[0],
                aluno_nome: mensalidade.aluno_nome
            }
        });
    } catch (error) {
        console.error('Erro ao confirmar pagamento:', error);
        return res.status(500).json({ erro: 'Erro ao confirmar pagamento.' });
    }
};