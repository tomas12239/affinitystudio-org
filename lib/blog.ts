import type { Metadata } from "next";
import posts from "@/data/blog/posts.json";
import { buildCanonical } from "@/lib/seo";

// Trusted, version-controlled editorial HTML; never insert user HTML here.
export const blogPosts = posts;
export const blogPath = (slug?: string) => slug ? `/blog/${slug}/` : "/blog/";
export const blogUrl = (slug?: string) => buildCanonical("en", blogPath(slug));
export const blogTitle = "AI Video & Image Guides | AffinityStudio Blog";
export const blogDescription = "Explore AI video and image guides, practical prompt templates, character consistency workflows, and tips for improving your results.";
export function blogMetadata(title: string, description: string, slug?: string, image?: string): Metadata {
  const url = blogUrl(slug);
  return {
    title, description,
    alternates: { canonical: url, languages: { en: url, "x-default": url } },
    // Blog routes remain unpublished during the Phase One launch. Middleware
    // returns a noindex response too; keeping metadata aligned is a second
    // layer of protection if the route gate changes later.
    robots: { index: false, follow: true },
    openGraph: { title, description, url, type: slug ? "article" : "website", locale: "en_US", siteName: "AffinityStudio", ...(image ? {images: [{url: image, width: 1672, height: 941, alt: title}]} : {}) },
    twitter: { card: "summary_large_image", title, description, ...(image ? {images: [image]} : {}) },
  };
}
export function breadcrumbs(slug?: string, title?: string) {
  return { "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: buildCanonical("en") },
    { "@type": "ListItem", position: 2, name: "Blog", item: blogUrl() },
    ...(slug ? [{ "@type": "ListItem", position: 3, name: title, item: blogUrl(slug) }] : []),
  ] };
}
