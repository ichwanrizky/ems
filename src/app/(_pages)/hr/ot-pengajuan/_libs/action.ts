"use server";

import { isAlurLamaOvertime } from "@/libs/AlurOvertime";
import {
  ApproverOvertime,
  decideStepOvertime,
  determineAlurOvertime,
  pesanKeputusanStep,
  processApprovalOvertime,
  resolveApproverOvertime,
  sendNotifikasiApprovalOvertime,
  sendNotifikasiHasilOvertime,
  SUDAH_DIPUTUSKAN,
} from "@/libs/ApprovalOvertime";
import { authOptions } from "@/libs/AuthOptions";
import { ConvertDateZeroHours, DatePlus7Format } from "@/libs/ConvertDate";
import { DateNowFormat } from "@/libs/DateFormat";
import { DisplayFullDate } from "@/libs/DisplayDate";
import { HandleError } from "@/libs/Error";
import prisma from "@/libs/Prisma";
import { sendWhatsApp } from "@/libs/WhatsApp";
import { PengajuanOvertimeProps } from "@/types";
import { getServerSession } from "next-auth";

export const getPegawaiOt = async (
  sub_department_id: number
): Promise<{
  status: boolean;
  message: string;
  data:
    | {
        id: number;
        nama: string;
      }[];
}> => {
  try {
    const session: any = await getServerSession(authOptions);

    const result = await prisma.pegawai.findMany({
      select: {
        id: true,
        nama: true,
      },
      where: {
        is_active: true,
        is_deleted: false,
        is_overtime: true,
        sub_department_id: {
          in: session.user.access_sub_department.map(
            (item: any) => item.sub_department.id
          ),
        },
        sub_department: {
          id: sub_department_id,
        },
      },
      orderBy: {
        nama: "asc",
      },
    });

    if (!result) {
      return {
        status: false,
        message: "Data not found",
        data: [],
      };
    }

    return {
      status: true,
      message: "Data fetched successfully",
      data: result,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

export const createOt = async (data: {
  department_id: string | number;
  sub_department_id: string | number;
  list_pegawai: {
    label: string;
    value: number;
  }[];
  tgl_ot: Date | null;
  jam_awal: Date | null;
  jam_akhir: Date | null;
  job_desc: string;
  remarks: string;
}): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    const session: any = await getServerSession(authOptions);

    const tanggal = ConvertDateZeroHours(data.tgl_ot as Date);

    // OT sebelum TANGGAL_MULAI_ALUR_MULTI_APPROVAL tetap alur lama: tanpa
    // baris approval, tidak perlu kategori OT sub department.
    const alurLama = isAlurLamaOvertime(tanggal);

    let approver: ApproverOvertime[] = [];
    if (!alurLama) {
      // Alur otomatis dari kategori sub department + role pengaju.
      const alur = await determineAlurOvertime(
        Number(data.sub_department_id),
        Number(session.user.id)
      );
      if (!alur.status || !alur.alur) {
        return {
          status: false,
          message: alur.message,
        };
      }

      // Approver diambil dari ENV dan di-snapshot ke pengajuan_overtime_approval.
      const resolved = await resolveApproverOvertime(alur.alur);
      if (!resolved.status || !resolved.data) {
        return {
          status: false,
          message: resolved.message,
        };
      }
      approver = resolved.data;
    }

    const formattedDate2 = new Date(data.jam_awal as Date);
    formattedDate2.setHours(formattedDate2.getHours() + 7);
    formattedDate2.setSeconds(0);
    formattedDate2.setMilliseconds(0);

    const formattedDate3 = new Date(data.jam_akhir as Date);
    formattedDate3.setHours(formattedDate3.getHours() + 7);
    formattedDate3.setSeconds(0);
    formattedDate3.setMilliseconds(0);

    const result = await prisma.pengajuan_overtime.create({
      data: {
        tanggal: tanggal,
        jam_from: formattedDate2,
        jam_to: formattedDate3,
        department_id: Number(data.department_id),
        sub_department_id: Number(data.sub_department_id),
        job_desc: data.job_desc?.toUpperCase(),
        remark: data.remarks?.toUpperCase(),
        bulan: tanggal.getMonth() + 1,
        tahun: tanggal.getFullYear(),
        created_by: Number(session.user.id),
        pengajuan_overtime_pegawai: {
          create: data.list_pegawai.map((item) => ({
            pegawai_id: item.value,
          })),
        },
        ...(approver.length > 0 && {
          pengajuan_overtime_approval: {
            create: approver.map((item) => ({
              urutan: item.urutan,
              role: item.role,
              role_label: item.role_label,
              approver_pegawai_id: item.pegawai_id,
              is_final: item.is_final,
              created_at: DateNowFormat(),
            })),
          },
        }),
      },
    });

    if (!result) {
      return {
        status: false,
        message: "Add data failed",
      };
    }

    // Kirim link approval ke WA semua approver (paralel), atau link lama ke
    // Director untuk alur lama. Gagal kirim tidak membatalkan pengajuan; WA
    // bisa dikirim ulang dari tombol resend atau Copy Link.
    const notif = alurLama
      ? await sendNotifikasiPengajuanOtLama(result.id)
      : await sendNotifikasiApprovalOvertime(result.id);
    if (!notif.status) {
      console.error(`[WA] pengajuan OT ${result.id}: ${notif.message}`);
    }

    return {
      status: true,
      message: "Add data successfully",
    };
  } catch (error) {
    return HandleError(error);
  }
};

/**
 * Alur lama (OT sebelum TANGGAL_MULAI_ALUR_MULTI_APPROVAL): pesan & link lama
 * (uuid pengajuan, keputusan langsung final) ke Director, sama seperti
 * sebelum alur multi-approver (FLOW_OT.md Q18).
 */
const sendNotifikasiPengajuanOtLama = async (
  id: number
): Promise<{ status: boolean; message: string }> => {
  try {
    const phone = (
      await prisma.approver_overtime.findUnique({
        select: { phone: true },
        where: { role: "DIRECTOR" },
      })
    )?.phone;
    if (!phone) {
      return {
        status: false,
        message: "Approver DIRECTOR belum diatur di menu Config → APPROVER OT",
      };
    }

    const ot = await prisma.pengajuan_overtime.findUnique({
      where: { id },
      select: {
        uuid: true,
        tanggal: true,
        jam_from: true,
        jam_to: true,
        job_desc: true,
        remark: true,
        department: { select: { nama_department: true } },
        sub_department: { select: { nama_sub_department: true } },
        pengajuan_overtime_pegawai: {
          select: { pegawai: { select: { nama: true } } },
          orderBy: { pegawai: { nama: "asc" } },
        },
      },
    });

    if (!ot) {
      return { status: false, message: "Pengajuan tidak ditemukan" };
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

    const link = `${process.env.NEXTAUTH_URL}/approval-ot/${ot.uuid}`;

    const message = [
      "*PENGAJUAN LEMBUR (OT) BARU*",
      "",
      "Ada pengajuan lembur yang menunggu persetujuan Bapak/Ibu dengan rincian berikut:",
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
      `💬 Remark : ${ot.remark || "-"}`,
      "",
      "Silakan tinjau lalu *Setujui* atau *Tolak* pengajuan ini melalui link berikut:",
      link,
      "",
      "_Pesan ini dikirim otomatis oleh sistem EMS. Mohon tidak membalas pesan ini._",
    ].join("\n");

    return await sendWhatsApp(phone, message);
  } catch (error: any) {
    return { status: false, message: error?.message ?? "Unknown error" };
  }
};

export const getPengajuanOt = async (
  search?: string,
  filter?: {
    department: string | number;
  }
): Promise<{
  status: boolean;
  message: string;
  data: PengajuanOvertimeProps[] | [];
}> => {
  try {
    const session: any = await getServerSession(authOptions);

    const result = await prisma.pengajuan_overtime.findMany({
      select: {
        id: true,
        uuid: true,
        pengajuan_overtime_pegawai: {
          select: {
            pegawai: {
              select: {
                id: true,
                nama: true,
              },
            },
          },
        },
        sub_department: {
          select: {
            id: true,
            nama_sub_department: true,
            manager: true,
            supervisor: true,
          },
        },
        tanggal: true,
        jam_from: true,
        jam_to: true,
        job_desc: true,
        remark: true,
        pengajuan_overtime_approval: {
          select: {
            id: true,
            uuid: true,
            urutan: true,
            role: true,
            role_label: true,
            is_final: true,
            status: true,
            notified_at: true,
            acted_at: true,
            catatan: true,
            is_bypass: true,
            acted_user: {
              select: {
                name: true,
              },
            },
            approver_pegawai: {
              select: {
                nama: true,
              },
            },
          },
          orderBy: {
            urutan: "asc",
          },
        },
      },
      where: {
        status: 0,
        department_id: Number(filter?.department),
        sub_department_id: {
          in: session.user.access_sub_department.map(
            (item: any) => item.sub_department.id
          ),
        },
        ...(search && {
          OR: [
            {
              job_desc: {
                contains: search,
              },
            },
            {
              remark: {
                contains: search,
              },
            },
            {
              pengajuan_overtime_pegawai: {
                some: {
                  pegawai: {
                    nama: {
                      contains: search,
                    },
                  },
                },
              },
            },
          ],
        }),
      },
      orderBy: {
        id: "desc",
      },
    });

    if (!result) {
      return {
        status: false,
        message: "Data not found",
        data: [],
      };
    }

    // uuid = kunci link approval tanpa login → hanya dikirim ke administrator.
    const isAdmin = Number(session.user.role_id) === 1;

    const userId = Number(session.user.id);

    const newData = result.map((item) => ({
      ...item,
      // Link lama (uuid per pengajuan) hanya untuk pengajuan alur lama (tanpa
      // baris approval). Pengajuan baru pakai link per approver di bawah.
      uuid:
        isAdmin && item.pengajuan_overtime_approval.length === 0
          ? item.uuid
          : null,
      // Alur lama: manager / supervisor sub department boleh Accept / Reject
      // dari menu (selain user dengan akses update), sama seperti dulu.
      approval:
        item.pengajuan_overtime_approval.length === 0 &&
        (userId === item.sub_department.manager ||
          userId === item.sub_department.supervisor),
      pengajuan_overtime_approval: item.pengajuan_overtime_approval.map(
        (approval) => ({
          ...approval,
          uuid: isAdmin ? approval.uuid : null,
        })
      ),
    }));

    return {
      status: true,
      message: "Data fetched successfully",
      data: newData as PengajuanOvertimeProps[],
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

// Alasan bypass disimpan di kolom catatan (VARCHAR 191).
const ALASAN_BYPASS_MAX = 191;

/**
 * Bypass approval OT oleh ADMINISTRATOR (role_id 1) atas nama approver step
 * yang berhalangan (FLOW_OT.md 4.2, Q15–Q16). Alasan wajib. Logika sama
 * dengan approve lewat link: step non-final = rekomendasi, step final =
 * status akhir + generate overtime + WA hasil ke pengaju. Approver asli tidak
 * dinotif.
 */
export const bypassApprovalOt = async (
  stepId: number,
  status: number,
  alasan: string
): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (!session || Number(session.user.role_id) !== 1) {
      return {
        status: false,
        message: "Bypass hanya untuk ADMINISTRATOR",
      };
    }

    if (status !== 1 && status !== 2) {
      return {
        status: false,
        message: "Invalid approval status",
      };
    }

    const alasanBypass = alasan?.trim() || "";
    if (!alasanBypass) {
      return {
        status: false,
        message: "Alasan bypass wajib diisi",
      };
    }
    if (alasanBypass.length > ALASAN_BYPASS_MAX) {
      return {
        status: false,
        message: `Alasan bypass maksimal ${ALASAN_BYPASS_MAX} karakter`,
      };
    }

    const step = await prisma.pengajuan_overtime_approval.findUnique({
      select: {
        id: true,
        is_final: true,
        pengajuan_overtime_id: true,
        pengajuan_overtime: {
          select: {
            pengajuan_overtime_approval: {
              select: { role_label: true },
              where: { is_final: true },
            },
          },
        },
      },
      where: { id: Number(stepId) },
    });

    if (!step) {
      return {
        status: false,
        message: "Data not found",
      };
    }

    const decided = await decideStepOvertime(step, status as 1 | 2, {
      catatan: alasanBypass,
      acted_by: Number(session.user.id),
      is_bypass: true,
    });

    if (!decided) {
      return {
        status: false,
        message: SUDAH_DIPUTUSKAN,
      };
    }

    // Hasil final dikirim ke WA pengaju. Gagal kirim tidak membatalkan approval.
    if (step.is_final) {
      const notif = await sendNotifikasiHasilOvertime(step.id);
      if (!notif.status) {
        console.error(
          `[WA] hasil pengajuan OT ${step.pengajuan_overtime_id}: ${notif.message}`
        );
      }
    }

    return {
      status: true,
      message: `Bypass: ${pesanKeputusanStep(
        status as 1 | 2,
        step.is_final,
        step.pengajuan_overtime.pengajuan_overtime_approval[0]?.role_label
      )}`,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

/**
 * Accept (1) / Reject (2) dari menu Pengajuan OT, khusus pengajuan alur lama
 * (tanpa baris approval, OT sebelum TANGGAL_MULAI_ALUR_MULTI_APPROVAL), sama
 * seperti sebelum alur multi-approver. Boleh untuk user dengan akses update
 * menu ini atau manager / supervisor sub department pengajuan. Pengajuan alur
 * baru ditolak: approval-nya lewat link WA per approver atau bypass admin.
 */
export const approvalPengajuanOt = async (
  id: number,
  status: number
): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (!session) {
      return {
        status: false,
        message: "Unauthorized",
      };
    }

    const pengajuan = await prisma.pengajuan_overtime.findUnique({
      select: {
        sub_department: { select: { manager: true, supervisor: true } },
        _count: { select: { pengajuan_overtime_approval: true } },
      },
      where: { id: Number(id) },
    });

    if (!pengajuan) {
      return {
        status: false,
        message: "Data not found",
      };
    }

    if (pengajuan._count.pengajuan_overtime_approval > 0) {
      return {
        status: false,
        message:
          "Pengajuan ini memakai alur approval baru, approve lewat link WA approver",
      };
    }

    const userId = Number(session.user.id);
    const bolehApprove =
      punyaAksesUpdate(session) ||
      userId === pengajuan.sub_department.manager ||
      userId === pengajuan.sub_department.supervisor;

    if (!bolehApprove) {
      return {
        status: false,
        message: "You don't have access to approve",
      };
    }

    return await processApprovalOvertime(Number(id), status, {
      approve_by: userId,
      approve_via_link: false,
    });
  } catch (error) {
    return HandleError(error) as any;
  }
};

// Akses update menu Pengajuan OT, dari menu[] di session (JWT).
const punyaAksesUpdate = (session: any) =>
  (session?.user?.menu || [])
    .flatMap((group: any) => group.menu || [])
    .find((item: any) => item.path === "hr/ot-pengajuan")?.access?.[0]
    ?.update === true;

// Jeda minimal kirim ulang WA ke approver yang sama (cegah dobel klik / spam).
const JEDA_KIRIM_ULANG_DETIK = 60;

/**
 * Kirim ulang WA link approval ke approver satu step (tombol resend di menu
 * Pengajuan OT), mis. kalau WA pertama tidak masuk. Untuk ADMINISTRATOR atau
 * user dengan akses update menu ini, dan hanya step yang masih menunggu.
 * Nomor WA dari menu Config → APPROVER OT, jadi nomor yang salah bisa
 * diperbaiki dulu di sana lalu dikirim ulang.
 */
export const resendApprovalOt = async (
  stepId: number
): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (
      !session ||
      (Number(session.user.role_id) !== 1 && !punyaAksesUpdate(session))
    ) {
      return {
        status: false,
        message: "You don't have access to resend",
      };
    }

    const step = await prisma.pengajuan_overtime_approval.findUnique({
      select: {
        id: true,
        status: true,
        role_label: true,
        notified_at: true,
        pengajuan_overtime_id: true,
        pengajuan_overtime: { select: { status: true } },
      },
      where: { id: Number(stepId) },
    });

    if (!step) {
      return {
        status: false,
        message: "Data not found",
      };
    }

    if (step.pengajuan_overtime.status !== 0) {
      return {
        status: false,
        message: SUDAH_DIPUTUSKAN,
      };
    }
    if (step.status !== 0) {
      return {
        status: false,
        message: `${step.role_label} sudah memberi keputusan`,
      };
    }

    if (
      step.notified_at &&
      DateNowFormat().getTime() - new Date(step.notified_at).getTime() <
        JEDA_KIRIM_ULANG_DETIK * 1000
    ) {
      return {
        status: false,
        message: `WA ke ${step.role_label} baru saja terkirim, coba lagi 1 menit lagi`,
      };
    }

    const sent = await sendNotifikasiApprovalOvertime(
      step.pengajuan_overtime_id,
      { stepIds: [step.id], kirimUlang: true }
    );
    if (!sent.status) {
      return sent;
    }

    return {
      status: true,
      message: `WA terkirim ulang ke ${step.role_label}`,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

// Jeda antar pengajuan saat kirim WA massal, supaya nomor WA pengirim tidak
// dianggap spam oleh WhatsApp.
const JEDA_KIRIM_MASSAL_MS = 1000;

/**
 * Kirim WA link approval sekaligus ke semua step yang belum pernah terkirim
 * (tombol WA merah), mis. setelah WA gateway sempat error. stepIds = step
 * bertombol merah yang tampil di menu; divalidasi ulang di sini: masih
 * menunggu, belum pernah terkirim, pengajuan masih pending, dan sub department
 * pengajuan masuk akses user. Dikirim per pengajuan secara berurutan dengan
 * jeda (approver dalam satu pengajuan tetap paralel, sama seperti saat submit).
 */
export const resendBulkApprovalOt = async (
  stepIds: number[]
): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (
      !session ||
      (Number(session.user.role_id) !== 1 && !punyaAksesUpdate(session))
    ) {
      return {
        status: false,
        message: "You don't have access to resend",
      };
    }

    const ids = (Array.isArray(stepIds) ? stepIds : [])
      .map(Number)
      .filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length === 0) {
      return {
        status: false,
        message: "Tidak ada WA approval yang perlu dikirim",
      };
    }

    const steps = await prisma.pengajuan_overtime_approval.findMany({
      select: { id: true, pengajuan_overtime_id: true },
      where: {
        id: { in: ids },
        status: 0,
        notified_at: null,
        pengajuan_overtime: {
          is: {
            status: 0,
            sub_department_id: {
              in: session.user.access_sub_department.map(
                (item: any) => item.sub_department.id
              ),
            },
          },
        },
      },
      orderBy: [{ pengajuan_overtime_id: "asc" }, { urutan: "asc" }],
    });

    if (steps.length === 0) {
      return {
        status: false,
        message: "Semua WA approval sudah terkirim",
      };
    }

    const perPengajuan = new Map<number, number[]>();
    for (const step of steps) {
      const list = perPengajuan.get(step.pengajuan_overtime_id) || [];
      list.push(step.id);
      perPengajuan.set(step.pengajuan_overtime_id, list);
    }

    const alasanGagal = new Set<string>();
    let urutan = 0;
    for (const [pengajuanId, stepIdsPengajuan] of perPengajuan) {
      if (urutan++ > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, JEDA_KIRIM_MASSAL_MS)
        );
      }

      const sent = await sendNotifikasiApprovalOvertime(pengajuanId, {
        stepIds: stepIdsPengajuan,
        kirimUlang: true,
      });
      if (!sent.status) {
        console.error(
          `[WA] kirim massal pengajuan OT ${pengajuanId}: ${sent.message}`
        );
        alasanGagal.add(
          sent.message.replace(/^WA terkirim \d+\/\d+\. Gagal: /, "")
        );
      }
    }

    // Hitung dari notified_at: hanya step yang benar-benar terkirim yang diisi.
    const terkirim = await prisma.pengajuan_overtime_approval.count({
      where: {
        id: { in: steps.map((item) => item.id) },
        notified_at: { not: null },
      },
    });

    const ringkasan = `WA terkirim ${terkirim}/${steps.length} approver (${perPengajuan.size} pengajuan)`;
    if (terkirim < steps.length) {
      return {
        status: false,
        message: `${ringkasan}. Gagal: ${Array.from(alasanGagal).join("; ")}`,
      };
    }

    return {
      status: true,
      message: ringkasan,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

export const deletePengajuanOt = async (
  id: number
): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    const result = await prisma.$transaction(async (prisma) => {
      await prisma.pengajuan_overtime_pegawai.deleteMany({
        where: {
          pengajuan_overtime_id: id,
        },
      });

      await prisma.pengajuan_overtime_approval.deleteMany({
        where: {
          pengajuan_overtime_id: id,
        },
      });

      await prisma.pengajuan_overtime.delete({
        where: {
          id,
        },
      });

      return true;
    });

    if (!result) {
      return {
        status: false,
        message: "Delete data failed",
      };
    }

    return {
      status: true,
      message: "Delete data successfully",
    };
  } catch (error) {
    return HandleError(error);
  }
};
