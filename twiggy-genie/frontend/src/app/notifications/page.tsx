import Navbar from '../../components/ui/Navbar';
import NotificationsClient from '../../components/ui/NotificationsClient';

export const dynamic = 'force-static';

export default function NotificationsPage() {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <NotificationsClient />
    </main>
  );
}
