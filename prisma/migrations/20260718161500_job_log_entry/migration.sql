-- CreateTable
CREATE TABLE "job_log_entry" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "ts" TIMESTAMP(3) NOT NULL,
    "level" TEXT NOT NULL,
    "message" TEXT NOT NULL,

    CONSTRAINT "job_log_entry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "job_log_entry_jobId_seq_idx" ON "job_log_entry"("jobId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "job_log_entry_jobId_seq_key" ON "job_log_entry"("jobId", "seq");
