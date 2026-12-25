import Navbar from '../../components/ui/Navbar';
import RestaurantDashboard from '../../components/staff/RestaurantDashboard';

export const dynamic = 'force-static';

export default function RestaurantPage() {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <RestaurantDashboard />
    </main>
  );
}
