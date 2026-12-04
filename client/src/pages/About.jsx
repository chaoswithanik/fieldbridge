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
          <p>ধরুন, একজন ক্রেতার ১০০ কেজি টমেটো দরকার। তিন কৃষকের কাছে আছে ৪০, ৩৫ আর ২৫ কেজি। ক্রেতা এক অর্ডারেই তিনজনের টমেটো নিতে পারেন। অর্ডার দেওয়ার আগে তিনি দেখেন কার কাছ থেকে কতটুকু আসবে আর মোট কত দাম পড়বে।</p>
        </div>
        <FieldIllustration />
      </section>

      <section ref={people} id="our-purpose" className="about-people" aria-label="কৃষক ও ক্রেতার জন্য">
        <article>
          <Wheat size={26} strokeWidth={1.6} aria-hidden="true" />
          <div>
            <h2>কৃষকের জন্য</h2>
            <p>কী ফসল, কতটুকু, কবে পাওয়া যাবে জানিয়ে ক্রেতার কাছে পৌঁছান।</p>
            <p>বিজ্ঞাপনে ফসলের ছবি ও দাম দিন। কয়েকজন মিলে একটি অর্ডার পেলে আপনি নিজের অংশটি দেখে গ্রহণ করতে পারেন। ফসল সংগ্রহের জন্য প্রস্তুত হলে এখান থেকেই ক্রেতাকে জানাতে পারবেন।</p>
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
            <p>অনুমোদিত ক্রেতা হিসেবে কতটুকু ফসল দরকার জানিয়ে রাখুন। নতুন সরবরাহ আপনার চাহিদার সঙ্গে মিললে অ্যাপে খবর পাবেন। দাম ও সরবরাহের সময় দেখে অর্ডার দিন, তারপর প্রতিটি অংশের অগ্রগতি দেখুন।</p>
            <Link className="text-link" to="/marketplace">ফসলের বাজার দেখুন <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </article>
      </section>
    </div>
  );
}
