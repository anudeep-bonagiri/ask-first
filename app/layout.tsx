import "./globals.css";

export const metadata = {
  title: "Ask First",
  description: "Before you accuse a student of using AI, test the detector on their own writing and get five questions to ask.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
