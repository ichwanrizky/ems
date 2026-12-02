-- Kolom DIREKTUR di Config → Sub Department (user, sama seperti leader /
-- supervisor / manager), lalu rapikan atasan sub department PANJI JAYA
-- (permintaan user 2026-12-02, _flow-notification-ot/FLOW_OT.md poin 25):
--   director   = Edi Warman (edi70)   → semua sub department PANJI JAYA
--   manager    = Riri Arianto (riri)  → semua sub department PANJI JAYA
--   supervisor = Weni (weni)          → hanya kategori OT PRODUCTION
--                                       (AUTOMOTIVE, BATTERY, NKA)
--   leader tetap.
-- Supervisor sub department PRODUCTION juga penerima link isi hasil kerja OT
-- (src/libs/ApprovalOvertime.tsx sendNotifikasiHasilOvertime).
--
-- User dicari lewat username supaya tidak bergantung pada id yang bisa beda
-- antar environment. User yang tidak ditemukan → kolomnya tidak diubah.
-- Bagian data aman dijalankan ulang; ALTER TABLE hanya sekali.

-- AlterTable
ALTER TABLE `sub_department` ADD COLUMN `director` INTEGER NULL;

-- CreateIndex
CREATE INDEX `sub_department_director_fkey` ON `sub_department`(`director`);

-- AddForeignKey
ALTER TABLE `sub_department` ADD CONSTRAINT `sub_department_director_fkey` FOREIGN KEY (`director`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Data atasan PANJI JAYA
SET @director := (SELECT `id` FROM `user` WHERE `username` = 'edi70' AND `is_deleted` = 0 LIMIT 1);
SET @manager := (SELECT `id` FROM `user` WHERE `username` = 'riri' AND `is_deleted` = 0 LIMIT 1);
SET @supervisor := (SELECT `id` FROM `user` WHERE `username` = 'weni' AND `is_deleted` = 0 LIMIT 1);

UPDATE `sub_department` sd
JOIN `department` d ON d.`id` = sd.`department_id`
SET sd.`director` = COALESCE(@director, sd.`director`),
    sd.`manager` = COALESCE(@manager, sd.`manager`)
WHERE d.`nama_department` = 'PANJI JAYA'
  AND sd.`is_deleted` = 0;

UPDATE `sub_department` sd
JOIN `department` d ON d.`id` = sd.`department_id`
SET sd.`supervisor` = COALESCE(@supervisor, sd.`supervisor`)
WHERE d.`nama_department` = 'PANJI JAYA'
  AND sd.`is_deleted` = 0
  AND sd.`kategori_ot` = 'PRODUCTION';
