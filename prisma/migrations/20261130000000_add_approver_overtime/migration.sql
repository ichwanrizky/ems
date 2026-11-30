-- Approver pengajuan OT per role, pindah dari ENV OT_APPROVER_* ke tabel supaya
-- bisa diatur dari menu Config → APPROVER OT (config/approver_ot).
-- Role = kunci step di ALUR_OVERTIME (src/libs/AlurOvertime.tsx).
-- Aman dijalankan ulang.

-- CreateTable
CREATE TABLE IF NOT EXISTS `approver_overtime` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `role` VARCHAR(191) NOT NULL,
    `role_label` VARCHAR(191) NOT NULL,
    `pegawai_id` INTEGER NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `updated_at` DATETIME(0) NULL,
    `updated_by` INTEGER NULL,

    UNIQUE INDEX `approver_overtime_role_key`(`role`),
    INDEX `approver_overtime_pegawai_id_idx`(`pegawai_id`),
    INDEX `approver_overtime_updated_by_idx`(`updated_by`),
    PRIMARY KEY (`id`),
    CONSTRAINT `approver_overtime_pegawai_id_fkey` FOREIGN KEY (`pegawai_id`) REFERENCES `pegawai`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `approver_overtime_updated_by_fkey` FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Seed dari ENV uji coba. Nomor WA masih nomor uji: ganti ke nomor asli lewat
-- menu Config → APPROVER OT. Role yang sudah ada tidak ditimpa; pegawai yang
-- tidak ada di DB dilewati (atur manual dari menu).
INSERT IGNORE INTO `approver_overtime` (`role`, `role_label`, `pegawai_id`, `phone`)
SELECT s.`role`, s.`role_label`, s.`pegawai_id`, s.`phone`
FROM (
  SELECT 'SPV' AS `role`, 'Supervisor Production' AS `role_label`, 559 AS `pegawai_id`, '628117779914' AS `phone`
  UNION ALL SELECT 'HR_OFFICER', 'HR Officer', 590, '628117779914'
  UNION ALL SELECT 'OPS_MANAGER', 'Operational Manager', 81, '628117779914'
  UNION ALL SELECT 'GM', 'General Manager', 71, '628117779914'
  UNION ALL SELECT 'DIRECTOR', 'Director', 70, '628117779914'
) s
JOIN `pegawai` p ON p.`id` = s.`pegawai_id`;

-- Menu Config "APPROVER OT", di urutan terakhir grup CONFIG.
SET @menu_ada := (SELECT COUNT(*) FROM `menu` WHERE `path` = 'config/approver_ot');

SET @group_config := COALESCE(
  (SELECT `menu_group_id` FROM `menu` WHERE `path` = 'config/sub_department' LIMIT 1),
  (SELECT `id` FROM `menu_group` WHERE `parent_id` = 'config' LIMIT 1)
);

SET @urut_config := COALESCE(
  (SELECT MAX(`urut`) FROM `menu` WHERE `menu_group_id` = @group_config),
  0
);

INSERT INTO `menu` (`menu`, `path`, `last_path`, `urut`, `menu_group_id`)
SELECT 'APPROVER OT', 'config/approver_ot', 'approver_ot', @urut_config + 1, @group_config
FROM DUAL
WHERE @menu_ada = 0 AND @group_config IS NOT NULL;

-- Akses awal: ADMINISTRATOR (full). Role lain diatur dari Config → Access
-- (user perlu login ulang supaya menu muncul).
INSERT IGNORE INTO `access` (`role_id`, `menu_id`, `view`, `insert`, `update`, `delete`)
SELECT r.`id`, m.`id`, 1, 1, 1, 1
FROM `roles` r
JOIN `menu` m ON m.`path` = 'config/approver_ot'
WHERE r.`role_name` = 'ADMINISTRATOR';
