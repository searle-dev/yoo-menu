"use client";
import { useState } from "react";
import Link from "next/link";

type Report = {
  extracted: number;
  added: { id: number; name: string }[];
  merged: { into: string; newAliases: string[] }[];
  skipped: { name: string; reason: string }[];
};

export default function ImportPage() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "提取失败");
      setReport(data as Report);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">导入菜品</h1>
        <Link href="/" className="text-sm underline">返回列表</Link>
      </header>
      <p className="mb-3 text-sm text-zinc-500">把聊天记录或菜单文本贴下面，Claude 会帮你提取出菜品并去重入库。</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={12}
        placeholder="贴聊天记录、菜单截图 OCR 结果、菜单文本..."
        className="w-full rounded border border-zinc-300 p-3 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
      />
      <button
        onClick={submit}
        disabled={loading || !text.trim()}
        className="mt-3 rounded bg-amber-500 px-4 py-2 text-white disabled:opacity-50"
      >
        {loading ? "提取中..." : "提取并入库"}
      </button>
      {error && <div className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error}</div>}
      {report && (
        <div className="mt-6 space-y-3 text-sm">
          <div>共识别：<b>{report.extracted}</b></div>
          <div>新增 ({report.added.length})：{report.added.map((d) => d.name).join("、") || "无"}</div>
          <div>
            合并 ({report.merged.length})：
            <ul className="ml-4 list-disc">
              {report.merged.map((m, i) => (
                <li key={i}>{m.into}{m.newAliases.length ? `（新增别名：${m.newAliases.join("、")}）` : "（无新别名）"}</li>
              ))}
            </ul>
          </div>
          {report.skipped.length > 0 && (
            <div>
              跳过 ({report.skipped.length})：
              <ul className="ml-4 list-disc">
                {report.skipped.map((s, i) => <li key={i}>{s.name}：{s.reason}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
