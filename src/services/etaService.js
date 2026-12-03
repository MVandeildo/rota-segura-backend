const axios = require("axios");

const OSRM_BASE_URL = (process.env.OSRM_URL || "http://router.project-osrm.org").replace(/\/+$/, "");

function coordenadaValida(lat, lng) {
    const nLat = Number(lat);
    const nLng = Number(lng);
    return (
        lat !== null && lat !== undefined && lat !== "" &&
        lng !== null && lng !== undefined && lng !== "" &&
        Number.isFinite(nLat) && Number.isFinite(nLng) &&
        nLat >= -90 && nLat <= 90 &&
        nLng >= -180 && nLng <= 180
    );
}

async function calcularETA(origemLat, origemLng, destinoLat, destinoLng) {
    try {
        if (!coordenadaValida(origemLat, origemLng) || !coordenadaValida(destinoLat, destinoLng)) {
            throw new Error("Coordenadas de origem e destino são inválidas.");
        }

        const lat1 = Number(origemLat);
        const lng1 = Number(origemLng);
        const lat2 = Number(destinoLat);
        const lng2 = Number(destinoLng);

        const url = `${OSRM_BASE_URL}/route/v1/driving/${lng1},${lat1};${lng2},${lat2}?overview=false`;

        const response = await axios.get(url, { timeout: 4000 });

        if (!response.data || !Array.isArray(response.data.routes) || response.data.routes.length === 0) {
            throw new Error("Não foi possível calcular a rota para as coordenadas fornecidas.");
        }

        const route = response.data.routes[0];
        const duracaoMinutos = Math.ceil(Number(route.duration) / 60);
        const distanciaKm = (Number(route.distance) / 1000).toFixed(2);

        return {
            duracaoMinutos,
            distanciaKm: `${distanciaKm} km`,
            etaTexto: duracaoMinutos < 1 ? "Menos de 1 min" : `${duracaoMinutos} min`
        };
    } catch (error) {
        console.error("Erro ao calcular ETA via OSRM:", error.message);
        return {
            duracaoMinutos: null,
            distanciaKm: null,
            etaTexto: "Indisponível"
        };
    }
}

module.exports = {
    calcularETA
};