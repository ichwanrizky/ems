"use client";

import React, { useEffect, useState } from "react";
import { approvalOtByUuid, getApprovalOt } from "../_libs/action";
import Alert from "@/components/Alert";
import { DisplayFullDate, DisplayHour } from "@/libs/DisplayDate";
import { STATUS_APPROVAL_OVERTIME } from "@/libs/AlurOvertime";
import { ApprovalOtPageProps } from "@/types";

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

export default function ApprovalOtView({ uuid }: { uuid: string }) {
  const [loadingPage, setLoadingPage] = useState(true);
  const [isLoadingSubmit, setIsLoadingSubmit] = useState(false);
  const [alertPage, setAlertPage] = useState({
    status: false,
    color: "",
    message: "",
    subMessage: "",
  });
  const [catatan, setCatatan] = useState("");

  const [approvalData, setApprovalData] = useState<ApprovalOtPageProps | null>(
    null
  );

  useEffect(() => {
    fetchData(uuid);
  }, []);

  const fetchData = async (uuid: string) => {
    setLoadingPage(true);
    try {
      const result = await getApprovalOt(uuid);
      if (result.status && result.data) {
        setApprovalData(result.data);
      } else {
        setApprovalData(null);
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

  // Approval hanya lewat klik tombol (bukan saat link dibuka), supaya
  // preview link WA/email tidak ikut meng-approve.
  const handleApproval = async (status: number) => {
    const text =
      status === 1 ? "Setujui pengajuan OT ini?" : "Tolak pengajuan OT ini?";
    if (!confirm(text)) return;

    setIsLoadingSubmit(true);
    try {
      const result = await approvalOtByUuid(uuid, status, catatan);
      setAlertPage({
        status: true,
        color: result.status ? "success" : "danger",
        message: result.status ? "Success" : "Failed",
        subMessage: result.message,
      });
      await fetchData(uuid);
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

  const pengajuan = approvalData?.pengajuan;
  const step = approvalData?.step;
  const approvals = approvalData?.approvals ?? [];
  const statusInfo = pengajuan ? STATUS_LABEL[pengajuan.status] : null;

  // Link per approver: bisa aksi selama step-nya pending & pengajuan belum final.
  // Link lama: bisa aksi selama pengajuan belum final.
  const canAct =
    !!pengajuan &&
    pengajuan.status === 0 &&
    (step ? step.status === 0 : true);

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
                <h4 className="fw-bold">APPROVAL PENGAJUAN OT</h4>
                {step && (
                  <div className="small">
                    Sebagai <b>{step.role_label?.toUpperCase()}</b> —{" "}
                    {step.approver_pegawai.nama?.toUpperCase()}
                    <br />
                    <span className="text-muted">
                      {step.is_final
                        ? "Approval final: keputusan Anda menentukan status akhir."
                        : "Rekomendasi: keputusan akhir ada di approval final."}
                    </span>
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
              ) : pengajuan ? (
                <>
                  <div
                    className="card-body px-4"
                    style={{ maxHeight: "70vh", overflowY: "auto" }}
                  >
                    <table className="table table-bordered align-middle mb-0">
                      <tbody>
                        <tr>
                          <th style={{ width: "35%" }}>DEPT.</th>
                          <td>
                            {pengajuan.department.nama_department?.toUpperCase()}
                          </td>
                        </tr>
                        <tr>
                          <th>SUB DEPT.</th>
                          <td>
                            {pengajuan.sub_department.nama_sub_department?.toUpperCase()}
                          </td>
                        </tr>
                        <tr>
                          <th>TANGGAL</th>
                          <td>
                            {new Date(pengajuan.tanggal)
                              .toLocaleString("id-ID", DisplayFullDate)
                              .replaceAll(".", ":")}
                          </td>
                        </tr>
                        <tr>
                          <th>JAM</th>
                          <td>
                            {new Date(pengajuan.jam_from)
                              .toLocaleString("id-ID", DisplayHour)
                              .replaceAll(".", ":")}
                            {" - "}
                            {new Date(pengajuan.jam_to)
                              .toLocaleString("id-ID", DisplayHour)
                              .replaceAll(".", ":")}
                          </td>
                        </tr>
                        <tr>
                          <th>NAMA</th>
                          <td>
                            {pengajuan.pengajuan_overtime_pegawai.map((e) => (
                              <React.Fragment key={e.pegawai.id}>
                                * {e.pegawai.nama?.toUpperCase()}
                                <br />
                              </React.Fragment>
                            ))}
                          </td>
                        </tr>
                        <tr>
                          <th>JOB DESK</th>
                          <td>{pengajuan.job_desc?.toUpperCase()}</td>
                        </tr>
                        <tr>
                          <th>REMARK</th>
                          <td>{pengajuan.remark?.toUpperCase()}</td>
                        </tr>
                        <tr>
                          <th>STATUS</th>
                          <td>
                            {statusInfo && (
                              <span className={`badge bg-${statusInfo.color}`}>
                                {statusInfo.label}
                              </span>
                            )}
                            {/* Link lama: info siapa yang memutuskan */}
                            {!step && pengajuan.status !== 0 && (
                              <div className="mt-1 small">
                                {pengajuan.approve_via_link
                                  ? "LINK APPROVAL"
                                  : pengajuan.user?.name?.toUpperCase()}
                                {pengajuan.approve_date && (
                                  <>
                                    <br />
                                    {displayDateTime(pengajuan.approve_date)}
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                        {approvals.length > 0 && (
                          <tr>
                            <th>APPROVAL</th>
                            <td>
                              {approvals.map((item) => {
                                const itemStatus =
                                  STATUS_APPROVAL_OVERTIME[item.status] ||
                                  STATUS_APPROVAL_OVERTIME[0];

                                return (
                                  <div key={item.id} className="mb-2">
                                    <span
                                      className={`badge bg-${itemStatus.color} me-1`}
                                    >
                                      {itemStatus.label}
                                    </span>
                                    <small>
                                      <b>{item.role_label?.toUpperCase()}</b>
                                      {item.is_final && " (FINAL)"}
                                      {item.id === step?.id && " — ANDA"}
                                      <br />
                                      {item.approver_pegawai.nama?.toUpperCase()}
                                      {item.is_bypass && (
                                        <span className="text-danger">
                                          {" "}
                                          (BYPASS ADMINISTRATOR)
                                        </span>
                                      )}
                                      {item.acted_at && (
                                        <>
                                          <br />
                                          {displayDateTime(item.acted_at)}
                                        </>
                                      )}
                                      {item.catatan && (
                                        <>
                                          <br />
                                          <i>“{item.catatan}”</i>
                                        </>
                                      )}
                                    </small>
                                  </div>
                                );
                              })}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {canAct && (
                    <div className="card-footer p-4">
                      {step && (
                        <textarea
                          className="form-control mb-3"
                          rows={2}
                          maxLength={191}
                          placeholder="Catatan (opsional)"
                          value={catatan}
                          onChange={(e) => setCatatan(e.target.value)}
                          disabled={isLoadingSubmit}
                        />
                      )}
                      <div className="d-flex justify-content-end gap-2">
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
                          <>
                            <button
                              type="button"
                              className="btn btn-danger"
                              onClick={() => handleApproval(2)}
                            >
                              TOLAK
                            </button>
                            <button
                              type="button"
                              className="btn btn-success"
                              onClick={() => handleApproval(1)}
                            >
                              SETUJUI
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </>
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
