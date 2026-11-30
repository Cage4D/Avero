-- OD-05 (decided 2026-11-29): registration records `verified` or `rejected`
-- only. `flagged` is dropped, and `pending` was only the column default.
-- Neither could go live (E-36 requires `verified`), so mapping them to
-- `rejected` changes no behaviour.
UPDATE "AssetVersion" SET "status" = 'rejected' WHERE "status" IN ('pending', 'flagged');

ALTER TABLE "AssetVersion" ALTER COLUMN "status" DROP DEFAULT;

ALTER TYPE "AssetStatus" RENAME TO "AssetStatus_old";
CREATE TYPE "AssetStatus" AS ENUM ('verified', 'rejected');
ALTER TABLE "AssetVersion"
    ALTER COLUMN "status" TYPE "AssetStatus" USING ("status"::text::"AssetStatus");
DROP TYPE "AssetStatus_old";
