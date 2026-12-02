"use client";
import Modal from "@/components/Modal";
import { ItemAntrianWhatsAppProps, NomorPenerimaWhatsAppProps } from "@/types";
import React, { useEffect, useState } from "react";
import { editNomorPenerimaWa, getNomorPenerimaWa } from "../_libs/action";

type Props = {
  itemEdit: ItemAntrianWhatsAppProps;
  onClose: () => void;
  onSuccess: (message: string) => void;
};

export default function AntrianWaEdit(props: Props) {
  const { itemEdit, onClose, onSuccess } = props;

  const [alertModal, setAlertModal] = useState({
    status: false,
    color: "",
    message: "",
    subMessage: "",
  });
  const [isLoadingPage, setIsLoadingPage] = useState(true);
  const [isLoadingSubmit, setIsLoadingSubmit] = useState(false);
  const [nomorData, setNomorData] = useState<NomorPenerimaWhatsAppProps | null>(
    null
  );
  const [phone, setPhone] = useState("");
  // Alert modal hilang sendiri setelah 2 detik, alasan gagal load tetap
  // ditampilkan di body.
  const [errorLoad, setErrorLoad] = useState("");

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoadingPage(true);
    try {
      const result = await getNomorPenerimaWa(itemEdit.id);
      if (result.status && result.data) {
        setNomorData(result.data);
        setPhone(result.data.phone || "");
      } else {
        setErrorLoad(result.message);
      }
    } catch (error) {
      setErrorLoad("Something went wrong, please refresh and try again");
    } finally {
      setIsLoadingPage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!nomorData) return;
    if (!confirm(`Ubah nomor WA ${nomorData.nama} jadi ${phone}?`)) return;

    setIsLoadingSubmit(true);
    try {
      const result = await editNomorPenerimaWa(itemEdit.id, phone);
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

  return (
    <Modal
      modalTitle="EDIT NOMOR WA PENERIMA"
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
      ) : nomorData ? (
        <>
          <div className="form-group mb-3">
            <label htmlFor="penerima" className="form-label">
              PENERIMA
            </label>
            <input
              type="text"
              id="penerima"
              className="form-control"
              value={nomorData.nama?.toUpperCase()}
              disabled
            />
            <small className="text-muted">{nomorData.sumber_label}</small>
          </div>

          <div className="form-group mb-3">
            <label className="form-label">PESAN</label>
            <div>
              <small>
                {itemEdit.jenis} — dikirim ke {itemEdit.phone || "-"}
              </small>
            </div>
            {itemEdit.keterangan && (
              <div>
                <small className="text-danger">{itemEdit.keterangan}</small>
              </div>
            )}
          </div>

          <div className="form-group mb-3">
            <label htmlFor="phone" className="form-label">
              NO WA BARU
            </label>
            <input
              type="text"
              id="phone"
              className="form-control"
              required
              autoFocus
              inputMode="numeric"
              placeholder="6281234567890"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <small className="text-muted">
              Boleh 08xx / +62xx / 62xx. Pesan ke penerima ini yang masih
              menunggu ikut dikirim ke nomor baru.
            </small>
          </div>
        </>
      ) : (
        <div className="text-center text-danger">
          {errorLoad || "Nomor penerima tidak bisa diubah"}
        </div>
      )}
    </Modal>
  );
}
