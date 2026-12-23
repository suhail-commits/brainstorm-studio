import type { Metadata } from "next";
import { Workspace } from "@/components/studio/workspace";
import { PageAtmosphere } from "@/components/marketing/atmosphere";

export const metadata: Metadata = {
  title: "Workspace — Brainstorm Studio",
  description: "Put an idea in. Get a verdict with its sources.",
};

/** The research canvas and conversation panel share one workspace. */
export default function WorkspacePage() {
  return (
    <div className="relative">
      <PageAtmosphere quiet />
      <Workspace />
    </div>
  );
}
