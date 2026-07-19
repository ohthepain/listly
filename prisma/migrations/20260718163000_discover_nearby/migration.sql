-- AlterTable
ALTER TABLE "listing" ADD COLUMN "discoveredNearby" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "scrape_target" ADD COLUMN "seedListingId" TEXT;

-- CreateIndex
CREATE INDEX "scrape_target_seedListingId_idx" ON "scrape_target"("seedListingId");
