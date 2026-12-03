
const { verify } = require('jsonwebtoken');
const pool = require('../config/database');

const authMiddleware = async (req, res, next) => {
    try {
        const authorization = req.headers.authorization;

        if (!authorization) {
            return res.status(401).json({
                message: 'Token não informado!',
                type: 'error',
            });
        }

        const partes = authorization.match(/^Bearer\s+(\S+)$/i);

        if (!partes) {
            return res.status(401).json({
                message: 'Formato do token inválido!',
                type: 'error',
            });
        }

        if (!process.env.ACCESS_TOKEN_SECRET) {
            console.error('ACCESS_TOKEN_SECRET não configurado.');

            return res.status(500).json({
                message: 'Erro na configuração da autenticação.',
                type: 'error',
            });
        }

        const token = partes[1];

        let decoded;

        try {
            decoded = verify(
                token,
                process.env.ACCESS_TOKEN_SECRET
            );
        } catch (error) {
            return res.status(401).json({
                message: error.name === 'TokenExpiredError'
                    ? 'Token expirado!'
                    : 'Token inválido!',
                type: 'error',
            });
        }

        if (
            !decoded ||
            !Number.isInteger(Number(decoded.id)) ||
            Number(decoded.id) <= 0
        ) {
            return res.status(401).json({
                message: 'Token inválido!',
                type: 'error',
            });
        }

        const resultado = await pool.query(
            `SELECT id, nome, email, verified, perfil
             FROM usuarios
             WHERE id = $1`,
            [Number(decoded.id)]
        );

        if (resultado.rows.length === 0) {
            return res.status(401).json({
                message: 'Usuário não encontrado ou sessão inválida!',
                type: 'error',
            });
        }

        req.usuario = resultado.rows[0];

        return next();

    } catch (error) {
        console.error('Erro no middleware de autenticação:', error);

        return res.status(500).json({
            message: 'Erro interno ao verificar autenticação.',
            type: 'error',
        });
    }
};

const requirePerfil = (...perfis) => (req, res, next) => {
    if (!req.usuario) {
        return res.status(401).json({
            message: 'Usuário não autenticado.',
            type: 'error',
        });
    }

    if (!perfis.includes(req.usuario.perfil)) {
        return res.status(403).json({
            message: 'Usuário sem permissão para esta operação.',
            type: 'error',
        });
    }

    return next();
};

module.exports = {
    authMiddleware,
    requirePerfil,
};
