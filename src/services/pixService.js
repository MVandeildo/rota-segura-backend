function formatarCampoEMV(id, valor) {
    const texto = String(valor);
    const tamanho = String(texto.length).padStart(2, '0');
    return `${id}${tamanho}${texto}`;
}

function calcularCRC16(payload) {
    let crc = 0xffff;
    for (let i = 0; i < payload.length; i++) {
        crc ^= payload.charCodeAt(i) << 8;
        for (let j = 0; j < 8; j++) {
            if ((crc & 0x8000) !== 0) {
                crc = ((crc << 1) ^ 0x1021) & 0xffff;
            } else {
                crc = (crc << 1) & 0xffff;
            }
        }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}

function limparTextoPix(texto, limite) {
    return String(texto || 'ROTA SEGURA')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9 ]/g, '')
        .trim()
        .toUpperCase()
        .slice(0, limite) || 'ROTA SEGURA';
}

function gerarPixCopiaECola({ valor, txid = 'ROTAPAG', descricao = '' }) {
    const chave = (process.env.PIX_CHAVE || 'financeiro@rotasegura.app.br').trim();
    const nomeRecebedor = limparTextoPix(process.env.PIX_RECEBEDOR || 'ROTA SEGURA', 25);
    const cidade = limparTextoPix(process.env.PIX_CIDADE || 'MONTEIRO', 15);
    const valorFormatado = Number(valor).toFixed(2);
    const txidLimpo = String(txid).replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || 'ROTAPAG';

    const gui = formatarCampoEMV('00', 'br.gov.bcb.pix');
    const chaveField = formatarCampoEMV('01', chave);
    const infoAdicional = descricao
        ? formatarCampoEMV('02', limparTextoPix(descricao, 50))
        : '';

    const merchantAccountInfo = formatarCampoEMV('26', `${gui}${chaveField}${infoAdicional}`);
    const additionalDataField = formatarCampoEMV('62', formatarCampoEMV('05', txidLimpo));

    const payloadSemCRC =
        formatarCampoEMV('00', '01') +
        merchantAccountInfo +
        formatarCampoEMV('52', '0000') +
        formatarCampoEMV('53', '986') +
        formatarCampoEMV('54', valorFormatado) +
        formatarCampoEMV('58', 'BR') +
        formatarCampoEMV('59', nomeRecebedor) +
        formatarCampoEMV('60', cidade) +
        additionalDataField +
        '6304';

    const crc = calcularCRC16(payloadSemCRC);
    return `${payloadSemCRC}${crc}`;
}

module.exports = { gerarPixCopiaECola };