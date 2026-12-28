import "./globals.css";

export const metadata = { title: "WhatsApp Team Inbox POC" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
