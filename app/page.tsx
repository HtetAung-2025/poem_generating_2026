import { Exhibition } from "./exhibition";

type Query = Record<string, string | string[] | undefined>;
const first = (value: Query[string]) => Array.isArray(value) ? value[0] : value;

export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const view = first(query.view);
  return <Exhibition
    view={view === "students" || view === "booth" || view === "second" || view === "legacy" || view === "poem-gallery" ? view : "visitor"}
    studentCode={first(query.student) || ""}
    boothCode={first(query.code) || ""}
  />;
}
