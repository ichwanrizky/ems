"use server";

import {
  decideStepOvertime,
  pesanKeputusanStep,
  processApprovalOvertime,
  sendNotifikasiHasilOvertime,
  SUDAH_DIPUTUSKAN,
} from "@/libs/ApprovalOvertime";
import { HandleError } from "@/libs/Error";
import prisma from "@/libs/Prisma";
import { ApprovalOtPageProps, ApprovalOvertimeProps } from "@/types";
import { Prisma } from "@prisma/client";
import { after } from "next/server";

// Halaman ini tanpa login: uuid adalah satu-satunya "kunci" akses.
// - uuid baris pengajuan_overtime_approval = link per approver (alur multi-approver)
// - uuid pengajuan_overtime = link lama, hanya untuk pengajuan sebelum multi-approver
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LINK_TIDAK_BERLAKU =
  "Link tidak berlaku. Gunakan link approval yang dikirim lewat WA.";

const PENGAJUAN_SELECT = {
  department: { select: { nama_department: true } },
  sub_department: { select: { nama_sub_department: true } },
  pengajuan_overtime_pegawai: {
    select: { pegawai: { select: { id: true, nama: true } } },
  },
  tanggal: true,
  jam_from: true,
  jam_to: true,
  job_desc: true,
  remark: true,
  status: true,
  approve_date: true,
  approve_via_link: true,
  user: { select: { name: true } },
} satisfies Prisma.pengajuan_overtimeSelect;

// Tanpa uuid: link approver lain tidak boleh ikut terkirim ke halaman publik.
const STEP_SELECT = {
  id: true,
  urutan: true,
  role_label: true,
  is_final: true,
  status: true,
  catatan: true,
  acted_at: true,
  // Nama admin yang bypass tidak ditampilkan di halaman publik.
  is_bypass: true,
  approver_pegawai: { select: { nama: true } },
} satisfies Prisma.pengajuan_overtime_approvalSelect;

export const getApprovalOt = async (
  uuid: string
): Promise<{
  status: boolean;
  message: string;
  data?: ApprovalOtPageProps;
}> => {
  try {
    if (!UUID_REGEX.test(uuid)) {
      return {
        status: false,
        message: "Invalid link",
      };
    }

    // Link per approver.
    const step = await prisma.pengajuan_overtime_approval.findUnique({
      select: {
        ...STEP_SELECT,
        pengajuan_overtime: {
          select: {
            ...PENGAJUAN_SELECT,
            pengajuan_overtime_approval: {
              select: STEP_SELECT,
              orderBy: { urutan: "asc" },
            },
          },
        },
      },
      where: { uuid },
    });

    if (step) {
      const { pengajuan_overtime, ...stepData } = step;
      const { pengajuan_overtime_approval, ...pengajuan } = pengajuan_overtime;

      return {
        status: true,
        message: "Data fetched successfully",
        data: {
          pengajuan: pengajuan as ApprovalOvertimeProps,
          step: stepData,
          approvals: pengajuan_overtime_approval,
        },
      };
    }

    // Link lama: hanya untuk pengajuan yang belum punya baris approval.
    const pengajuan = await prisma.pengajuan_overtime.findUnique({
      select: {
        ...PENGAJUAN_SELECT,
        _count: { select: { pengajuan_overtime_approval: true } },
      },
      where: { uuid },
    });

    if (!pengajuan) {
      return {
        status: false,
        message: "Data not found",
      };
    }

    const { _count, ...pengajuanData } = pengajuan;
    if (_count.pengajuan_overtime_approval > 0) {
      return {
        status: false,
        message: LINK_TIDAK_BERLAKU,
      };
    }

    return {
      status: true,
      message: "Data fetched successfully",
      data: {
        pengajuan: pengajuanData as ApprovalOvertimeProps,
        step: null,
        approvals: [],
      },
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

/**
 * Approve (1) / reject (2) lewat link. Logika keputusan step ada di
 * decideStepOvertime (dipakai juga bypass ADMINISTRATOR di menu Pengajuan OT).
 * Step final → hasilnya dikirim ke WA pengaju.
 * Approve hanya lewat klik tombol (bukan saat link dibuka), supaya preview
 * link WA tidak ikut meng-approve.
 */
export const approvalOtByUuid = async (
  uuid: string,
  status: number,
  catatan?: string
): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    if (!UUID_REGEX.test(uuid)) {
      return {
        status: false,
        message: "Invalid link",
      };
    }

    if (status !== 1 && status !== 2) {
      return {
        status: false,
        message: "Invalid approval status",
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
      where: { uuid },
    });

    // Link lama.
    if (!step) {
      const pengajuan = await prisma.pengajuan_overtime.findUnique({
        select: {
          id: true,
          _count: { select: { pengajuan_overtime_approval: true } },
        },
        where: { uuid },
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
          message: LINK_TIDAK_BERLAKU,
        };
      }

      return await processApprovalOvertime(pengajuan.id, status, {
        approve_by: null,
        approve_via_link: true,
      });
    }

    const decided = await decideStepOvertime(step, status as 1 | 2, {
      catatan: catatan?.trim().slice(0, 191) || null,
      acted_by: null,
      is_bypass: false,
    });

    if (!decided) {
      return {
        status: false,
        message: SUDAH_DIPUTUSKAN,
      };
    }

    // Hasil final dikirim ke WA pengaju lewat antrian, setelah respons, jadi
    // approver tidak menunggu antrian. Gagal kirim tidak membatalkan approval.
    if (step.is_final) {
      after(async () => {
        const notif = await sendNotifikasiHasilOvertime(step.id);
        if (!notif.status) {
          console.error(
            `[WA] hasil pengajuan OT ${step.pengajuan_overtime_id}: ${notif.message}`
          );
        }
      });
    }

    return {
      status: true,
      message: pesanKeputusanStep(
        status as 1 | 2,
        step.is_final,
        step.pengajuan_overtime.pengajuan_overtime_approval[0]?.role_label
      ),
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};
