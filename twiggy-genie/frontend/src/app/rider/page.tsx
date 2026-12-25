import Navbar from '../../components/ui/Navbar';
import RiderDashboard from '../../components/rider/RiderDashboard';

export const dynamic = 'force-static';

export default function RiderPage() {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <RiderDashboard />
    </main>
  );
}
