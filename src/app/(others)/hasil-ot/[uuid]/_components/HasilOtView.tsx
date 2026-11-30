"use client";

import React, { useEffect, useState } from "react";
import { getHasilOt, simpanHasilOt } from "../_libs/action";
import Alert from "@/components/Alert";
import { DisplayFullDate, DisplayHour } from "@/libs/DisplayDate";
import { HasilOtProps } from "@/types";
import { BATAS_UBAH_HASIL_KERJA_JAM } from "@/libs/AlurOvertime";

// Status akhir pengajuan_overtime.
const STATUS_LABEL: Record<number, { label: string; color: string }> = {
  0: { label: "MENUNGGU APPROVAL", color: "warning" },
  1: { label: "DISETUJUI", color: "success" },
  2: { label: "DITOLAK", color: "danger" },
};

const displayDateTime = (date: Date) =>
  `${new Date(date)
    .toLocaleString("id-ID", DisplayFullDate)
    .replaceAll(".", ":")} ${new Date(date)
    .toLocaleString("id-ID", DisplayHour)
    .replaceAll(".", ":")}`;

export default function HasilOtView({ uuid }: { uuid: string }) {
  const [loadingPage, setLoadingPage] = useState(true);
  const [isLoadingSubmit, setIsLoadingSubmit] = useState(false);
  const [alertPage, setAlertPage] = useState({
    status: false,
    color: "",
    message: "",
    subMessage: "",
  });
  const [hasilKerja, setHasilKerja] = useState("");

  const [hasilOtData, setHasilOtData] = useState<HasilOtProps | null>(null);

  useEffect(() => {
    fetchData(uuid);
  }, []);

  const fetchData = async (uuid: string) => {
    setLoadingPage(true);
    try {
      const result = await getHasilOt(uuid);
      if (result.status && result.data) {
        setHasilOtData(result.data);
        setHasilKerja(result.data.hasil_kerja || "");
      } else {
        setHasilOtData(null);
        setAlertPage({
          status: true,
          color: "danger",
          message: "Failed",
          subMessage: result.message,
        });
      }
    } catch (error) {
      setAlertPage({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
    } finally {
      setLoadingPage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setIsLoadingSubmit(true);
    try {
      const result = await simpanHasilOt(uuid, hasilKerja);
      setAlertPage({
        status: true,
        color: result.status ? "success" : "danger",
        message: result.status ? "Success" : "Failed",
        subMessage: result.message,
      });
      if (result.status) {
        await fetchData(uuid);
      }
    } catch (error) {
      setAlertPage({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
    } finally {
      setIsLoadingSubmit(false);
    }
  };

  const statusInfo = hasilOtData ? STATUS_LABEL[hasilOtData.status] : null;
  const isApproved = hasilOtData?.status === 1;
  // Belum pernah diisi, atau masih dalam batas waktu ubah (dihitung di server).
  const canFill = !!hasilOtData?.bisa_diisi;

  return (
    <div className="auth-basic-wrapper d-flex align-items-center justify-content-center">
      <div className="container-fluid my-5 my-lg-0">
        <div className="row">
          <div className="col-12 col-md-8 col-lg-6 col-xl-5 col-xxl-4 mx-auto">
            <div className="card rounded-4 mb-0 border-top border-4 border-primary">
              {alertPage.status && (
                <div className="card-body">
                  <Alert
                    color={alertPage.color}
                    message={alertPage.message}
                    subMessage={alertPage.subMessage}
                  />
                </div>
              )}
              <div className="card-header p-4 text-center">
                <h4 className="fw-bold">HASIL KERJA OT</h4>
                {hasilOtData?.created_user && (
                  <div className="small">
                    Diajukan oleh{" "}
                    <b>{hasilOtData.created_user.name?.toUpperCase()}</b>
                  </div>
                )}
              </div>

              {loadingPage ? (
                <div className="card-body px-4 text-center">
                  <div
                    className="spinner-border spinner-border-sm me-2"
                    role="status"
                  >
                    <span className="visually-hidden">Loading...</span>
                  </div>
                  Loading...
                </div>
              ) : hasilOtData ? (
                <form onSubmit={handleSubmit}>
                  <div
                    className="card-body px-4"
                    style={{ maxHeight: "70vh", overflowY: "auto" }}
                  >
                    <table className="table table-bordered align-middle mb-3">
                      <tbody>
                        <tr>
                          <th style={{ width: "35%" }}>DEPT.</th>
                          <td>
                            {hasilOtData.department.nama_department?.toUpperCase()}
                          </td>
                        </tr>
                        <tr>
                          <th>SUB DEPT.</th>
                          <td>
                            {hasilOtData.sub_department.nama_sub_department?.toUpperCase()}
                          </td>
                        </tr>
                        <tr>
                          <th>TANGGAL</th>
                          <td>
                            {new Date(hasilOtData.tanggal)
                              .toLocaleString("id-ID", DisplayFullDate)
                              .replaceAll(".", ":")}
                          </td>
                        </tr>
                        <tr>
                          <th>JAM</th>
                          <td>
                            {new Date(hasilOtData.jam_from)
                              .toLocaleString("id-ID", DisplayHour)
                              .replaceAll(".", ":")}
                            {" - "}
                            {new Date(hasilOtData.jam_to)
                              .toLocaleString("id-ID", DisplayHour)
                              .replaceAll(".", ":")}
                          </td>
                        </tr>
                        <tr>
                          <th>NAMA</th>
                          <td>
                            {hasilOtData.pengajuan_overtime_pegawai.map((e) => (
                              <React.Fragment key={e.pegawai.id}>
                                * {e.pegawai.nama?.toUpperCase()}
                                <br />
                              </React.Fragment>
                            ))}
                          </td>
                        </tr>
                        <tr>
                          <th>JOB DESK</th>
                          <td>{hasilOtData.job_desc?.toUpperCase()}</td>
                        </tr>
                        <tr>
                          <th>REMARK</th>
                          <td>{hasilOtData.remark?.toUpperCase()}</td>
                        </tr>
                        <tr>
                          <th>STATUS</th>
                          <td>
                            {statusInfo && (
                              <span className={`badge bg-${statusInfo.color}`}>
                                {statusInfo.label}
                              </span>
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    {isApproved ? (
                      <>
                        <label className="form-label fw-bold mb-1">
                          HASIL KERJA OT{" "}
                          {canFill && <span className="text-danger">*</span>}
                        </label>
                        {canFill && (
                          <div className="form-text mt-0 mb-2">
                            Mohon isi hasil kerja selama lembur: apa saja yang
                            dikerjakan, serta output / capaian yang dihasilkan
                            (jumlah, progres, atau target yang selesai).
                          </div>
                        )}
                        {canFill || hasilOtData.hasil_kerja ? (
                          <textarea
                            className="form-control"
                            rows={5}
                            maxLength={2000}
                            placeholder={
                              "Contoh:\n- Packing aki NS40 sebanyak 500 pcs\n- Rework produk reject 20 pcs\n- Target order PO-123 selesai 100%"
                            }
                            value={hasilKerja}
                            onChange={(e) => setHasilKerja(e.target.value)}
                            disabled={isLoadingSubmit}
                            readOnly={!canFill}
                            required
                          />
                        ) : (
                          <div className="text-muted">Hasil kerja tidak diisi.</div>
                        )}
                        <div className="form-text">
                          {hasilOtData.hasil_kerja_at && (
                            <>
                              Terakhir diisi:{" "}
                              {displayDateTime(hasilOtData.hasil_kerja_at)}
                              <br />
                            </>
                          )}
                          {canFill && hasilOtData.batas_ubah ? (
                            <>
                              Bisa diisi / diubah sampai{" "}
                              <b>{displayDateTime(hasilOtData.batas_ubah)}</b> (
                              {BATAS_UBAH_HASIL_KERJA_JAM} jam setelah jam OT
                              selesai).
                            </>
                          ) : (
                            <span className="text-danger">
                              Batas waktu isi hasil kerja (
                              {BATAS_UBAH_HASIL_KERJA_JAM} jam setelah jam OT
                              selesai) sudah lewat, hasil kerja terkunci.
                            </span>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="text-center text-muted small">
                        Hasil kerja bisa diisi setelah pengajuan OT disetujui.
                      </div>
                    )}
                  </div>

                  {canFill && (
                    <div className="card-footer p-4">
                      <div className="d-flex justify-content-end">
                        {isLoadingSubmit ? (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled
                          >
                            <span
                              className="spinner-border spinner-border-sm me-2"
                              role="status"
                              aria-hidden="true"
                            ></span>
                            LOADING ...
                          </button>
                        ) : (
                          <button type="submit" className="btn btn-primary">
                            {hasilOtData.hasil_kerja ? "UPDATE" : "SIMPAN"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </form>
              ) : (
                <div className="card-body px-4 text-center"></div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
