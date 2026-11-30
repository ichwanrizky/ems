-- Bypass approval OT oleh ADMINISTRATOR (FLOW_OT.md 4.2, Q15–Q16).
ALTER TABLE `pengajuan_overtime_approval`
  ADD COLUMN `is_bypass` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `acted_by` INTEGER NULL;

CREATE INDEX `pengajuan_overtime_approval_acted_by_idx` ON `pengajuan_overtime_approval`(`acted_by`);

ALTER TABLE `pengajuan_overtime_approval` ADD CONSTRAINT `pengajuan_overtime_approval_acted_by_fkey` FOREIGN KEY (`acted_by`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
