-- Menu Config "ANTRIAN WA" (config/antrian_wa): monitoring antrian WA
-- (src/libs/WhatsApp.tsx), di urutan terakhir grup CONFIG. Tanpa tabel baru,
-- antrian hanya di memori server. Aman dijalankan ulang.

SET @menu_ada := (SELECT COUNT(*) FROM `menu` WHERE `path` = 'config/antrian_wa');

SET @group_config := COALESCE(
  (SELECT `menu_group_id` FROM `menu` WHERE `path` = 'config/approver_ot' LIMIT 1),
  (SELECT `menu_group_id` FROM `menu` WHERE `path` = 'config/sub_department' LIMIT 1),
  (SELECT `id` FROM `menu_group` WHERE `parent_id` = 'config' LIMIT 1)
);

SET @urut_config := COALESCE(
  (SELECT MAX(`urut`) FROM `menu` WHERE `menu_group_id` = @group_config),
  0
);

INSERT INTO `menu` (`menu`, `path`, `last_path`, `urut`, `menu_group_id`)
SELECT 'ANTRIAN WA', 'config/antrian_wa', 'antrian_wa', @urut_config + 1, @group_config
FROM DUAL
WHERE @menu_ada = 0 AND @group_config IS NOT NULL;

-- Akses awal (full): ADMINISTRATOR + role user `ichwan` (kalau berbeda), supaya
-- bisa langsung monitoring. Role lain diatur dari Config → Access. User perlu
-- login ulang supaya menu muncul (menu disimpan di JWT saat login).
INSERT IGNORE INTO `access` (`role_id`, `menu_id`, `view`, `insert`, `update`, `delete`)
SELECT r.`id`, m.`id`, 1, 1, 1, 1
FROM `roles` r
JOIN `menu` m ON m.`path` = 'config/antrian_wa'
WHERE r.`role_name` = 'ADMINISTRATOR'
   OR r.`id` IN (SELECT u.`role_id` FROM `user` u WHERE u.`username` = 'ichwan');
