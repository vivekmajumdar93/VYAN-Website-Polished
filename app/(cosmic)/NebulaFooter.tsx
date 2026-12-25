'use client';
import React, { useState, useEffect } from 'react';
import ContactForm from './ContactForm';
import './NebulaFooter.css';

// Nebula footer — always present on all cosmic pages, invisible at rest.
// Reveals on hover/touch-bottom; z-index above panels so links stay clickable.
type Slab = { key: string; label: string };
const SLABS: Slab[] = [
  { key: 'privacy',  label: 'Privacy' },
  { key: 'terms',    label: 'Terms' },
  { key: 'refund',   label: 'Refund' },
  { key: 'contact',  label: 'Contact' },
  { key: 'press',    label: 'Press' },
  { key: 'careers',  label: 'Careers' },
  { key: 'imprint',  label: 'Imprint' },
];

export default function NebulaFooter() {
  const [hovered, setHovered] = useState(false);
  const [openSlab, setOpenSlab] = useState<string | null>(null);

  useEffect(() => {
    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0]; if (!t) return;
      const y = t.clientY; const h = window.innerHeight;
      if (y > h * 0.82) setHovered(true);
      else if (y < h * 0.65) setHovered(false);
    };
    window.addEventListener('touchstart', onTouch, { passive: true });
    return () => window.removeEventListener('touchstart', onTouch);
  }, []);

  // ESC closes the footer's own slab.
  useEffect(() => {
    if (!openSlab) return;
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenSlab(null); };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [openSlab]);

  const slabContent = openSlab ? SLABS.find(s => s.key === openSlab) : null;

  return (
    <>
      <div
        className={`nf-root ${hovered ? 'is-hovered' : ''}`}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div className="nf-nebula" aria-hidden="true" />
        <div className="nf-slabs">
          {SLABS.map((s) => (
            <button
              key={s.key}
              type="button"
              className="nf-slab"
              onClick={(e) => { e.stopPropagation(); setOpenSlab(s.key); }}
            >
              <span className="nf-slab__lbl">{s.label}</span>
            </button>
          ))}
        </div>
        <div className="nf-copyright">
          <div className="nf-pill">
            <span className="nf-pill__liquid" aria-hidden="true" />
            <span className="nf-pill__text">© VYAN 2026</span>
          </div>
          <div className="nf-rights">All rights reserved</div>
        </div>
      </div>

      {slabContent && (
        <div className="nf-panel-veil" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setOpenSlab(null); }}>
          <div className="nf-panel">
            <header className="nf-panel__head">
              <span className="nf-panel__kicker">VYAN · Legal &amp; Communications</span>
              <h2>{slabContent.label}</h2>
              <button type="button" className="nf-panel__x" onClick={() => setOpenSlab(null)} aria-label="close">✕</button>
            </header>
            {/* touch-action:none is global, so the panel scrolls by hand on touch devices */}
            <div
              className="nf-panel__body"
              onTouchStart={(e) => { (e.currentTarget as any)._y = e.touches[0].clientY; }}
              onTouchMove={(e) => {
                const el = e.currentTarget as HTMLDivElement;
                const dy = (el as any)._y - e.touches[0].clientY;
                (el as any)._y = e.touches[0].clientY;
                el.scrollTop += dy;
              }}
            >
              {slabContent.key === 'contact' ? (
                <ContactForm />
              ) : (
                <p className="nf-panel__placeholder">
                  Content for <em>{slabContent.label}</em> awaits manifestation. VYAN will inscribe it here shortly.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
