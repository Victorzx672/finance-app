export const SENHA_MIN = 8;

const USUARIO_REGEX = /^[A-Za-z0-9._-]{3,30}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const normalizarEmail = (v: unknown) =>
  typeof v === "string" ? v.trim().toLowerCase() : "";

export const emailValido = (email: string) =>
  email.length <= 254 && EMAIL_REGEX.test(email);

/** Usuário sem "@", para não confundir com e-mail no login. */
export const usuarioValido = (usuario: string) => USUARIO_REGEX.test(usuario);

export const senhaValida = (senha: unknown): senha is string =>
  typeof senha === "string" && senha.length >= SENHA_MIN && senha.length <= 72;

/** Resposta padrão para rotas que não podem revelar se uma conta existe. */
export const respostaGenerica = () => Response.json({ success: true });

/** Força da senha (0 a 4) para o medidor do cadastro. */
export function forcaSenha(senha: string) {
  if (senha.length < SENHA_MIN) return senha ? 1 : 0;

  let pontos = 1;
  if (senha.length >= 12) pontos++;
  if (/[a-z]/.test(senha) && /[A-Z]/.test(senha)) pontos++;
  if (/\d/.test(senha) && /[^A-Za-z0-9]/.test(senha)) pontos++;
  return Math.min(4, pontos);
}
