import type { Metadata } from "next";
import dynamic from "next/dynamic";

const SearchResultsPage = dynamic(() => import("@/features/SearchResultsPage"));

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Search - Sessions Portal" };
}

export default function Results() {
  return <SearchResultsPage />;
}
