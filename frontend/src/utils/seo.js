/**
 * Shared SEO constants + structured-data builders.
 *
 * The site is a client-rendered SPA, so the document head is updated at runtime
 * by `hooks/useSeo.js`. These helpers keep every page pointing at the same
 * canonical origin and emit schema.org data that search engines can read.
 */

import { coursePath, formatINR, getPricing, getSeats } from './offerings.js';

export const SITE_URL = 'https://globalnagasinstitute.com';
export const SITE_NAME = 'Global Nagas Institute';
export const DEFAULT_TITLE = `${SITE_NAME} | Heritage Framework & Repository`;
export const DEFAULT_DESCRIPTION =
  'From ancient Tamil wisdom to modern creation. A structured heritage learning experience transforming ancient Tamil knowledge into practical creativity, craftsmanship, and modern applications.';
export const DEFAULT_IMAGE = '/logo.png';

/** Turn a path or root-relative asset into an absolute canonical URL. */
export function absoluteUrl(value = '/') {
  const raw = String(value || '/').trim();
  if (!raw) return `${SITE_URL}/`;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return `https:${raw}`;
  return `${SITE_URL}${raw.startsWith('/') ? '' : '/'}${raw}`;
}

/** schema.org Course + BreadcrumbList graph for a single offering. */
export function buildCourseJsonLd(course) {
  if (!course) return null;

  const url = absoluteUrl(coursePath(course));
  const { price } = getPricing(course);
  const seats = getSeats(course);
  const description =
    String(course.description || '').trim() || `${course.title} at ${SITE_NAME}.`;
  const image = absoluteUrl(course.image_url || DEFAULT_IMAGE);
  const isJourney = String(course.offering_type || '').toLowerCase().includes('journey');

  const courseLd = {
    '@type': 'Course',
    '@id': `${url}#course`,
    name: String(course.title || '').trim(),
    description,
    url,
    image,
    inLanguage: 'en',
    educationalLevel: isJourney ? 'Intermediate' : 'Beginner',
    provider: {
      '@type': 'EducationalOrganization',
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      logo: absoluteUrl(DEFAULT_IMAGE),
    },
  };

  if (course.pillar_title && String(course.pillar_title).trim()) {
    courseLd.about = String(course.pillar_title).trim();
  }

  if (price > 0) {
    courseLd.offers = {
      '@type': 'Offer',
      category: 'Paid',
      price: String(price),
      priceCurrency: 'INR',
      url,
      availability: seats.isFull ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
      description: `${formatINR(price)} course fee`,
    };
  }

  const crumbSection = isJourney
    ? { name: 'Learning Journeys', url: `${SITE_URL}/#learning-journey` }
    : { name: 'Workshops', url: `${SITE_URL}/#workshop` };

  const breadcrumbLd = {
    '@type': 'BreadcrumbList',
    '@id': `${url}#breadcrumb`,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: crumbSection.name, item: crumbSection.url },
      { '@type': 'ListItem', position: 3, name: course.title, item: url },
    ],
  };

  return {
    '@context': 'https://schema.org',
    '@graph': [courseLd, breadcrumbLd],
  };
}
