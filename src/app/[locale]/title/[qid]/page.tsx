import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import TitleView from "@/components/TitleView";
import { getTitle } from "@/lib/titles";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string; qid: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { qid } = await params;
  const data = /^Q\d+$/.test(qid) ? await getTitle(qid) : null;
  if (!data) return { title: "Title not found" };
  const { title } = data;
  return {
    title: `${title.title}${title.year ? ` (${title.year})` : ""} filming locations`,
    alternates: { canonical: `/title/${qid}` },
  };
}

export default async function TitlePage({ params }: Props) {
  const { locale, qid } = await params;
  setRequestLocale(locale);
  const data = /^Q\d+$/.test(qid) ? await getTitle(qid) : null;
  if (!data) notFound();
  return <TitleView title={data.title} locations={data.locations} />;
}
