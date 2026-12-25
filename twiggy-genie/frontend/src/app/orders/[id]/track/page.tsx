import Navbar from '../../../../components/ui/Navbar';
import LiveTrackClient from '../../../../components/order/LiveTrackClient';

export default function LiveTrackPage({ params }: { params: { id: string } }) {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <LiveTrackClient orderId={params.id} />
    </main>
  );
}
