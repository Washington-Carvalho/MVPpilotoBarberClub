import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export function hashSenha(senha) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(senha, salt, 64).toString("hex")}`;
}

export function verificarSenha(senha, hash) {
  if (
    typeof hash !== "string" ||
    !/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash)
  )
    return false;
  const [, salt, esperado] = hash.split(":");
  return timingSafeEqual(
    scryptSync(senha, salt, 64),
    Buffer.from(esperado, "hex"),
  );
}

export function segredoSessao() {
  const segredo = process.env.AUTH_SECRET;
  if (!segredo || segredo.length < 32)
    throw new Error(
      "Configure AUTH_SECRET com pelo menos 32 caracteres aleatórios.",
    );
  return segredo;
}

export function contasConfiguradas() {
  const papeis = {
    ADMIN: "Administrador",
    RECEPCAO: "Recepção",
    BARBEIRO: "Barbeiro",
    CLIENTE: "Cliente",
  };
  const contas = [];
  for (const [prefixo, nome] of Object.entries(papeis)) {
    const email = process.env[`${prefixo}_EMAIL`]?.trim().toLowerCase();
    let hash = process.env[`${prefixo}_PASSWORD_HASH`];
    const senha = process.env[`${prefixo}_PASSWORD`];
    if (!email && !hash && !senha) continue;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new Error(`Configure o e-mail de ${prefixo}.`);
    // Compatibilidade explícita em desenvolvimento; produção usa somente hash.
    if (!hash && senha && process.env.NODE_ENV !== "production")
      hash = hashSenha(senha);
    if (!hash || !/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash))
      throw new Error(`Configure ${prefixo}_PASSWORD_HASH.`);
    if (contas.some((c) => c.email === email))
      throw new Error(
        "Uma identidade não pode ter contas com perfis conflitantes.",
      );
    contas.push({ email, hash, nome, perfil: prefixo.toLowerCase() });
  }
  return contas;
}
