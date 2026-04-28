import { SkeletonGrid } from "@/components/grid/SkeletonGrid";

/** Streamed instantly while the gallery server-component runs. */
export default function Loading() {
  return <SkeletonGrid />;
}
