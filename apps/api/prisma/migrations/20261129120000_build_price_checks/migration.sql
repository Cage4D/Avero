-- INV-05 / Q-DI-02: a build's total is always base + options, and no price
-- is negative (INV-01). Prisma does not model CHECK constraints, so they live
-- only here; `prisma migrate diff` ignores them and stays clean.
ALTER TABLE "Build"
    ADD CONSTRAINT "Build_totalPrice_check"
        CHECK ("totalPrice" = "basePrice" + "optionsPrice"),
    ADD CONSTRAINT "Build_prices_nonnegative_check"
        CHECK ("basePrice" >= 0 AND "optionsPrice" >= 0);
