const express = require("express");
const router = express.Router();
const crypto = require("crypto");
const { hash, compare } = require("bcryptjs");
const { verify } = require("jsonwebtoken");

const pool = require("../config/database");
const enviarEmailRecuperacao = require("../config/enviar_email");
const { authMiddleware } = require("../utils/protected");

const {
    createAccessToken,
    createRefreshToken,
    sendRefreshToken,
    clearRefreshToken,
} = require("../utils/tokens");

const PERFIS = {
    MOTORISTA: "MOTORISTA",
    RESPONSAVEL: "RESPONSAVEL",
    ALUNO: "ALUNO",
};

const PERFIS_ONBOARDING = [PERFIS.MOTORISTA, PERFIS.RESPONSAVEL];

const normalizarPerfil = (perfil) => {
    if (!perfil) return null;
    return String(perfil).trim().toUpperCase();
};

const normalizarEmail = (email) => {
    return String(email).trim().toLowerCase();
};

const emailValido = (email) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

const gerarHashToken = (token) => {
    return crypto.createHash("sha256").update(token).digest("hex");
};

router.post("/signup", async (req, res) => {
    const client = await pool.connect();

    try {
        const nome = req.body?.nome;
        const email = req.body?.email;
        const senha = req.body?.senha ?? req.body?.password;

        if (
            typeof nome !== "string" ||
            typeof email !== "string" ||
            typeof senha !== "string" ||
            !nome.trim() ||
            !email.trim() ||
            !senha
        ) {
            return res.status(400).json({
                message: "Nome, e-mail e senha são obrigatórios.",
                type: "error",
            });
        }

        if (senha.length < 8) {
            return res.status(400).json({
                message: "A senha deve conter no mínimo 8 caracteres.",
                type: "error",
            });
        }

        const emailFormatado = normalizarEmail(email);

        if (!emailValido(emailFormatado)) {
            return res.status(400).json({
                message: "Informe um e-mail válido.",
                type: "error",
            });
        }

        const senhaHash = await hash(senha, 10);

        await client.query("BEGIN");

        const novoUsuario = await client.query(
            `INSERT INTO usuarios (nome, email, senha, perfil)
             VALUES ($1, $2, $3, $4)
             RETURNING id, nome, email, verified, perfil`,
            [
                nome.trim(),
                emailFormatado,
                senhaHash,
                PERFIS.RESPONSAVEL,
            ]
        );

        const usuarioCriado = novoUsuario.rows[0];
        const accessToken = createAccessToken(usuarioCriado.id);
        const refreshToken = createRefreshToken(usuarioCriado.id);

        await client.query(
            `UPDATE usuarios
             SET refresh_token = $1
             WHERE id = $2`,
            [refreshToken, usuarioCriado.id]
        );

        await client.query("COMMIT");

        sendRefreshToken(res, refreshToken);

        return res.status(201).json({
            message: "Usuário criado com sucesso! Selecione seu perfil para continuar.",
            type: "success",
            accesstoken: accessToken,
            requiresProfileSelection: true,
            usuario: usuarioCriado,
        });
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error("Erro no rollback do signup:", rollbackError);
        }

        if (error.code === "23505") {
            return res.status(409).json({
                message: "Já existe um usuário cadastrado com este e-mail.",
                type: "warning",
            });
        }

        console.error("Erro no signup:", error);

        return res.status(500).json({
            message: "Erro ao criar usuário.",
            type: "error",
        });
    } finally {
        client.release();
    }
});

router.patch("/perfil", authMiddleware, async (req, res) => {
    try {
        const perfilSolicitado = normalizarPerfil(req.body?.perfil);

        if (!PERFIS_ONBOARDING.includes(perfilSolicitado)) {
            return res.status(400).json({
                message: "Perfil inválido. Escolha MOTORISTA ou RESPONSAVEL.",
                type: "error",
            });
        }

        const usuarioId = req.usuario?.id;
        if (!usuarioId) {
            return res.status(401).json({
                message: "Usuário não autenticado.",
                type: "error",
            });
        }

        const atualizado = await pool.query(
            `UPDATE usuarios
             SET perfil = $1
             WHERE id = $2
             RETURNING id, nome, email, verified, perfil`,
            [perfilSolicitado, usuarioId]
        );

        if (atualizado.rows.length === 0) {
            return res.status(404).json({
                message: "Usuário não encontrado.",
                type: "error",
            });
        }

        return res.status(200).json({
            message: "Perfil atualizado com sucesso!",
            type: "success",
            user: atualizado.rows[0],
        });
    } catch (error) {
        console.error("Erro ao atualizar perfil:", error);

        return res.status(500).json({
            message: "Erro ao salvar o perfil do usuário.",
            type: "error",
        });
    }
});

router.post("/signin", async (req, res) => {
    try {
        const email = req.body?.email;
        const senha = req.body?.senha ?? req.body?.password;

        if (
            typeof email !== "string" ||
            typeof senha !== "string" ||
            !email.trim() ||
            !senha
        ) {
            return res.status(400).json({
                message: "E-mail e senha são obrigatórios.",
                type: "error",
            });
        }

        const resultado = await pool.query(
            `SELECT id, nome, email, senha, verified, perfil
             FROM usuarios
             WHERE LOWER(email) = LOWER($1)`,
            [normalizarEmail(email)]
        );

        if (resultado.rows.length === 0) {
            return res.status(401).json({
                message: "E-mail ou senha inválidos.",
                type: "error",
            });
        }

        const usuario = resultado.rows[0];
        const senhaCorreta = await compare(senha, usuario.senha);

        if (!senhaCorreta) {
            return res.status(401).json({
                message: "E-mail ou senha inválidos.",
                type: "error",
            });
        }

        const perfil = normalizarPerfil(usuario.perfil);

        if (!Object.values(PERFIS).includes(perfil)) {
            return res.status(403).json({
                message: "O perfil desta conta não é válido.",
                type: "error",
            });
        }

        const accessToken = createAccessToken(usuario.id);
        const refreshToken = createRefreshToken(usuario.id);

        await pool.query(
            `UPDATE usuarios
             SET refresh_token = $1
             WHERE id = $2`,
            [refreshToken, usuario.id]
        );

        sendRefreshToken(res, refreshToken);

        const dadosUsuario = {
            id: usuario.id,
            nome: usuario.nome,
            email: usuario.email,
            perfil,
        };

        return res.json({
            accesstoken: accessToken,
            message: "Login realizado com sucesso!",
            type: "success",
            usuario: dadosUsuario,
            user: dadosUsuario,
        });
    } catch (error) {
        console.error("Erro no signin:", error);

        return res.status(500).json({
            message: "Erro ao fazer login.",
            type: "error",
        });
    }
});

router.post("/logout", async (req, res) => {
    try {
        const refreshToken = req.cookies?.refreshtoken;

        if (refreshToken) {
            let decoded;

            try {
                decoded = verify(
                    refreshToken,
                    process.env.REFRESH_TOKEN_SECRET
                );
            } catch (error) {
            }

            if (decoded?.id) {
                await pool.query(
                    `UPDATE usuarios
                     SET refresh_token = NULL
                     WHERE id = $1 AND refresh_token = $2`,
                    [decoded.id, refreshToken]
                );
            }
        }

        clearRefreshToken(res);

        return res.json({
            message: "Logout realizado com sucesso!",
            type: "success",
        });
    } catch (error) {
        console.error("Erro no logout:", error);

        return res.status(500).json({
            message: "Erro ao realizar logout.",
            type: "error",
        });
    }
});

router.post("/refresh_token", async (req, res) => {
    try {
        const refreshToken = req.cookies?.refreshtoken;

        if (!refreshToken) {
            return res.status(401).json({
                message: "Refresh token não encontrado.",
                type: "error",
            });
        }

        let decoded;

        try {
            decoded = verify(
                refreshToken,
                process.env.REFRESH_TOKEN_SECRET
            );
        } catch (error) {
            return res.status(401).json({
                message: "Refresh token inválido ou expirado.",
                type: "error",
            });
        }

        const novoAccessToken = createAccessToken(decoded.id);
        const novoRefreshToken = createRefreshToken(decoded.id);

        const resultado = await pool.query(
            `UPDATE usuarios
             SET refresh_token = $1
             WHERE id = $2
               AND refresh_token = $3
             RETURNING id`,
            [novoRefreshToken, decoded.id, refreshToken]
        );

        if (resultado.rows.length === 0) {
            return res.status(401).json({
                message: "Refresh token inválido ou já utilizado.",
                type: "error",
            });
        }

        sendRefreshToken(res, novoRefreshToken);

        return res.json({
            message: "Token atualizado com sucesso!",
            type: "success",
            accessToken: novoAccessToken,
        });
    } catch (error) {
        console.error("Erro no refresh_token:", error);

        return res.status(500).json({
            message: "Erro ao atualizar token.",
            type: "error",
        });
    }
});

router.get("/protected", authMiddleware, async (req, res) => {
    return res.json({
        message: "Você está logado!",
        type: "success",
        usuario: req.usuario,
    });
});

router.post("/forgot-senha", async (req, res) => {
    try {
        const { email } = req.body;

        if (typeof email !== "string" || !email.trim()) {
            return res.status(400).json({
                message: "O e-mail é obrigatório.",
                type: "error",
            });
        }

        const emailFormatado = normalizarEmail(email);

        if (!emailValido(emailFormatado)) {
            return res.status(400).json({
                message: "Informe um e-mail válido.",
                type: "error",
            });
        }

        const mensagemSucesso =
            "Se o e-mail estiver cadastrado, você receberá as instruções em breve.";

        const resultado = await pool.query(
            `SELECT id, email, nome
             FROM usuarios
             WHERE email = $1`,
            [emailFormatado]
        );

        if (resultado.rows.length === 0) {
            return res.status(200).json({
                message: mensagemSucesso,
                type: "success",
            });
        }

        const usuario = resultado.rows[0];

        const resetToken = crypto.randomBytes(32).toString("hex");
        const resetTokenHash = gerarHashToken(resetToken);
        const tokenExpiration = new Date(Date.now() + 60 * 60 * 1000);

        await pool.query(
            `UPDATE usuarios
             SET reset_token = $1,
                 reset_token_expires = $2
             WHERE id = $3`,
            [resetTokenHash, tokenExpiration, usuario.id]
        );

        const frontendUrl = (
            process.env.FRONTEND_URL || "http://localhost:5173"
        ).replace(/\/$/, "");

        const linkRedefinicao =
            `${frontendUrl}/redefinir-senha?token=${resetToken}`;

        await enviarEmailRecuperacao(
            usuario.email,
            linkRedefinicao,
            usuario.nome
        );

        return res.status(200).json({
            message: mensagemSucesso,
            type: "success",
        });
    } catch (error) {
        console.error("Erro no forgot-senha:", error);

        return res.status(500).json({
            message: "Erro ao processar a solicitação de recuperação de senha.",
            type: "error",
        });
    }
});

router.post("/reset-senha", async (req, res) => {
    try {
        const { token, novaSenha } = req.body;

        if (
            typeof token !== "string" ||
            typeof novaSenha !== "string" ||
            !token ||
            !novaSenha
        ) {
            return res.status(400).json({
                message: "Token e nova senha são obrigatórios.",
                type: "error",
            });
        }

        const tokenHash = gerarHashToken(token);
        const senhaHash = await hash(novaSenha, 10);

        const resultado = await pool.query(
            `UPDATE usuarios
             SET senha = $1,
                 reset_token = NULL,
                 reset_token_expires = NULL,
                 refresh_token = NULL
             WHERE reset_token = $2
               AND reset_token_expires > NOW()
             RETURNING id`,
            [senhaHash, tokenHash]
        );

        if (resultado.rows.length === 0) {
            return res.status(400).json({
                message: "Token inválido ou expirado.",
                type: "error",
            });
        }

        return res.status(200).json({
            message: "Senha redefinida com sucesso! Faça login novamente.",
            type: "success",
        });
    } catch (error) {
        console.error("Erro no reset-senha:", error);

        return res.status(500).json({
            message: "Erro interno ao redefinir a senha.",
            type: "error",
        });
    }
});

router.post(
    "/admin/criar-usuario",
    authMiddleware,
    async (req, res) => {
        try {
            const novoUsuario = await UsuarioAdminService.criarUsuario(
                req.usuario,
                req.body
            );

            return res.status(201).json({
                message: "Usuário cadastrado com sucesso!",
                type: "success",
                usuario: novoUsuario,
            });
        } catch (error) {
            console.error("Erro ao criar usuário internamente:", error);

            return res.status(error.statusCode || 500).json({
                message: error.statusCode
                    ? error.message
                    : "Erro interno ao cadastrar usuário.",
                type: "error",
            });
        }
    }
);

module.exports = router;