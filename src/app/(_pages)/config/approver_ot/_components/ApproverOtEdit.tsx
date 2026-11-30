"use client";
import Modal from "@/components/Modal";
import {
  ApproverOvertimeConfigProps,
  PegawaiApproverOvertimeProps,
} from "@/types";
import dynamic from "next/dynamic";
import React, { useEffect, useState } from "react";
import { editApproverOt, getPegawaiApproverOt } from "../_libs/action";

const Select = dynamic(() => import("react-select"), { ssr: false });

type Props = {
  approverEdit: ApproverOvertimeConfigProps;
  onClose: () => void;
  onSuccess: (message: string) => void;
};

export default function ApproverOtEdit(props: Props) {
  const { approverEdit, onClose, onSuccess } = props;

  const [alertModal, setAlertModal] = useState({
    status: false,
    color: "",
    message: "",
    subMessage: "",
  });
  const [isLoadingPage, setIsLoadingPage] = useState(true);
  const [isLoadingSubmit, setIsLoadingSubmit] = useState(false);
  const [pegawaiData, setPegawaiData] = useState(
    [] as PegawaiApproverOvertimeProps[]
  );

  const [formData, setFormData] = useState({
    role: approverEdit.role,
    role_label: approverEdit.data?.role_label || approverEdit.default_label,
    pegawai_id: approverEdit.data?.pegawai.id || (null as number | null),
    phone: approverEdit.data?.phone || "",
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoadingPage(true);
    try {
      const result = await getPegawaiApproverOt(approverEdit.data?.pegawai.id);
      if (result.status) {
        setPegawaiData(result.data);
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
      setIsLoadingPage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!confirm("Submit this data?")) return;

    setIsLoadingSubmit(true);
    try {
      const result = await editApproverOt(formData);
      if (result.status) {
        onSuccess(result.message);
      } else {
        setAlertModal({
          status: true,
          color: "danger",
          message: "Failed",
          subMessage: result.message,
        });
        setIsLoadingSubmit(false);
      }
    } catch (error) {
      setAlertModal({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
      setIsLoadingSubmit(false);
    }
  };

  const pegawaiOptions = pegawaiData.map((item) => ({
    value: item.id,
    label: item.nama?.toUpperCase(),
  }));

  return (
    <Modal
      modalTitle={`EDIT APPROVER ${approverEdit.default_label.toUpperCase()}`}
      onClose={onClose}
      alert={alertModal}
      isLoadingModal={false}
      isLoadingSubmit={isLoadingSubmit}
      onSubmit={handleSubmit}
    >
      {isLoadingPage ? (
        <div className="d-flex justify-content-center">
          <span
            className="spinner-border spinner-border-sm me-2"
            role="status"
            aria-hidden="true"
          ></span>
          LOADING ...
        </div>
      ) : (
        <>
          <div className="form-group mb-3">
            <label htmlFor="role" className="form-label">
              ROLE
            </label>
            <input
              type="text"
              id="role"
              className="form-control"
              value={`${approverEdit.default_label} — ${approverEdit.alur.join(
                ", "
              )}`}
              disabled
            />
          </div>

          <div className="form-group mb-3">
            <label htmlFor="pegawai" className="form-label">
              PEGAWAI
            </label>
            <Select
              instanceId={"pegawai"}
              inputId="pegawai"
              placeholder="Pilih pegawai"
              styles={{
                option: (styles) => ({ ...styles, color: "black" }),
              }}
              options={pegawaiOptions}
              onChange={(e: any) => {
                // Ganti orang → isi nomor WA dari data pegawai (bisa diubah).
                const telp = pegawaiData.find((p) => p.id === e?.value)?.telp;
                setFormData({
                  ...formData,
                  pegawai_id: e ? e.value : null,
                  phone: telp?.trim() ? telp.trim() : formData.phone,
                });
              }}
              value={
                pegawaiOptions.find(
                  (option) => option.value === formData.pegawai_id
                ) || null
              }
            />
          </div>

          <div className="form-group mb-3">
            <label htmlFor="role_label" className="form-label">
              LABEL DI WA
            </label>
            <input
              type="text"
              id="role_label"
              className="form-control"
              required
              maxLength={191}
              value={formData.role_label}
              onChange={(e) =>
                setFormData({ ...formData, role_label: e.target.value })
              }
            />
            <small className="text-muted">
              Tampil di pesan WA dan halaman approval, mis. &quot;Supervisor
              Production&quot;.
            </small>
          </div>

          <div className="form-group mb-3">
            <label htmlFor="phone" className="form-label">
              NO WA
            </label>
            <input
              type="text"
              id="phone"
              className="form-control"
              required
              inputMode="numeric"
              placeholder="6281234567890"
              value={formData.phone}
              onChange={(e) =>
                setFormData({ ...formData, phone: e.target.value })
              }
            />
            <small className="text-muted">
              Boleh 08xx / +62xx / 62xx, disimpan sebagai 62xx.
            </small>
          </div>
        </>
      )}
    </Modal>
  );
}
