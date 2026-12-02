require("dotenv").config();
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const express = require("express");
const cookieParser = require("cookie-parser");

const healthRoutes = require('./routes/health.routes');
const usuarioRoutes = require('./routes/usuarioRoutes');
const perfilRoutes = require('./routes/perfilRoutes');
const gestorRoutes = require('./routes/gestorRoutes');
const veiculoRoutes = require('./routes/veiculoRoutes');
const rotaRoutes = require('./routes/rotaRoutes');
const alunoRoutes = require('./routes/alunoRoutes');
const frotaRoutes = require('./routes/frotaRoutes');
const motoristaRoutes = require('./routes/motoristaRoutes');
const presencaRoutes = require('./routes/presencaRoutes');
const notificacaoRoutes = require('./routes/notificacaoRoutes');
const relatorioRoutes = require('./routes/relatorioRoutes');
const viagemRoutes = require('./routes/viagemRoutes');
const escolaRoutes = require('./routes/escolaRoutes');
const pagamentoRoutes = require('./routes/pagamentoRoutes');
const authRouter = require("./routes/auth");

const { notFoundHandler, errorHandler } = require('./middlewares/error-handler');

const app = express();

const allowedOrigins = (
    process.env.CLIENT_URL || 'http://localhost:5173,http://127.0.0.1:5173'
)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(helmet());
if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
}
app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(new Error('Origem não permitida pelo CORS'));
    },
    credentials: true,
}));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: false, limit: '5mb' }));
app.use(cookieParser());

app.get('/', (req, res) => {
    res.json({
        name: 'RotaSegura API',
        version: 'v1'
    });
});

app.get('/api/status', (req, res) => {
    return res.json({ status: 'API RotaSegura operacional!' });
});

app.use('/api/health', healthRoutes);
app.use("/api/auth", authRouter);
app.use('/api/v1/health', healthRoutes);
app.use('/api/usuarios', usuarioRoutes);
app.use('/api/perfil', perfilRoutes);
app.use('/api/gestores', gestorRoutes);
app.use('/api/veiculos', veiculoRoutes);
app.use('/api/rotas', rotaRoutes);
app.use('/api/alunos', alunoRoutes);
app.use('/api/motoristas', motoristaRoutes);
app.use('/api/frota', frotaRoutes);
app.use('/api/presencas', presencaRoutes);
app.use('/api/notificacoes', notificacaoRoutes);
app.use('/api/relatorios', relatorioRoutes);
app.use('/api/viagens', viagemRoutes);
app.use('/api/escolas', escolaRoutes);
app.use('/api/pagamentos', pagamentoRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
