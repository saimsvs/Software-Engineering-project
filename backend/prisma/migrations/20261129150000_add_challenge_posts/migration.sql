-- CreateTable
CREATE TABLE "ChallengePost" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" VARCHAR(1000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChallengePost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChallengePost_challengeId_createdAt_idx" ON "ChallengePost"("challengeId", "createdAt");

-- AddForeignKey
ALTER TABLE "ChallengePost" ADD CONSTRAINT "ChallengePost_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "Challenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengePost" ADD CONSTRAINT "ChallengePost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
