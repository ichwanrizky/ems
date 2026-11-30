"use server";
import {
  getBatasIsiHasilKerja,
  getStatusHasilKerja,
  StatusHasilKerja,
} from "@/libs/AlurOvertime";
import { authOptions } from "@/libs/AuthOptions";
import { DateNowFormat } from "@/libs/DateFormat";
import { HandleError } from "@/libs/Error";
import prisma from "@/libs/Prisma";
import { RekapHasilOtProps, RekapHasilOtSummaryProps } from "@/types";
import { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";

const MENU_PATH = "hr/ot-rekap-hasil";
const TANGGAL_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RENTANG_HARI = 366;
const MS_PER_HARI = 24 * 60 * 60 * 1000;

const SUMMARY_KOSONG: RekapHasilOtSummaryProps = {
  total: 0,
  total_pegawai: 0,
  sudah: 0,
  belum: 0,
  lewat: 0,
};

// "YYYY-MM-DD" → Date @db.Date (tengah malam UTC). null kalau tidak valid.
const parseTanggal = (value: string) => {
  if (!TANGGAL_REGEX.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return isNaN(date.getTime()) ? null : date;
};

/**
 * Rekap hasil kerja OT: pengajuan yang disetujui dalam rentang tanggal.
 * Hanya pengajuan alur multi-approver (yang dapat link isi hasil kerja di WA)
 * atau yang hasil kerjanya terisi, supaya pengajuan lama tidak terhitung
 * "tidak diisi".
 * Status hasil kerja dihitung dari batas waktu (bukan kolom DB), jadi filter
 * status, ringkasan, dan pagination dikerjakan setelah query.
 */
export const getRekapHasilOt = async (
  search: string,
  filter: {
    department: string | number;
    sub_department?: string | number;
    startDate: string;
    endDate: string;
    status_hasil?: string;
  },
  currentPage?: number
): Promise<{
  status: boolean;
  message: string;
  data: RekapHasilOtProps[];
  total_data: number;
  summary: RekapHasilOtSummaryProps;
}> => {
  const gagal = (message: string) => ({
    status: false,
    message,
    data: [],
    total_data: 0,
    summary: SUMMARY_KOSONG,
  });

  try {
    const session: any = await getServerSession(authOptions);
    if (!session) return gagal("Unauthorized");

    const hasMenu = (session.user.menu || []).some((group: any) =>
      (group.menu || []).some((item: any) => item.path === MENU_PATH)
    );
    if (!hasMenu) return gagal("Access denied");

    const departmentId = Number(filter.department);
    const accessDepartmentIds: number[] = (
      session.user.access_department || []
    ).map((item: any) => item.department.id);
    if (!accessDepartmentIds.includes(departmentId)) {
      return gagal("Access denied (department)");
    }

    const accessSubDepartmentIds: number[] = (
      session.user.access_sub_department || []
    ).map((item: any) => item.sub_department.id);
    const subDepartmentId = filter.sub_department
      ? Number(filter.sub_department)
      : null;
    if (subDepartmentId && !accessSubDepartmentIds.includes(subDepartmentId)) {
      return gagal("Access denied (sub department)");
    }

    const startDate = parseTanggal(filter.startDate);
    const endDate = parseTanggal(filter.endDate);
    if (!startDate || !endDate || startDate > endDate) {
      return gagal("Rentang tanggal tidak valid");
    }
    if ((endDate.getTime() - startDate.getTime()) / MS_PER_HARI > MAX_RENTANG_HARI) {
      return gagal(`Rentang tanggal maksimal ${MAX_RENTANG_HARI} hari`);
    }

    const keyword = search?.trim();
    const where: Prisma.pengajuan_overtimeWhereInput = {
      status: 1,
      department_id: departmentId,
      sub_department_id: subDepartmentId ?? { in: accessSubDepartmentIds },
      tanggal: { gte: startDate, lte: endDate },
      AND: [
        {
          OR: [
            { pengajuan_overtime_approval: { some: {} } },
            { hasil_kerja: { not: null } },
          ],
        },
        ...(keyword
          ? [
              {
                OR: [
                  { job_desc: { contains: keyword } },
                  { remark: { contains: keyword } },
                  { hasil_kerja: { contains: keyword } },
                  { created_user: { is: { name: { contains: keyword } } } },
                  {
                    pengajuan_overtime_pegawai: {
                      some: { pegawai: { nama: { contains: keyword } } },
                    },
                  },
                ],
              },
            ]
          : []),
      ],
    };

    const result = await prisma.pengajuan_overtime.findMany({
      select: {
        id: true,
        tanggal: true,
        jam_from: true,
        jam_to: true,
        department: { select: { nama_department: true } },
        sub_department: { select: { nama_sub_department: true } },
        pengajuan_overtime_pegawai: {
          select: { pegawai: { select: { id: true, nama: true } } },
          orderBy: { pegawai: { nama: "asc" } },
        },
        job_desc: true,
        remark: true,
        hasil_kerja: true,
        hasil_kerja_at: true,
        created_user: { select: { name: true } },
      },
      where,
      orderBy: [{ tanggal: "desc" }, { jam_from: "desc" }, { id: "desc" }],
    });

    const now = DateNowFormat();
    const rows = result.map((item) => ({
      ...item,
      batas_isi: getBatasIsiHasilKerja(item),
      status_hasil: getStatusHasilKerja(item, now),
    }));

    const summary: RekapHasilOtSummaryProps = {
      total: rows.length,
      total_pegawai: rows.reduce(
        (sum, item) => sum + item.pengajuan_overtime_pegawai.length,
        0
      ),
      sudah: rows.filter((item) => item.status_hasil === "SUDAH").length,
      belum: rows.filter((item) => item.status_hasil === "BELUM").length,
      lewat: rows.filter((item) => item.status_hasil === "LEWAT").length,
    };

    const statusHasil = filter.status_hasil as StatusHasilKerja | undefined;
    const filtered = statusHasil
      ? rows.filter((item) => item.status_hasil === statusHasil)
      : rows;

    const offset = currentPage ? (currentPage - 1) * 10 : 0;
    const paged = currentPage ? filtered.slice(offset, offset + 10) : filtered;

    return {
      status: true,
      message: "Data fetched successfully",
      data: paged.map((item, index) => ({
        number: offset + index + 1,
        ...item,
      })) as RekapHasilOtProps[],
      total_data: filtered.length,
      summary,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};
