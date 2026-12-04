import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, MapPin, ShoppingBasket, Sprout } from 'lucide-react';
import tomato from '../assets/home-tomato.webp';
import { useMarketResource } from '../lib/marketplace.js';
import { mediaUrl } from '../lib/api.js';
import { formatAmount, unitLabels } from '../lib/listings.js';
import { useAuth } from '../context/AuthContext.jsx';
import '../home.css';

function SupplyExample() {
  const [cycle, setCycle] = useState(0);
  return (
    <figure className="supply-example" aria-labelledby="supply-caption">
      <figcaption id="supply-caption">সরবরাহের একটি উদাহরণ</figcaption>
      <div className="supply-scene" key={cycle} onAnimationEnd={event => {
        if (event.target === event.currentTarget && event.animationName === 'supply-cycle') {
          setCycle(value => value + 1);
        }
      }}>
        <div className="supply-farms">
          {['৬০', '৪০'].map((quantity, index) => (
            <div className="supply-farm" key={quantity}>
              <img src={tomato} alt="" />
              <div><span>{index === 0 ? 'প্রথম কৃষক' : 'দ্বিতীয় কৃষক'}</span><strong>{quantity} কেজি</strong></div>
            </div>
          ))}
        </div>
        <div className="supply-lines" aria-hidden="true"><i /><i /></div>
        <div className="supply-demand">
          <div className="supply-demand-title">
            <ShoppingBasket size={25} aria-hidden="true" />
            <div><span>ক্রেতার চাহিদা</span><strong>টমেটো · ১০০ কেজি</strong></div>
          </div>
          <div className="supply-meter" aria-hidden="true"><i /></div>
          <div className="supply-result">
            <span className="supply-count" aria-hidden="true"><b>০</b><b>৬০</b><b>১০০</b></span>
            <span className="supply-unit" aria-hidden="true"> / ১০০ কেজি</span>
            <strong><Check size={15} aria-hidden="true" /> পুরো চাহিদা মিলেছে</strong>
          </div>
        </div>
      </div>
      <small className="supply-credit">ছবি · <a href="https://commons.wikimedia.org/wiki/File:Tomato_je.jpg">Softeis</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a></small>
    </figure>
  );
}

function MarketPreview() {
  const { data, loading, error, reload } = useMarketResource('marketplace/listings');
  return (
    <section className="home-market page-container" aria-labelledby="home-market-title">
      <div className="home-market-heading">
        <h2 id="home-market-title">বাজারে এখন</h2>
        <Link className="text-link" to="/marketplace">সব ফসল দেখুন <ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
      {loading ? <p role="status">বাজারের ফসল আনা হচ্ছে…</p> : error ? (
        <div className="home-market-status"><p role="status">এই মুহূর্তে বাজারের ফসল দেখানো যাচ্ছে না।</p>
          <button className="text-link" onClick={reload}>আবার চেষ্টা করুন</button></div>
      ) : !data.listings.length ? <p>এখন বাজারে কোনো ফসলের বিজ্ঞাপন নেই।</p> : (
        <div className="home-crops">{data.listings.slice(0, 4).map(listing => (
          <Link className="home-crop" key={listing.id} to={`/marketplace/${listing.id}`} state={{ from: '/' }}>
            <div className="home-crop-photo">
              <Sprout size={30} aria-hidden="true" />
              {listing.photos[0] && <img src={mediaUrl(listing.photos[0].url)} alt="" loading="lazy"
                onError={e => { e.currentTarget.hidden = true; }} />}
            </div>
            <div className="home-crop-details">
              <span><MapPin size={14} aria-hidden="true" /> {listing.upazila}, {listing.district}</span>
              <h3>{listing.cropName}</h3>
              <p>মজুত · {formatAmount(listing.quantity)} {unitLabels[listing.unit]}</p>
              {listing.pricePerUnit != null && <p>প্রতি {unitLabels[listing.unit]} ৳{formatAmount(listing.pricePerUnit)}</p>}
            </div>
          </Link>
        ))}</div>
      )}
    </section>
  );
}

export default function Home() {
  const { user, loading } = useAuth();
  return (
    <div className="home">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="page-container home-layout">
          <div className="home-copy">
            <h1 id="home-title">এক চাহিদা,<br /><em>একাধিক কৃষকের</em> সরবরাহ</h1>
            <p>একজন কৃষকের কাছে পুরো মজুত না থাকলেও, কয়েকজনের ফসল মিলিয়ে আপনার প্রয়োজনীয় পরিমাণ খুঁজে নিন।</p>
            <div className="home-actions">
              <Link className="button button-primary" to="/marketplace">ফসলের বাজার দেখুন <ArrowRight size={18} aria-hidden="true" /></Link>
              {!user && !loading && <Link className="text-link" to="/register">কৃষক হিসেবে যোগ দিন</Link>}
              {user?.role === 'farmer' && <Link className="text-link" to="/account/listings">আমার ফসলের বিজ্ঞাপন</Link>}
              {user?.buyerProfile?.status === 'approved' && <Link className="text-link" to="/requirements">আমার ক্রয় চাহিদা</Link>}
            </div>
          </div>
          <SupplyExample />
        </div>
      </section>
      <MarketPreview />
    </div>
  );
}
