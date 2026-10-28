export function rotaNaoEncontrada(req, res) {
  res.status(404).json({ mensagem: 'Rota não encontrada.' });
}

export function tratarErros(erro, req, res, next) {
  if (res.headersSent) return next(erro);
  if (erro.contextoAgendamento && [400, 403, 404, 409, 422, 503].includes(erro.status)) {
    return res.status(erro.status).json({ mensagem: erro.message });
  }

  if (erro.name === 'ValidationError' || erro.name === 'CastError') {
    return res.status(400).json({ mensagem: 'Dados inválidos. Verifique os campos informados.' });
  }

  if (erro.type === 'entity.too.large') return res.status(413).json({ mensagem: 'A requisição excede o tamanho permitido.' });
  if (erro.type === 'encoding.unsupported') return res.status(415).json({ mensagem: 'Formato de conteúdo não suportado.' });
  if (erro.codigoPublico === 'cors') return res.status(403).json({ mensagem: 'Origem não permitida.' });

  if (erro.code === 11000) {
    return res.status(409).json({ mensagem: 'Já existe um cadastro com estes dados únicos.' });
  }

  if (erro instanceof SyntaxError && erro.status === 400 && 'body' in erro) {
    return res.status(400).json({ mensagem: 'O corpo da requisição contém JSON inválido.' });
  }

  if (erro.status === 409) {
    return res.status(409).json({ mensagem: erro.message });
  }

  console.error('Erro interno ao processar requisição.');
  res.status(500).json({ mensagem: 'Ocorreu um erro interno. Tente novamente.' });
}
