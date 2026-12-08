-- DropForeignKey
ALTER TABLE "FinanceData" DROP CONSTRAINT "FinanceData_userId_fkey";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "sessaoVersao" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "TentativaLogin" (
    "id" SERIAL NOT NULL,
    "chave" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TentativaLogin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TentativaLogin_chave_criadoEm_idx" ON "TentativaLogin"("chave", "criadoEm");

-- CreateIndex
CREATE INDEX "TentativaLogin_criadoEm_idx" ON "TentativaLogin"("criadoEm");

-- AddForeignKey
ALTER TABLE "FinanceData" ADD CONSTRAINT "FinanceData_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
