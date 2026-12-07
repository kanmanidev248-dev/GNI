import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Compass,
  Sparkles,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { WorkshopDetail } from '../components/WorkshopSection';
import { JourneyDetail } from '../components/LearningJourney';
import { OfferingImage, SectionSkeleton } from '../components/offerings/OfferingUI';
import useSeo from '../hooks/useSeo';
import { fetchActiveCourses, fetchCourseBySlug } from '../services/api';
import { buildCourseJsonLd } from '../utils/seo';
import { coursePath, formatINR, getOfferingKind, getPricing } from '../utils/offerings';

const FALLBACK_IMAGE = '/artisan/workshop.jpg';
const JOURNEY_FALLBACK = '/artisan/pedagogy-practice.jpg';

function RelatedCard({ offering }) {
  const { price } = getPricing(offering);
  const isJourney = getOfferingKind(offering) === 'journey';

  return (
    <Link
      to={coursePath(offering)}
      onClick={() => window.scrollTo(0, 0)}
      className="group flex flex-col overflow-hidden rounded-2xl border border-[#6B4030]/12 bg-white shadow-[0_1px_2px_rgba(36,26,22,0.04),0_12px_32px_-20px_rgba(36,26,22,0.2)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-22px_rgba(36,26,22,0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B89555]"
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-[#241A16]">
        <OfferingImage
          src={offering.image_url}
          alt={offering.title}
          fallback={isJourney ? JOURNEY_FALLBACK : FALLBACK_IMAGE}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <span className="absolute left-3 top-3 rounded-full bg-[#241A16]/80 px-2.5 py-1 font-['DM_Sans'] text-[10px] font-semibold uppercase tracking-[0.12em] text-[#E5B869] backdrop-blur-sm">
          {isJourney ? 'Learning Journey' : 'Workshop'}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="font-['DM_Sans'] text-[11px] font-semibold uppercase tracking-[0.12em] text-[#B89555]">
          {offering.duration}
        </p>
        <h3 className="mt-1 font-['Cormorant_Garamond'] text-xl font-bold leading-snug text-[#241A16]">
          {offering.title}
        </h3>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="font-['DM_Sans'] text-sm font-bold text-[#4A2C20]">{formatINR(price)}</span>
          <span className="inline-flex items-center gap-1 font-['DM_Sans'] text-xs font-semibold text-[#8C6832]">
            View
            <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

function Notice({ icon: Icon = Compass, title, message, children }) {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-[#6B4030]/15 bg-white p-8 text-center shadow-sm sm:p-10">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FDF6E7] text-[#B89555]">
        <Icon className="h-6 w-6" />
      </div>
      <h1 className="mt-4 font-['Cormorant_Garamond'] text-2xl font-bold text-[#241A16] sm:text-3xl">
        {title}
      </h1>
      <p className="mt-2 font-['DM_Sans'] text-sm leading-relaxed text-[#6B4030]">{message}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{children}</div>
    </div>
  );
}

export default function CourseDetail() {
  const { slug } = useParams();
  const [course, setCourse] = useState(null);
  const [status, setStatus] = useState('loading');
  const [related, setRelated] = useState([]);

  useEffect(() => {
    let active = true;

    setStatus('loading');
    setCourse(null);
    setRelated([]);

    (async () => {
      try {
        const found = await fetchCourseBySlug(slug);
        if (!active) return;
        if (!found) {
          setStatus('notfound');
          return;
        }
        setCourse(found);
        setStatus('ready');

        try {
          const all = await fetchActiveCourses();
          if (!active) return;
          const kind = getOfferingKind(found);
          const others = (all || [])
            .filter(
              (c) =>
                String(c.id) !== String(found.id) &&
                c.is_active !== 0 &&
                c.is_active !== false
            )
            .sort((a, b) => {
              const ak = getOfferingKind(a) === kind ? 0 : 1;
              const bk = getOfferingKind(b) === kind ? 0 : 1;
              return ak - bk || Number(a.id) - Number(b.id);
            });
          setRelated(others.slice(0, 3));
        } catch (err) {
          console.warn('[CourseDetail] Related offerings failed:', err.message);
        }
      } catch (err) {
        if (!active) return;
        setStatus(err.status === 404 ? 'notfound' : 'error');
      }
    })();

    return () => {
      active = false;
    };
  }, [slug]);

  const isJourney = course ? getOfferingKind(course) === 'journey' : false;
  const sectionLabel = isJourney ? 'Learning Journeys' : 'Workshops';
  const sectionHref = isJourney ? '/#learning-journey' : '/#workshop';

  useSeo({
    title: course ? course.title : 'Course',
    description: course
      ? `${course.description || ''} ${course.duration ? `Duration: ${course.duration}.` : ''}`.trim()
      : 'Explore heritage workshops and structured learning journeys at Global Nagas Institute.',
    path: course ? coursePath(course) : `/courses/${slug || ''}`,
    image: course?.image_url,
    type: 'article',
    noindex: status !== 'ready',
    jsonLd: course ? buildCourseJsonLd(course) : null,
  });

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F2E8] text-[#241A16]">
      <Navbar />
      <main className="flex-1">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <nav aria-label="Breadcrumb" className="mb-5 sm:mb-7">
            <ol className="flex flex-wrap items-center gap-1.5 font-['DM_Sans'] text-xs text-[#6B4030] sm:text-sm">
              <li>
                <Link to="/" className="transition-colors hover:text-[#8C6832]">
                  Home
                </Link>
              </li>
              <li aria-hidden="true">
                <ChevronRight className="h-3.5 w-3.5" />
              </li>
              <li>
                <Link to={sectionHref} className="transition-colors hover:text-[#8C6832]">
                  {sectionLabel}
                </Link>
              </li>
              <li aria-hidden="true">
                <ChevronRight className="h-3.5 w-3.5" />
              </li>
              <li
                aria-current="page"
                className="max-w-[220px] truncate font-semibold text-[#241A16] sm:max-w-none"
              >
                {course?.title || 'Course details'}
              </li>
            </ol>
          </nav>

          {status === 'loading' && <SectionSkeleton />}

          {status === 'notfound' && (
            <Notice
              title="This course could not be found"
              message="The offering may have been renamed, unpublished or is no longer accepting applications. Browse the current workshops and learning journeys instead."
            >
              <Link
                to="/#workshop"
                className="inline-flex items-center gap-2 rounded-xl bg-[#4A2C20] px-5 py-2.5 font-['DM_Sans'] text-sm font-semibold text-[#F7F2E8] transition-colors hover:bg-[#3A2219]"
              >
                Browse workshops
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/#learning-journey"
                className="inline-flex items-center gap-2 rounded-xl border border-[#6B4030]/25 bg-white px-5 py-2.5 font-['DM_Sans'] text-sm font-semibold text-[#4A2C20] transition-colors hover:border-[#B89555]"
              >
                Learning journeys
              </Link>
            </Notice>
          )}

          {status === 'error' && (
            <Notice
              icon={AlertCircle}
              title="We could not load this course"
              message="Something went wrong while fetching the details. Please check your connection and try again."
            >
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#4A2C20] px-5 py-2.5 font-['DM_Sans'] text-sm font-semibold text-[#F7F2E8] transition-colors hover:bg-[#3A2219]"
              >
                Try again
              </button>
              <Link
                to="/"
                className="inline-flex items-center gap-2 rounded-xl border border-[#6B4030]/25 bg-white px-5 py-2.5 font-['DM_Sans'] text-sm font-semibold text-[#4A2C20] transition-colors hover:border-[#B89555]"
              >
                Back to home
              </Link>
            </Notice>
          )}

          {status === 'ready' && course && (
            <div className="space-y-10 sm:space-y-14">
              <div className="gni-fade-up">
                {isJourney ? (
                  <JourneyDetail course={course} headingLevel="h1" />
                ) : (
                  <WorkshopDetail course={course} headingLevel="h1" />
                )}
              </div>

              {related.length > 0 && (
                <section aria-labelledby="related-offerings">
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[#6B4030]/10 pb-3">
                    <div>
                      <p className="inline-flex items-center gap-1.5 font-['DM_Sans'] text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B89555]">
                        <Sparkles className="h-3.5 w-3.5" />
                        Keep exploring
                      </p>
                      <h2
                        id="related-offerings"
                        className="mt-1 font-['Cormorant_Garamond'] text-2xl font-bold text-[#241A16] sm:text-3xl"
                      >
                        Other offerings at the institute
                      </h2>
                    </div>
                    <Link
                      to="/"
                      className="inline-flex items-center gap-1.5 font-['DM_Sans'] text-xs font-semibold text-[#8C6832] transition-colors hover:text-[#4A2C20]"
                    >
                      View all
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  <div className="grid gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {related.map((offering) => (
                      <RelatedCard key={offering.id} offering={offering} />
                    ))}
                  </div>
                </section>
              )}

              <div className="flex justify-center">
                <Link
                  to="/"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#6B4030]/20 bg-white px-5 py-2.5 font-['DM_Sans'] text-sm font-semibold text-[#4A2C20] shadow-sm transition-colors hover:border-[#B89555]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to all offerings
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
