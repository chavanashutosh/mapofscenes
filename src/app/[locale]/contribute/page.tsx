import { setRequestLocale } from "next-intl/server";
import ContributeForm from "@/components/ContributeForm";
import { getCurrentUser } from "@/lib/auth";
import { redirect } from "@/i18n/navigation";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function one(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.slice(0, 200) : "";
}

export default async function ContributePage({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  // Prefill from a catalogue title page ("Add a location").
  const prefill = {
    title: one(sp.title),
    kind: one(sp.kind) === "series" ? ("series" as const) : ("movie" as const),
    year: /^\d{4}$/.test(one(sp.year)) ? one(sp.year) : "",
    titleQid: /^Q\d{1,12}$/.test(one(sp.qid)) ? one(sp.qid) : "",
  };
  const query = new URLSearchParams(
    Object.entries({ title: prefill.title, kind: one(sp.kind), year: prefill.year, qid: prefill.titleQid }).filter(
      ([, v]) => v,
    ),
  ).toString();
  setRequestLocale(locale);

  const user = await getCurrentUser();
  if (!user) {
    const next = query ? `/contribute?${query}` : "/contribute";
    redirect({ href: `/login?next=${encodeURIComponent(next)}`, locale });
    return null;
  }
  return <ContributeForm user={user} prefill={prefill.title ? prefill : undefined} />;
}
