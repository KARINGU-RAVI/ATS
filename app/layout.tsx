export const metadata = {
  title: "Zyrix - Agent Training Studio",
  description: "Record and replay web actions",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
