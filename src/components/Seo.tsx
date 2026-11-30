import React from 'react';
import Head from 'expo-router/head';

export const SITE_URL = 'https://vinyly.ai';
/** 1200×630 share picture (public/og-image.png, made by scripts/og-image.py). */
const OG_IMAGE = `${SITE_URL}/og-image.png`;

/**
 * Title, description and share-preview tags for a page, written into the
 * pre-rendered HTML (search engines, AI crawlers and link previews read
 * those; they don't run the app). Use on every page people can reach
 * signed out. `noindex` for pages that shouldn't show up in search
 * (collections, invites).
 */
export function Seo({ title, description, path, noindex, jsonLd }: {
  title: string;
  description: string;
  /** e.g. "/" or "/privacy" */
  path: string;
  noindex?: boolean;
  /** schema.org data (JSON-LD). */
  jsonLd?: object;
}) {
  const url = SITE_URL + path;
  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta name="robots" content={noindex ? 'noindex' : 'index, follow'} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Vinyly" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={OG_IMAGE} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={OG_IMAGE} />
      {jsonLd ? <script type="application/ld+json">{JSON.stringify(jsonLd)}</script> : null}
    </Head>
  );
}
