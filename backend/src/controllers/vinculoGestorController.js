import { Barbeiro } from '../models/Barbeiro.js';
import { Barbearia } from '../models/Barbearia.js';
import { erroContexto, validarIdContexto } from '../services/contextoAgendamento.js';
import { comTravaAgenda } from '../services/travaAgenda.js';

export async function vincularGestor(req, res, next) {
  try {
    if (req.usuario.perfil !== 'admin') throw erroContexto(403, 'Somente o gestor pode vincular sua própria identidade.');
    if (Object.keys(req.body ?? {}).length) throw erroContexto(400, 'O vínculo utiliza somente a identidade autenticada.');
    validarIdContexto(req.params.id, 'o profissional');
    await comTravaAgenda(async () => {
      const profissional = await Barbeiro.findById(req.params.id);
      if (!profissional || !await Barbearia.exists({ _id: profissional.barbearia, adminEmail: req.usuario.email, ativo: true })) throw erroContexto(404, 'Profissional não encontrado na sua unidade ativa.');
      if (!profissional.ativo) throw erroContexto(422, 'Ative o profissional antes de vincular sua identidade.');
      if (profissional.email && profissional.email !== req.usuario.email) throw erroContexto(409, 'Este profissional já está vinculado a outra identidade.');
      if (await Barbeiro.exists({ email: req.usuario.email, _id: { $ne: profissional._id } })) throw erroContexto(409, 'Sua identidade já possui um cadastro profissional. Reutilize esse cadastro.');
      const alterado = await Barbeiro.findOneAndUpdate({ _id: profissional._id, barbearia: profissional.barbearia, ativo: true, email: profissional.email || { $in: ['', null] } }, { $set: { email: req.usuario.email } }, { returnDocument: 'after', runValidators: true });
      if (!alterado) throw erroContexto(409, 'O profissional foi alterado. Recarregue a equipe.');
    });
    res.json({ mensagem: 'Sua identidade foi vinculada ao profissional. Minha Agenda está disponível.' });
  } catch (erro) { next(erro); }
}
