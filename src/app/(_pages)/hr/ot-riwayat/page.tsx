import { authOptions } from "@/libs/AuthOptions";
import { AccessProps, SeesionProps } from "@/types";
import { getServerSession } from "next-auth";
import React from "react";
import OTRiwayatView from "./_components/OTRiwayatView";

export default async function OTRiwayatPage() {
  const session: SeesionProps | null = await getServerSession(authOptions);

  if (!session) return null;

  const targetPath = "hr/ot-riwayat";
  // Hapus riwayat = hapus pengajuan OT, jadi hak hapusnya tetap ikut menu
  // Pengajuan OT. Role tanpa menu Pengajuan OT (mis. DIREKTUR - PJ) hanya lihat.
  const pengajuanPath = "hr/ot-pengajuan";

  type MenuItem = {
    id: number;
    menu: string;
    path: string;
    access: AccessProps[];
  };

  const allMenus = (session.user.menu?.map((group) => group.menu || []).flat() ||
    []) as MenuItem[];

  const foundMenu = allMenus.find((menuItem) => menuItem.path === targetPath);
  const pengajuanMenu = allMenus.find(
    (menuItem) => menuItem.path === pengajuanPath
  );

  return (
    <div className="main-content" style={{ height: "90vh", overflowY: "auto" }}>
      <div className="page-breadcrumb d-none d-sm-flex align-items-center mb-3">
        <div className="breadcrumb-title pe-3">Data Riwayat OT</div>
      </div>

      {foundMenu ? (
        <OTRiwayatView
          accessDepartment={session.user.access_department || []}
          accessMenu={pengajuanMenu?.access[0] || ({} as AccessProps)}
          accessSubDepartment={session.user.access_sub_department || []}
          isAdmin={session.user.role_id === 1}
        />
      ) : (
        <div className="d-flex justify-content-center align-items-center text-danger">
          Access Denied
        </div>
      )}
    </div>
  );
}
