const { verify } = require('jsonwebtoken');
const pool = require('../config/database');

const extrairToken = (req) => {
    const authHeader = req.headers?.authorization || req.headers?.Authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        return authHeader.slice(7).trim();
    }
    return req.cookies?.accesstoken || req.cookies?.accessToken || null;
};

const authMiddleware = async (req, res, next) => {
    try {
        const token = extrairToken(req);

        if (!token) {
            return res.status(401).json({
                message: 'Token de autenticação não fornecido.',
                type: 'error',
            });
        }

        const secret =
            process.env.ACCESS_TOKEN_SECRET ||
            process.env.JWT_SECRET;

        if (!secret) {
            console.error('Segredo JWT não configurado no ambiente.');
            return res.status(500).json({
                message: 'Erro de configuração de autenticação.',
                type: 'error',
            });
        }

        const decoded = verify(token, secret);
        const usuarioId = decoded?.id || decoded?.usuarioId || decoded?.userId;

        if (!usuarioId) {
            return res.status(401).json({
                message: 'Token inválido.',
                type: 'error',
            });
        }

        const resultado = await pool.query(
            `SELECT id, nome, email, perfil, telefone, verified
             FROM usuarios
             WHERE id = $1`,
            [usuarioId]
        );

        const usuario = resultado.rows[0];

        if (!usuario) {
            return res.status(401).json({
                message: 'Usuário não encontrado.',
                type: 'error',
            });
        }

        req.usuario = {
            ...usuario,
            perfil: usuario.perfil ? String(usuario.perfil).trim().toUpperCase() : '',
        };

        return next();
    } catch (error) {
        return res.status(401).json({
            message: 'Token inválido ou expirado.',
            type: 'error',
        });
    }
};

module.exports = { authMiddleware };