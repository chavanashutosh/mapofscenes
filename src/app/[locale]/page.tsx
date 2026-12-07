import { setRequestLocale } from "next-intl/server";
import FilmMapApp from "@/components/FilmMapApp";
import { getCurrentUser } from "@/lib/auth";
import { getPublishedLocationById } from "@/lib/locations";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ loc?: string | string[] }>;
};

export default async function HomePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [user, sp] = await Promise.all([getCurrentUser(), searchParams]);
  const loc = typeof sp.loc === "string" ? sp.loc : null;
  // Pins load in the browser from /api/map/points; only a shared ?loc= is
  // rendered up front so share links open straight to their spot.
  const initialLocation = loc ? await getPublishedLocationById(loc) : null;
  return <FilmMapApp user={user} initialLocation={initialLocation} />;
}
