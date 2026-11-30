-- Menu HR "OT - REKAP HASIL KERJA" (hr/ot-rekap-hasil), diletakkan tepat
-- setelah menu OT terakhir di grup HR. Aman dijalankan ulang.
-- Akses awal: ADMINISTRATOR & MANAGEMENT - PJ. Role lain diatur dari menu
-- Config → Access (user perlu login ulang supaya menu muncul).

SET @menu_ada := (SELECT COUNT(*) FROM `menu` WHERE `path` = 'hr/ot-rekap-hasil');

SET @group_hr := COALESCE(
  (SELECT `menu_group_id` FROM `menu` WHERE `path` = 'hr/ot-riwayat' LIMIT 1),
  (SELECT `id` FROM `menu_group` WHERE `parent_id` = 'hr' LIMIT 1)
);

SET @urut_ot := COALESCE(
  (SELECT MAX(`urut`) FROM `menu` WHERE `menu_group_id` = @group_hr AND `path` LIKE 'hr/ot-%'),
  (SELECT MAX(`urut`) FROM `menu` WHERE `menu_group_id` = @group_hr),
  0
);

-- Geser menu sesudahnya (mis. REPORT ATTD) satu posisi ke bawah.
UPDATE `menu`
SET `urut` = `urut` + 1
WHERE @menu_ada = 0
  AND `menu_group_id` = @group_hr
  AND `urut` > @urut_ot;

INSERT INTO `menu` (`menu`, `path`, `last_path`, `urut`, `menu_group_id`)
SELECT 'OT - REKAP HASIL KERJA', 'hr/ot-rekap-hasil', 'ot-rekap-hasil', @urut_ot + 1, @group_hr
FROM DUAL
WHERE @menu_ada = 0 AND @group_hr IS NOT NULL;

INSERT IGNORE INTO `access` (`role_id`, `menu_id`, `view`, `insert`, `update`, `delete`)
SELECT
  r.`id`,
  m.`id`,
  1,
  r.`role_name` = 'ADMINISTRATOR',
  r.`role_name` = 'ADMINISTRATOR',
  r.`role_name` = 'ADMINISTRATOR'
FROM `roles` r
JOIN `menu` m ON m.`path` = 'hr/ot-rekap-hasil'
WHERE r.`role_name` IN ('ADMINISTRATOR', 'MANAGEMENT - PJ');
