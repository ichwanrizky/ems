-- Q24 (_flow-notification-ot/FLOW_OT.md): SPV produksi = Weni.
-- Set role SUPERVISOR PRODUCTION - PJ ke user `weni` (WENI KUSUMA NINGSIH,
-- pegawai 559). Dicari lewat username & role_name (unique) supaya tidak
-- bergantung pada id yang bisa beda antar environment.
UPDATE `user`
SET `role_id` = (
  SELECT `id` FROM `roles` WHERE `role_name` = 'SUPERVISOR PRODUCTION - PJ'
)
WHERE `username` = 'weni'
  AND EXISTS (
    SELECT 1 FROM `roles` WHERE `role_name` = 'SUPERVISOR PRODUCTION - PJ'
  );
