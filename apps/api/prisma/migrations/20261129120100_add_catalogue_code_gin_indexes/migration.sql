-- CreateIndex
CREATE INDEX "AssetVersion_variants_idx" ON "AssetVersion" USING GIN ("variants" array_ops);

-- CreateIndex
CREATE INDEX "Build_selectedOptionCodes_idx" ON "Build" USING GIN ("selectedOptionCodes" array_ops);

-- CreateIndex
CREATE INDEX "Build_includedOptionCodes_idx" ON "Build" USING GIN ("includedOptionCodes" array_ops);
