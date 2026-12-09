-- CreateTable
CREATE TABLE "ContestGift" (
    "id" TEXT NOT NULL,
    "contest" TEXT NOT NULL,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContestGift_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContestGift_toUserId_contest_idx" ON "ContestGift"("toUserId", "contest");

-- CreateIndex
CREATE UNIQUE INDEX "ContestGift_fromUserId_toUserId_contest_key" ON "ContestGift"("fromUserId", "toUserId", "contest");

-- AddForeignKey
ALTER TABLE "ContestGift" ADD CONSTRAINT "ContestGift_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestGift" ADD CONSTRAINT "ContestGift_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
