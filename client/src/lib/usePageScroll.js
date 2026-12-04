import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const storageKey = 'fieldbridge-scroll-positions';

function readPositions() {
  try {
    const navigation = performance.getEntriesByType('navigation')[0];
    if (navigation?.type === 'reload' || navigation?.type === 'back_forward') {
      return new Map(JSON.parse(sessionStorage.getItem(storageKey)));
    }
  } catch {
    // Scroll restoration also works in memory when tab storage is unavailable.
  }
  return new Map();
}

export function usePageScroll(main) {
  const { key, pathname, search, hash } = useLocation();
  const action = useNavigationType();
  const [positions] = useState(readPositions);
  const previous = useRef(null);
  const entry = key === 'default' ? key + pathname + search + hash : key;

  useLayoutEffect(() => {
    const original = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = original; };
  }, []);

  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { entry, pathname };
    if (last && action === 'REPLACE' && last.entry !== entry) positions.delete(last.entry);

    const pathChanged = last && last.pathname !== pathname;
    if (pathChanged) main.current?.focus({ preventScroll: true });
    const target = action === 'POP' ? positions.get(entry) : undefined;
    let observer;

    function stopRestoring() {
      observer?.disconnect();
      observer = undefined;
    }

    function restore() {
      window.scrollTo({ top: target, behavior: 'instant' });
      if (Math.abs(window.scrollY - target) < 1) stopRestoring();
    }

    if (Number.isFinite(target)) {
      // A returning list may initially contain only its loading message.
      observer = new ResizeObserver(restore);
      observer.observe(document.body);
      restore();
    } else if (pathChanged && !hash) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }

    function remember() {
      if (!observer) positions.set(entry, window.scrollY);
    }
    function persist() {
      remember();
      try {
        sessionStorage.setItem(storageKey, JSON.stringify([...positions]));
      } catch {
        // Keep using this tab's in-memory positions.
      }
    }
    remember();
    window.addEventListener('scroll', remember, { passive: true });
    window.addEventListener('pagehide', persist);
    // Capture the outgoing position while the old page still has its full height.
    document.addEventListener('click', remember, true);
    window.addEventListener('popstate', remember, true);
    window.navigation?.addEventListener('navigate', remember);
    const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    for (const input of inputs) window.addEventListener(input, stopRestoring, { capture: true, passive: true });

    return () => {
      stopRestoring();
      window.removeEventListener('scroll', remember);
      window.removeEventListener('pagehide', persist);
      document.removeEventListener('click', remember, true);
      window.removeEventListener('popstate', remember, true);
      window.navigation?.removeEventListener('navigate', remember);
      for (const input of inputs) window.removeEventListener(input, stopRestoring, true);
    };
  }, [action, entry, hash, main, pathname, positions]);
}
