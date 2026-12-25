import Navbar from '../../../components/ui/Navbar';
import OrderTrackClient from '../../../components/order/OrderTrackClient';

export default function OrderDetailPage({ params }: { params: { id: string } }) {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <OrderTrackClient orderId={params.id} />
    </main>
  );
}
