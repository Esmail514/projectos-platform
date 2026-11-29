import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionAuthFromToken } from "@/lib/auth";
import { LoginRouteClient } from "@/components/LoginRouteClient";

export const dynamic = "force-dynamic";

export default async function LoginRoutePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("projectos_session")?.value;
  const { user } = await getSessionAuthFromToken(token);

  if (user) {
    redirect("/");
  }

  return <LoginRouteClient />;
}
