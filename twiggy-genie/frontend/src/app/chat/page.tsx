import FullChat from '../../components/genie/FullChat';
import Navbar from '../../components/ui/Navbar';

export const dynamic = 'force-static';

export default function ChatPage() {
  return (
    <div className="min-h-screen bg-bg-secondary flex flex-col">
      <Navbar />
      <FullChat />
    </div>
  );
}
