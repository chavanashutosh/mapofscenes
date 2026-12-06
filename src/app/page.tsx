import FilmMapApp from "@/components/FilmMapApp";
import { getCurrentUser } from "@/lib/auth";
import { getPublishedLocations } from "@/lib/locations";

type Props = {
  searchParams: Promise<{ loc?: string | string[] }>;
};

export default async function HomePage({ searchParams }: Props) {
  const [locations, user, params] = await Promise.all([
    getPublishedLocations(),
    getCurrentUser(),
    searchParams,
  ]);
  const loc = typeof params.loc === "string" ? params.loc : null;
  return <FilmMapApp locations={locations} user={user} initialLocationId={loc} />;
}
