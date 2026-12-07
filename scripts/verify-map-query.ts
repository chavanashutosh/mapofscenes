import "dotenv/config";
import {
  countPublishedLocations,
  getMapMeta,
  queryListGroups,
  queryMapFeatures,
} from "../src/lib/locations";

async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const t0 = Date.now();
  const value = await fn();
  console.log(`${label}: ${Date.now() - t0}ms`);
  return value;
}

async function main() {
  const bbox = { west: -20, south: 30, east: 40, north: 70 };
  console.log({ total: await timed("count", () => countPublishedLocations()) });
  const clusters = await timed("clusters", () =>
    queryMapFeatures({ bbox, zoom: 3, filters: {} }),
  );
  const points = await timed("points", () =>
    queryMapFeatures({ bbox, zoom: 12, filters: {} }),
  );
  const meta = await timed("meta", () => getMapMeta({}));
  const list = await timed("list", () =>
    queryListGroups({
      browse: "films",
      sort: "title-asc",
      page: 1,
      pageSize: 10,
      filters: {},
    }),
  );
  console.log({
    clusterFeatures: clusters.features.length,
    pointFeatures: points.features.length,
    capped: points.capped,
    countries: meta.countries.length,
    listTotal: list.total,
    listPage: list.groups.length,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
