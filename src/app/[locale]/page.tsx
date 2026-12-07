import { setRequestLocale } from "next-intl/server";
import FilmMapApp from "@/components/FilmMapApp";
import { getCurrentUser } from "@/lib/auth";
import { getPublishedLocations } from "@/lib/locations";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ loc?: string | string[] }>;
};

export default async function HomePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [locations, user, sp] = await Promise.all([
    getPublishedLocations(),
    getCurrentUser(),
    searchParams,
  ]);
  const loc = typeof sp.loc === "string" ? sp.loc : null;
  return <FilmMapApp locations={locations} user={user} initialLocationId={loc} />;
}
