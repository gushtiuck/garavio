-- AlterTable
ALTER TABLE "workshop_settings" ADD COLUMN "service_days" TEXT NOT NULL DEFAULT '1,2,3,4,5';
ALTER TABLE "workshop_settings" ADD COLUMN "pause_start" TEXT;
ALTER TABLE "workshop_settings" ADD COLUMN "pause_end" TEXT;
ALTER TABLE "workshop_settings" ADD COLUMN "mechanic_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "workshop_settings" ADD COLUMN "lift_count" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "workshop_settings" ADD COLUMN "bay_count" INTEGER NOT NULL DEFAULT 4;
ALTER TABLE "workshop_settings" ADD COLUMN "efficiency_percent" INTEGER NOT NULL DEFAULT 80;
