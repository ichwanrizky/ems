import React from "react";
import AntrianWaView from "./_components/AntrianWaView";
import { AccessProps, SeesionProps } from "@/types";
import { getServerSession } from "next-auth";
import { authOptions } from "@/libs/AuthOptions";

export default async function AntrianWaPage() {
  const session: SeesionProps | null = await getServerSession(authOptions);
  if (!session) return null;

  const targetPath = "config/antrian_wa";

  const allMenus =
    session.user.menu?.map((group) => group.menu || []).flat() || [];

  const foundMenu = allMenus.find(
    (menuItem) => menuItem.path === targetPath
  ) as {
    id: number;
    menu: string;
    path: string;
    access: AccessProps[];
  };

  return (
    <div className="main-content" style={{ height: "90vh", overflowY: "auto" }}>
      <div className="page-breadcrumb d-none d-sm-flex align-items-center mb-3">
        <div className="breadcrumb-title pe-3">Antrian WA</div>
      </div>

      {foundMenu?.access[0]?.view ? (
        <AntrianWaView accessMenu={foundMenu.access[0]} />
      ) : (
        <div className="d-flex justify-content-center align-items-center text-danger">
          Access Denied
        </div>
      )}
    </div>
  );
}
