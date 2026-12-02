"use client";
import Alert from "@/components/Alert";
import {
  AccessProps,
  AntrianWhatsAppProps,
  ItemAntrianWhatsAppProps,
  StatusAntrianWhatsApp,
} from "@/types";
import React, { useEffect, useRef, useState } from "react";
import { batalkanAntrianWa, getAntrianWa } from "../_libs/action";
import AntrianWaEdit from "./AntrianWaEdit";

type Props = {
  accessMenu: AccessProps;
};

// Interval auto refresh monitoring.
const REFRESH_MS = 5000;

const STATUS_BADGE: Record<StatusAntrianWhatsApp, string> = {
  MENUNGGU: "warning",
  MENGIRIM: "primary",
  TERKIRIM: "success",
  GAGAL: "danger",
  DIBATALKAN: "secondary",
};

const formatWaktu = (ms: number | null) =>
  ms
    ? new Date(ms)
        .toLocaleString("id-ID", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZone: "Asia/Jakarta",
        })
        .replaceAll(".", ":")
    : "-";

export default function AntrianWaView(props: Props) {
  const { accessMenu } = props;

  const [loadingPage, setLoadingPage] = useState(true);
  const [alertPage, setAlertPage] = useState({
    status: false,
    color: "",
    message: "",
    subMessage: "",
  });

  const [antrianData, setAntrianData] = useState<AntrianWhatsAppProps | null>(
    null
  );
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [filterStatus, setFilterStatus] = useState<
    StatusAntrianWhatsApp | ""
  >("");
  const [isCanceling, setIsCanceling] = useState<
    Record<string, boolean | undefined>
  >({});
  const [itemEdit, setItemEdit] = useState<ItemAntrianWhatsAppProps | null>(
    null
  );

  // Cegah request menumpuk kalau server lambat.
  const isFetching = useRef(false);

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
    fetchData(true);
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => fetchData(false), REFRESH_MS);
    return () => clearInterval(timer);
  }, [autoRefresh]);

  const fetchData = async (showLoading: boolean) => {
    if (isFetching.current) return;
    isFetching.current = true;
    if (showLoading) setLoadingPage(true);
    try {
      const result = await getAntrianWa();
      if (result.status) {
        setAntrianData(result.data);
      } else {
        setAutoRefresh(false);
        setAlertPage({
          status: true,
          color: "danger",
          message: "Failed",
          subMessage: result.message,
        });
      }
    } catch (error) {
      setAutoRefresh(false);
      setAlertPage({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
    } finally {
      isFetching.current = false;
      setLoadingPage(false);
    }
  };

  const handleBatalkan = async (item: ItemAntrianWhatsAppProps | null) => {
    const jumlahMenunggu =
      antrianData?.daftar.filter((i) => i.status === "MENUNGGU").length || 0;
    if (
      !confirm(
        item
          ? `Batalkan WA ke ${item.penerima} (${item.jenis})?`
          : `Batalkan semua ${jumlahMenunggu} WA yang masih menunggu?\n\nWA approval yang dibatalkan tetap bertombol merah di menu Pengajuan OT dan bisa dikirim ulang nanti.`
      )
    )
      return;

    const key = item ? String(item.id) : "semua";
    setIsCanceling((prev) => ({ ...prev, [key]: true }));
    try {
      const result = await batalkanAntrianWa(item ? item.id : null);
      setAlertPage({
        status: true,
        color: result.status ? "success" : "danger",
        message: result.status ? "Success" : "Failed",
        subMessage: result.message,
      });
      fetchData(false);
    } catch (error) {
      setAlertPage({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
    } finally {
      setIsCanceling((prev) => ({ ...prev, [key]: false }));
    }
  };

  const daftar = (antrianData?.daftar || []).filter(
    (item) => !filterStatus || item.status === filterStatus
  );
  const jumlahMenunggu =
    antrianData?.daftar.filter(
      (item) => item.status === "MENUNGGU" || item.status === "MENGIRIM"
    ).length || 0;

  return (
    <>
      <div className="row g-3 align-items-center">
        <div className="col-auto">
          <select
            className="form-select"
            value={filterStatus}
            onChange={(e) =>
              setFilterStatus(e.target.value as StatusAntrianWhatsApp | "")
            }
          >
            <option value="">SEMUA STATUS</option>
            {Object.keys(STATUS_BADGE).map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div className="col-auto">
          <div className="form-check form-switch mb-0">
            <input
              className="form-check-input"
              type="checkbox"
              id="autoRefreshAntrianWa"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            <label
              className="form-check-label"
              htmlFor="autoRefreshAntrianWa"
            >
              Auto refresh ({REFRESH_MS / 1000} detik)
            </label>
          </div>
        </div>

        <div className="col-auto flex-grow-1"></div>

        <div className="col-auto">
          <div className="d-flex align-items-center gap-2">
            {accessMenu.delete &&
              (antrianData?.daftar.some((item) => item.status === "MENUNGGU") ??
                false) && (
                <button
                  className="btn btn-outline-danger px-3"
                  type="button"
                  disabled={isCanceling.semua}
                  onClick={() => handleBatalkan(null)}
                >
                  <i className="bi bi-x-circle me-2" />
                  BATALKAN SEMUA YANG MENUNGGU
                </button>
              )}
            <button
              className="btn btn-outline-primary px-3"
              type="button"
              onClick={() => fetchData(true)}
            >
              <i className="bi bi-arrow-clockwise me-2" />
              REFRESH
            </button>
          </div>
        </div>
      </div>

      {antrianData && (
        <div className="d-flex flex-wrap align-items-center gap-2 mt-3">
          {antrianData.aktif ? (
            <span className="badge bg-success">WA AKTIF</span>
          ) : (
            <span
              className="badge bg-danger"
              title="WA_API_URL / WA_API_AUTH kosong di .env server"
            >
              WA NONAKTIF
            </span>
          )}
          <span className="badge bg-warning">
            DALAM ANTRIAN: {jumlahMenunggu}
          </span>
          <span className="badge bg-success">
            TERKIRIM: {antrianData.total.terkirim}
          </span>
          <span className="badge bg-danger">
            GAGAL: {antrianData.total.gagal}
          </span>
          <span className="badge bg-secondary">
            DIBATALKAN: {antrianData.total.dibatalkan}
          </span>
          <small className="text-muted">
            Total sejak server start {formatWaktu(antrianData.mulai_at)}. Jeda{" "}
            {antrianData.jeda_min_detik}–{antrianData.jeda_max_detik} detik
            antar pesan. Riwayat 100 pesan terakhir, hilang kalau server
            restart.
          </small>
        </div>
      )}

      <div className="card mt-3">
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
                    <th style={{ width: "8%" }}>STATUS</th>
                    <th style={{ width: "14%" }}>JENIS</th>
                    <th style={{ width: "16%" }}>PENERIMA</th>
                    <th style={{ width: "10%" }}>NO WA</th>
                    <th>PESAN</th>
                    <th style={{ width: "9%" }}>MASUK</th>
                    <th style={{ width: "9%" }}>SELESAI</th>
                    <th style={{ width: "15%" }}>KETERANGAN</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingPage ? (
                    <tr>
                      <td colSpan={10} align="center">
                        <div
                          className="spinner-border spinner-border-sm me-2"
                          role="status"
                        >
                          <span className="visually-hidden">Loading...</span>
                        </div>
                        Loading...
                      </td>
                    </tr>
                  ) : daftar.length > 0 ? (
                    daftar.map((item, index) => (
                      <tr key={item.id}>
                        <td align="center">
                          {accessMenu.delete && item.status === "MENUNGGU" && (
                            <button
                              className="btn btn-sm btn-outline-danger"
                              type="button"
                              title="Batalkan pesan ini"
                              disabled={isCanceling[String(item.id)]}
                              onClick={() => handleBatalkan(item)}
                            >
                              <i className="bi bi-x-lg" />
                            </button>
                          )}
                        </td>
                        <td align="center">{index + 1}</td>
                        <td align="center">
                          <span
                            className={`badge bg-${STATUS_BADGE[item.status]}`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td>
                          <small>{item.jenis}</small>
                        </td>
                        <td>{item.penerima?.toUpperCase()}</td>
                        <td>
                          <div className="d-flex align-items-center gap-2">
                            <span>{item.phone || "-"}</span>
                            {/* Yang sedang dikirim / sudah terkirim tidak perlu diubah. */}
                            {accessMenu.update &&
                              item.sumber &&
                              item.status !== "MENGIRIM" &&
                              item.status !== "TERKIRIM" && (
                                <button
                                  className="btn btn-sm btn-outline-primary"
                                  type="button"
                                  title="Edit nomor WA penerima"
                                  onClick={() => setItemEdit(item)}
                                >
                                  <i className="bi bi-pencil" />
                                </button>
                              )}
                          </div>
                        </td>
                        <td style={{ whiteSpace: "normal", minWidth: 220 }}>
                          <details>
                            <summary>
                              <small>{item.judul}</small>
                            </summary>
                            <pre
                              className="mt-2 mb-0 p-2 bg-light border rounded"
                              style={{
                                whiteSpace: "pre-wrap",
                                maxHeight: 300,
                                overflowY: "auto",
                                fontSize: 12,
                              }}
                            >
                              {item.pesan}
                            </pre>
                          </details>
                        </td>
                        <td>
                          <small>{formatWaktu(item.masuk_at)}</small>
                        </td>
                        <td>
                          <small>
                            {item.selesai_at
                              ? formatWaktu(item.selesai_at)
                              : item.jadwal_at
                              ? `jadwal ${formatWaktu(item.jadwal_at)}`
                              : "-"}
                          </small>
                        </td>
                        <td style={{ whiteSpace: "normal" }}>
                          <small
                            className={
                              item.status === "GAGAL" ? "text-danger" : ""
                            }
                          >
                            {item.keterangan || "-"}
                          </small>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={10} align="center">
                        {filterStatus
                          ? `Tidak ada pesan berstatus ${filterStatus}`
                          : "Antrian kosong, belum ada WA sejak server start"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {itemEdit && (
        <AntrianWaEdit
          itemEdit={itemEdit}
          onClose={() => setItemEdit(null)}
          onSuccess={(message) => {
            setItemEdit(null);
            setAlertPage({
              status: true,
              color: "success",
              message: "Success",
              subMessage: message,
            });
            fetchData(false);
          }}
        />
      )}
    </>
  );
}
