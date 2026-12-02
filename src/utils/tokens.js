
const { sign } = require("jsonwebtoken");

const TEMPO_REFRESH_TOKEN_MS = 90 * 24 * 60 * 60 * 1000;

const refreshCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.COOKIE_SAME_SITE || "lax",
    path: "/",
    maxAge: TEMPO_REFRESH_TOKEN_MS,
};

if (process.env.COOKIE_DOMAIN) {
    refreshCookieOptions.domain = process.env.COOKIE_DOMAIN;
}

const clearCookieOptions = {
    httpOnly: refreshCookieOptions.httpOnly,
    secure: refreshCookieOptions.secure,
    sameSite: refreshCookieOptions.sameSite,
    path: refreshCookieOptions.path,
};

if (refreshCookieOptions.domain) {
    clearCookieOptions.domain = refreshCookieOptions.domain;
}

const createAccessToken = (id) => {
    if (!process.env.ACCESS_TOKEN_SECRET) {
        throw new Error("ACCESS_TOKEN_SECRET não configurado.");
    }

    return sign(
        { id },
        process.env.ACCESS_TOKEN_SECRET,
        { expiresIn: 15 * 60 }
    );
};

const createRefreshToken = (id) => {
    if (!process.env.REFRESH_TOKEN_SECRET) {
        throw new Error("REFRESH_TOKEN_SECRET não configurado.");
    }

    return sign(
        { id },
        process.env.REFRESH_TOKEN_SECRET,
        { expiresIn: "90d" }
    );
};

const sendAccessToken = (_req, res, accessToken) => {
    return res.json({
        accesstoken: accessToken,
        message: "Login realizado com sucesso!",
        type: "success",
    });
};

const sendRefreshToken = (res, refreshToken) => {
    return res.cookie(
        "refreshtoken",
        refreshToken,
        refreshCookieOptions
    );
};

const clearRefreshToken = (res) => {
    return res.clearCookie(
        "refreshtoken",
        clearCookieOptions
    );
};

module.exports = {
    createAccessToken,
    createRefreshToken,
    sendAccessToken,
    sendRefreshToken,
    clearRefreshToken,
};
