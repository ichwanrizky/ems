import React from "react";
import HasilOtView from "./_components/HasilOtView";

export default async function HasilOt({
  params,
}: {
  params: Promise<{ uuid: string }>;
}) {
  const uuid = (await params).uuid;

  return <HasilOtView uuid={uuid} />;
}
