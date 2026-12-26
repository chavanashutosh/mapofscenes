import { setRequestLocale } from "next-intl/server";
import AuthForm from "@/components/AuthForm";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "@/i18n/navigation";

export const metadata = { robots: { index: false, follow: false } };

type Props = {
  params: Promise<{ locale: string; next?: string }>;
  searchParams: Promise<{ next?: string }>;
};

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await getCurrentUser();
  const sp = await searchParams;
  const next =
    typeof sp.next === "string" && sp.next.startsWith("/")
      ? sp.next
      : "/contribute";

  if (user) redirect({ href: next, locale });
  return <AuthForm mode="login" nextPath={next} />;
}
