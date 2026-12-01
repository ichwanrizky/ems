"use client";

import Alert from "@/components/Alert";
import Button from "@/components/Button";
import FilterSection from "@/components/FilterSection";
import Pagination from "@/components/Pagination";
import {
  AccessDepartmentProps,
  AccessProps,
  AccessSubDepartmentProps,
  isLoadingProps,
  PengajuanOvertimeApprovalProps,
  PengajuanOvertimeProps,
} from "@/types";
import React, { useEffect, useState } from "react";
import OTPengajuanCreate from "./OTPengajuanCreate";
import OTPengajuanBypass from "./OTPengajuanBypass";
import {
  approvalPengajuanOt,
  deletePengajuanOt,
  getPengajuanOt,
  resendApprovalOt,
  resendBulkApprovalOt,
} from "../_libs/action";
import { DisplayFullDate, DisplayHour } from "@/libs/DisplayDate";
import { STATUS_APPROVAL_OVERTIME } from "@/libs/AlurOvertime";

type Props = {
  accessDepartment: AccessDepartmentProps;
  accessMenu: AccessProps;
  accessSubDepartment: AccessSubDepartmentProps;
  isAdmin: boolean;
};

export default function OTPengajuanView(props: Props) {
  // Approval lewat link WA per approver. Dari menu hanya bypass oleh
  // ADMINISTRATOR atas nama approver step (FLOW_OT.md 4.2, Q15–Q16).
  // Pengajuan alur lama (OT sebelum 1 Des 2026, tanpa baris approval) tetap
  // Accept / Reject dari menu seperti dulu.
  const { accessDepartment, accessMenu, accessSubDepartment, isAdmin } = props;

  const [loadingPage, setLoadingPage] = useState(true);
  const [isLoadingAction, setIsLoadingAction] = useState<isLoadingProps>({});
  const [alertPage, setAlertPage] = useState({
    status: false,
    color: "",
    message: "",
    subMessage: "",
  });
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");

  const [filter, setFilter] = useState({
    department: accessDepartment[0].department.id?.toString() || "",
  });

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  // Kirim ulang WA approver: ADMINISTRATOR atau user dengan akses update.
  const canResend = isAdmin || accessMenu.update;
  const [isResending, setIsResending] = useState<isLoadingProps>({});
  const [bypassData, setBypassData] = useState<{
    pengajuan: PengajuanOvertimeProps;
    step: PengajuanOvertimeApprovalProps;
  } | null>(null);

  const [pengajuanOTData, setPengajuanOTData] = useState(
    [] as PengajuanOvertimeProps[]
  );

  // Step bertombol WA merah (masih menunggu & WA belum pernah terkirim) yang
  // tampil di tabel, untuk tombol kirim WA massal.
  const stepBelumTerkirim = pengajuanOTData.flatMap((item) =>
    item.pengajuan_overtime_approval.filter(
      (step) => step.status === 0 && !step.notified_at
    )
  );
  const [isBulkResending, setIsBulkResending] = useState(false);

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
    const handler = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 500);

    return () => clearTimeout(handler);
  }, [searchTerm]);

  useEffect(() => {
    fetchData(debouncedSearchTerm, filter);
  }, [debouncedSearchTerm, filter]);

  const fetchData = async (
    search: string,
    filter: {
      department: string | number;
    }
  ) => {
    setLoadingPage(true);
    try {
      const result = await getPengajuanOt(search, filter);
      if (result.status) {
        setPengajuanOTData(result.data);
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

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(e.target.value);
  };

  const handleDelete = async (id: number) => {
    if (confirm("Delete this data?")) {
      setIsLoadingAction({ ...isLoadingAction, [id]: true });
      try {
        const result = await deletePengajuanOt(id);
        if (result.status) {
          setAlertPage({
            status: true,
            color: "success",
            message: "Success",
            subMessage: result.message,
          });
          fetchData("", filter);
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
        setIsLoadingAction({ ...isLoadingAction, [id]: false });
      }
    }

    return;
  };

  const handleApproval = async (id: number, status: number) => {
    if (confirm("Update this data?")) {
      setIsLoadingAction({ ...isLoadingAction, [id]: true });
      try {
        const result = await approvalPengajuanOt(id, status);
        if (result.status) {
          setAlertPage({
            status: true,
            color: "success",
            message: "Success",
            subMessage: result.message,
          });
          fetchData("", filter);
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
        setIsLoadingAction({ ...isLoadingAction, [id]: false });
      }
    }

    return;
  };

  const handleResend = async (step: PengajuanOvertimeApprovalProps) => {
    if (!confirm(`Kirim ulang WA ke ${step.role_label}?`)) return;

    setIsResending((prev) => ({ ...prev, [step.id]: true }));
    try {
      const result = await resendApprovalOt(step.id);
      setAlertPage({
        status: true,
        color: result.status ? "success" : "danger",
        message: result.status ? "Success" : "Failed",
        subMessage: result.message,
      });
      if (result.status) fetchData(debouncedSearchTerm, filter);
    } catch (error) {
      setAlertPage({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
    } finally {
      setIsResending((prev) => ({ ...prev, [step.id]: false }));
    }
  };

  const handleBulkResend = async () => {
    const jumlahApprover = new Set(
      stepBelumTerkirim.map((step) => step.approver_pegawai.nama)
    ).size;
    if (
      !confirm(
        `Kirim WA untuk ${stepBelumTerkirim.length} approval yang belum terkirim?\n\nDigabung jadi 1 pesan per approver (${jumlahApprover} approver), dengan jeda 5–15 detik antar pesan. Proses bisa 1–2 menit, tunggu sampai hasilnya muncul.`
      )
    )
      return;

    setIsBulkResending(true);
    try {
      const result = await resendBulkApprovalOt(
        stepBelumTerkirim.map((step) => step.id)
      );
      // Ringkasan (sisa kena batas / yang gagal) terlalu panjang untuk Alert
      // yang hilang dalam 2 detik, jadi pakai dialog.
      window.alert(
        `${result.status ? "Berhasil" : "Ada yang gagal"}\n\n${result.message}`
      );
      // Refresh juga saat sebagian gagal, supaya tombol yang sudah terkirim
      // berubah hijau.
      fetchData(debouncedSearchTerm, filter);
    } catch (error) {
      setAlertPage({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
    } finally {
      setIsBulkResending(false);
    }
  };

  const handleCopyLink = async (uuid: string) => {
    const link = `${window.location.origin}/approval-ot/${uuid}`;
    try {
      await navigator.clipboard.writeText(link);
      setAlertPage({
        status: true,
        color: "success",
        message: "Success",
        subMessage: "Link approval copied",
      });
    } catch (error) {
      // navigator.clipboard tidak tersedia di non-HTTPS → tampilkan link untuk dicopy manual
      window.prompt("Copy link approval:", link);
    }
  };

  return (
    <>
      <div className="row g-3">
        <div className="col-auto">
          <div className="position-relative">
            <input
              className="form-control px-5"
              type="search"
              placeholder="Search"
              value={searchTerm}
              onChange={handleSearch}
            />
            <span className="material-icons-outlined position-absolute ms-3 translate-middle-y start-0 top-50 fs-5">
              search
            </span>
          </div>
        </div>

        <div className="col-auto flex-grow-1 overflow-auto">
          <div className="btn-group position-static">
            <FilterSection
              options={accessDepartment?.map((item) => ({
                value: item.department.id,
                label: item.department.nama_department,
              }))}
              value={filter.department}
              onChange={(val) => setFilter({ ...filter, department: val })}
            />
          </div>
        </div>

        <div className="col-auto">
          <div className="d-flex align-items-center gap-2 justify-content-lg-end">
            {canResend && stepBelumTerkirim.length > 0 && (
              <button
                className="btn btn-outline-danger px-3"
                type="button"
                title="Kirim WA ke semua approver yang tombol WA-nya merah (belum terkirim)"
                disabled={isBulkResending || loadingPage}
                onClick={handleBulkResend}
              >
                {isBulkResending ? (
                  <>
                    <span
                      className="spinner-border spinner-border-sm me-2"
                      role="status"
                      aria-hidden="true"
                    ></span>
                    MENGIRIM WA ...
                  </>
                ) : (
                  <>
                    <i className="bi bi-whatsapp me-2" />
                    KIRIM WA BELUM TERKIRIM ({stepBelumTerkirim.length})
                  </>
                )}
              </button>
            )}
            {accessMenu.insert && (
              <Button
                type="createTable"
                onClick={() => setIsCreateOpen(true)}
              />
            )}
          </div>
        </div>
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
                    <th style={{ width: "9%" }}>DEPT.</th>
                    <th style={{ width: "16%" }}>NAMA</th>
                    <th style={{ width: "9%" }}>TANGGAL</th>
                    <th style={{ width: "5%" }}>JAM</th>
                    <th style={{ width: "18%" }}>JOB DESK</th>
                    <th style={{ width: "18%" }}>REMARK</th>
                    <th style={{ width: "22%", minWidth: 290 }}>APPROVAL</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingPage ? (
                    <tr>
                      <td colSpan={9} align="center">
                        <div
                          className="spinner-border spinner-border-sm me-2"
                          role="status"
                        >
                          <span className="visually-hidden">Loading...</span>
                        </div>
                        Loading...
                      </td>
                    </tr>
                  ) : pengajuanOTData.length > 0 ? (
                    pengajuanOTData.map((item, index) => (
                      <tr key={index}>
                        <td align="center">
                          <Button
                            type="actionTable2"
                            indexData={index}
                            isLoading={isLoadingAction[item.id]}
                            onDelete={() => {
                              if (accessMenu.delete) {
                                handleDelete(item.id);
                              } else {
                                setAlertPage({
                                  status: true,
                                  color: "danger",
                                  message: "You don't have access to delete",
                                  subMessage: "",
                                });
                              }
                            }}
                          >
                            <i className="bi bi-three-dots" />
                          </Button>
                        </td>
                        <td align="center">{index + 1}</td>
                        <td align="center">
                          {item.sub_department.nama_sub_department?.toUpperCase()}
                        </td>
                        <td align="left">
                          {item.pengajuan_overtime_pegawai.map((e) => (
                            <React.Fragment key={e.pegawai.id}>
                              * {e.pegawai.nama?.toUpperCase()}
                              <br />
                            </React.Fragment>
                          ))}
                        </td>
                        <td align="center" className="text-nowrap">
                          {/* "Selasa, 1 Desember 2026" → 2 baris supaya kolom APPROVAL lebih lebar */}
                          {new Date(item.tanggal)
                            .toLocaleString("id-ID", DisplayFullDate)
                            .replaceAll(".", ":")
                            .split(", ")
                            .map((part, i) => (
                              <React.Fragment key={i}>
                                {i > 0 && <br />}
                                {part}
                              </React.Fragment>
                            ))}
                        </td>
                        <td align="center" className="text-nowrap">
                          {new Date(item.jam_from)
                            .toLocaleString("id-ID", DisplayHour)
                            .replaceAll(".", ":")}
                          <br />
                          {new Date(item.jam_to)
                            .toLocaleString("id-ID", DisplayHour)
                            .replaceAll(".", ":")}
                        </td>
                        <td align="left">{item.job_desc?.toUpperCase()}</td>
                        <td align="left">{item.remark?.toUpperCase()}</td>
                        <td align="left">
                          {item.pengajuan_overtime_approval.map((step) => {
                            const status =
                              STATUS_APPROVAL_OVERTIME[step.status] ||
                              STATUS_APPROVAL_OVERTIME[0];

                            return (
                              <div
                                key={step.id}
                                className="d-flex align-items-center gap-2 mb-1"
                              >
                                <span
                                  className={`badge bg-${status.color} flex-shrink-0`}
                                  style={{ minWidth: 70 }}
                                >
                                  {/* Kolom sempit: "MENUNGGU APPROVAL" disingkat */}
                                  {step.status === 0 ? "MENUNGGU" : status.label}
                                </span>
                                <small className="flex-grow-1">
                                  {step.role_label?.toUpperCase()}
                                  {step.is_final && " (FINAL)"}
                                  <br />
                                  {step.approver_pegawai.nama?.toUpperCase()}
                                  {step.is_bypass && (
                                    <>
                                      <br />
                                      <span className="text-danger">
                                        BYPASS
                                        {step.acted_user?.name &&
                                          ` OLEH ${step.acted_user.name.toUpperCase()}`}
                                      </span>
                                    </>
                                  )}
                                </small>
                                <div className="btn-group btn-group-sm flex-shrink-0">
                                  {/* Hijau = WA terakhir terkirim, merah = belum pernah terkirim */}
                                  {canResend && step.status === 0 && (
                                    <button
                                      className={`btn ${
                                        step.notified_at
                                          ? "btn-outline-success"
                                          : "btn-outline-danger"
                                      }`}
                                      type="button"
                                      title={`Kirim ulang WA ${step.role_label}${
                                        step.notified_at
                                          ? ` (terakhir terkirim ${new Date(
                                              step.notified_at
                                            )
                                              .toLocaleString("id-ID", {
                                                ...DisplayHour,
                                                day: "2-digit",
                                                month: "2-digit",
                                                timeZone: "UTC",
                                              })
                                              .replaceAll(".", ":")})`
                                          : " (WA belum terkirim)"
                                      }`}
                                      disabled={isResending[step.id]}
                                      onClick={() => handleResend(step)}
                                    >
                                      {isResending[step.id] ? (
                                        <span
                                          className="spinner-border spinner-border-sm"
                                          role="status"
                                          aria-hidden="true"
                                        ></span>
                                      ) : (
                                        <i className="bi bi-whatsapp" />
                                      )}
                                    </button>
                                  )}
                                  {isAdmin && step.status === 0 && (
                                    <button
                                      className="btn btn-outline-warning"
                                      type="button"
                                      title={`Bypass ${step.role_label}`}
                                      onClick={() =>
                                        setBypassData({ pengajuan: item, step })
                                      }
                                    >
                                      <i className="bi bi-shield-check" />
                                    </button>
                                  )}
                                  {isAdmin && step.uuid && (
                                    <button
                                      className="btn btn-outline-primary"
                                      type="button"
                                      title={`Copy link ${step.role_label}`}
                                      onClick={() => handleCopyLink(step.uuid!)}
                                    >
                                      <i className="bi bi-link-45deg" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                          {/* Alur lama: Accept / Reject dari menu + link lama */}
                          {item.pengajuan_overtime_approval.length === 0 &&
                            (accessMenu.update || item.approval) &&
                            (isLoadingAction[item.id] ? (
                              <div className="d-grid gap-2">
                                <span
                                  className="spinner-border spinner-border-sm me-2"
                                  role="status"
                                  aria-hidden="true"
                                ></span>
                                LOADING ...
                              </div>
                            ) : (
                              <div className="d-grid gap-2">
                                <button
                                  className="btn btn-success btn-sm"
                                  type="button"
                                  onClick={() => handleApproval(item.id, 1)}
                                >
                                  Accept
                                </button>
                                <button
                                  className="btn btn-danger btn-sm"
                                  type="button"
                                  onClick={() => handleApproval(item.id, 2)}
                                >
                                  Reject
                                </button>
                              </div>
                            ))}
                          {isAdmin && item.uuid && (
                            <div className="d-grid mt-2">
                              <button
                                className="btn btn-outline-primary btn-sm"
                                type="button"
                                onClick={() => handleCopyLink(item.uuid!)}
                              >
                                Copy Link
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={9} align="center">
                        No data available
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <Pagination
                currentPage={1}
                totalPage={1}
                maxPagination={1}
                setCurrentPage={() => {}}
              />
            </div>
          </div>
        </div>
      </div>

      {isCreateOpen && (
        <OTPengajuanCreate
          isOpen={isCreateOpen}
          onClose={() => {
            setIsCreateOpen(false);
            fetchData("", filter);
          }}
          departmentData={accessDepartment}
          subDepartmentData={accessSubDepartment}
        />
      )}

      {isAdmin && bypassData && (
        <OTPengajuanBypass
          pengajuan={bypassData.pengajuan}
          step={bypassData.step}
          onClose={() => setBypassData(null)}
          onSuccess={(message) => {
            setBypassData(null);
            setAlertPage({
              status: true,
              color: "success",
              message: "Success",
              subMessage: message,
            });
            fetchData(debouncedSearchTerm, filter);
          }}
        />
      )}
    </>
  );
}
