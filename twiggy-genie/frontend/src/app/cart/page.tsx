import Navbar from '../../components/ui/Navbar';
import CartClient from '../../components/cart/CartClient';

export const dynamic = 'force-static';

export default function CartPage() {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <CartClient />
    </main>
  );
}
