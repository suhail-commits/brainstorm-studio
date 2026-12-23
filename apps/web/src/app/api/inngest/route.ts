import { serve } from "inngest/next";
import { studioJobs, researchJob } from "@/lib/server/studio-jobs";
export const runtime = "nodejs";
export const maxDuration = 300;
export const { GET, POST, PUT } = serve({ client: studioJobs, functions: [researchJob] });
