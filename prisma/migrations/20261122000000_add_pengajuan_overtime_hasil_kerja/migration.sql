-- Hasil kerja OT (FLOW_OT.md Q6): diisi pengaju lewat link /hasil-ot/[uuid]
-- yang dikirim di WA hasil approval, setelah pengajuan disetujui final.
ALTER TABLE `pengajuan_overtime`
    ADD COLUMN `hasil_kerja` TEXT NULL,
    ADD COLUMN `hasil_kerja_at` DATETIME(0) NULL;
