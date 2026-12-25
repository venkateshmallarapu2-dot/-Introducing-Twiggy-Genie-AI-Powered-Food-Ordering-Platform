import Navbar from '../components/ui/Navbar';
import HomeClient from '../components/ui/HomeClient';

export default function HomePage() {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <HomeClient />
    </main>
  );
}
