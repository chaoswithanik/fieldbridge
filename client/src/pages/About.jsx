import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShoppingBasket, Wheat } from 'lucide-react';
import FieldIllustration from '../components/FieldIllustration.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import '../about.css';

export default function About() {
  const { user, loading } = useAuth();
  const people = useRef(null);

  useEffect(() => {
    if (!window.IntersectionObserver || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          observer.unobserve(entry.target);
        }
      }
    });
    for (const column of people.current.children) observer.observe(column);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="about-page page-container">
      <section className="about-story" aria-labelledby="about-title">
        <div>
          <h1 id="about-title">মাঠ থেকে বাজারে,<br /><span>আস্থার সেতুবন্ধন।</span></h1>
          <p>একজন কৃষকের ফলন হোক বা কয়েকজনের সম্মিলিত ফসল, ফিল্ডব্রিজে তা পৌঁছাতে পারে ক্রেতার কাছে।</p>
        </div>
        <FieldIllustration />
      </section>

      <section ref={people} id="our-purpose" className="about-people" aria-label="কৃষক ও ক্রেতার জন্য">
        <article>
          <Wheat size={26} strokeWidth={1.6} aria-hidden="true" />
          <div>
            <h2>কৃষকের জন্য</h2>
            <p>কী ফসল, কতটুকু, কবে পাওয়া যাবে জানিয়ে ক্রেতার কাছে পৌঁছান।</p>
            {!loading && (!user || user.role === 'farmer') && (
              <Link className="text-link" to={user ? '/account/listings' : '/register'}>
                {user ? 'আমার বিজ্ঞাপন' : 'কৃষক নিবন্ধন'} <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </div>
        </article>
        <article>
          <ShoppingBasket size={26} strokeWidth={1.6} aria-hidden="true" />
          <div>
            <h2>ক্রেতার জন্য</h2>
            <p>নিজের চাহিদা অনুযায়ী এক বা একাধিক কৃষকের ফসল খুঁজুন।</p>
            <Link className="text-link" to="/marketplace">ফসলের বাজার দেখুন <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </article>
      </section>
    </div>
  );
}
