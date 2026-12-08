import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      id: number;
      name?: string | null;
    };
  }

  interface User {
    /** Copiado de User.sessaoVersao no login (ver lib/auth.ts). */
    sessaoVersao?: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: number;
    /** Versão da sessão no login; se a do banco mudar (troca de senha), a sessão cai. */
    sessaoVersao?: number;
  }
}
