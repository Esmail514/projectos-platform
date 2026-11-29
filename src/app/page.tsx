import { cookies } from "next/headers";
import ProjectOSClient from "@/components/ProjectOSClient";
import { getSessionAuthFromToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  const cookieStore = await cookies();
  const token = cookieStore.get("projectos_session")?.value;
  const { user } = await getSessionAuthFromToken(token);

  return <ProjectOSClient initialUser={user} />;
}
