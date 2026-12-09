-- CreateTable
CREATE TABLE "ContestOrnament" (
    "id" TEXT NOT NULL,
    "contest" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "color" TEXT,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "cost" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContestOrnament_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContestOrnament_userId_contest_idx" ON "ContestOrnament"("userId", "contest");

-- AddForeignKey
ALTER TABLE "ContestOrnament" ADD CONSTRAINT "ContestOrnament_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

