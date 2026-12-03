const AlunoModel = require('../models/AlunoModel');
const UsuarioModel = require('../models/UsuarioModel');
const pool = require('../config/database');
const bcrypt = require('bcryptjs');

const criarErro = (mensagem, statusCode = 400) => {
    const error = new Error(mensagem);
    error.statusCode = statusCode;
    return error;
};

const normalizarDataNascimento = (dataNascimento) => {
    const data = dataNascimento instanceof Date
        ? dataNascimento.toISOString().slice(0, 10)
        : dataNascimento;

    if (
        typeof data !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(data)
    ) {
        throw criarErro(
            'Data de nascimento inválida. Use o formato AAAA-MM-DD.'
        );
    }

    const dataParseada = new Date(`${data}T00:00:00.000Z`);

    if (
        Number.isNaN(dataParseada.getTime()) ||
        dataParseada.toISOString().slice(0, 10) !== data
    ) {
        throw criarErro(
            'Data de nascimento inválida. Use o formato AAAA-MM-DD.'
        );
    }

    return data;
};

const alunoMenorDeIdade = (dataNascimento) => {
    const hoje = new Date();

    const limiteMaioridade = new Date(Date.UTC(
        hoje.getUTCFullYear() - 18,
        hoje.getUTCMonth(),
        hoje.getUTCDate()
    )).toISOString().slice(0, 10);

    return dataNascimento > limiteMaioridade;
};

const normalizarEmail = (email) => {
    if (typeof email !== 'string') {
        throw criarErro('E-mail inválido.');
    }

    const emailNormalizado = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalizado)) {
        throw criarErro('Informe um e-mail válido.');
    }

    return emailNormalizado;
};

const normalizarId = (id, campo) => {
    const numero = Number(id);

    if (!Number.isInteger(numero) || numero <= 0) {
        throw criarErro(`${campo} inválido.`);
    }

    return numero;
};

const normalizarMensalidade = (valor) => {
    if (valor === undefined || valor === null || valor === '') return 0;
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;

    const limpo = String(valor).replace(/[^\d,.-]/g, '').replace(',', '.');
    const numero = Number(limpo);
    return Number.isFinite(numero) ? numero : 0;
};

const normalizarDiasSemana = (dias) => {
    if (!Array.isArray(dias) || dias.length === 0) {
        return ['SEG', 'TER', 'QUA', 'QUI', 'SEX'];
    }
    return dias.map((d) => String(d).trim().toUpperCase()).filter(Boolean);
};

const validarResponsavel = async (
    responsavelId,
    emailResponsavel,
    dataNascimento
) => {
    const menorDeIdade = alunoMenorDeIdade(dataNascimento);

    let responsavel;

    if (
        responsavelId !== undefined &&
        responsavelId !== null &&
        responsavelId !== ''
    ) {
        const id = normalizarId(
            responsavelId,
            'ID do responsável'
        );

        const resultado = await pool.query(
            `SELECT id, nome, email, perfil
             FROM usuarios
             WHERE id = $1`,
            [id]
        );

        responsavel = resultado.rows[0];

        if (!responsavel) {
            throw criarErro('Responsável não encontrado.', 404);
        }

        if (responsavel.perfil !== 'RESPONSAVEL') {
            throw criarErro(
                'O usuário informado não possui perfil de RESPONSAVEL.',
                400
            );
        }

        if (emailResponsavel) {
            const emailNormalizado = normalizarEmail(emailResponsavel);

            if (responsavel.email.toLowerCase() !== emailNormalizado) {
                throw criarErro(
                    'O e-mail informado não corresponde ao responsável selecionado.'
                );
            }
        }

        return responsavel.id;
    }

    if (emailResponsavel) {
        const emailNormalizado = normalizarEmail(emailResponsavel);

        responsavel = await UsuarioModel.findByEmail(emailNormalizado);

        if (!responsavel) {
            throw criarErro(
                'Não existe um responsável cadastrado com este e-mail.',
                404
            );
        }

        if (responsavel.perfil !== 'RESPONSAVEL') {
            throw criarErro(
                'O e-mail informado não pertence a um RESPONSAVEL.',
                400
            );
        }

        return responsavel.id;
    }

    if (menorDeIdade) {
        throw criarErro(
            'Aluno menor de 18 anos deve possuir um responsável vinculado.'
        );
    }

    return null;
};

const validarRota = async (rotaId) => {
    const id = normalizarId(rotaId, 'ID da rota');

    const resultado = await pool.query(
        `SELECT id
         FROM rotas
         WHERE id = $1`,
        [id]
    );

    if (resultado.rows.length === 0) {
        throw criarErro('Rota não encontrada.', 404);
    }

    return id;
};

const validarMatriculaDisponivel = async (matricula, idIgnorado = null) => {
    const resultado = await pool.query(
        `SELECT id
         FROM alunos
         WHERE matricula = $1
         AND ($2::integer IS NULL OR id <> $2)`,
        [matricula, idIgnorado]
    );

    if (resultado.rows.length > 0) {
        throw criarErro(
            'Já existe um aluno cadastrado com esta matrícula.',
            409
        );
    }
};

const criarContaAluno = async (nome, email, senha) => {
    if (!email) {
        if (senha) {
            throw criarErro(
                'Informe o e-mail do aluno para criar uma conta de acesso.'
            );
        }

        return null;
    }

    const emailNormalizado = normalizarEmail(email);

    if (typeof senha !== 'string' || senha.length < 8) {
        throw criarErro(
            'A senha do aluno deve possuir pelo menos 8 caracteres.'
        );
    }

    const usuarioExistente = await UsuarioModel.findByEmail(
        emailNormalizado
    );

    if (usuarioExistente) {
        throw criarErro(
            'Este e-mail já está cadastrado no sistema.',
            409
        );
    }

    const senhaHash = await bcrypt.hash(senha, 10);

    const novoUsuario = await UsuarioModel.create({
        nome,
        email: emailNormalizado,
        senha: senhaHash,
        perfil: 'ALUNO'
    });

    return novoUsuario.id;
};

const criarAluno = async (dados = {}) => {
    if (
        !dados ||
        typeof dados !== 'object' ||
        Array.isArray(dados)
    ) {
        throw criarErro('Dados do aluno inválidos.');
    }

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
        email_responsavel,
        responsavel_id,
        rota_id,
        email_estudante,
        senha_estudante,
        turno,
        dias_semana,
        observacoes_medicas,
        status_financeiro,
        mensalidade,
        dia_vencimento,
        foto_url,
    } = dados;

    if (
        !matricula ||
        !nome ||
        !data_nascimento ||
        !serie ||
        !endereco_embarque ||
        !numero ||
        !bairro ||
        !cidade ||
        !estado ||
        !cep ||
        rota_id === undefined ||
        rota_id === null ||
        rota_id === ''
    ) {
        throw criarErro(
            'Matrícula, nome, data de nascimento, série, endereço, número, bairro, cidade, estado, CEP e rota são obrigatórios.'
        );
    }

    const matriculaNormalizada = String(matricula).trim();
    const nomeNormalizado = String(nome).trim();
    const enderecoEmbarqueNormalizado = String(endereco_embarque).trim();

    if (!matriculaNormalizada || !nomeNormalizado) {
        throw criarErro('Matrícula e nome são obrigatórios.');
    }

    const dataNascimento = normalizarDataNascimento(data_nascimento);

    await validarMatriculaDisponivel(matriculaNormalizada);

    const responsavelId = await validarResponsavel(
        responsavel_id,
        email_responsavel,
        dataNascimento
    );

    const rotaId = await validarRota(rota_id);

    const usuarioId = await criarContaAluno(
        nomeNormalizado,
        email_estudante,
        senha_estudante
    );

    return AlunoModel.create({
        matricula: matriculaNormalizada,
        nome: nomeNormalizado,
        data_nascimento: dataNascimento,
        serie: String(serie).trim(),
        endereco_embarque: enderecoEmbarqueNormalizado,
        endereco_desembarque:
            endereco_desembarque && String(endereco_desembarque).trim()
                ? String(endereco_desembarque).trim()
                : enderecoEmbarqueNormalizado,
        numero: String(numero).trim(),
        bairro: String(bairro).trim(),
        cidade: String(cidade).trim(),
        estado: String(estado).trim().toUpperCase(),
        cep: String(cep).trim(),
        email_responsavel: email_responsavel
            ? normalizarEmail(email_responsavel)
            : null,
        responsavel_id: responsavelId,
        rota_id: rotaId,
        usuario_id: usuarioId,
        turno: turno ? String(turno).trim().toUpperCase() : 'MANHA',
        dias_semana: normalizarDiasSemana(dias_semana),
        observacoes_medicas:
            observacoes_medicas && String(observacoes_medicas).trim()
                ? String(observacoes_medicas).trim()
                : null,
        status_financeiro: status_financeiro
            ? String(status_financeiro).trim().toUpperCase()
            : 'ATIVO',
        mensalidade: normalizarMensalidade(mensalidade),
        dia_vencimento: Number(dia_vencimento) || 5,
        foto_url:
            foto_url && String(foto_url).trim()
                ? String(foto_url).trim()
                : null,
    });
};

const listarAlunos = async () => {
    return AlunoModel.findAll();
};

const listarAlunosPorResponsavel = async (responsavelId) => {
    const id = normalizarId(
        responsavelId,
        'ID do responsável'
    );

    if (typeof AlunoModel.findByResponsavel === 'function') {
        return AlunoModel.findByResponsavel(id);
    }

    const todos = await AlunoModel.findAll();

    return todos.filter(
        aluno => Number(aluno.responsavel_id) === id
    );
};

const buscarAlunoPorId = async (id) => {
    const alunoId = normalizarId(id, 'ID do aluno');

    const aluno = await AlunoModel.findById(alunoId);

    if (!aluno) {
        throw criarErro('Aluno não encontrado.', 404);
    }

    return aluno;
};

const atualizarAluno = async (id, dados = {}) => {
    const alunoExistente = await buscarAlunoPorId(id);

    const dadosAtualizados = { ...dados };

    if (dadosAtualizados.matricula !== undefined) {
        dadosAtualizados.matricula = String(
            dadosAtualizados.matricula
        ).trim();

        if (!dadosAtualizados.matricula) {
            throw criarErro('A matrícula não pode ficar em branco.');
        }

        await validarMatriculaDisponivel(
            dadosAtualizados.matricula,
            Number(id)
        );
    }

    const dataNascimento = normalizarDataNascimento(
        dadosAtualizados.data_nascimento !== undefined
            ? dadosAtualizados.data_nascimento
            : alunoExistente.data_nascimento
    );

    if (dadosAtualizados.data_nascimento !== undefined) {
        dadosAtualizados.data_nascimento = dataNascimento;
    }

    if (
        Object.prototype.hasOwnProperty.call(
            dadosAtualizados,
            'responsavel_id'
        ) ||
        Object.prototype.hasOwnProperty.call(
            dadosAtualizados,
            'email_responsavel'
        )
    ) {
        dadosAtualizados.responsavel_id = await validarResponsavel(
            dadosAtualizados.responsavel_id,
            dadosAtualizados.email_responsavel,
            dataNascimento
        );
    } else if (alunoMenorDeIdade(dataNascimento) && !alunoExistente.responsavel_id) {
        throw criarErro(
            'Aluno menor de idade deve possuir um responsável vinculado.'
        );
    }

    if (dadosAtualizados.rota_id !== undefined) {
        dadosAtualizados.rota_id = await validarRota(
            dadosAtualizados.rota_id
        );
    }

    if (dadosAtualizados.mensalidade !== undefined) {
        dadosAtualizados.mensalidade = normalizarMensalidade(
            dadosAtualizados.mensalidade
        );
    }

    if (dadosAtualizados.dias_semana !== undefined) {
        dadosAtualizados.dias_semana = normalizarDiasSemana(
            dadosAtualizados.dias_semana
        );
    }

    if (
        dadosAtualizados.email_estudante !== undefined ||
        dadosAtualizados.senha_estudante !== undefined
    ) {
        const email = dadosAtualizados.email_estudante;

        if (!alunoExistente.usuario_id && email) {
            const novoUsuarioId = await criarContaAluno(
                dadosAtualizados.nome || alunoExistente.nome,
                email,
                dadosAtualizados.senha_estudante
            );

            dadosAtualizados.usuario_id = novoUsuarioId;
        } else if (alunoExistente.usuario_id) {
            if (email) {
                const emailNormalizado = normalizarEmail(email);

                const usuarioComEmail = await UsuarioModel.findByEmail(
                    emailNormalizado
                );

                if (
                    usuarioComEmail &&
                    Number(usuarioComEmail.id) !== Number(alunoExistente.usuario_id)
                ) {
                    throw criarErro(
                        'Este e-mail já está cadastrado por outro usuário.',
                        409
                    );
                }

                await UsuarioModel.update(
                    alunoExistente.usuario_id,
                    { email: emailNormalizado }
                );
            }

            if (dadosAtualizados.senha_estudante) {
                if (
                    typeof dadosAtualizados.senha_estudante !== 'string' ||
                    dadosAtualizados.senha_estudante.length < 8
                ) {
                    throw criarErro(
                        'A senha deve possuir pelo menos 8 caracteres.'
                    );
                }

                const senhaHash = await bcrypt.hash(
                    dadosAtualizados.senha_estudante,
                    10
                );

                await UsuarioModel.update(
                    alunoExistente.usuario_id,
                    { senha: senhaHash }
                );
            }
        }
    }

    delete dadosAtualizados.email_estudante;
    delete dadosAtualizados.senha_estudante;

    const aluno = await AlunoModel.update(id, dadosAtualizados);

    if (!aluno) {
        throw criarErro('Aluno não encontrado.', 404);
    }

    return aluno;
};

const removerAluno = async (id) => {
    const alunoId = normalizarId(id, 'ID do aluno');

    const aluno = await AlunoModel.deactivate(alunoId);

    if (!aluno) {
        throw criarErro('Aluno não encontrado.', 404);
    }

    return aluno;
};

module.exports = {
    criarAluno,
    listarAlunos,
    listarAlunosPorResponsavel,
    buscarAlunoPorId,
    atualizarAluno,
    removerAluno
};