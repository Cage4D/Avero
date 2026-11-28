-- CreateEnum
CREATE TYPE "ModelStatus" AS ENUM ('live', 'teaser');

-- CreateEnum
CREATE TYPE "SelectionMode" AS ENUM ('single', 'multi');

-- CreateEnum
CREATE TYPE "RuleType" AS ENUM ('requires', 'excludes', 'includes', 'default');

-- CreateTable
CREATE TABLE "Model" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tagline" TEXT,
    "status" "ModelStatus" NOT NULL DEFAULT 'teaser',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Model_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Trim" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "basePrice" INTEGER NOT NULL,
    "specs" JSONB NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Trim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OptionCategory" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "selection" "SelectionMode" NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OptionCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Option" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "swatchHex" TEXT,
    "thumbnailUrl" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Option_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrimOption" (
    "trimId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "price" INTEGER NOT NULL,

    CONSTRAINT "TrimOption_pkey" PRIMARY KEY ("trimId","optionId")
);

-- CreateTable
CREATE TABLE "OptionRule" (
    "id" TEXT NOT NULL,
    "type" "RuleType" NOT NULL,
    "optionId" TEXT NOT NULL,
    "targetOptionId" TEXT,
    "trimId" TEXT,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OptionRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogueRevision" (
    "version" INTEGER NOT NULL,
    "changedById" TEXT,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogueRevision_pkey" PRIMARY KEY ("version")
);

-- CreateIndex
CREATE UNIQUE INDEX "Model_code_key" ON "Model"("code");

-- CreateIndex
CREATE INDEX "Model_sortOrder_idx" ON "Model"("sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Trim_code_key" ON "Trim"("code");

-- CreateIndex
CREATE INDEX "Trim_modelId_idx" ON "Trim"("modelId");

-- CreateIndex
CREATE UNIQUE INDEX "OptionCategory_code_key" ON "OptionCategory"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Option_code_key" ON "Option"("code");

-- CreateIndex
CREATE INDEX "OptionRule_optionId_idx" ON "OptionRule"("optionId");

-- CreateIndex
CREATE INDEX "OptionRule_targetOptionId_idx" ON "OptionRule"("targetOptionId");

-- CreateIndex
CREATE UNIQUE INDEX "OptionRule_type_optionId_targetOptionId_trimId_key" ON "OptionRule"("type", "optionId", "targetOptionId", "trimId");

-- AddForeignKey
ALTER TABLE "Trim" ADD CONSTRAINT "Trim_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "Model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Option" ADD CONSTRAINT "Option_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "OptionCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrimOption" ADD CONSTRAINT "TrimOption_trimId_fkey" FOREIGN KEY ("trimId") REFERENCES "Trim"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrimOption" ADD CONSTRAINT "TrimOption_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "Option"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptionRule" ADD CONSTRAINT "OptionRule_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "Option"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptionRule" ADD CONSTRAINT "OptionRule_targetOptionId_fkey" FOREIGN KEY ("targetOptionId") REFERENCES "Option"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptionRule" ADD CONSTRAINT "OptionRule_trimId_fkey" FOREIGN KEY ("trimId") REFERENCES "Trim"("id") ON DELETE SET NULL ON UPDATE CASCADE;
