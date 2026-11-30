"use server";

import {
  ALUR_OVERTIME,
  ROLE_APPROVER_OVERTIME,
  ROLE_APPROVER_OVERTIME_LABEL,
  RoleApproverOvertime,
} from "@/libs/AlurOvertime";
import { authOptions } from "@/libs/AuthOptions";
import { DateNowFormat } from "@/libs/DateFormat";
import { HandleError } from "@/libs/Error";
import prisma from "@/libs/Prisma";
import {
  ApproverOvertimeConfigProps,
  PegawaiApproverOvertimeProps,
} from "@/types";
import { getServerSession } from "next-auth";

const MENU_PATH = "config/approver_ot";

const ROLE_LABEL_MAX = 191;

// Akses menu ini dari menu[] di session (JWT).
const getAksesMenu = (session: any) =>
  (session?.user?.menu || [])
    .flatMap((group: any) => group.menu || [])
    .find((item: any) => item.path === MENU_PATH)?.access?.[0] as
    | { view: boolean; update: boolean }
    | undefined;

export const getApproverOt = async (): Promise<{
  status: boolean;
  message: string;
  data: ApproverOvertimeConfigProps[];
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (!getAksesMenu(session)?.view) {
      return {
        status: false,
        message: "You don't have access to this menu",
        data: [],
      };
    }

    const result = await prisma.approver_overtime.findMany({
      select: {
        role: true,
        role_label: true,
        phone: true,
        pegawai: { select: { id: true, nama: true, is_active: true } },
        updated_at: true,
        updated_user: { select: { name: true } },
      },
    });

    // Semua role tampil, termasuk yang belum diatur (data null).
    const data = ROLE_APPROVER_OVERTIME.map((role) => {
      const { role: _role, ...row } =
        result.find((item) => item.role === role) || ({} as any);

      return {
        role,
        default_label: ROLE_APPROVER_OVERTIME_LABEL[role],
        alur: ALUR_OVERTIME.filter((alur) => alur.steps.includes(role)).map(
          (alur) =>
            alur.steps[alur.steps.length - 1] === role
              ? `${alur.label} (FINAL)`
              : alur.label
        ),
        data: _role ? row : null,
      };
    });

    return {
      status: true,
      message: "Data fetched successfully",
      data,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

// Pilihan pegawai approver: pegawai aktif + pegawai yang sedang dipakai.
export const getPegawaiApproverOt = async (
  currentPegawaiId?: number | null
): Promise<{
  status: boolean;
  message: string;
  data: PegawaiApproverOvertimeProps[];
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (!getAksesMenu(session)?.update) {
      return {
        status: false,
        message: "You don't have access to update",
        data: [],
      };
    }

    const result = await prisma.pegawai.findMany({
      select: { id: true, nama: true, telp: true },
      where: {
        OR: [
          { is_active: true, is_deleted: false },
          ...(currentPegawaiId ? [{ id: Number(currentPegawaiId) }] : []),
        ],
      },
      orderBy: { nama: "asc" },
    });

    return {
      status: true,
      message: "Data fetched successfully",
      data: result,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

// Simpan nomor WA hanya angka, awalan 0 / +62 jadi 62.
const normalisasiPhone = (phone: string) => {
  let number = (phone || "").replace(/\D/g, "");
  if (number.startsWith("0")) number = "62" + number.slice(1);
  return number;
};

/**
 * Simpan approver satu role (upsert). Berlaku untuk pengajuan baru: pengajuan
 * yang sedang berjalan sudah menyimpan approver-nya sendiri. Nomor WA baru
 * dipakai juga saat kirim ulang WA, selama orangnya masih sama.
 */
export const editApproverOt = async (data: {
  role: string;
  role_label: string;
  pegawai_id: number | null;
  phone: string;
}): Promise<{
  status: boolean;
  message: string;
}> => {
  try {
    const session: any = await getServerSession(authOptions);
    if (!getAksesMenu(session)?.update) {
      return {
        status: false,
        message: "You don't have access to update",
      };
    }

    if (!ROLE_APPROVER_OVERTIME.includes(data.role as RoleApproverOvertime)) {
      return {
        status: false,
        message: "Role tidak valid",
      };
    }

    const roleLabel = data.role_label?.trim() || "";
    if (!roleLabel) {
      return {
        status: false,
        message: "Label role wajib diisi",
      };
    }
    if (roleLabel.length > ROLE_LABEL_MAX) {
      return {
        status: false,
        message: `Label role maksimal ${ROLE_LABEL_MAX} karakter`,
      };
    }

    const phone = normalisasiPhone(data.phone);
    if (phone.length < 10 || phone.length > 15) {
      return {
        status: false,
        message: "Nomor WA tidak valid (10–15 digit, mis. 6281234567890)",
      };
    }

    const pegawai = data.pegawai_id
      ? await prisma.pegawai.findUnique({
          select: { id: true },
          where: { id: Number(data.pegawai_id) },
        })
      : null;
    if (!pegawai) {
      return {
        status: false,
        message: "Pegawai approver wajib dipilih",
      };
    }

    const value = {
      role_label: roleLabel,
      pegawai_id: pegawai.id,
      phone,
      updated_at: DateNowFormat(),
      updated_by: Number(session.user.id),
    };

    await prisma.approver_overtime.upsert({
      where: { role: data.role },
      update: value,
      create: { role: data.role, ...value },
    });

    return {
      status: true,
      message: "Update data successfully",
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};
