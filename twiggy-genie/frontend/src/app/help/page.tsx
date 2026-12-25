import Navbar from '../../components/ui/Navbar';
import HelpClient from '../../components/ui/HelpClient';

export const dynamic = 'force-static';

export default function HelpPage() {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <HelpClient />
    </main>
  );
}
