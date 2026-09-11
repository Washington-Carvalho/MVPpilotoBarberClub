import mongoose from 'mongoose';

export function validarObjectId(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ mensagem: 'ID de serviço inválido.' });
  }

  next();
}
