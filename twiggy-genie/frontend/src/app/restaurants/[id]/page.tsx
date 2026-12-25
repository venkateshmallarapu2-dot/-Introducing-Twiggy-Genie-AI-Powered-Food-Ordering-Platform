import Navbar from '../../../components/ui/Navbar';
import RestaurantPageClient from '../../../components/restaurant/RestaurantPageClient';

export default function RestaurantPage({ params }: { params: { id: string } }) {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <RestaurantPageClient restaurantId={params.id} />
    </main>
  );
}
