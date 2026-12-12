import { Prisma, type FinanceData } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getUserIdFromSession } from "@/lib/auth";
import { erro, inteiroEntre, lerJson, naoAutorizado, valorNaoNegativo } from "@/lib/api";
import { arredondar, somar } from "@/lib/calculos";
import { nomeNoMapa } from "@/lib/cartoes";
import { categoriaValida } from "@/lib/categorias";
import { MES_REGEX } from "@/lib/parcelas";
import { versaoConfere, versaoDoMes } from "@/lib/payload-mes";
import { MAX_NOME_PESSOA } from "@/lib/pessoas";
import { cartoesDoUsuario } from "@/lib/servidor-cartoes";
import { verificarAlertaLimite } from "@/lib/servidor-mes";

const MAX_GASTOS = 500;
const MAX_RENDAS = 20;

const MSG_CONCLUIDO = "Este mês está concluído. Reabra o mês para editar.";
const MSG_CONFLITO = "Este mês foi alterado em outro aparelho. Recarregue para ver a versão mais nova.";
const MSG_CARTOES = "Os cartões mudaram em outro aparelho. Recarregue para ver a versão mais nova.";

interface RendaEntrada {
  nome: string;
  valor: number;
}

interface GastoEntrada {
  nome: string;
  valor: number;
  cartao?: string | null;
  categoria?: string | null;
  pessoa?: string | null;
  dia?: number | null;
}

const rendaValida = (r: unknown): r is RendaEntrada => {
  const x = r as Partial<RendaEntrada> | null;

  return (
    !!x &&
    typeof x.nome === "string" &&
    x.nome.trim().length > 0 &&
    x.nome.length <= 60 &&
    valorNaoNegativo(x.valor)
  );
};

const gastoValido = (g: unknown): g is GastoEntrada => {
  const x = g as Partial<GastoEntrada> | null;

  return (
    !!x &&
    typeof x.nome === "string" &&
    x.nome.trim().length > 0 &&
    x.nome.length <= 80 &&
    valorNaoNegativo(x.valor) &&
    // o nome é conferido na lista de cartões do usuário depois (veja o POST)
    (x.cartao == null || typeof x.cartao === "string") &&
    (x.categoria == null || categoriaValida(x.categoria)) &&
    (x.pessoa == null || (typeof x.pessoa === "string" && x.pessoa.length <= MAX_NOME_PESSOA)) &&
    (x.dia == null || inteiroEntre(x.dia, 1, 31))
  );
};

export async function GET(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const mes = new URL(req.url).searchParams.get("mes");

  if (!mes || !MES_REGEX.test(mes)) return erro("mes inválido (use AAAA-MM)");

  const finance = await prisma.financeData.findUnique({
    where: { userId_mesReferencia: { userId, mesReferencia: mes } },
    include: { gastos: { orderBy: { id: "asc" } }, rendas: { orderBy: { id: "asc" } } },
  });

  if (!finance) return Response.json({ finance: null, gastos: [], rendas: [], versao: null });

  return Response.json({
    finance,
    gastos: finance.gastos,
    rendas: finance.rendas,
    versao: versaoDoMes(finance.atualizadoEm),
  });
}

export async function POST(req: Request) {
  const userId = await getUserIdFromSession();
  if (!userId) return naoAutorizado();

  const body = await lerJson(req);
  if (!body) return erro("JSON inválido");

  const { mes, rendas = [], gastosFixos, gastosVariaveis, percentualInvestimento, gastos = [] } = body;

  if (typeof mes !== "string" || !MES_REGEX.test(mes)) return erro("mes inválido (use AAAA-MM)");

  if (!Array.isArray(rendas) || rendas.length > MAX_RENDAS || !rendas.every(rendaValida)) {
    return erro("Fontes de renda inválidas");
  }

  if (
    !valorNaoNegativo(gastosFixos) ||
    !valorNaoNegativo(gastosVariaveis) ||
    !valorNaoNegativo(percentualInvestimento) ||
    percentualInvestimento > 100
  ) {
    return erro("Valores financeiros inválidos");
  }

  if (!Array.isArray(gastos) || gastos.length > MAX_GASTOS || !gastos.every(gastoValido)) {
    return erro("Gastos inválidos");
  }

  // Compra num cartão que não está na lista do usuário (arquivado vale): ele foi renomeado ou
  // excluído em outro aparelho. Vira conflito, e a tela oferece recarregar.
  const nomesCartoes = new Set((gastos as GastoEntrada[]).flatMap((g) => (g.cartao == null ? [] : [g.cartao])));

  if (nomesCartoes.size > 0) {
    const mapa = await cartoesDoUsuario(userId);

    if ([...nomesCartoes].some((nome) => !nomeNoMapa(mapa, nome))) {
      return Response.json({ error: MSG_CARTOES, conflito: true }, { status: 409 });
    }
  }

  // Versão que a tela leu (veja versaoDoMes). Tela antiga, que não manda o campo, não é conferida.
  const conferirVersao = "versao" in body;

  const fontes = (rendas as RendaEntrada[]).map((r) => ({
    nome: r.nome.trim(),
    valor: arredondar(r.valor),
  }));

  // A meta deixou de ser um campo do mês (agora são as "Metas"); a coluna antiga fica como está.
  const dados = {
    // A renda do mês é sempre a soma das fontes (o servidor é quem calcula)
    renda: somar(fontes),
    gastosFixos: arredondar(gastosFixos),
    gastosVariaveis: arredondar(gastosVariaveis),
    percentualInvestimento,
  };

  let resultado: { finance: FinanceData } | { recusa: string };

  try {
    resultado = await prisma.$transaction(async (tx) => {
      const existente = await tx.financeData.findUnique({
        where: { userId_mesReferencia: { userId, mesReferencia: mes } },
        select: { id: true, concluidoEm: true, atualizadoEm: true },
      });

      if (existente?.concluidoEm) return { recusa: MSG_CONCLUIDO };
      if (conferirVersao && !versaoConfere(body.versao, existente?.atualizadoEm)) return { recusa: MSG_CONFLITO };

      let registro: FinanceData;

      if (!existente) {
        // Se outro aparelho criar o mês ao mesmo tempo, o create falha (mês único) e vira conflito
        registro = await tx.financeData.create({ data: { userId, mesReferencia: mes, ...dados } });
      } else {
        // Condicional: se o mês mudou ou foi concluído entre a leitura e aqui, não grava nada
        const { count } = await tx.financeData.updateMany({
          where: {
            id: existente.id,
            concluidoEm: null,
            ...(conferirVersao ? { atualizadoEm: existente.atualizadoEm } : {}),
          },
          data: dados,
        });

        if (count === 0) return { recusa: MSG_CONFLITO };
        registro = await tx.financeData.findUniqueOrThrow({ where: { id: existente.id } });
      }

      await tx.fonteRenda.deleteMany({ where: { financeId: registro.id } });

      if (fontes.length > 0) {
        await tx.fonteRenda.createMany({
          data: fontes.map((f) => ({ ...f, financeId: registro.id })),
        });
      }

      await tx.expense.deleteMany({ where: { financeId: registro.id } });

      if (gastos.length > 0) {
        await tx.expense.createMany({
          data: (gastos as GastoEntrada[]).map((g) => ({
            nome: g.nome.trim(),
            valor: arredondar(g.valor),
            cartao: g.cartao ?? null,
            categoria: g.categoria ?? null,
            pessoa: g.pessoa?.trim() || null,
            dia: g.dia ?? null,
            financeId: registro.id,
          })),
        });
      }

      return { finance: registro };
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      resultado = { recusa: MSG_CONFLITO };
    } else {
      throw e;
    }
  }

  if ("recusa" in resultado) {
    return Response.json(
      { error: resultado.recusa, conflito: resultado.recusa === MSG_CONFLITO },
      { status: 409 }
    );
  }

  const { finance } = resultado;

  await verificarAlertaLimite(userId, mes);

  return Response.json({ success: true, finance, versao: versaoDoMes(finance.atualizadoEm) });
}
