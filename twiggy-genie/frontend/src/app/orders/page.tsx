import Navbar from '../../components/ui/Navbar';
import OrdersClient from '../../components/order/OrdersClient';

export const dynamic = 'force-static';

export default function OrdersPage() {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <OrdersClient />
    </main>
  );
}
