import { setRequestLocale } from "next-intl/server";
import AdminPanel from "@/components/AdminPanel";
import { getCurrentUser, listPublicUsers, requireAdmin } from "@/lib/auth";
import { getSubmissions } from "@/lib/locations";
import { redirect } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function AdminPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await getCurrentUser();
  if (!user) redirect({ href: "/login?next=/admin", locale });

  const admin = await requireAdmin();
  if (!admin) { redirect({ href: "/", locale }); return null; }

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
