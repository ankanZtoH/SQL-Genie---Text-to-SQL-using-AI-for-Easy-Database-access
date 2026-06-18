import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "SQL Genie — Talk to Your Database in Plain English",
  description:
    "Ask questions in natural language and get instant answers from your database. SQL Genie converts your words into SQL queries and returns human-friendly responses. Built for those who don't know SQL.",
  keywords: ["text to sql", "natural language query", "database chatbot", "sql generator", "ai database"],
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
