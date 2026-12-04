import './globals.css';

export const metadata = { title: 'Survey Assignments' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
