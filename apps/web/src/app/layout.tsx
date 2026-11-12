import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Maestro AI | A foundation for better loan workflows',
  description: 'A thoughtfully connected foundation for mortgage brokers and loan officers. Explore the Maestro AI platform architecture.',
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
