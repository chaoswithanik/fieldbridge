import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, MapPin, Sprout } from 'lucide-react';
import { Link } from 'react-router-dom';
import { mediaUrl } from '../lib/api.js';
import { formatAmount, unitLabels } from '../lib/listings.js';

const modulo = (value, length) => ((value % length) + length) % length;

export default function MarketCarousel({ listings }) {
  const count = listings.length;
  const [step, setStep] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const frame = useRef(null);
  const swipe = useRef(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(preference.matches);
    preference.addEventListener('change', update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(frame.current);
    return () => { observer.disconnect(); preference.removeEventListener('change', update); };
  }, []);

  useEffect(() => {
    if (count < 2 || hovered || focused || reduceMotion || !visible) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setStep(n => n + 1);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [count, hovered, focused, reduceMotion, visible]);

  function endSwipe(event) {
    const start = swipe.current;
    swipe.current = null;
    if (!start || count < 2) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(event.clientY - start.y)) {
      suppressClick.current = true;
      setStep(n => n + (dx < 0 ? 1 : -1));
    }
  }

  // The two invisible edge positions let cards slide in and out without crossing the centre on wrap.
  const displayed = Math.min(count, 5);
  const first = -Math.floor((displayed - 1) / 2);
  const buffered = count > displayed;
  const offsets = Array.from({ length: displayed + (buffered ? 2 : 0) }, (_, i) => first + i - Number(buffered));
  return (
    <div ref={frame} className="crop-carousel" role="region" aria-label="বাজারের ফসল" aria-roledescription="ক্যারোসেল"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false); }}>
      <div className="crop-stage"
        onPointerDown={e => {
          suppressClick.current = false;
          swipe.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY };
        }}
        onPointerCancel={() => { swipe.current = null; }} onPointerUp={endSwipe}
        onClickCapture={e => { if (suppressClick.current) { e.preventDefault(); suppressClick.current = false; } }}>
        {offsets.map(offset => {
          const position = step + offset;
          const listing = listings[modulo(position, count)];
          const hidden = Math.abs(offset) > 2;
          return (
            <Link key={position} className="carousel-crop" data-slot={offset} aria-hidden={hidden || undefined}
              tabIndex={offset === 0 ? 0 : -1} to={`/marketplace/${listing.id}`} state={{ from: '/' }}>
              <div className="carousel-photo">
                <Sprout size={36} aria-hidden="true" />
                {listing.photos[0] && <img src={mediaUrl(listing.photos[0].url)} alt="" draggable={false}
                  onError={e => { e.currentTarget.hidden = true; }} />}
                <div className="carousel-caption">
                  <span><MapPin size={14} aria-hidden="true" /> {listing.upazila}, {listing.district}</span>
                  <h3>{listing.cropName}</h3>
                </div>
              </div>
              <div className="carousel-stock">
                <div><small>মজুত</small><strong>{formatAmount(listing.quantity)} {unitLabels[listing.unit]}</strong></div>
                {listing.pricePerUnit != null && <div><small>প্রতি {unitLabels[listing.unit]}</small><strong>৳{formatAmount(listing.pricePerUnit)}</strong></div>}
                <ArrowUpRight size={18} aria-hidden="true" />
              </div>
            </Link>
          );
        })}
      </div>
      {count > 1 && <div className="carousel-controls">
        <button aria-label="আগের ফসল" onClick={() => setStep(n => n - 1)}><ChevronLeft size={17} /></button>
        <button aria-label="পরের ফসল" onClick={() => setStep(n => n + 1)}><ChevronRight size={17} /></button>
      </div>}
    </div>
  );
}
