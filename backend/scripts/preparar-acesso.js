import { writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { hashSenha } from '../src/services/credenciais.js';

// Não lê .env, não se conecta ao banco e nunca sobrescreve configuração existente.
const linhas = [`AUTH_SECRET=${randomBytes(48).toString('hex')}`];
let quantidade = 0;
for (const papel of ['ADMIN', 'RECEPCAO', 'BARBEIRO', 'CLIENTE']) {
  const email = process.env[`${papel}_EMAIL`]?.trim().toLowerCase();
  const senha = process.env[`${papel}_PASSWORD`];
  if (!email && !senha) continue;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 150 || !senha || senha.length < 12 || senha.length > 256) {
    console.error(`Informe ${papel}_EMAIL e ${papel}_PASSWORD (12 a 256 caracteres). Nenhum arquivo foi gravado.`);
    process.exit(1);
  }
  linhas.push(`${papel}_EMAIL=${email}`, `${papel}_PASSWORD_HASH=${hashSenha(senha)}`);
  quantidade++;
}
if (!quantidade) { console.error('Configure ao menos uma conta no ambiente do processo.'); process.exit(1); }
try {
  await writeFile('.env.acesso', linhas.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  console.log('Configuração gerada em .env.acesso. Proteja o arquivo; ele não é carregado automaticamente nem deve ser versionado.');
} catch {
  console.error('Arquivo já existe ou não pode ser gravado. Nenhuma configuração foi sobrescrita.');
  process.exitCode = 1;
}
