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
      const hrOfficer = (
        await prisma.approver_overtime.findUnique({
          select: { pegawai_id: true },
          where: { role: "HR_OFFICER" },
        })
      )?.pegawai_id;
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
 * Susun daftar approver untuk satu alur dari tabel approver_overtime (menu
 * Config → APPROVER OT): pegawai, label role (tampil di WA / halaman
 * approval), dan nomor WA per role.
 *
 * Konfigurasi wajib lengkap: pengajuan yang approver-nya tidak bisa dihubungi
 * akan menggantung, jadi lebih baik submit gagal dengan pesan jelas.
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

  const rows = await prisma.approver_overtime.findMany({
    select: {
      role: true,
      role_label: true,
      phone: true,
      pegawai: { select: { id: true, nama: true } },
    },
    where: { role: { in: alur.steps } },
  });

  const steps = alur.steps.map((role, index) => ({
    urutan: index + 1,
    role,
    row: rows.find((item) => item.role === role),
    is_final: index === alur.steps.length - 1,
  }));

  const invalid = steps.filter(
    (item) => !item.row || item.row.phone.replace(/\D/g, "").length < 10
  );
  if (invalid.length > 0) {
    return {
      status: false,
      message: `Approver OT belum lengkap (${invalid
        .map((item) => ROLE_APPROVER_OVERTIME_LABEL[item.role])
        .join(", ")}), atur di menu Config → APPROVER OT`,
    };
  }

  return {
    status: true,
    message: "OK",
    data: steps.map(({ urutan, role, row, is_final }) => ({
      urutan,
      role,
      role_label: row!.role_label || ROLE_APPROVER_OVERTIME_LABEL[role],
      pegawai_id: row!.pegawai.id,
      nama: row!.pegawai.nama,
      phone: row!.phone,
      is_final,
    })),
  };
};

/**
 * Kirim link approval ke WA approver tiap step (lewat antrian WA, jadi
 * terkirim satu per satu dengan jeda, lihat WhatsApp.tsx). Tiap approver
 * dapat link sendiri (uuid baris pengajuan_overtime_approval), jadi link SPV
 * tidak bisa dipakai untuk memutuskan step Director. Yang berhasil terkirim
 * dicatat di notified_at.
 *
 * stepIds kosong = semua step (saat submit). Diisi = kirim ulang (tombol
 * resend di menu Pengajuan OT). Nomor WA dibaca dari approver_overtime sesuai
 * role step, dan hanya kalau orangnya masih sama dengan snapshot step. Kalau
 * approver role itu sudah diganti, step lama tidak dikirim ke orang baru.
 * Bukan server action (file ini tanpa "use server").
 */
export const sendNotifikasiApprovalOvertime = async (
  pengajuanId: number,
  options: { stepIds?: number[]; kirimUlang?: boolean } = {}
): Promise<{ status: boolean; message: string }> => {
  try {
    const ot = await prisma.pengajuan_overtime.findUnique({
      where: { id: pengajuanId },
      select: {
        tanggal: true,
        jam_from: true,
        jam_to: true,
        job_desc: true,
        remark: true,
        department: { select: { nama_department: true } },
        sub_department: { select: { nama_sub_department: true } },
        created_user: { select: { name: true } },
        pengajuan_overtime_pegawai: {
          select: { pegawai: { select: { nama: true } } },
          orderBy: { pegawai: { nama: "asc" } },
        },
        pengajuan_overtime_approval: {
          select: {
            id: true,
            uuid: true,
            role: true,
            role_label: true,
            is_final: true,
            approver_pegawai_id: true,
            approver_pegawai: { select: { nama: true } },
          },
          where: options.stepIds ? { id: { in: options.stepIds } } : {},
          orderBy: { urutan: "asc" },
        },
      },
    });

    if (!ot) {
      return { status: false, message: "Pengajuan tidak ditemukan" };
    }
    if (ot.pengajuan_overtime_approval.length === 0) {
      return { status: false, message: "Step approval tidak ditemukan" };
    }

    const approver = await prisma.approver_overtime.findMany({
      select: { role: true, pegawai_id: true, phone: true },
      where: {
        role: { in: ot.pengajuan_overtime_approval.map((item) => item.role) },
      },
    });

    const jam = (d: Date) =>
      new Date(d).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      });

    const pegawai = ot.pengajuan_overtime_pegawai.map(
      (item, index) => `${index + 1}. ${item.pegawai.nama}`
    );

    const results = await Promise.all(
      ot.pengajuan_overtime_approval.map(async (step) => {
        const phone = approver.find(
          (item) =>
            item.role === step.role &&
            item.pegawai_id === step.approver_pegawai_id
        )?.phone;
        if (!phone) {
          return {
            role: step.role_label,
            status: false,
            message: `approver ${step.role_label} di Config → APPROVER OT sudah bukan ${step.approver_pegawai.nama}, pakai bypass atau Copy Link`,
          };
        }

        const link = `${process.env.NEXTAUTH_URL}/approval-ot/${step.uuid}`;

        const message = [
          options.kirimUlang
            ? "*PENGAJUAN LEMBUR (OT) (KIRIM ULANG)*"
            : "*PENGAJUAN LEMBUR (OT) BARU*",
          "",
          `Yth. Bapak/Ibu ${step.approver_pegawai.nama} (${step.role_label}),`,
          "Ada pengajuan lembur yang menunggu persetujuan Bapak/Ibu dengan rincian berikut:",
          "",
          `👤 Diajukan oleh : ${ot.created_user?.name || "-"}`,
          `📅 Tanggal : ${new Date(ot.tanggal).toLocaleDateString(
            "id-ID",
            DisplayFullDate
          )}`,
          `⏰ Jam : ${jam(ot.jam_from)} - ${jam(ot.jam_to)} WIB`,
          `🏢 Departemen : ${ot.department.nama_department} / ${ot.sub_department.nama_sub_department}`,
          `👥 Pegawai (${pegawai.length} orang) :`,
          ...pegawai,
          `📝 Job Desc : ${ot.job_desc || "-"}`,
          `💬 Remark : ${ot.remark || "-"}`,
          "",
          step.is_final
            ? "Bapak/Ibu adalah *approval final*: keputusan Bapak/Ibu menentukan status akhir pengajuan ini."
            : "Persetujuan Bapak/Ibu menjadi *rekomendasi*; keputusan akhir ada di approval final.",
          "",
          "Silakan tinjau lalu *Setujui* atau *Tolak* pengajuan ini melalui link berikut:",
          link,
          "",
          "_Link ini khusus untuk Bapak/Ibu, mohon tidak diteruskan._",
          "_Pesan ini dikirim otomatis oleh sistem EMS. Mohon tidak membalas pesan ini._",
        ].join("\n");

        const sent = await sendWhatsApp(phone, message, {
          jenis: options.kirimUlang
            ? "APPROVAL OT (KIRIM ULANG)"
            : "APPROVAL OT",
          penerima: `${step.approver_pegawai.nama} (${step.role_label})`,
          sumber: {
            tipe: "APPROVER_OT",
            pegawai_id: step.approver_pegawai_id,
            roles: [step.role],
          },
        });
        if (sent.status) {
          await prisma.pengajuan_overtime_approval.update({
            where: { id: step.id },
            data: { notified_at: DateNowFormat() },
          });
        }

        return { role: step.role_label, ...sent };
      })
    );

    const failed = results.filter((item) => !item.status);
    if (failed.length > 0) {
      return {
        status: false,
        message: `WA terkirim ${results.length - failed.length}/${
          results.length
        }. Gagal: ${failed
          .map((item) => `${item.role} (${item.message})`)
          .join("; ")}`,
      };
    }

    return {
      status: true,
      message: `WA terkirim ${results.length}/${results.length}`,
    };
  } catch (error: any) {
    return { status: false, message: error?.message ?? "Unknown error" };
  }
};

// Kirim WA massal (anti spam WhatsApp): satu pesan per approver berisi semua
// pengajuan yang menunggu, jeda acak antar pesan, dan batas per sekali kirim.
// Sisa yang kena batas tetap bertombol merah dan bisa dikirim di klik berikutnya.
const MAX_PESAN_KIRIM_MASSAL = 10;
const MAX_PENGAJUAN_PER_PESAN = 20;
const JEDA_KIRIM_MASSAL_MIN_MS = 5000;
const JEDA_KIRIM_MASSAL_MAX_MS = 15000;
const MAX_JOB_DESC_PESAN_MASSAL = 100;

// Satu proses kirim massal dalam satu waktu (prosesnya bisa 1–2 menit), supaya
// klik ulang / user lain tidak mengirim pesan dobel ke approver.
let kirimMassalBerjalan = false;

/**
 * Kirim WA massal untuk step approval yang belum pernah terkirim (tombol WA
 * merah di menu Pengajuan OT). Step dikelompokkan per nomor WA approver, jadi
 * tiap approver cukup menerima satu pesan berisi daftar pengajuan + link
 * approval masing-masing (link tetap per step). Antar pesan diberi jeda acak
 * 5–15 detik. Nomor WA dibaca dari approver_overtime dengan aturan yang sama
 * seperti sendNotifikasiApprovalOvertime. Validasi akses / status step
 * dilakukan pemanggil. Bukan server action (file ini tanpa "use server").
 */
export const sendNotifikasiApprovalOvertimeMassal = async (
  stepIds: number[]
): Promise<{ status: boolean; message: string }> => {
  if (kirimMassalBerjalan) {
    return {
      status: false,
      message: "Kirim WA massal sedang berjalan, tunggu sampai selesai",
    };
  }

  kirimMassalBerjalan = true;
  try {
    const steps = await prisma.pengajuan_overtime_approval.findMany({
      select: {
        id: true,
        uuid: true,
        role: true,
        role_label: true,
        is_final: true,
        approver_pegawai_id: true,
        approver_pegawai: { select: { nama: true } },
        pengajuan_overtime: {
          select: {
            id: true,
            tanggal: true,
            jam_from: true,
            jam_to: true,
            job_desc: true,
            department: { select: { nama_department: true } },
            sub_department: { select: { nama_sub_department: true } },
            created_user: { select: { name: true } },
            _count: { select: { pengajuan_overtime_pegawai: true } },
          },
        },
      },
      where: { id: { in: stepIds } },
      orderBy: [
        { pengajuan_overtime: { tanggal: "asc" } },
        { pengajuan_overtime_id: "asc" },
        { urutan: "asc" },
      ],
    });

    if (steps.length === 0) {
      return { status: false, message: "Step approval tidak ditemukan" };
    }

    const approver = await prisma.approver_overtime.findMany({
      select: { role: true, pegawai_id: true, phone: true },
      where: { role: { in: Array.from(new Set(steps.map((s) => s.role))) } },
    });

    // Kelompokkan per nomor WA (satu orang bisa memegang lebih dari satu role).
    const gagal: string[] = [];
    const grup = new Map<
      string,
      { phone: string; nama: string; steps: typeof steps }
    >();
    for (const step of steps) {
      const phone = approver.find(
        (item) =>
          item.role === step.role &&
          item.pegawai_id === step.approver_pegawai_id
      )?.phone;
      if (!phone) {
        gagal.push(
          `${step.role_label} (approver di Config → APPROVER OT sudah bukan ${step.approver_pegawai.nama}, pakai bypass atau Copy Link)`
        );
        continue;
      }

      let key = phone.replace(/\D/g, "");
      if (key.startsWith("0")) key = "62" + key.slice(1);

      const item = grup.get(key) || {
        phone,
        nama: step.approver_pegawai.nama,
        steps: [],
      };
      item.steps.push(step);
      grup.set(key, item);
    }

    const jam = (d: Date) =>
      new Date(d).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      });

    const potong = (text: string | null) => {
      const value = text?.trim() || "-";
      return value.length > MAX_JOB_DESC_PESAN_MASSAL
        ? `${value.slice(0, MAX_JOB_DESC_PESAN_MASSAL)}...`
        : value;
    };

    const daftarGrup = Array.from(grup.values());
    const dikirim = daftarGrup.slice(0, MAX_PESAN_KIRIM_MASSAL);
    let sisa = daftarGrup
      .slice(MAX_PESAN_KIRIM_MASSAL)
      .reduce((total, item) => total + item.steps.length, 0);

    let pesanTerkirim = 0;
    let stepTerkirim = 0;

    for (const [index, item] of dikirim.entries()) {
      if (index > 0) {
        const jeda =
          JEDA_KIRIM_MASSAL_MIN_MS +
          Math.floor(
            Math.random() *
              (JEDA_KIRIM_MASSAL_MAX_MS - JEDA_KIRIM_MASSAL_MIN_MS + 1)
          );
        await new Promise((resolve) => setTimeout(resolve, jeda));
      }

      const isi = item.steps.slice(0, MAX_PENGAJUAN_PER_PESAN);
      sisa += item.steps.length - isi.length;

      const daftar = isi.flatMap((step, i) => {
        const ot = step.pengajuan_overtime;
        return [
          `*${i + 1}. ${new Date(ot.tanggal).toLocaleDateString(
            "id-ID",
            DisplayFullDate
          )}, ${jam(ot.jam_from)} - ${jam(ot.jam_to)} WIB*`,
          `🏢 ${ot.department.nama_department} / ${ot.sub_department.nama_sub_department}`,
          `👤 Diajukan oleh : ${ot.created_user?.name || "-"}`,
          `👥 Pegawai : ${ot._count.pengajuan_overtime_pegawai} orang`,
          `📝 Job Desc : ${potong(ot.job_desc)}`,
          `🔖 Sebagai : ${step.role_label} (${
            step.is_final ? "approval final" : "rekomendasi"
          })`,
          `🔗 ${process.env.NEXTAUTH_URL}/approval-ot/${step.uuid}`,
          "",
        ];
      });

      const message = [
        "*PENGAJUAN LEMBUR (OT) MENUNGGU PERSETUJUAN*",
        "",
        `Yth. Bapak/Ibu ${item.nama},`,
        `Ada ${isi.length} pengajuan lembur yang menunggu persetujuan Bapak/Ibu. Notifikasi pengajuan berikut sebelumnya belum terkirim karena gangguan sistem, mohon maaf atas ketidaknyamanannya.`,
        "",
        ...daftar,
        "Silakan buka link masing-masing untuk melihat rincian lalu *Setujui* atau *Tolak*. Keputusan *approval final* menentukan status akhir pengajuan; selain itu persetujuan menjadi *rekomendasi*.",
        "",
        "_Link ini khusus untuk Bapak/Ibu, mohon tidak diteruskan._",
        "_Pesan ini dikirim otomatis oleh sistem EMS. Mohon tidak membalas pesan ini._",
      ].join("\n");

      const sent = await sendWhatsApp(item.phone, message, {
        jenis: `APPROVAL OT (MASSAL, ${isi.length} PENGAJUAN)`,
        penerima: item.nama,
        sumber: {
          tipe: "APPROVER_OT",
          pegawai_id: isi[0].approver_pegawai_id,
          roles: Array.from(new Set(isi.map((step) => step.role))),
        },
      });
      if (!sent.status) {
        gagal.push(`${item.nama} (${sent.message})`);
        continue;
      }

      await prisma.pengajuan_overtime_approval.updateMany({
        where: { id: { in: isi.map((step) => step.id) } },
        data: { notified_at: DateNowFormat() },
      });
      pesanTerkirim++;
      stepTerkirim += isi.length;
    }

    const ringkasan = [
      `WA terkirim ${pesanTerkirim}/${dikirim.length} pesan (${stepTerkirim} pengajuan)`,
      sisa > 0 &&
        `sisa ${sisa} pengajuan belum dikirim karena batas per sekali kirim, klik lagi beberapa menit kemudian`,
      gagal.length > 0 && `gagal: ${gagal.join("; ")}`,
    ]
      .filter(Boolean)
      .join(". ");

    return { status: gagal.length === 0, message: ringkasan };
  } catch (error: any) {
    return { status: false, message: error?.message ?? "Unknown error" };
  } finally {
    kirimMassalBerjalan = false;
  }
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

          const roundedHours = Math.floor(hours) + (hours % 1 >= 0.5 ? 0.5 : 0);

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
 *
 * Kategori OT PRODUCTION yang disetujui: WA (dengan link) dikirim ke
 * supervisor sub department pengajuan (Weni), bukan ke pengaju; pengaju
 * tidak dapat WA (FLOW_OT.md poin 25). Kalau supervisor belum diatur / tanpa
 * nomor, tetap ke pengaju supaya link tidak hilang. Ditolak tetap ke pengaju.
 *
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
            sub_department: {
              select: {
                nama_sub_department: true,
                kategori_ot: true,
                supervisor_user: {
                  select: {
                    pegawai: { select: { id: true, nama: true, telp: true } },
                  },
                },
              },
            },
            created_user: {
              select: {
                name: true,
                pegawai: { select: { id: true, telp: true } },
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
    const disetujui = step.status === 1;
    const namaPengaju = ot.created_user?.name || "-";
    const pengaju = ot.created_user?.pegawai;

    const supervisor = ot.sub_department.supervisor_user?.pegawai;
    const keSupervisor =
      disetujui &&
      ot.sub_department.kategori_ot === "PRODUCTION" &&
      Boolean(supervisor?.telp?.trim());

    const penerima =
      keSupervisor && supervisor
        ? {
            pegawai_id: supervisor.id,
            nama: supervisor.nama,
            phone: supervisor.telp,
            // Supervisor bisa juga pengajunya sendiri (mis. Weni mengajukan
            // OT staff production).
            isPengaju: supervisor.id === pengaju?.id,
          }
        : pengaju
        ? {
            pegawai_id: pengaju.id,
            nama: namaPengaju,
            phone: pengaju.telp,
            isPengaju: true,
          }
        : null;

    if (!penerima?.phone?.trim()) {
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
      penerima.isPengaju
        ? "*HASIL PENGAJUAN LEMBUR (OT)*"
        : "*ISI HASIL KERJA LEMBUR (OT)*",
      "",
      `Yth. Bapak/Ibu ${penerima.nama},`,
      `${
        penerima.isPengaju
          ? "Pengajuan lembur Bapak/Ibu"
          : `Pengajuan lembur yang diajukan oleh ${namaPengaju}`
      } telah *${
        disetujui ? "DISETUJUI ✅" : "DITOLAK ❌"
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
      // Disetujui → penerima isi hasil kerja OT lewat link (FLOW_OT.md Q6,
      // poin 25).
      ...(disetujui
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

    return await sendWhatsApp(penerima.phone, message, {
      jenis: `HASIL OT (${disetujui ? "DISETUJUI" : "DITOLAK"})`,
      penerima: `${penerima.nama} (${
        penerima.isPengaju ? "pengaju" : "supervisor"
      })`,
      sumber: { tipe: "PEGAWAI", pegawai_id: penerima.pegawai_id },
    });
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
