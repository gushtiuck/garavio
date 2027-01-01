-- CreateTable
CREATE TABLE "workshop_closures" (
    "id" UUID NOT NULL,
    "workshop_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workshop_closures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workshop_closures_workshop_id_date_key" ON "workshop_closures"("workshop_id", "date");

-- AddForeignKey
ALTER TABLE "workshop_closures" ADD CONSTRAINT "workshop_closures_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
