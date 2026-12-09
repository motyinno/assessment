-- CreateTable
CREATE TABLE "ContestQuizAnswer" (
    "id" TEXT NOT NULL,
    "contest" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "answer" JSONB NOT NULL,
    "correct" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContestQuizAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContestBuildResult" (
    "id" TEXT NOT NULL,
    "contest" TEXT NOT NULL,
    "day" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "lastChoices" JSONB,
    "passedAt" TIMESTAMP(3),
    "passedChoices" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContestBuildResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContestQuizAnswer_contest_day_idx" ON "ContestQuizAnswer"("contest", "day");

-- CreateIndex
CREATE UNIQUE INDEX "ContestQuizAnswer_userId_contest_day_questionId_key" ON "ContestQuizAnswer"("userId", "contest", "day", "questionId");

-- CreateIndex
CREATE INDEX "ContestBuildResult_contest_day_idx" ON "ContestBuildResult"("contest", "day");

-- CreateIndex
CREATE UNIQUE INDEX "ContestBuildResult_userId_contest_day_key" ON "ContestBuildResult"("userId", "contest", "day");

-- AddForeignKey
ALTER TABLE "ContestQuizAnswer" ADD CONSTRAINT "ContestQuizAnswer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestBuildResult" ADD CONSTRAINT "ContestBuildResult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

