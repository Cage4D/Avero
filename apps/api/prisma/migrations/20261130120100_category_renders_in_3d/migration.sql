-- S-16 step 5 / I-14 rule 1: which categories need a GLB material variant.
-- Rendered by default; `package` options don't change geometry.
ALTER TABLE "OptionCategory" ADD COLUMN "rendersIn3d" BOOLEAN NOT NULL DEFAULT true;

UPDATE "OptionCategory" SET "rendersIn3d" = false WHERE "code" = 'package';
