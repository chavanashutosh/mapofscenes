import { setRequestLocale } from "next-intl/server";
import ContributeForm from "@/components/ContributeForm";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "@/i18n/navigation";

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function ContributePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await getCurrentUser();
  if (!user) {
    redirect({ href: "/login?next=/contribute", locale });
    return null;
  }
  return <ContributeForm user={user} />;
}
