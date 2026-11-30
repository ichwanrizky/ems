-- Alur approval OT ditentukan otomatis dari kategori sub department + role pengaju
-- (lihat _flow-notification-ot/FLOW_OT.md U6). NULL = tidak bisa mengajukan OT.

-- AlterTable
ALTER TABLE `sub_department` ADD COLUMN `kategori_ot` VARCHAR(191) NULL;

-- Isi kategori untuk sub department Panji Jaya yang sudah ada.
UPDATE `sub_department` SET `kategori_ot` = 'PRODUCTION' WHERE `nama_sub_department` IN ('AUTOMOTIVE', 'BATTERY', 'NKA');
UPDATE `sub_department` SET `kategori_ot` = 'PROJECT' WHERE `nama_sub_department` = 'PROJECT';
UPDATE `sub_department` SET `kategori_ot` = 'OFFICE' WHERE `nama_sub_department` IN ('HRD', 'MANAGEMENT');
