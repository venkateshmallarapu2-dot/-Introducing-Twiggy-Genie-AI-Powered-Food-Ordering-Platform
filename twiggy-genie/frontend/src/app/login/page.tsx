import Navbar from '../../components/ui/Navbar';
import AuthClient from '../../components/ui/AuthClient';

export const dynamic = 'force-static';

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-bg-secondary">
      <Navbar />
      <AuthClient mode="login" />
    </main>
  );
}
