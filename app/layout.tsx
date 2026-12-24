import "@fontsource/besley/500.css";
import "@fontsource/besley/800.css";
import "@fontsource/libre-franklin/400.css";
import "@fontsource/libre-franklin/600.css";
import "./globals.css";

export const metadata = {
  metadataBase: new URL("https://anudeepb.tech"),
  title: "Ask First",
  description: "Before you accuse a student of using AI, test the detector on their own writing and get five questions to ask.",
};

// Light only, on purpose: the scene is white ruled paper under a yellow highlighter, and it has no night version.
export const viewport = { colorScheme: "only light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
