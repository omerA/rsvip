-- CreateTable
CREATE TABLE "RsvpProgress" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "lastStep" INTEGER,
    "lastPageTitle" TEXT,
    "lastActiveAt" TIMESTAMP(3),

    CONSTRAINT "RsvpProgress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RsvpProgress_eventId_phone_key" ON "RsvpProgress"("eventId", "phone");

-- AddForeignKey
ALTER TABLE "RsvpProgress" ADD CONSTRAINT "RsvpProgress_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
