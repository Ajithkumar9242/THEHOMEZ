/**
 * TheHomez Editorial Hero Carousel
 *
 * Powered by `motion/react` (no CSS @keyframes):
 * - 4 editorial slides covering Structural Steel, Cement & Concrete,
 *   Tipper & Crane Jobsite Logistics, and Plumbing & Electrical
 * - Accessible Prev/Next buttons, slide indicators, and keyboard navigation
 * - Touch/swipe support on mobile and tablet
 * - Pauses auto-rotation on hover, focus, or manual interaction
 * - Respects `prefers-reduced-motion` via `useReducedMotion()`
 * - Compact, non-intrusive Delivery PIN bar
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  FiArrowRight,
  FiBox,
  FiChevronLeft,
  FiChevronRight,
  FiDroplet,
  FiFileText,
  FiLayers,
  FiMapPin,
  FiShield,
  FiTruck,
  FiZap,
} from 'react-icons/fi';
import { useStorefront } from '../../context/StorefrontContext.js';

interface HeroSlide {
  id: string;
  eyebrow: string;
  title: string;
  highlight: string;
  subtitle: string;
  primaryCtaLabel: string;
  categorySlug?: string;
  secondaryCtaLabel: string;
  trustBadges: string[];
  accentTone: 'steel' | 'cement' | 'logistics' | 'mep';
  visualLabel: string;
  visualSpec: string;
  icon: React.ReactNode;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'structural-steel',
    eyebrow: 'Primary Structural Division',
    title: 'Certified Structural Steel &',
    highlight: 'Fe 550D TMT Rebars.',
    subtitle:
      'Direct mill-sourced TMT bars, MS angles, and binding wire with batch-level Mill Test Certificates.',
    primaryCtaLabel: 'Shop Structural Steel',
    categorySlug: 'structural-steel',
    secondaryCtaLabel: 'All Materials',
    trustBadges: ['100% Mill Test Certified (MTC)', 'Weighbridge Verified'],
    accentTone: 'steel',
    visualLabel: 'TMT Rebars & Structural Sections',
    visualSpec: 'IS 1786 · Fe 550D · 8mm – 32mm',
    icon: <FiLayers size={42} aria-hidden="true" />,
  },
  {
    id: 'cement-concrete',
    eyebrow: 'Cement & Aggregates',
    title: 'Fresh-Batch Cement,',
    highlight: 'Concrete & Aggregates.',
    subtitle:
      'OPC 53, PPC, and ready-mix solutions dispatched straight from regional hubs for consistent structural strength.',
    primaryCtaLabel: 'Shop Cement & Concrete',
    categorySlug: 'cement-concrete',
    secondaryCtaLabel: 'Volume Tiers',
    trustBadges: ['Fresh Manufacturing Batches', 'Pallet & Bulk Load Rates'],
    accentTone: 'cement',
    visualLabel: 'OPC 53 / PPC & Ready-Mix',
    visualSpec: 'IS 12269 · 50kg Bags & Bulk',
    icon: <FiBox size={42} aria-hidden="true" />,
  },
  {
    id: 'jobsite-logistics',
    eyebrow: 'Dedicated Site Fleet',
    title: 'Direct Jobsite Delivery,',
    highlight: 'Tipper & Crane Offloading.',
    subtitle:
      'Scheduled flatbeds, 6-wheel tippers, and boom-crane trucks with computerized gross/tare weighbridge slips.',
    primaryCtaLabel: 'Explore Trade Catalogue',
    secondaryCtaLabel: 'Check Delivery PIN',
    trustBadges: ['Computerized Weighbridge Slips', 'Site Crane & Tipper Fleet'],
    accentTone: 'logistics',
    visualLabel: 'Hub-to-Jobsite Fleet Dispatch',
    visualSpec: 'Flatbed · Boom Crane · Tipper',
    icon: <FiTruck size={42} aria-hidden="true" />,
  },
  {
    id: 'plumbing-electrical',
    eyebrow: 'Complete MEP Supplies',
    title: 'Plumbing, Electrical &',
    highlight: 'Complete Build Materials.',
    subtitle:
      'Heavy-duty CPVC/SWR piping, FR copper wiring, and masonry blocks unified under one GST-compliant order.',
    primaryCtaLabel: 'Shop Plumbing & Sanitary',
    categorySlug: 'plumbing-sanitary',
    secondaryCtaLabel: 'Shop Electrical',
    trustBadges: ['100% GST ITC Invoicing', 'Verified Brand Batches'],
    accentTone: 'mep',
    visualLabel: 'MEP, Piping & Copper Wiring',
    visualSpec: 'CPVC SDR 11 · FR Copper · AAC',
    icon: (
      <span style={{ display: 'inline-flex', gap: '10px' }} aria-hidden="true">
        <FiDroplet size={36} />
        <FiZap size={36} />
      </span>
    ),
  },
];

const AUTO_ROTATE_MS = 6500;

export const HeroCarousel: React.FC = () => {
  const { pincode, serviceArea, isServiceable, navigateToPlp, navigateToCategory, openLocationModal } =
    useStorefront();
  const prefersReducedMotion = useReducedMotion();

  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const slideCount = HERO_SLIDES.length;
  const activeSlide = HERO_SLIDES[activeIndex]!;

  const goToSlide = useCallback(
    (nextIdx: number, manual = true) => {
      const wrapped = ((nextIdx % slideCount) + slideCount) % slideCount;
      setDirection(nextIdx >= activeIndex ? 1 : -1);
      setActiveIndex(wrapped);
      if (manual) {
        setHasInteracted(true);
      }
    },
    [activeIndex, slideCount],
  );

  const handleNext = useCallback(() => {
    goToSlide(activeIndex + 1, true);
  }, [activeIndex, goToSlide]);

  const handlePrev = useCallback(() => {
    goToSlide(activeIndex - 1, true);
  }, [activeIndex, goToSlide]);

  useEffect(() => {
    if (prefersReducedMotion || isPaused || hasInteracted) {
      return;
    }
    const timer = window.setInterval(() => {
      setDirection(1);
      setActiveIndex((prev) => (prev + 1) % slideCount);
    }, AUTO_ROTATE_MS);

    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, isPaused, hasInteracted, slideCount]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    setIsPaused(true);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    setIsPaused(false);
    if (startX === null || endX === null) return;
    const delta = endX - startX;
    if (Math.abs(delta) >= 40) {
      if (delta < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  };

  const handlePrimaryClick = () => {
    if (activeSlide.categorySlug) {
      navigateToCategory(activeSlide.categorySlug);
    } else {
      navigateToPlp({});
    }
  };

  const handleSecondaryClick = () => {
    if (activeSlide.id === 'jobsite-logistics') {
      openLocationModal();
    } else if (activeSlide.id === 'plumbing-electrical') {
      navigateToCategory('electrical');
    } else {
      navigateToPlp({});
    }
  };

  return (
    <section
      className="thz-hero-carousel"
      aria-roledescription="carousel"
      aria-label="Featured building material divisions"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="thz-hero-carousel-viewport">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeSlide.id}
            className="thz-hero-slide"
            role="group"
            aria-roledescription="slide"
            aria-label={`Slide ${activeIndex + 1} of ${slideCount}: ${activeSlide.visualLabel}`}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, x: direction * 24 }
            }
            animate={{ opacity: 1, x: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, x: direction * -24 }
            }
            transition={{ duration: prefersReducedMotion ? 0.12 : 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="thz-hero-slide-copy">
              <span className="thz-hero-eyebrow">{activeSlide.eyebrow}</span>
              <h1 className="thz-hero-title">
                {activeSlide.title}{' '}
                <span className="thz-hero-title-highlight">{activeSlide.highlight}</span>
              </h1>
              <p className="thz-hero-subtitle">{activeSlide.subtitle}</p>

              <div className="thz-hero-actions">
                <button
                  type="button"
                  className="thz-hero-btn-primary"
                  onClick={handlePrimaryClick}
                >
                  <span>{activeSlide.primaryCtaLabel}</span>
                  <FiArrowRight size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="thz-hero-btn-secondary"
                  onClick={handleSecondaryClick}
                >
                  <span>{activeSlide.secondaryCtaLabel}</span>
                </button>
              </div>

              <div className="thz-hero-metrics">
                {activeSlide.trustBadges.map((badge, idx) => (
                  <div key={badge} className="thz-hero-metric-item">
                    {idx === 0 ? (
                      <FiFileText size={16} aria-hidden="true" />
                    ) : (
                      <FiShield size={16} aria-hidden="true" />
                    )}
                    <span>{badge}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className={`thz-hero-slide-visual tone-${activeSlide.accentTone}`}>
              <div className="thz-hero-visual-frame">
                <div className="thz-hero-visual-icon">{activeSlide.icon}</div>
                <strong className="thz-hero-visual-title">{activeSlide.visualLabel}</strong>
                <span className="thz-hero-visual-spec">{activeSlide.visualSpec}</span>
                <span className="thz-hero-visual-tag">Certified Regional Hub Inventory</span>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Carousel Footer: Controls + Compact Delivery PIN Bar */}
      <div className="thz-hero-carousel-footer">
        <div className="thz-hero-controls">
          <button
            type="button"
            className="thz-carousel-arrow-btn"
            onClick={handlePrev}
            aria-label="Previous slide"
          >
            <FiChevronLeft size={18} aria-hidden="true" />
          </button>

          <div className="thz-carousel-dots" role="tablist" aria-label="Choose hero slide">
            {HERO_SLIDES.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={idx === activeIndex}
                aria-label={`Slide ${idx + 1}: ${slide.visualLabel}`}
                className={`thz-carousel-dot${idx === activeIndex ? ' active' : ''}`}
                onClick={() => goToSlide(idx, true)}
              />
            ))}
          </div>

          <button
            type="button"
            className="thz-carousel-arrow-btn"
            onClick={handleNext}
            aria-label="Next slide"
          >
            <FiChevronRight size={18} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          className="thz-hero-pin-compact"
          onClick={openLocationModal}
          aria-label={
            pincode
              ? `Delivery PIN ${pincode}. Click to change.`
              : 'Set delivery PIN code'
          }
        >
          <FiMapPin size={15} aria-hidden="true" />
          <span>
            {isServiceable === true && pincode && serviceArea
              ? `Delivering to ${pincode} (${serviceArea.code})`
              : isServiceable === false && pincode
                ? `PIN ${pincode} (View-only)`
                : 'Set Delivery PIN'}
          </span>
        </button>
      </div>
    </section>
  );
};
