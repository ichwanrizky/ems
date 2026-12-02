"use client";
import Alert from "@/components/Alert";
import { DisplayFullDate, DisplayHour } from "@/libs/DisplayDate";
import { AccessProps, ApproverOvertimeConfigProps } from "@/types";
import React, { useEffect, useState } from "react";
import { getApproverOt, testWaApproverOt } from "../_libs/action";
import ApproverOtEdit from "./ApproverOtEdit";

type Props = {
  accessMenu: AccessProps;
};

export default function ApproverOtView(props: Props) {
  const { accessMenu } = props;

  const [loadingPage, setLoadingPage] = useState(true);
  const [alertPage, setAlertPage] = useState({
    status: false,
    color: "",
    message: "",
    subMessage: "",
  });

  const [approverData, setApproverData] = useState(
    [] as ApproverOvertimeConfigProps[]
  );
  const [approverEdit, setApproverEdit] =
    useState<ApproverOvertimeConfigProps | null>(null);
  // Tes WA per role: sedang kirim + hasil terakhir (tampil di baris).
  const [isTestingWa, setIsTestingWa] = useState<
    Record<string, boolean | undefined>
  >({});
  const [hasilTesWa, setHasilTesWa] = useState<
    Record<string, { status: boolean; message: string } | undefined>
  >({});

  useEffect(() => {
    if (alertPage.status) {
      const timer = setTimeout(() => {
        setAlertPage({
          status: false,
          color: "",
          message: "",
          subMessage: "",
        });
      }, 2000);

      return () => clearTimeout(timer);
    }
  }, [alertPage]);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoadingPage(true);
    try {
      const result = await getApproverOt();
      if (result.status) {
        setApproverData(result.data);
      } else {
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

  const handleTesWa = async (item: ApproverOvertimeConfigProps) => {
    if (!item.data) return;
    if (
      !confirm(
        `Kirim WA tes ke ${item.data.pegawai.nama} (${item.data.phone})?\n\nPesan masuk antrian WA (jeda beberapa detik antar pesan), tunggu sampai hasilnya muncul di baris ini.`
      )
    )
      return;

    setIsTestingWa((prev) => ({ ...prev, [item.role]: true }));
    setHasilTesWa((prev) => ({ ...prev, [item.role]: undefined }));
    try {
      const result = await testWaApproverOt(item.role);
      setHasilTesWa((prev) => ({
        ...prev,
        [item.role]: { status: result.status, message: result.message },
      }));
    } catch (error) {
      setHasilTesWa((prev) => ({
        ...prev,
        [item.role]: {
          status: false,
          message: "Something went wrong, please refresh and try again",
        },
      }));
    } finally {
      setIsTestingWa((prev) => ({ ...prev, [item.role]: false }));
    }
  };

  return (
    <>
      <div className="alert alert-info py-2 mb-0">
        <small>
          Approver dipakai untuk <b>pengajuan OT baru</b>. Pengajuan yang
          sedang berjalan tetap ke approver saat diajukan. Nomor WA baru
          dipakai juga saat <b>kirim ulang WA</b> di menu Pengajuan OT, selama
          orangnya masih sama. Tombol <b>TES WA</b> mengirim pesan tes ke nomor
          yang tersimpan untuk cek nomornya menerima notifikasi.
        </small>
      </div>

      <div className="card mt-4">
        <div className="card-body">
          {alertPage.status && (
            <Alert
              color={alertPage.color}
              message={alertPage.message}
              subMessage={alertPage.subMessage}
            />
          )}

          <div className="customer-table">
            <div className="table-responsive white-space-nowrap">
              <table className="table align-middle table-striped table-hover table-bordered">
                <thead className="table-light">
                  <tr>
                    <th style={{ width: "1%" }}></th>
                    <th style={{ width: "1%" }}>NO</th>
                    <th>ROLE</th>
                    <th>LABEL DI WA</th>
                    <th>PEGAWAI</th>
                    <th>NO WA</th>
                    <th>DIPAKAI DI ALUR</th>
                    <th>TERAKHIR DIUBAH</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingPage ? (
                    <tr>
                      <td colSpan={8} align="center">
                        <div
                          className="spinner-border spinner-border-sm me-2"
                          role="status"
                        >
                          <span className="visually-hidden">Loading...</span>
                        </div>
                        Loading...
                      </td>
                    </tr>
                  ) : approverData.length > 0 ? (
                    approverData.map((item, index) => (
                      <tr key={item.role}>
                        <td align="center">
                          {accessMenu.update && (
                            <button
                              className="btn btn-sm btn-outline-primary"
                              type="button"
                              title={`Edit ${item.default_label}`}
                              onClick={() => setApproverEdit(item)}
                            >
                              <i className="bi bi-pencil" />
                            </button>
                          )}
                        </td>
                        <td align="center">{index + 1}</td>
                        <td>{item.default_label?.toUpperCase()}</td>
                        {item.data ? (
                          <>
                            <td>{item.data.role_label}</td>
                            <td>
                              {item.data.pegawai.nama?.toUpperCase()}
                              {!item.data.pegawai.is_active && (
                                <span className="badge bg-danger ms-2">
                                  NON-AKTIF
                                </span>
                              )}
                            </td>
                            <td>
                              <div className="d-flex align-items-center gap-2">
                                {item.data.phone}
                                {accessMenu.update && (
                                  <button
                                    className="btn btn-sm btn-outline-success"
                                    type="button"
                                    title="Kirim WA tes ke nomor ini"
                                    disabled={isTestingWa[item.role]}
                                    onClick={() => handleTesWa(item)}
                                  >
                                    {isTestingWa[item.role] ? (
                                      <span
                                        className="spinner-border spinner-border-sm me-1"
                                        role="status"
                                      />
                                    ) : (
                                      <i className="bi bi-whatsapp me-1" />
                                    )}
                                    TES WA
                                  </button>
                                )}
                              </div>
                              {hasilTesWa[item.role] && (
                                <small
                                  className={`d-block mt-1 text-${
                                    hasilTesWa[item.role]?.status
                                      ? "success"
                                      : "danger"
                                  }`}
                                  style={{ whiteSpace: "normal", maxWidth: 280 }}
                                >
                                  {hasilTesWa[item.role]?.message}
                                </small>
                              )}
                            </td>
                          </>
                        ) : (
                          <td colSpan={3} align="center">
                            <span className="badge bg-danger">
                              BELUM DIATUR
                            </span>
                          </td>
                        )}
                        <td>
                          {item.alur.map((alur) => (
                            <React.Fragment key={alur}>
                              {alur.toUpperCase()}
                              <br />
                            </React.Fragment>
                          ))}
                        </td>
                        <td>
                          {item.data?.updated_at ? (
                            <small>
                              {new Date(item.data.updated_at)
                                .toLocaleString("id-ID", DisplayFullDate)
                                .replaceAll(".", ":")}{" "}
                              {new Date(item.data.updated_at)
                                .toLocaleString("id-ID", DisplayHour)
                                .replaceAll(".", ":")}
                              <br />
                              {item.data.updated_user?.name?.toUpperCase()}
                            </small>
                          ) : (
                            "-"
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} align="center">
                        No data available
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {approverEdit && (
        <ApproverOtEdit
          approverEdit={approverEdit}
          onClose={() => setApproverEdit(null)}
          onSuccess={(message) => {
            setApproverEdit(null);
            setAlertPage({
              status: true,
              color: "success",
              message: "Success",
              subMessage: message,
            });
            fetchData();
          }}
        />
      )}
    </>
  );
}
