export const hostedDemoEnabled = import.meta.env.VITE_DEMO_MODE === 'true';
export const demoAccountsEnabled = hostedDemoEnabled ||
  (import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname));
