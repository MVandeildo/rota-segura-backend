CREATE TABLE IF NOT EXISTS usuarios (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    senha VARCHAR(255) NOT NULL,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    refresh_token TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    nome VARCHAR(255) NOT NULL,
    reset_token VARCHAR(255),
    reset_token_expires TIMESTAMP,
    perfil VARCHAR(50) NOT NULL CHECK (perfil IN ('GESTOR', 'ADMIN', 'MOTORISTA', 'RESPONSAVEL', 'ALUNO')),
    telefone VARCHAR(30),
    cpf VARCHAR(20),
    cnh VARCHAR(20),
    nome_exibicao VARCHAR(255),
    foto_url TEXT,
    CONSTRAINT usuarios_email_unique UNIQUE (email)
);

CREATE TABLE IF NOT EXISTS veiculos (
    id SERIAL PRIMARY KEY,
    placa VARCHAR(10) NOT NULL,
    modelo VARCHAR(100) NOT NULL,
    capacidade INTEGER NOT NULL CHECK (capacidade > 0),
    status VARCHAR(10),
    latitude NUMERIC(10, 7),
    longitude NUMERIC(10, 7),
    velocidade NUMERIC(6, 2),
    heading NUMERIC(6, 2),
    ultima_atualizacao TIMESTAMPTZ,
    cor VARCHAR(30),
    ano INTEGER,
    uf VARCHAR(2),
    consumo_medio NUMERIC(6, 2),
    endereco_garagem TEXT,
    CONSTRAINT veiculos_placa_unique UNIQUE (placa)
);

CREATE TABLE IF NOT EXISTS alunos (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(255) NOT NULL,
    data_nascimento DATE,
    serie VARCHAR(100),
    endereco_embarque VARCHAR(255),
    numero VARCHAR(50),
    bairro VARCHAR(100),
    cidade VARCHAR(100),
    estado VARCHAR(2),
    cep VARCHAR(20),
    latitude DECIMAL(10, 8),
    longitude DECIMAL(11, 8),
    observacoes TEXT,
    email_responsavel VARCHAR(255),
    usuario_id INTEGER,
    rota_id INTEGER,
    matricula VARCHAR(50),
    turno VARCHAR(30),
    dias_semana TEXT[],
    endereco_desembarque VARCHAR(255),
    observacoes_medicas TEXT,
    status_financeiro VARCHAR(30),
    mensalidade NUMERIC(10, 2),
    dia_vencimento INTEGER,
    foto_url TEXT,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT alunos_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    CONSTRAINT alunos_usuario_id_unique UNIQUE (usuario_id)
);

CREATE INDEX IF NOT EXISTS idx_alunos_email_responsavel
    ON alunos (LOWER(email_responsavel))
    WHERE email_responsavel IS NOT NULL;

CREATE TABLE IF NOT EXISTS responsaveis_alunos (
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    aluno_id INTEGER NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    parentesco VARCHAR(50) NOT NULL DEFAULT 'RESPONSAVEL',
    principal BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (usuario_id, aluno_id)
);

CREATE INDEX IF NOT EXISTS idx_responsaveis_alunos_aluno ON responsaveis_alunos (aluno_id);

CREATE TABLE IF NOT EXISTS rotas (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    destino_lat DECIMAL(10, 8),
    destino_lng DECIMAL(10, 8),
    turno VARCHAR(20) NOT NULL DEFAULT 'MANHA' CHECK (turno IN ('MANHA', 'TARDE', 'NOITE')),
    ativa BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS paradas_rota (
    id SERIAL PRIMARY KEY,
    rota_id INTEGER NOT NULL REFERENCES rotas(id) ON DELETE CASCADE,
    endereco VARCHAR(255) NOT NULL,
    horario_embarque TIME,
    horario_desembarque TIME,
    ordem INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_paradas_rota_ordem ON paradas_rota (rota_id, ordem);

CREATE TABLE IF NOT EXISTS rotas_alunos (
    id SERIAL PRIMARY KEY,
    aluno_id INTEGER NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    rota_id INTEGER NOT NULL REFERENCES rotas(id) ON DELETE CASCADE,
    sentido VARCHAR(20) NOT NULL DEFAULT 'IDA_VOLTA' CHECK (sentido IN ('IDA', 'VOLTA', 'IDA_VOLTA')),
    ativa BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT rotas_alunos_rota_aluno_sentido_unique UNIQUE (rota_id, aluno_id, sentido)
);

CREATE TABLE IF NOT EXISTS viagens (
    id SERIAL PRIMARY KEY,
    rota_id INTEGER NOT NULL REFERENCES rotas(id) ON DELETE RESTRICT,
    veiculo_id INTEGER NOT NULL REFERENCES veiculos(id) ON DELETE RESTRICT,
    motorista_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    data DATE NOT NULL DEFAULT CURRENT_DATE,
    turno VARCHAR(20) NOT NULL CHECK (turno IN ('MANHA', 'TARDE', 'NOITE')),
    status VARCHAR(30) NOT NULL DEFAULT 'AGENDADA'
        CHECK (status IN ('AGENDADA', 'EM_ANDAMENTO', 'FINALIZADA', 'CANCELADA')),
    iniciada_em TIMESTAMP,
    finalizada_em TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_viagens_data_status ON viagens (data, status);
CREATE INDEX IF NOT EXISTS idx_viagens_motorista ON viagens (motorista_id);

CREATE TABLE IF NOT EXISTS viagens_alunos (
    viagem_id INTEGER NOT NULL REFERENCES viagens(id) ON DELETE CASCADE,
    aluno_id INTEGER NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    status VARCHAR(30) NOT NULL DEFAULT 'PREVISTO'
        CHECK (status IN ('PREVISTO', 'EMBARCADO', 'DESEMBARCADO', 'AUSENTE')),
    embarcado_em TIMESTAMP,
    desembarcado_em TIMESTAMP,
    observacao TEXT,
    PRIMARY KEY (viagem_id, aluno_id)
);

CREATE INDEX IF NOT EXISTS idx_viagens_alunos_aluno ON viagens_alunos (aluno_id);

CREATE TABLE IF NOT EXISTS posicoes_viagem (
    id SERIAL PRIMARY KEY,
    viagem_id INTEGER NOT NULL REFERENCES viagens(id) ON DELETE CASCADE,
    latitude DECIMAL(10, 8) NOT NULL,
    longitude DECIMAL(11, 8) NOT NULL,
    velocidade DECIMAL(5, 2),
    heading DECIMAL(5, 2),
    registrado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_posicoes_viagem_tempo ON posicoes_viagem (viagem_id, registrado_em DESC);

CREATE TABLE IF NOT EXISTS presencas_alunos (
    id SERIAL PRIMARY KEY,
    viagem_id INTEGER NOT NULL REFERENCES viagens(id) ON DELETE CASCADE,
    aluno_id INTEGER NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    tipo VARCHAR(50) NOT NULL CHECK (tipo IN ('EMBARQUE', 'DESEMBARQUE')),
    registrado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    latitude NUMERIC(10, 8),
    longitude NUMERIC(11, 8),
    rota_id INTEGER,
    motorista_id INTEGER,
    CONSTRAINT presencas_alunos_viagem_aluno_tipo_unique UNIQUE (viagem_id, aluno_id, tipo)
);

CREATE TABLE IF NOT EXISTS ausencias_alunos (
    id SERIAL PRIMARY KEY,
    aluno_id INTEGER NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
    registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    data DATE NOT NULL DEFAULT CURRENT_DATE,
    data_ausencia DATE,
    turno VARCHAR(20) NOT NULL DEFAULT 'TODOS' CHECK (turno IN ('MANHA', 'TARDE', 'NOITE', 'TODOS')),
    motivo TEXT,
    email_responsavel VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ausencias_alunos_aluno_data_turno_unique UNIQUE (aluno_id, data, turno)
);

CREATE TABLE IF NOT EXISTS chamados_suporte (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    categoria VARCHAR(50),
    assunto VARCHAR(255),
    mensagem TEXT,
    status VARCHAR(30),
    resposta_admin TEXT,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS escolas (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(120),
    endereco VARCHAR(255),
    telefone VARCHAR(30),
    horario_chegada TIME,
    horario_saida TIME,
    criado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS mensalidades (
    id SERIAL PRIMARY KEY,
    aluno_id INTEGER REFERENCES alunos(id) ON DELETE CASCADE,
    responsavel_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    responsavel_email VARCHAR(180),
    competencia VARCHAR(20),
    descricao VARCHAR(160),
    valor NUMERIC(10, 2),
    vencimento DATE,
    status VARCHAR(20),
    pix_txid VARCHAR(100),
    pix_copia_cola TEXT,
    pix_gerado_em TIMESTAMP,
    pago_em TIMESTAMP,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notificacoes (
    id SERIAL PRIMARY KEY,
    remetente_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    destinatario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    escopo VARCHAR(20),
    rota_id INTEGER REFERENCES rotas(id) ON DELETE SET NULL,
    turma_id INTEGER,
    categoria VARCHAR(30),
    titulo VARCHAR(160),
    mensagem TEXT,
    lida BOOLEAN DEFAULT FALSE,
    lida_em TIMESTAMP,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    mensalidade_id INTEGER REFERENCES mensalidades(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id SERIAL PRIMARY KEY,
    usuario_id INTEGER REFERENCES usuarios(id) ON DELETE CASCADE,
    token_hash VARCHAR(64),
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);