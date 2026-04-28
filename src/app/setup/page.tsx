import { Suspense } from "react";

import { SetupClient } from "@/components/setup/SetupClient";

export const dynamic = "force-dynamic";

export default function SetupPage() {
  return (
    <Suspense>
      <SetupClient />
    </Suspense>
  );
}
