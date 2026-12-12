-- Vários cartões: User.cartoes passa a ser a lista de cartões (nome -> dados).
-- 1) Quem já usa o Nubank (compra, parcelamento ou fatura paga) ou preencheu limite/fechamento/vencimento
--    ganha o cartão "Nubank" roxo, mantendo o que já tinha preenchido.
UPDATE "User" AS u
SET "cartoes" =
  (CASE WHEN jsonb_typeof(u."cartoes") = 'object' THEN u."cartoes" ELSE '{}'::jsonb END)
  || jsonb_build_object(
       'Nubank',
       jsonb_build_object('limite', NULL, 'fechamento', NULL, 'vencimento', NULL, 'cor', 'roxo')
       || (CASE WHEN jsonb_typeof(u."cartoes" -> 'Nubank') = 'object' THEN u."cartoes" -> 'Nubank' ELSE '{}'::jsonb END)
     )
WHERE EXISTS (SELECT 1 FROM "Expense" e JOIN "FinanceData" f ON f."id" = e."financeId"
              WHERE f."userId" = u."id" AND e."cartao" = 'Nubank')
   OR EXISTS (SELECT 1 FROM "Parcelamento" p WHERE p."userId" = u."id" AND p."cartao" = 'Nubank')
   OR EXISTS (SELECT 1 FROM "Pagamento" g WHERE g."userId" = u."id" AND g."chave" = 'fatura:Nubank')
   OR COALESCE(u."cartoes" -> 'Nubank' ->> 'limite',
               u."cartoes" -> 'Nubank' ->> 'fechamento',
               u."cartoes" -> 'Nubank' ->> 'vencimento') IS NOT NULL;

-- 2) O "Nubank" vazio (gravado ao salvar as Preferências) de quem nunca usou sai: começa sem cartão.
UPDATE "User"
SET "cartoes" = "cartoes" - 'Nubank'
WHERE jsonb_typeof("cartoes") = 'object'
  AND ("cartoes" -> 'Nubank') IS NOT NULL
  AND ("cartoes" -> 'Nubank' -> 'cor') IS NULL;
