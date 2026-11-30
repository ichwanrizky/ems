"use client";
import {
  AccessDepartmentProps,
  AccessSubDepartmentProps,
  isLoadingProps,
  RekapHasilOtProps,
  RekapHasilOtSummaryProps,
} from "@/types";
import FilterSection from "@/components/FilterSection";
import FilterDept from "@/components/FilterDept";
import React, { useEffect, useState } from "react";
import { getRekapHasilOt } from "../_libs/action";
import Alert from "@/components/Alert";
import Pagination from "@/components/Pagination";
import { DisplayFullDate } from "@/libs/DisplayDate";
import { STATUS_HASIL_KERJA, StatusHasilKerja } from "@/libs/AlurOvertime";
import * as XLSX from "xlsx";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import styles from "@/styles/styles.module.css";

type Props = {
  accessDepartment: AccessDepartmentProps;
  accessSubDepartment: AccessSubDepartmentProps;
};

type FilterProps = {
  department: string | number;
  sub_department: string | number;
  startDate: Date | null;
  endDate: Date | null;
  status_hasil: "" | StatusHasilKerja;
};

const SUMMARY_KOSONG: RekapHasilOtSummaryProps = {
  total: 0,
  total_pegawai: 0,
  sudah: 0,
  belum: 0,
  lewat: 0,
};

const JAM_FORMAT: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
};

// Tanggal lokal dari DatePicker → "YYYY-MM-DD".
const toTanggalString = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(date.getDate()).padStart(2, "0")}`;

// Nilai DB dalam konvensi app (WIB disimpan sebagai UTC).
const displayTanggal = (date: Date) =>
  new Date(date).toLocaleString("id-ID", DisplayFullDate);
const displayJam = (date: Date) =>
  new Date(date).toLocaleString("id-ID", JAM_FORMAT).replaceAll(".", ":");
const displayTanggalJam = (date: Date) =>
  `${displayTanggal(date)} ${displayJam(date)}`;

export default function OTRekapHasilView(props: Props) {
  const { accessDepartment, accessSubDepartment } = props;

  const [currentPage, setCurrentPage] = useState(1 as number);
  const [totalData, setTotalData] = useState(0 as number);
  const [summary, setSummary] = useState(SUMMARY_KOSONG);

  // Tanggal default diisi setelah mount (hindari beda tanggal server/client).
  const [ready, setReady] = useState(false);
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

  const [filter, setFilter] = useState<FilterProps>({
    department: accessDepartment[0].department.id?.toString() || "",
    sub_department: "",
    startDate: null,
    endDate: null,
    status_hasil: "",
  });
  const [selectedSubDepartment, setSelectedSubDepartment] = useState(
    accessSubDepartment.filter(
      (item) =>
        item.sub_department.department_id === accessDepartment[0].department.id
    ) as AccessSubDepartmentProps
  );

  const [rekapData, setRekapData] = useState([] as RekapHasilOtProps[]);

  // Default: awal bulan ini s/d hari ini.
  useEffect(() => {
    const today = new Date();
    setFilter((prev) => ({
      ...prev,
      startDate: new Date(today.getFullYear(), today.getMonth(), 1),
      endDate: today,
    }));
    setReady(true);
  }, []);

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
      setCurrentPage(1);
    }, 500);

    return () => clearTimeout(handler);
  }, [searchTerm]);

  useEffect(() => {
    if (!ready) return;
    if (filter.startDate && filter.endDate) {
      fetchData(debouncedSearchTerm, filter, currentPage);
    } else {
      setLoadingPage(false);
    }
  }, [ready, debouncedSearchTerm, filter, currentPage]);

  const toRequestFilter = (filter: FilterProps) => ({
    department: filter.department,
    sub_department: filter.sub_department,
    startDate: toTanggalString(filter.startDate!),
    endDate: toTanggalString(filter.endDate!),
    status_hasil: filter.status_hasil,
  });

  const fetchData = async (
    search: string,
    filter: FilterProps,
    currentPage: number
  ) => {
    setLoadingPage(true);
    try {
      const result = await getRekapHasilOt(
        search,
        toRequestFilter(filter),
        currentPage
      );
      if (result.status) {
        setRekapData(result.data);
        setTotalData(result.total_data);
        setSummary(result.summary);
      } else {
        setRekapData([]);
        setTotalData(0);
        setSummary(SUMMARY_KOSONG);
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

  // Ganti filter selalu kembali ke halaman 1.
  const updateFilter = (patch: Partial<FilterProps>) => {
    setFilter((prev) => ({ ...prev, ...patch }));
    setCurrentPage(1);
  };

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(e.target.value);
  };

  const handleDateChange = (dates: [Date | null, Date | null]) => {
    const [start, end] = dates;
    updateFilter({ startDate: start, endDate: end });
  };

  const exportToExcel = async () => {
    if (!filter.startDate || !filter.endDate) return;
    if (!confirm("Export Excel this data?")) return;

    setIsLoadingAction({ ...isLoadingAction, [0]: true });
    try {
      // Semua data sesuai filter (tanpa pagination).
      const result = await getRekapHasilOt(
        debouncedSearchTerm,
        toRequestFilter(filter)
      );
      if (!result.status) {
        setAlertPage({
          status: true,
          color: "danger",
          message: "Failed",
          subMessage: result.message,
        });
        return;
      }

      const header = [
        "NO",
        "TANGGAL",
        "JAM",
        "DEPT.",
        "SUB DEPT.",
        "JUMLAH PEGAWAI",
        "NAMA PEGAWAI",
        "JOB DESK",
        "REMARK",
        "HASIL KERJA",
        "DIISI PADA",
        "STATUS",
        "BATAS ISI",
        "DIAJUKAN OLEH",
      ];
      const rows = result.data.map((item, index) => [
        index + 1,
        displayTanggal(item.tanggal),
        `${displayJam(item.jam_from)} - ${displayJam(item.jam_to)}`,
        item.department.nama_department?.toUpperCase() || "",
        item.sub_department.nama_sub_department?.toUpperCase() || "",
        item.pengajuan_overtime_pegawai.length,
        item.pengajuan_overtime_pegawai
          .map((e) => e.pegawai.nama?.toUpperCase())
          .join(", "),
        item.job_desc?.toUpperCase() || "",
        item.remark?.toUpperCase() || "",
        item.hasil_kerja || "",
        item.hasil_kerja_at ? displayTanggalJam(item.hasil_kerja_at) : "",
        STATUS_HASIL_KERJA[item.status_hasil].label,
        displayTanggalJam(item.batas_isi),
        item.created_user?.name?.toUpperCase() || "",
      ]);

      const worksheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
      worksheet["!cols"] = header.map((title, col) => ({
        wch: Math.min(
          60,
          Math.max(
            title.length,
            ...rows.map((row) => String(row[col] ?? "").length)
          )
        ),
      }));
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Rekap Hasil OT");
      XLSX.writeFile(
        workbook,
        `REKAP HASIL KERJA OT ${toTanggalString(
          filter.startDate
        )} - ${toTanggalString(filter.endDate)}.xlsx`
      );
    } catch (error) {
      setAlertPage({
        status: true,
        color: "danger",
        message: "Error",
        subMessage: "Something went wrong, please refresh and try again",
      });
    } finally {
      setIsLoadingAction({ ...isLoadingAction, [0]: false });
    }
  };

  const persenSudah =
    summary.total > 0 ? Math.round((summary.sudah / summary.total) * 100) : 0;

  // Klik kartu = filter status hasil kerja.
  const summaryCards: {
    key: "" | StatusHasilKerja;
    label: string;
    color: string;
    value: number;
    note: string;
  }[] = [
    {
      key: "",
      label: "OT DISETUJUI",
      color: "primary",
      value: summary.total,
      note: `${summary.total_pegawai} pegawai`,
    },
    {
      key: "SUDAH",
      label: STATUS_HASIL_KERJA.SUDAH.label,
      color: STATUS_HASIL_KERJA.SUDAH.color,
      value: summary.sudah,
      note: `${persenSudah}% dari OT disetujui`,
    },
    {
      key: "BELUM",
      label: STATUS_HASIL_KERJA.BELUM.label,
      color: STATUS_HASIL_KERJA.BELUM.color,
      value: summary.belum,
      note: "Masih dalam batas waktu isi",
    },
    {
      key: "LEWAT",
      label: STATUS_HASIL_KERJA.LEWAT.label,
      color: STATUS_HASIL_KERJA.LEWAT.color,
      value: summary.lewat,
      note: "Lewat batas waktu isi",
    },
  ];

  const maxPagination = 5;
  const itemPerPage = 10;
  const totalPage = Math.ceil(totalData / itemPerPage);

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
              onChange={(val) => {
                updateFilter({ department: val, sub_department: "" });
                setSelectedSubDepartment(
                  val
                    ? (accessSubDepartment.filter(
                        (item) =>
                          item.sub_department.department_id === Number(val)
                      ) as AccessSubDepartmentProps)
                    : []
                );
              }}
            />

            <FilterDept
              options={selectedSubDepartment?.map((item) => ({
                value: item.sub_department.id,
                label: item.sub_department.nama_sub_department,
              }))}
              value={filter.sub_department}
              onChange={(val) => updateFilter({ sub_department: val })}
            />

            <DatePicker
              autoComplete="off"
              dropdownMode="select"
              wrapperClassName={styles.datePicker}
              className="form-select me-2"
              scrollableYearDropdown
              dateFormat={"yyyy-MM-dd"}
              showMonthDropdown
              showYearDropdown
              selected={filter.startDate}
              onChange={handleDateChange}
              startDate={filter.startDate}
              endDate={filter.endDate}
              selectsRange
              placeholderText="Rentang tanggal"
              onKeyDown={(e) => {
                e.preventDefault();
              }}
            />

            <select
              className="form-select me-2"
              value={filter.status_hasil}
              onChange={(e) =>
                updateFilter({
                  status_hasil: e.target.value as FilterProps["status_hasil"],
                })
              }
            >
              <option value="">-- STATUS HASIL --</option>
              {(Object.keys(STATUS_HASIL_KERJA) as StatusHasilKerja[]).map(
                (key) => (
                  <option value={key} key={key}>
                    {STATUS_HASIL_KERJA[key].label}
                  </option>
                )
              )}
            </select>
          </div>
        </div>

        <div className="col-auto">
          <div className="d-flex align-items-center gap-2 justify-content-lg-end">
            {totalData > 0 &&
              (isLoadingAction[0] ? (
                <button type="button" className="btn btn-success" disabled>
                  <span
                    className="spinner-border spinner-border-sm me-2"
                    role="status"
                    aria-hidden="true"
                  ></span>
                  LOADING ...
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-success"
                  onClick={() => exportToExcel()}
                >
                  EXPORT EXCEL
                </button>
              ))}
          </div>
        </div>
      </div>

      <div className="row g-3 mt-1">
        {summaryCards.map((card) => {
          const active = filter.status_hasil === card.key;
          return (
            <div className="col-6 col-lg-3" key={card.label}>
              <div
                role="button"
                className={`card rounded-4 mb-0 h-100 border-start border-4 border-${
                  card.color
                } ${active ? "shadow" : "shadow-none"}`}
                onClick={() => updateFilter({ status_hasil: card.key })}
              >
                <div className="card-body py-3">
                  <div className="small fw-bold text-muted">{card.label}</div>
                  <div className={`fs-3 fw-bold text-${card.color}`}>
                    {card.value}
                  </div>
                  <div className="small text-muted">{card.note}</div>
                </div>
              </div>
            </div>
          );
        })}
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
                    <th style={{ width: "1%" }}>NO</th>
                    <th style={{ width: "12%" }}>TANGGAL</th>
                    <th style={{ width: "5%" }}>JAM</th>
                    <th style={{ width: "10%" }}>SUB DEPT.</th>
                    <th style={{ width: "15%" }}>NAMA</th>
                    <th style={{ width: "12%" }}>JOB DESK</th>
                    <th>HASIL KERJA</th>
                    <th style={{ width: "10%" }}>STATUS</th>
                    <th style={{ width: "10%" }}>DIAJUKAN OLEH</th>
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
                  ) : rekapData.length > 0 ? (
                    rekapData.map((item) => {
                      const status = STATUS_HASIL_KERJA[item.status_hasil];
                      return (
                        <tr key={item.id}>
                          <td align="center">{item.number}</td>
                          <td align="center" className="text-nowrap">
                            {displayTanggal(item.tanggal)}
                          </td>
                          <td align="center" className="text-nowrap">
                            {displayJam(item.jam_from)}
                            <br />
                            {displayJam(item.jam_to)}
                          </td>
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
                          <td align="left" style={{ whiteSpace: "normal" }}>
                            {item.job_desc?.toUpperCase()}
                            {item.remark && (
                              <div className="small text-muted">
                                {item.remark.toUpperCase()}
                              </div>
                            )}
                          </td>
                          <td
                            align="left"
                            style={{ whiteSpace: "pre-wrap", minWidth: 250 }}
                          >
                            {item.hasil_kerja ? (
                              <>
                                {item.hasil_kerja}
                                {item.hasil_kerja_at && (
                                  <div className="small text-muted mt-1">
                                    Diisi{" "}
                                    {displayTanggalJam(item.hasil_kerja_at)}
                                  </div>
                                )}
                              </>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td align="center">
                            <span className={`badge bg-${status.color}`}>
                              {status.label}
                            </span>
                            {item.status_hasil === "BELUM" && (
                              <div className="small text-muted mt-1">
                                Batas {displayTanggalJam(item.batas_isi)}
                              </div>
                            )}
                          </td>
                          <td align="center">
                            {item.created_user?.name?.toUpperCase() || "-"}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={9} align="center">
                        {filter.startDate && filter.endDate
                          ? "No data available"
                          : "Pilih rentang tanggal"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <Pagination
                currentPage={currentPage}
                totalPage={totalPage}
                maxPagination={maxPagination}
                setCurrentPage={setCurrentPage}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
