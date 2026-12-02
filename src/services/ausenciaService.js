const AusenciaModel = require('../models/AusenciaModel');
const AlunoModel = require('../models/AlunoModel');

const criarErro = (mensagem, statusCode = 400) => {
    const error = new Error(mensagem);
    error.statusCode = statusCode;
    return error;
};

// Valida e normaliza uma data no formato AAAA-MM-DD.
const normalizarDataAusencia = (data) => {
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
        throw criarErro('Data de ausência inválida. Use o formato AAAA-MM-DD.');
    }

    const dataValidada = new Date(`${data}T00:00:00.000Z`);

    if (
        Number.isNaN(dataValidada.getTime()) ||
        dataValidada.toISOString().slice(0, 10) !== data
    ) {
        throw criarErro('Data de ausência inválida. Use o formato AAAA-MM-DD.');
    }

    const hoje = new Date();
    const hojeFormatado = [
        hoje.getFullYear(),
        String(hoje.getMonth() + 1).padStart(2, '0'),
        String(hoje.getDate()).padStart(2, '0')
    ].join('-');

    if (data < hojeFormatado) {
        throw criarErro('Não é permitido registrar ausência para uma data passada.');
    }

    return data;
};

// Converte e valida um ID numérico positivo.
const normalizarId = (id, campo = 'ID do aluno') => {
    const idNumerico = Number(id);

    if (
        id === undefined ||
        id === null ||
        id === '' ||
        !Number.isSafeInteger(idNumerico) ||
        idNumerico <= 0
    ) {
        throw criarErro(`${campo} inválido.`);
    }

    return idNumerico;
};

// Valida e normaliza o e-mail do responsável.
const normalizarEmailResponsavel = (email) => {
    if (typeof email !== 'string' || !email.trim()) {
        throw criarErro('E-mail do responsável inválido ou não informado.', 401);
    }
    return email.trim().toLowerCase();
};

// Verifica se o e-mail do responsável corresponde ao cadastrado no aluno.
const possuiVinculoComAluno = (aluno, emailResponsavel) => {
    if (!aluno || !aluno.email_responsavel) {
        return false;
    }
    return String(aluno.email_responsavel).trim().toLowerCase() === emailResponsavel;
};

// Registra uma ausência para um aluno.
const registrarAusencia = async ({
    aluno_id,
    data_ausencia,
    turno,
    email_responsavel
}) => {
    const alunoId = normalizarId(aluno_id);
    const emailNormalizado = normalizarEmailResponsavel(email_responsavel);
    const dataNormalizada = normalizarDataAusencia(data_ausencia);

    const aluno = await AlunoModel.findById(alunoId);

    if (!aluno) {
        throw criarErro('Aluno não encontrado.', 404);
    }

    if (!possuiVinculoComAluno(aluno, emailNormalizado)) {
        throw criarErro(
            'Você não tem permissão para registrar ausência para este aluno.',
            403
        );
    }

    const ausenciaExistente = await AusenciaModel.exists(
        alunoId,
        dataNormalizada
    );

    if (ausenciaExistente) {
        throw criarErro(
            'Já existe uma ausência registrada para este aluno nessa data.',
            409
        );
    }

    return AusenciaModel.create({
        aluno_id: alunoId,
        email_responsavel: emailNormalizado,
        data_ausencia: dataNormalizada,
        turno: turno || aluno.turno || null
    });
};

// Lista as ausências de uma data.
const listarAusenciasPorData = async (data) => {
    const dataNormalizada = normalizarDataAusencia(data);
    return AusenciaModel.findByDate(dataNormalizada);
};

// Lista o histórico de ausências de um aluno,
// garantindo que o responsável tenha acesso a ele.
const listarAusenciasPorAluno = async (aluno_id, email_responsavel) => {
    const alunoId = normalizarId(aluno_id);
    const emailNormalizado = normalizarEmailResponsavel(email_responsavel);

    const aluno = await AlunoModel.findById(alunoId);

    if (!aluno) {
        throw criarErro('Aluno não encontrado.', 404);
    }

    if (!possuiVinculoComAluno(aluno, emailNormalizado)) {
        throw criarErro(
            'Você não tem permissão para consultar as ausências deste aluno.',
            403
        );
    }

    return AusenciaModel.findByAlunoId(alunoId);
};

// Cancela uma ausência, verificando o vínculo com o responsável.
const cancelarAusencia = async (id, email_responsavel) => {
    const ausenciaId = normalizarId(id, 'ID da ausência');
    const emailNormalizado = normalizarEmailResponsavel(email_responsavel);

    const ausencia = await AusenciaModel.findById(ausenciaId);

    if (!ausencia) {
        throw criarErro('Ausência não encontrada.', 404);
    }

    const aluno = await AlunoModel.findById(ausencia.aluno_id);

    if (!possuiVinculoComAluno(aluno, emailNormalizado)) {
        throw criarErro(
            'Você não tem permissão para cancelar esta ausência.',
            403
        );
    }

    return AusenciaModel.delete(ausenciaId);
};

module.exports = {
    criarAusencia: registrarAusencia,
    listarAusenciasPorData,
    listarAusenciasPorAluno,
    cancelarAusencia
};