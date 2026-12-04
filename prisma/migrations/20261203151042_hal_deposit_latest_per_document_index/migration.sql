-- CreateIndex
CREATE INDEX "HalDeposit_documentId_createdAt_id_idx" ON "HalDeposit"("documentId", "createdAt" DESC, "id" DESC);
