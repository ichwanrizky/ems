-- Approval OT multi-approver (lihat _flow-notification-ot/FLOW_OT.md).
-- Semua approver dinotif paralel; keputusan di step final yang menentukan
-- status pengajuan_overtime. Pengajuan lama = tanpa baris approval.

-- AlterTable
ALTER TABLE `pengajuan_overtime` ADD COLUMN `created_by` INTEGER NULL;

-- CreateTable
CREATE TABLE `pengajuan_overtime_approval` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `uuid` VARCHAR(191) NOT NULL,
    `pengajuan_overtime_id` INTEGER NOT NULL,
    `urutan` INTEGER NOT NULL,
    `role` VARCHAR(191) NOT NULL,
    `role_label` VARCHAR(191) NOT NULL,
    `approver_pegawai_id` INTEGER NOT NULL,
    `is_final` BOOLEAN NOT NULL DEFAULT false,
    `status` INTEGER NOT NULL DEFAULT 0,
    `catatan` VARCHAR(191) NULL,
    `notified_at` DATETIME(0) NULL,
    `acted_at` DATETIME(0) NULL,
    `created_at` DATETIME(0) NULL,

    UNIQUE INDEX `pengajuan_overtime_approval_uuid_key`(`uuid`),
    UNIQUE INDEX `pengajuan_overtime_approval_pengajuan_overtime_id_urutan_key`(`pengajuan_overtime_id`, `urutan`),
    INDEX `pengajuan_overtime_approval_approver_pegawai_id_idx`(`approver_pegawai_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `pengajuan_overtime` ADD CONSTRAINT `pengajuan_overtime_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pengajuan_overtime_approval` ADD CONSTRAINT `pengajuan_overtime_approval_pengajuan_overtime_id_fkey` FOREIGN KEY (`pengajuan_overtime_id`) REFERENCES `pengajuan_overtime`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pengajuan_overtime_approval` ADD CONSTRAINT `pengajuan_overtime_approval_approver_pegawai_id_fkey` FOREIGN KEY (`approver_pegawai_id`) REFERENCES `pegawai`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
