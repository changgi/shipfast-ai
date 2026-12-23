import type { MetadataRoute } from "next";
import { ALL_DOCS, docHref } from "@/lib/docs";
import { POSTS } from "@/lib/posts";
import { site } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = site.url.replace(/\/$/, "");
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    {
      url: `${base}/pricing`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.9,
    },
    { url: `${base}/docs`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    {
      url: `${base}/docs/ko`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    { url: `${base}/blog`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/login`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];

  const postRoutes: MetadataRoute.Sitemap = POSTS.map((post) => ({
    url: `${base}/blog/${post.slug}`,
    lastModified: new Date(`${post.date}T00:00:00Z`),
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  const docRoutes: MetadataRoute.Sitemap = ALL_DOCS.map((doc) => ({
    url: `${base}${docHref(doc)}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: doc.lang === "ko" ? 0.4 : 0.6,
  }));

  return [...staticRoutes, ...docRoutes, ...postRoutes];
}
