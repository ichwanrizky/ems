"use server";
import { authOptions } from "@/libs/AuthOptions";
import { HandleError } from "@/libs/Error";
import prisma from "@/libs/Prisma";
import { RiwayatOvertimeProps } from "@/types";
import { getServerSession } from "next-auth";

export const getRiwayatOt = async (
  search?: string,
  filter?: {
    department: string | number;
    sub_department?: string | number;
    tahun: string | number;
    bulan: string | number;
  },
  currentPage?: number
): Promise<{
  status: boolean;
  message: string;
  data: RiwayatOvertimeProps[] | [];
  total_data: number;
}> => {
  try {
    const session: any = await getServerSession(authOptions);

    const condition = {
      where: {
        status: {
          not: 0,
        },
        tahun: Number(filter?.tahun),
        bulan: Number(filter?.bulan),
        department_id: Number(filter?.department),
        ...(filter?.sub_department
          ? { sub_department_id: Number(filter?.sub_department) }
          : {
              sub_department_id: {
                in: session.user.access_sub_department.map(
                  (item: any) => item.sub_department.id
                ),
              },
            }),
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
    };

    const [totalData, result] = await Promise.all([
      prisma.pengajuan_overtime.count({ ...condition }),
      prisma.pengajuan_overtime.findMany({
      select: {
        id: true,
        uuid: true,
        hasil_kerja: true,
        hasil_kerja_at: true,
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
        status: true,
        user: {
          select: {
            name: true,
          },
        },
        approve_date: true,
        approve_via_link: true,
        pengajuan_overtime_approval: {
          select: {
            id: true,
            urutan: true,
            role_label: true,
            is_final: true,
            status: true,
            catatan: true,
            acted_at: true,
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
      ...condition,
      orderBy: {
        tanggal: "desc",
      },
      skip: currentPage ? (currentPage - 1) * 10 : 0,
      take: currentPage ? 10 : undefined,
    }),
    ]);

    if (!result) {
      return {
        status: false,
        message: "Data not found",
        data: [],
        total_data: 0,
      };
    }

    // uuid = kunci link isi hasil kerja tanpa login: hanya untuk administrator,
    // dan hanya untuk pengajuan alur multi-approver yang disetujui (alur lama
    // tidak wajib isi hasil kerja).
    const isAdmin = Number(session.user.role_id) === 1;

    const newData = result.map((item, index) => ({
      number: currentPage
        ? (Number(currentPage) - 1) * 10 + index + 1
        : index + 1,
      ...item,
      uuid:
        isAdmin &&
        item.status === 1 &&
        item.pengajuan_overtime_approval.length > 0
          ? item.uuid
          : null,
    }));

    return {
      status: true,
      message: "Data fetched successfully",
      data: newData as RiwayatOvertimeProps[],
      total_data: totalData,
    };
  } catch (error) {
    return HandleError(error) as any;
  }
};

export const deleteRiwayatOt = async (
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

      await prisma.overtime.deleteMany({
        where: {
          pengajuan_overtime_id: id,
        },
      });

      // Baris approval per approver (FK ke pengajuan_overtime).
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
