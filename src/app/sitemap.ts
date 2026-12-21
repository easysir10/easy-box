import type { MetadataRoute } from "next";
import { TOOLS } from "@/lib/pricing";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPaths = ["", "/recharge", "/feedback", "/tasks"];
  const lastModified = new Date();
  return [
    ...staticPaths.map((p) => ({ url: `${SITE_URL}${p}`, lastModified })),
    ...TOOLS.filter((t) => t.enabled).map((t) => ({
      url: `${SITE_URL}/tools/${t.id}`,
      lastModified,
    })),
  ];
}
