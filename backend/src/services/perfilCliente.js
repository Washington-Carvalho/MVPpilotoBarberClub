const limites = { cep: 9, logradouro: 200, numero: 20, complemento: 100, bairro: 100, cidade: 100, estado: 2 };
const objeto = valor => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

export function validarPerfil(body) {
  const erros = [], dados = {};
  if (!objeto(body)) return { erros: ['Envie um objeto JSON.'], dados };
  if (!Object.keys(body).length) erros.push('Informe ao menos um campo.');
  for (const campo of Object.keys(body)) {
    if (!['nome', 'telefone', 'endereco'].includes(campo)) erros.push(`O campo '${campo}' não pode ser alterado.`);
  }
  for (const [campo, limite] of [['nome', 100], ['telefone', 20]]) {
    if (!(campo in body)) continue;
    if (typeof body[campo] !== 'string' || !body[campo].trim() || body[campo].trim().length > limite) erros.push(`Informe ${campo} com até ${limite} caracteres.`);
    else dados[campo] = body[campo].trim();
  }
  if ('endereco' in body) {
    if (!objeto(body.endereco)) erros.push('O endereço deve ser um objeto. Para limpar, envie campos vazios.');
    else {
      const endereco = {};
      for (const campo of Object.keys(body.endereco)) {
        if (!Object.hasOwn(limites, campo) && !['latitude', 'longitude'].includes(campo)) erros.push(`O campo de endereço '${campo}' não é permitido.`);
      }
      // O endereço é substituído como um todo: omissões viram campos vazios.
      for (const [campo, limite] of Object.entries(limites)) {
        const valor = body.endereco[campo] ?? '';
        if (typeof valor !== 'string' || valor.trim().length > limite) erros.push(`Endereço: ${campo} deve ter até ${limite} caracteres.`);
        else endereco[campo] = valor.trim();
      }
      if (typeof endereco.cep === 'string') {
        if (!/^(\d{5}-?\d{3})?$/.test(endereco.cep)) erros.push('CEP inválido.');
        endereco.cep = endereco.cep.replace('-', '');
      }
      if (typeof endereco.estado === 'string') {
        endereco.estado = endereco.estado.toUpperCase();
        if (!/^([A-Z]{2})?$/.test(endereco.estado)) erros.push('Informe o estado com duas letras.');
      }
      for (const [campo, limite] of [['latitude', 90], ['longitude', 180]]) {
        const valor = body.endereco[campo];
        if (valor == null || (typeof valor === 'string' && !valor.trim())) endereco[campo] = null;
        else if (typeof valor !== 'number' || !Number.isFinite(valor) || Math.abs(valor) > limite) erros.push(`${campo} inválida.`);
        else endereco[campo] = valor;
      }
      if ((endereco.latitude == null) !== (endereco.longitude == null)) erros.push('Informe as duas coordenadas ou deixe ambas vazias.');
      dados.endereco = endereco;
    }
  }
  return { dados, erros };
}

export function perfilPublicoProprio(cliente) {
  return {
    _id: cliente._id, nome: cliente.nome, telefone: cliente.telefone,
    email: cliente.email, favorita: cliente.favorita ?? false,
    endereco: cliente.endereco?.toObject?.() ?? cliente.endereco ?? {}
  };
}
