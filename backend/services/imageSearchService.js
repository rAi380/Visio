import { env } from '../config/env.js';
import { getCache, setCache } from '../config/redis.js';

function stripHtmlTags(str = '') {
  return String(str)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanFileTitle(rawTitle = '') {
  return rawTitle
    .replace(/^File:/i, '')
    .replace(/\.(svg|png|jpe?g|webp|gif)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

export async function searchWikimediaCommons(query, limit = 6) {
  const endpoint = new URL('https://commons.wikimedia.org/w/api.php');
  endpoint.searchParams.set('action', 'query');
  endpoint.searchParams.set('format', 'json');
  endpoint.searchParams.set('origin', '*');
  endpoint.searchParams.set('generator', 'search');
  endpoint.searchParams.set('gsrnamespace', '6');
  endpoint.searchParams.set('gsrsearch', `${query} filetype:bitmap|drawing`);
  endpoint.searchParams.set('gsrlimit', String(Math.min(limit * 3, 20)));
  endpoint.searchParams.set('prop', 'imageinfo');
  endpoint.searchParams.set('iiprop', 'url|extmetadata|mime|size');
  endpoint.searchParams.set('iiurlwidth', '1200');

  const response = await fetch(endpoint.toString(), {
    headers: {
      'User-Agent': 'VisioMeetAI/1.0 (Educational Video Conferencing Platform)',
    },
  });

  if (!response.ok) {
    throw new Error(`Wikimedia Commons HTTP ${response.status}`);
  }

  const data = await response.json();
  const pages = Object.values(data?.query?.pages || {});

  const allowedMimes = new Set([
    'image/svg+xml',
    'image/png',
    'image/jpeg',
    'image/webp',
  ]);

  const candidates = [];

  for (const page of pages) {
    const info = page?.imageinfo?.[0];
    if (!info) continue;
    if (!allowedMimes.has(info.mime)) continue;
    if (info.width && info.width < 220) continue;

    const meta = info.extmetadata || {};
    const license =
      stripHtmlTags(meta.LicenseShortName?.value) ||
      stripHtmlTags(meta.UsageTerms?.value) ||
      'Wikimedia Commons Open License';

    const artist = stripHtmlTags(meta.Artist?.value) || 'Wikimedia Commons Contributor';
    const description = stripHtmlTags(meta.ImageDescription?.value);
    const title = cleanFileTitle(page.title || description || query);

    // Filter out obvious non-educational portraits/logos if possible
    const lowerTitle = `${title} ${description}`.toLowerCase();
    if (
      lowerTitle.includes('icon') &&
      info.width < 400 &&
      !lowerTitle.includes('diagram')
    ) {
      continue;
    }

    const imageUrl = info.thumburl || info.url;
    if (!imageUrl) continue;

    const isDiagram =
      info.mime === 'image/svg+xml' ||
      /diagram|anatomy|chart|cycle|structure|map|scheme|cross[- ]section|labeled/i.test(
        lowerTitle
      );

    candidates.push({
      title: title.slice(0, 120),
      imageUrl,
      thumbUrl: info.thumburl || info.url,
      source: 'wikimedia',
      attribution: `${artist} · Wikimedia Commons`,
      license,
      sourcePageUrl: info.descriptionurl || 'https://commons.wikimedia.org',
      score: isDiagram ? 2 : 1,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit).map(({ score: _s, ...rest }) => rest);
}

export async function searchUnsplash(query, limit = 4) {
  if (!env.UNSPLASH_ACCESS_KEY) {
    return [];
  }

  const endpoint = new URL('https://api.unsplash.com/search/photos');
  endpoint.searchParams.set('query', query);
  endpoint.searchParams.set('per_page', String(limit));
  endpoint.searchParams.set('content_filter', 'high');

  const response = await fetch(endpoint.toString(), {
    headers: {
      Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY}`,
      'Accept-Version': 'v1',
    },
  });

  if (!response.ok) {
    throw new Error(`Unsplash HTTP ${response.status}`);
  }

  const data = await response.json();
  const results = Array.isArray(data?.results) ? data.results : [];

  return results.map((item) => ({
    title: item.alt_description || item.description || query,
    imageUrl: item.urls?.regular || item.urls?.small,
    thumbUrl: item.urls?.small || item.urls?.thumb,
    source: 'unsplash',
    attribution: `Photo by ${item.user?.name || 'Unsplash Creator'} on Unsplash`,
    license: 'Unsplash License',
    sourcePageUrl: item.links?.html || 'https://unsplash.com',
  }));
}

export async function searchEducationalVisuals(
  query,
  { excludeUrls = [], limit = 6 } = {}
) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) return [];

  const cacheKey = `visuals:${cleanQuery.toLowerCase()}`;
  let cached = await getCache(cacheKey);

  if (!cached) {
    const results = [];
    const seen = new Set();

    try {
      const wikimediaResults = await searchWikimediaCommons(cleanQuery, 6);
      for (const item of wikimediaResults) {
        if (!seen.has(item.imageUrl)) {
          seen.add(item.imageUrl);
          results.push(item);
        }
      }
    } catch (err) {
      console.warn('[ImageSearch] Wikimedia search failed:', err.message);
    }

    // Fallback or secondary illustrative enrichment from Unsplash if few results or configured
    if (results.length < 4 && env.UNSPLASH_ACCESS_KEY) {
      try {
        const unsplashResults = await searchUnsplash(cleanQuery, 4);
        for (const item of unsplashResults) {
          if (!seen.has(item.imageUrl)) {
            seen.add(item.imageUrl);
            results.push(item);
          }
        }
      } catch (err) {
        console.warn('[ImageSearch] Unsplash search failed:', err.message);
      }
    }

    // Retry Wikimedia with simpler 2-3 keyword fallback if specific query returned 0
    if (results.length === 0) {
      const simplifiedQuery = cleanQuery
        .replace(/\b(labeled|educational|diagram|illustration|anatomy|chart|structure)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      const shortQuery = simplifiedQuery.split(/\s+/).slice(0, 3).join(' ');
      const fallbackTerms = [...new Set([simplifiedQuery, shortQuery].filter((q) => q && q !== cleanQuery))];

      for (const fallbackTerm of fallbackTerms) {
        if (results.length > 0) break;
        try {
          const fallbackResults = await searchWikimediaCommons(fallbackTerm, 5);
          for (const item of fallbackResults) {
            if (!seen.has(item.imageUrl)) {
              seen.add(item.imageUrl);
              results.push(item);
            }
          }
        } catch (err) {
          console.warn('[ImageSearch] Wikimedia simplified fallback failed:', err.message);
        }
      }
    }

    cached = results;
    if (results.length > 0) {
      await setCache(cacheKey, results, 3600);
    }
  }

  const excludeSet = new Set(excludeUrls);
  return cached.filter((item) => !excludeSet.has(item.imageUrl)).slice(0, limit);
}
