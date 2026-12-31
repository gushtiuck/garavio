-- CreateTable
CREATE TABLE "tv_devices" (
    "id" UUID NOT NULL,
    "workshop_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3),

    CONSTRAINT "tv_devices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tv_devices_token_hash_key" ON "tv_devices"("token_hash");

-- CreateIndex
CREATE INDEX "tv_devices_workshop_id_idx" ON "tv_devices"("workshop_id");

-- AddForeignKey
ALTER TABLE "tv_devices" ADD CONSTRAINT "tv_devices_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
