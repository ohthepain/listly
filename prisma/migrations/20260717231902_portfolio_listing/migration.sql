-- CreateTable
CREATE TABLE "portfolio_listing" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "nickname" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portfolio_listing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "portfolio_listing_userId_createdAt_idx" ON "portfolio_listing"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "portfolio_listing_userId_listingId_key" ON "portfolio_listing"("userId", "listingId");

-- AddForeignKey
ALTER TABLE "portfolio_listing" ADD CONSTRAINT "portfolio_listing_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_listing" ADD CONSTRAINT "portfolio_listing_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
