import Navbar from '../../components/ui/Navbar';
import SettingsClient from '../../components/ui/SettingsClient';

export const dynamic = 'force-static';

export default function SettingsPage() {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <SettingsClient />
    </main>
  );
}
