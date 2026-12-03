const db = require('../config/database');

const notificarResponsaveisDaRota = async ({ rotaId, titulo, mensagem, tipo = 'ALERTAS_TRANSPORTE', dadosExtras = {} }) => {
    const resResp = await db.query(
        `SELECT DISTINCT COALESCE(a.usuario_id, u.id) AS responsavel_id
        FROM alunos a
        LEFT JOIN usuarios u
        ON a.usuario_id IS NULL
        AND a.email_responsavel IS NOT NULL
        AND LOWER(a.email_responsavel) = LOWER(u.email)
        WHERE a.rota_id = $1
        AND COALESCE(a.ativo, TRUE) = TRUE
        AND COALESCE(a.usuario_id, u.id) IS NOT NULL`,
    [rotaId]
    );

    const responsaveisIds = resResp.rows.map((r) => r.responsavel_id);
    if (responsaveisIds.length === 0) {
        return { status: 'sem_responsaveis', total: 0 };
    }

    // 2. Grava na central de notificações do painel para cada responsável
    for (const respId of responsaveisIds) {
        await db.query(
            `INSERT INTO notificacoes
                (destinatario_id, escopo, rota_id, categoria, titulo, mensagem, lida, criado_em)
             VALUES ($1, 'INDIVIDUAL', $2, 'ALERTAS_TRANSPORTE', $3, $4, FALSE, NOW())`,
            [respId, rotaId, titulo, mensagem]
        );
    }

    // 3. Dispara push FCM se houver tokens cadastrados (não quebra o fluxo se Firebase não estiver configurado)
    let enviados = 0;
    try {
        const messaging = obterMessaging();
        for (const respId of responsaveisIds) {
            const tokens = await DispositivoFcmModel.listarTokensPorUsuario(respId);
            if (tokens.length > 0) {
                const respFcm = await messaging.sendEachForMulticast({
                    notification: { title: titulo, body: mensagem },
                    data: { tipo, rota_id: String(rotaId), ...dadosExtras },
                    tokens
                });
                enviados += respFcm.successCount;
            }
        }
    } catch (errFcm) {
        console.warn('Push FCM não enviado (seguindo com notificação no painel):', errFcm.message);
    }

    return { status: 'notificado', responsaveis: responsaveisIds.length, pushEnviados: enviados };
};