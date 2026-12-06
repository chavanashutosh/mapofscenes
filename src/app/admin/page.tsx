import { redirect } from "next/navigation";
import AdminPanel from "@/components/AdminPanel";
import { getCurrentUser, listPublicUsers, requireAdmin } from "@/lib/auth";
import { getSubmissions } from "@/lib/locations";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");

  const admin = await requireAdmin();
  if (!admin) redirect("/");

  const [submissions, users] = await Promise.all([
    getSubmissions(),
    listPublicUsers(),
  ]);

  return (
    <AdminPanel
      admin={admin}
      initialSubmissions={submissions}
      initialUsers={users}
    />
  );
}
