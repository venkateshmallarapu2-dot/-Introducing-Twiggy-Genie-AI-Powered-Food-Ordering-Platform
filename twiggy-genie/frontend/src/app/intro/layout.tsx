// Intro route — no Navbar, no BottomNav, no GenieButton, no Toaster
// Renders completely bare so the full-screen animation is unobstructed.
export default function IntroLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
