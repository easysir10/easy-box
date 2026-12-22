import type { MetadataRoute } from "next";
import { TOOLS } from "@/lib/pricing";
import { SCENARIOS } from "@/lib/scenarios";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPaths = ["", "/about", "/privacy", "/terms", "/feedback", "/tasks", "/solutions"];
  const lastModified = new Date();
  return [
    ...staticPaths.map((p) => ({ url: `${SITE_URL}${p}`, lastModified })),
    ...TOOLS.filter((t) => t.enabled).map((t) => ({
      url: `${SITE_URL}/tools/${t.id}`,
      lastModified,
    })),
    ...SCENARIOS.map((scenario) => ({
      url: `${SITE_URL}/solutions/${scenario.slug}`,
      lastModified,
    })),
  ];
}
