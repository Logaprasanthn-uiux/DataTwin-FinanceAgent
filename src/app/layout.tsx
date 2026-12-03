import type { Metadata } from "next";
import "../styles/index.css";

export const metadata: Metadata = {
  title: "Finance Agent",
  description:
    "Create and manage personalized dashboards with a minimalist design, perfect for users seeking an intuitive interface for data visualization.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
