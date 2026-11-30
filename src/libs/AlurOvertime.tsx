/**
 * Alur approval pengajuan OT (lihat _flow-notification-ot/FLOW_OT.md).
 *
 * Alur ditentukan otomatis saat submit (determineAlurOvertime di
 * ApprovalOvertime.tsx) dari sub_department.kategori_ot + role pengaju:
 *   PRODUCTION + role LEADER PRODUCTION → PRODUCTION_LEADER
 *   PRODUCTION + selain leader          → STAFF_PRODUCTION (termasuk material handling)
 *   PROJECT                             → PROJECT
 *   OFFICE + pengaju = HR Officer       → HR_OFFICER (tidak approve pengajuan sendiri)
 *   OFFICE + selain itu                 → OFFICE (HR staff, driver, accounting, dll.)
 *
 * Tiap alur = urutan role approver. Semua approver dinotif paralel saat
 * submit. Step terakhir = step final: keputusan di step ini yang menentukan
 * status akhir pengajuan, step lain hanya rekomendasi.
 *
 * Data orang per role (pegawai, label, no WA) dibaca dari tabel
 * approver_overtime, diatur di menu Config → APPROVER OT (lihat
 * ApprovalOvertime.tsx). File ini hanya berisi konstanta, jadi aman diimport
 * dari client component.
 */

// Pilihan kategori di menu Config → Sub Department.
export const KATEGORI_OT_SUB_DEPARTMENT = [
  { value: "PRODUCTION", label: "PRODUCTION" },
  { value: "PROJECT", label: "PROJECT" },
  { value: "OFFICE", label: "OFFICE" },
];

// Pengaju dianggap leader produksi kalau role-nya mengandung teks ini
// (roles.role_name, mis. "LEADER PRODUCTION - PJ").
export const isLeaderProduction = (roleName: string | null | undefined) =>
  (roleName || "").toUpperCase().includes("LEADER PRODUCTION");

export type RoleApproverOvertime =
  | "SPV"
  | "HR_OFFICER"
  | "OPS_MANAGER"
  | "GM"
  | "DIRECTOR";

// Urutan tampil di menu Config → APPROVER OT.
export const ROLE_APPROVER_OVERTIME: RoleApproverOvertime[] = [
  "SPV",
  "HR_OFFICER",
  "OPS_MANAGER",
  "GM",
  "DIRECTOR",
];

// Label default role (kalau label di tabel approver_overtime kosong).
export const ROLE_APPROVER_OVERTIME_LABEL: Record<RoleApproverOvertime, string> =
  {
    SPV: "Supervisor",
    HR_OFFICER: "HR Officer",
    OPS_MANAGER: "Operational Manager",
    GM: "General Manager",
    DIRECTOR: "Director",
  };

export const ALUR_OVERTIME: {
  key: string;
  label: string;
  steps: RoleApproverOvertime[];
}[] = [
  {
    key: "PRODUCTION_LEADER",
    label: "Production Leader",
    steps: ["SPV", "GM", "DIRECTOR"],
  },
  {
    key: "STAFF_PRODUCTION",
    label: "Staff Production",
    steps: ["GM", "DIRECTOR"],
  },
  {
    key: "PROJECT",
    label: "Project",
    steps: ["OPS_MANAGER", "GM", "DIRECTOR"],
  },
  {
    key: "OFFICE",
    label: "Office",
    steps: ["HR_OFFICER", "GM", "DIRECTOR"],
  },
  { key: "HR_OFFICER", label: "HR Officer", steps: ["GM", "DIRECTOR"] },
];

export const getAlurOvertime = (key: string | null | undefined) =>
  ALUR_OVERTIME.find((item) => item.key === key);

/**
 * Alur multi-approver berlaku untuk OT bertanggal mulai tanggal ini. OT
 * bertanggal sebelumnya tetap alur lama: tanpa baris
 * pengajuan_overtime_approval, WA link lama ke Director, dan Accept / Reject
 * langsung dari menu Pengajuan OT. Di tempat lain "alur lama" dikenali dari
 * pengajuan yang tidak punya baris approval.
 */
export const TANGGAL_MULAI_ALUR_MULTI_APPROVAL = "2026-12-01";

// tanggal = pengajuan_overtime.tanggal (tanggal WIB disimpan sebagai UTC 00:00).
export const isAlurLamaOvertime = (tanggal: Date) =>
  new Date(tanggal).getTime() <
  new Date(`${TANGGAL_MULAI_ALUR_MULTI_APPROVAL}T00:00:00Z`).getTime();

// Hasil kerja OT bisa diisi / diubah sampai sekian jam setelah jam OT
// selesai; setelah itu terkunci (link /hasil-ot terbuka tanpa login).
export const BATAS_UBAH_HASIL_KERJA_JAM = 24;

const MS_PER_MENIT = 60 * 1000;
const MS_PER_HARI = 24 * 60 * MS_PER_MENIT;

/**
 * Batas isi hasil kerja = tanggal OT + jam_to + BATAS_UBAH_HASIL_KERJA_JAM.
 * Semua nilai dalam konvensi app: WIB disimpan sebagai UTC (bandingkan dengan
 * DateNowFormat(), tampilkan dengan timeZone "UTC"). Kalau jam_to <= jam_from,
 * OT dianggap lewat tengah malam (selesai keesokan harinya).
 */
export const getBatasIsiHasilKerja = (ot: {
  tanggal: Date;
  jam_from: Date;
  jam_to: Date;
}) => {
  const tanggal = new Date(ot.tanggal);
  const from = new Date(ot.jam_from);
  const to = new Date(ot.jam_to);

  const menitFrom = from.getUTCHours() * 60 + from.getUTCMinutes();
  const menitTo = to.getUTCHours() * 60 + to.getUTCMinutes();

  const selesaiOt =
    Date.UTC(
      tanggal.getUTCFullYear(),
      tanggal.getUTCMonth(),
      tanggal.getUTCDate()
    ) +
    menitTo * MS_PER_MENIT +
    (menitTo <= menitFrom ? MS_PER_HARI : 0);

  return new Date(selesaiOt + BATAS_UBAH_HASIL_KERJA_JAM * 60 * MS_PER_MENIT);
};

// Status isi hasil kerja untuk OT yang sudah disetujui (menu Rekap Hasil OT).
export type StatusHasilKerja = "SUDAH" | "BELUM" | "LEWAT";

export const STATUS_HASIL_KERJA: Record<
  StatusHasilKerja,
  { label: string; color: string }
> = {
  SUDAH: { label: "SUDAH DIISI", color: "success" },
  // Masih dalam batas waktu isi.
  BELUM: { label: "BELUM DIISI", color: "warning" },
  // Batas waktu lewat dan tidak pernah diisi.
  LEWAT: { label: "TIDAK DIISI", color: "danger" },
};

// now = DateNowFormat() (WIB disimpan sebagai UTC).
export const getStatusHasilKerja = (
  ot: {
    tanggal: Date;
    jam_from: Date;
    jam_to: Date;
    hasil_kerja: string | null;
  },
  now: Date
): StatusHasilKerja => {
  if (ot.hasil_kerja) return "SUDAH";
  return now.getTime() <= getBatasIsiHasilKerja(ot).getTime()
    ? "BELUM"
    : "LEWAT";
};

// Status per baris pengajuan_overtime_approval.
export const STATUS_APPROVAL_OVERTIME: Record<
  number,
  { label: string; color: string }
> = {
  0: { label: "MENUNGGU APPROVAL", color: "warning" },
  1: { label: "APPROVE", color: "success" },
  2: { label: "REJECT", color: "danger" },
  // Tidak sempat aksi sebelum approver final memutuskan.
  3: { label: "-", color: "secondary" },
};
