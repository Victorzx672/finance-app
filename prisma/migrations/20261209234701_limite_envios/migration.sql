-- CreateTable
CREATE TABLE "RegistroEnvio" (
    "id" SERIAL NOT NULL,
    "chave" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegistroEnvio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RegistroEnvio_chave_criadoEm_idx" ON "RegistroEnvio"("chave", "criadoEm");
