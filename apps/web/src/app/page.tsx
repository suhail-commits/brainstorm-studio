import { PageAtmosphere } from "@/components/marketing/atmosphere";
import { Hero } from "@/components/marketing/hero";
import { Investigation } from "@/components/marketing/investigation";
import { Nav } from "@/components/marketing/nav";
import { IdeaTimeline } from "@/components/marketing/timeline";
import { WorldImpact } from "@/components/marketing/world";

/** Name → process → sample → globe → workspace. */
export default function Home() {
  return (
    <div className="landing-page">
      <PageAtmosphere />
      <Nav />
      <main>
        <Hero />

        <IdeaTimeline />

        <Investigation />

        <WorldImpact />
      </main>
    </div>
  );
}
