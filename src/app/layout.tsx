import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "阿悠的菜单",
  description: "私人菜单管理：LLM 提取入库 + 查看 + 随机点菜",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
