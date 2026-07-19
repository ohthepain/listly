-- CreateEnum
CREATE TYPE "PortfolioCompStatus" AS ENUM ('COMP', 'NOT_COMP');

-- CreateTable
CREATE TABLE "portfolio_comp" (
    "id" TEXT NOT NULL,
    "portfolioListingId" TEXT NOT NULL,
    "compListingId" TEXT NOT NULL,
    "status" "PortfolioCompStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portfolio_comp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "portfolio_comp_compListingId_idx" ON "portfolio_comp"("compListingId");

-- CreateIndex
CREATE UNIQUE INDEX "portfolio_comp_portfolioListingId_compListingId_key" ON "portfolio_comp"("portfolioListingId", "compListingId");

-- AddForeignKey
ALTER TABLE "portfolio_comp" ADD CONSTRAINT "portfolio_comp_portfolioListingId_fkey" FOREIGN KEY ("portfolioListingId") REFERENCES "portfolio_listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portfolio_comp" ADD CONSTRAINT "portfolio_comp_compListingId_fkey" FOREIGN KEY ("compListingId") REFERENCES "listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
