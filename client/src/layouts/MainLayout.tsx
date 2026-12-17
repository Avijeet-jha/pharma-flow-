import { useState } from "react";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";

type MainLayoutProps = {
  role: string;
  children: React.ReactNode;
};

function MainLayout({
  role,
  children,
}: MainLayoutProps) {
  // Normalize role so Sidebar/Navbar always receive
  // lowercase role values such as:
  // "admin", "pharma", "wholesaler", "retailer"
  const normalizedRole = role.toLowerCase();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-100">
      <Navbar
        role={normalizedRole}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
      />

      {sidebarOpen && (
        <>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 top-16 z-40 bg-black/40"
          />
          <Sidebar
            role={normalizedRole}
            onClose={() => setSidebarOpen(false)}
          />
        </>
      )}

      <main className="min-w-0 flex-1 p-6">
          {children}
      </main>
    </div>
  );
}

export default MainLayout;