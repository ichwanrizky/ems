"use client";

import Modal from "@/components/Modal";
import { DisplayFullDate } from "@/libs/DisplayDate";
import {
  AlertProps,
  PengajuanOvertimeApprovalProps,
  PengajuanOvertimeProps,
} from "@/types";
import React, { useState } from "react";
import { bypassApprovalOt } from "../_libs/action";

type Props = {
  pengajuan: PengajuanOvertimeProps;
  step: PengajuanOvertimeApprovalProps;
  onClose: () => void;
  // Dipanggil setelah bypass berhasil (tutup modal + refresh list).
  onSuccess: (message: string) => void;
};

/**
 * Bypass approval OT (khusus ADMINISTRATOR) atas nama approver step ini.
 * Alasan wajib (FLOW_OT.md Q16).
 */
export default function OTPengajuanBypass(props: Props) {
  const { pengajuan, step, onClose, onSuccess } = props;

  const [keputusan, setKeputusan] = useState("");
  const [alasan, setAlasan] = useState("");
  const [isLoadingSubmit, setIsLoadingSubmit] = useState(false);
  const [alertModal, setAlertModal] = useState<AlertProps>({
    status: false,
    color: "",
    message: "",
    subMessage: "",
  });

  const finalStep = pengajuan.pengajuan_overtime_approval.find(
    (item) => item.is_final
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const status = Number(keputusan);
    const text = `${status === 1 ? "SETUJUI" : "TOLAK"} atas nama ${
      step.approver_pegawai.nama
    } (${step.role_label})?${
      step.is_final ? "\n\nIni approval FINAL: status pengajuan langsung berubah." : ""
    }`;
    if (!confirm(text)) return;

    setIsLoadingSubmit(true);
    try {
      const result = await bypassApprovalOt(step.id, status, alasan);
      if (result.status) {
        onSuccess(result.message);
      } else {
        setAlertModal({
          status: true,
          color: "danger",
          message: "Failed",
          subMessage: result.message,
        });
      }
    } catch (error) {
      setAlertModal({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
    } finally {
      setIsLoadingSubmit(false);
    }
  };

  return (
    <Modal
      modalTitle="BYPASS APPROVAL OT"
      onClose={onClose}
      alert={alertModal}
      isLoadingSubmit={isLoadingSubmit}
      onSubmit={handleSubmit}
    >
      <table className="table table-bordered align-middle mb-3">
        <tbody>
          <tr>
            <th style={{ width: "35%" }}>SUB DEPT.</th>
            <td>{pengajuan.sub_department.nama_sub_department?.toUpperCase()}</td>
          </tr>
          <tr>
            <th>TANGGAL</th>
            <td>
              {new Date(pengajuan.tanggal).toLocaleString(
                "id-ID",
                DisplayFullDate
              )}
            </td>
          </tr>
          <tr>
            <th>JOB DESK</th>
            <td>{pengajuan.job_desc?.toUpperCase()}</td>
          </tr>
          <tr>
            <th>ATAS NAMA</th>
            <td>
              <b>{step.role_label?.toUpperCase()}</b>
              {step.is_final && " (FINAL)"}
              <br />
              {step.approver_pegawai.nama?.toUpperCase()}
            </td>
          </tr>
        </tbody>
      </table>

      <div
        className={`alert ${
          step.is_final ? "alert-warning" : "alert-info"
        } py-2 small`}
      >
        {step.is_final ? (
          <>
            Ini approval <b>FINAL</b>: status pengajuan langsung disetujui /
            ditolak. Kalau disetujui, data lembur dibuat dan link isi hasil
            kerja dikirim ke WA pengaju.
          </>
        ) : (
          <>
            Step ini hanya <b>rekomendasi</b>. Keputusan akhir tetap di{" "}
            {finalStep?.role_label || "approval final"}.
          </>
        )}
      </div>

      <div className="mb-3">
        <label className="form-label">
          KEPUTUSAN <span className="text-danger">*</span>
        </label>
        <select
          className="form-select"
          value={keputusan}
          onChange={(e) => setKeputusan(e.target.value)}
          disabled={isLoadingSubmit}
          required
        >
          <option value="">-- PILIH --</option>
          <option value="1">SETUJUI</option>
          <option value="2">TOLAK</option>
        </select>
      </div>

      <div className="mb-0">
        <label className="form-label">
          ALASAN BYPASS <span className="text-danger">*</span>
        </label>
        <textarea
          className="form-control"
          rows={3}
          maxLength={191}
          placeholder="Contoh: Pak Edi sedang cuti, sudah konfirmasi lewat telepon"
          value={alasan}
          onChange={(e) => setAlasan(e.target.value)}
          disabled={isLoadingSubmit}
          required
        />
        <div className="form-text">
          Tercatat sebagai keputusan administrator atas nama approver di atas.
        </div>
      </div>
    </Modal>
  );
}
