import {
  BATAS_UBAH_HASIL_KERJA_JAM,
  getAlurOvertime,
  getBatasIsiHasilKerja,
  isLeaderProduction,
  ROLE_APPROVER_OVERTIME_LABEL,
  RoleApproverOvertime,
} from "@/libs/AlurOvertime";
import { DateNowFormat } from "@/libs/DateFormat";
import { DisplayFullDate } from "@/libs/DisplayDate";
import prisma from "@/libs/Prisma";
import { sendWhatsApp } from "@/libs/WhatsApp";
import { Prisma } from "@prisma/client";

export type ApproverOvertime = {
  urutan: number;
  role: RoleApproverOvertime;
  role_label: string;
  pegawai_id: number;
  nama: string;
  phone: string;
  is_final: boolean;
};

/**
 * Tentukan alur approval otomatis dari kategori sub department pegawai yang
 * di-OT-kan + role pengaju (role dibaca dari DB, bukan session, supaya
 * perubahan role langsung berlaku). Aturan lengkap di AlurOvertime.tsx.
 */
export const determineAlurOvertime = async (
  sub_department_id: number,
  user_id: number
): Promise<{
  status: boolean;
  message: string;
  alur?: string;
}> => {
  const [subDepartment, user] = await Promise.all([
    prisma.sub_department.findUnique({
      select: { nama_sub_department: true, kategori_ot: true },
      where: { id: sub_department_id },
    }),
    prisma.user.findUnique({
      select: { pegawai_id: true, roles: { select: { role_name: true } } },
      where: { id: user_id },
    }),
  ]);

  if (!subDepartment) {
    return { status: false, message: "Sub department tidak ditemukan" };
  }

  switch (subDepartment.kategori_ot) {
    case "PRODUCTION":
      return {
        status: true,
        message: "OK",
        alur: isLeaderProduction(user?.roles?.role_name)
          ? "PRODUCTION_LEADER"
          : "STAFF_PRODUCTION",
      };
    case "PROJECT":
      return { status: true, message: "OK", alur: "PROJECT" };
    case "OFFICE": {
      // HR Officer tidak meng-approve pengajuannya sendiri → langsung GM.
      const hrOfficer = Number(process.env.OT_APPROVER_HR_OFFICER_PEGAWAI_ID);
      return {
        status: true,
        message: "OK",
        alur:
          user?.pegawai_id && user.pegawai_id === hrOfficer
            ? "HR_OFFICER"
            : "OFFICE",
      };
    }
    default:
      return {
        status: false,
        message: `Sub department ${subDepartment.nama_sub_department} belum di-set kategori OT (menu Config → Sub Department)`,
      };
  }
};

/**
 * Susun daftar approver untuk satu alur dari ENV OT_APPROVER_{ROLE}_*:
 *   _PEGAWAI_ID  id di tabel pegawai
 *   _ROLE        label role (tampil di WA / halaman approval)
 *   _PHONE       nomor WA
 *
 * Konfigurasi wajib lengkap: tanpa bypass admin, pengajuan yang approver-nya
 * tidak bisa dihubungi akan menggantung selamanya. Jadi lebih baik submit
 * gagal dengan pesan jelas.
 */
export const resolveApproverOvertime = async (
  alurKey: string
): Promise<{
  status: boolean;
  message: string;
  data?: ApproverOvertime[];
}> => {
  const alur = getAlurOvertime(alurKey);
  if (!alur) {
    return { status: false, message: "Alur approval tidak valid" };
  }

  const steps = alur.steps.map((role, index) => ({
    urutan: index + 1,
    role,
    role_label:
      process.env[`OT_APPROVER_${role}_ROLE`]?.trim() ||
      ROLE_APPROVER_OVERTIME_LABEL[role],
    pegawai_id: Number(process.env[`OT_APPROVER_${role}_PEGAWAI_ID`]),
    phone: process.env[`OT_APPROVER_${role}_PHONE`]?.trim() || "",
    is_final: index === alur.steps.length - 1,
  }));

  const invalid = steps.filter(
    (item) =>
      !Number.isInteger(item.pegawai_id) ||
      item.pegawai_id <= 0 ||
      item.phone.replace(/\D/g, "").length < 10
  );
  if (invalid.length > 0) {
    return {
      status: false,
      message: `Konfigurasi approver OT belum lengkap, cek ENV: ${invalid
        .map((item) => `OT_APPROVER_${item.role}_PEGAWAI_ID / _PHONE`)
        .join(", ")}`,
    };
  }

  const pegawai = await prisma.pegawai.findMany({
    select: { id: true, nama: true },
    where: { id: { in: steps.map((item) => item.pegawai_id) } },
  });

  const missing = steps.filter(
    (item) => !pegawai.some((p) => p.id === item.pegawai_id)
  );
  if (missing.length > 0) {
    return {
      status: false,
      message: `Pegawai approver OT tidak ditemukan, cek ENV: ${missing
        .map((item) => `OT_APPROVER_${item.role}_PEGAWAI_ID=${item.pegawai_id}`)
        .join(", ")}`,
    };
  }

  return {
    status: true,
    message: "OK",
    data: steps.map((item) => ({
      ...item,
      nama: pegawai.find((p) => p.id === item.pegawai_id)?.nama || "",
    })),
  };
};

/**
 * Approve (status 1) / reject (status 2) pengajuan OT secara final.
 * Dipakai untuk pengajuan alur lama (tanpa baris approval): link lama di
 * halaman publik /approval-ot/[uuid] dan Accept / Reject di menu Pengajuan OT.
 *
 * Hanya pengajuan yang masih pending (status 0) yang diproses, supaya
 * approve ganda tidak membuat data overtime dobel.
 */
export const processApprovalOvertime = async (
  id: number,
  status: number,
  approver: { approve_by: number | null; approve_via_link: boolean }
): Promise<{
  status: boolean;
  message: string;
}> => {
  if (status !== 1 && status !== 2) {
    return {
      status: false,
      message: "Invalid approval status",
    };
  }

  const result = await prisma.$transaction((tx) =>
    applyApprovalOvertime(tx, id, status, approver)
  );

  if (!result) {
    return {
      status: false,
      message: "Data already processed or not found",
    };
  }

  return {
    status: true,
    message: "Update data successfully",
  };
};

/**
 * Isi status final pengajuan + generate data overtime, di dalam transaksi
 * yang sudah ada (dipakai juga oleh step final alur multi-approver).
 * Return false kalau pengajuan sudah diproses / tidak ditemukan.
 */
export const applyApprovalOvertime = async (
  tx: Prisma.TransactionClient,
  id: number,
  status: number,
  approver: { approve_by: number | null; approve_via_link: boolean }
): Promise<boolean> => {
  const updateStatus = await tx.pengajuan_overtime.updateMany({
    where: {
      id: id,
      status: 0,
    },
    data: {
      status: status,
      approve_by: approver.approve_by,
      approve_via_link: approver.approve_via_link,
      approve_date: DateNowFormat(),
    },
  });

  if (updateStatus.count === 0) {
    return false;
  }

  if (status === 1) {
    const data = await tx.pengajuan_overtime_pegawai.findMany({
      include: {
        pengajuan_overtime: true,
      },
      where: {
        pengajuan_overtime_id: Number(id),
      },
    });

    await tx.overtime.createMany({
      data: await Promise.all(
        data?.map(async (item: any) => {
          const jam_from = item.pengajuan_overtime.jam_from;
          const jam_to = item.pengajuan_overtime.jam_to;

          const difference = jam_to - jam_from;
          const hours = difference / (1000 * 60 * 60);

          const roundedHours =
            Math.floor(hours) + (hours % 1 >= 0.5 ? 0.5 : 0);

          const checkTanggalMerah = await tx.tanggal_merah_list.findFirst({
            where: {
              tanggal: item.pengajuan_overtime.tanggal,
            },
          });

          let is_holiday;
          let total;

          let newRoundedHours;

          if (checkTanggalMerah) {
            is_holiday = true;

            if (roundedHours >= 5) {
              newRoundedHours = roundedHours - 1;
            } else {
              newRoundedHours = roundedHours;
            }
            total = holiday(newRoundedHours?.toString());
          } else {
            newRoundedHours = roundedHours;
            is_holiday = false;
            total = normalDay(roundedHours?.toString());
          }

          return {
            tanggal: item.pengajuan_overtime.tanggal as Date,
            pegawai_id: Number(item.pegawai_id),
            department_id: Number(item.pengajuan_overtime.department_id),
            jam: newRoundedHours?.toString(),
            total: total,
            is_holiday: is_holiday,
            status: 1,
            bulan: item.pengajuan_overtime.bulan,
            tahun: item.pengajuan_overtime.tahun,
            pengajuan_overtime_id: Number(item.pengajuan_overtime_id),
          };
        })
      ),
    });
  }

  return true;
};

export const SUDAH_DIPUTUSKAN = "Pengajuan ini sudah diputuskan sebelumnya";

// Status baris pengajuan_overtime_approval untuk step yang tidak sempat
// merespon saat step final sudah memutuskan.
const STATUS_DILEWATI = 3;

class SudahDiputuskanError extends Error {}

/**
 * Putuskan satu step approval (1 approve / 2 reject), lewat link WA approver
 * atau bypass ADMINISTRATOR.
 * - Step non-final: hanya mencatat rekomendasi di baris step itu.
 * - Step final: trigger status akhir pengajuan (generate overtime kalau
 *   approve), step lain yang masih pending jadi "dilewati".
 * Return false kalau step / pengajuan sudah diputuskan sebelumnya.
 */
export const decideStepOvertime = async (
  step: { id: number; is_final: boolean; pengajuan_overtime_id: number },
  status: 1 | 2,
  actor: { catatan: string | null; acted_by: number | null; is_bypass: boolean }
): Promise<boolean> => {
  try {
    return await prisma.$transaction(async (tx) => {
      // Hanya step yang masih pending dan pengajuannya belum diputuskan.
      const updateStep = await tx.pengajuan_overtime_approval.updateMany({
        where: {
          id: step.id,
          status: 0,
          pengajuan_overtime: { is: { status: 0 } },
        },
        data: {
          status,
          catatan: actor.catatan,
          acted_at: DateNowFormat(),
          acted_by: actor.acted_by,
          is_bypass: actor.is_bypass,
        },
      });

      if (updateStep.count === 0) {
        return false;
      }

      if (step.is_final) {
        const applied = await applyApprovalOvertime(
          tx,
          step.pengajuan_overtime_id,
          status,
          // Lewat link: tanpa user login. Bypass: user ADMINISTRATOR.
          { approve_by: actor.acted_by, approve_via_link: !actor.is_bypass }
        );

        if (!applied) {
          // Rollback update step di atas.
          throw new SudahDiputuskanError(SUDAH_DIPUTUSKAN);
        }

        await tx.pengajuan_overtime_approval.updateMany({
          where: {
            pengajuan_overtime_id: step.pengajuan_overtime_id,
            status: 0,
          },
          data: { status: STATUS_DILEWATI },
        });
      }

      return true;
    });
  } catch (error) {
    if (error instanceof SudahDiputuskanError) return false;
    throw error;
  }
};

// Pesan setelah step diputuskan. Step non-final hanya rekomendasi, jadi
// jangan bilang "pengajuan disetujui / ditolak" (FLOW_OT.md Q13).
export const pesanKeputusanStep = (
  status: 1 | 2,
  isFinal: boolean,
  finalRoleLabel: string | null | undefined
) => {
  if (isFinal) {
    return status === 1 ? "Pengajuan disetujui" : "Pengajuan ditolak";
  }
  return `Rekomendasi ${
    status === 1 ? "setuju" : "tolak"
  } tersimpan, keputusan akhir di ${finalRoleLabel || "approval final"}`;
};

/**
 * Kirim hasil final ke WA pengaju (nomor dari pegawai.telp lewat
 * user.pegawai_id). Kalau disetujui, sertakan link isi hasil kerja OT.
 * Bukan server action (file ini tanpa "use server"), jadi tidak bisa
 * dipanggil langsung dari browser.
 */
export const sendNotifikasiHasilOvertime = async (
  stepId: number
): Promise<{ status: boolean; message: string }> => {
  try {
    const step = await prisma.pengajuan_overtime_approval.findUnique({
      where: { id: stepId },
      select: {
        role_label: true,
        status: true,
        catatan: true,
        is_bypass: true,
        acted_user: { select: { name: true } },
        approver_pegawai: { select: { nama: true } },
        pengajuan_overtime: {
          select: {
            uuid: true,
            tanggal: true,
            jam_from: true,
            jam_to: true,
            job_desc: true,
            department: { select: { nama_department: true } },
            sub_department: { select: { nama_sub_department: true } },
            created_user: {
              select: {
                name: true,
                pegawai: { select: { telp: true } },
              },
            },
            pengajuan_overtime_pegawai: {
              select: { pegawai: { select: { nama: true } } },
              orderBy: { pegawai: { nama: "asc" } },
            },
          },
        },
      },
    });

    if (!step) {
      return { status: false, message: "Step approval tidak ditemukan" };
    }

    const ot = step.pengajuan_overtime;
    const phone = ot.created_user?.pegawai?.telp;
    if (!phone) {
      return {
        status: false,
        message: "Nomor WA pengaju kosong (pegawai.telp)",
      };
    }

    const jam = (d: Date) =>
      new Date(d).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      });

    const pegawai = ot.pengajuan_overtime_pegawai.map(
      (item, index) => `${index + 1}. ${item.pegawai.nama}`
    );

    // Batas isi hasil kerja (sama dengan cek di /hasil-ot).
    const batasIsi = getBatasIsiHasilKerja(ot);

    const diputuskanOleh = step.is_bypass
      ? `Administrator${
          step.acted_user?.name ? ` (${step.acted_user.name})` : ""
        } atas nama ${step.approver_pegawai.nama} (${step.role_label})`
      : `${step.approver_pegawai.nama} (${step.role_label})`;

    const message = [
      "*HASIL PENGAJUAN LEMBUR (OT)*",
      "",
      `Yth. Bapak/Ibu ${ot.created_user?.name || ""},`,
      `Pengajuan lembur Bapak/Ibu telah *${
        step.status === 1 ? "DISETUJUI ✅" : "DITOLAK ❌"
      }* oleh ${diputuskanOleh}.`,
      "",
      `📅 Tanggal : ${new Date(ot.tanggal).toLocaleDateString(
        "id-ID",
        DisplayFullDate
      )}`,
      `⏰ Jam : ${jam(ot.jam_from)} - ${jam(ot.jam_to)} WIB`,
      `🏢 Departemen : ${ot.department.nama_department} / ${ot.sub_department.nama_sub_department}`,
      `👥 Pegawai (${pegawai.length} orang) :`,
      ...pegawai,
      `📝 Job Desc : ${ot.job_desc || "-"}`,
      `💬 Catatan : ${step.catatan || "-"}`,
      // Disetujui → pengaju isi hasil kerja OT lewat link (FLOW_OT.md Q6).
      ...(step.status === 1
        ? [
            "",
            "Setelah lembur selesai, mohon isi *hasil kerja OT* (apa saja yang dikerjakan serta output / capaian yang dihasilkan) melalui link berikut:",
            `${process.env.NEXTAUTH_URL}/hasil-ot/${ot.uuid}`,
            `⏳ Batas pengisian : ${batasIsi.toLocaleDateString(
              "id-ID",
              DisplayFullDate
            )} ${jam(batasIsi)} WIB (${BATAS_UBAH_HASIL_KERJA_JAM} jam setelah OT selesai)`,
          ]
        : []),
      "",
      "_Pesan ini dikirim otomatis oleh sistem EMS. Mohon tidak membalas pesan ini._",
    ].join("\n");

    return await sendWhatsApp(phone, message);
  } catch (error: any) {
    return { status: false, message: error?.message ?? "Unknown error" };
  }
};

const normalDay = (jam: string): string => {
  switch (jam) {
    case "0.5":
      return "0.75";
    case "1":
      return "1.5";
    case "1.5":
      return "2.5";
    case "2":
      return "3.5";
    case "2.5":
      return "4.5";
    case "3":
      return "5.5";
    case "3.5":
      return "6.5";
    case "4":
      return "7.5";
    case "4.5":
      return "8.5";
    case "5":
      return "9.5";
    case "5.5":
      return "10.5";
    case "6":
      return "11.5";
    case "6.5":
      return "12.5";
    case "7":
      return "13.5";
    default:
      return "0";
  }
};

const holiday = (jam: string): string => {
  switch (jam) {
    case "1":
      return "2";
    case "1.5":
      return "3";
    case "2":
      return "4";
    case "2.5":
      return "5";
    case "3":
      return "6";
    case "3.5":
      return "7";
    case "4":
      return "8";
    case "4.5":
      return "9";
    case "5":
      return "10";
    case "5.5":
      return "11";
    case "6":
      return "12";
    case "6.5":
      return "13";
    case "7":
      return "14";
    case "7.5":
      return "15";
    case "8":
      return "17";
    case "8.5":
      return "18.5";
    case "9":
      return "21";
    case "9.5":
      return "23";
    case "10":
      return "25";
    case "10.5":
      return "27";
    case "11":
      return "29";
    case "11.5":
      return "31";
    default:
      return jam; // Return the original jam if none of the cases match
  }
};
