import { Suspense } from 'react';
import { Home } from '@/features/home/Home';

export default function HomePage() {
  return (
    // The filter is read from the URL, which is only known in the browser.
    <Suspense>
      <Home />
    </Suspense>
  );
}
