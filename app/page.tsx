"use client";

import { useEffect, useMemo, useState } from "react";

type Genre = "社会" | "経済" | "スポーツ" | "軽め" | "ランダム";

type FetchedItem = {
  title: string;
  link: string;
  pubDate: string | null;
  source: string | null;
  summary: string;
  genre: "社会" | "経済" | "スポーツ" | "軽め";
};

type CritiqueResult = {
  summary: string;
  scores: { logic: number; specificity: number; counter: number };
  good: string[];
  gaps: string[];
  questions: string[];
  next: string;
};

type DailyRecord = {
  date: string; // YYYY-MM-DD
  createdAt: number;
  genre: Genre;
  news: FetchedItem;
  input: { facts: string; assumptions: string; counter: string };
  result?: CritiqueResult;
  rawText?: string;
  completedAt?: number; // 採点したら入る
};

const LS_TODAY_KEY = "news-think:today"; // 今日固定
const LS_HISTORY_KEY = "news-think:history"; // 過去ログ配列

function yyyyMmDd(d = new Date()) {
  // ローカル日付でYYYY-MM-DD
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function msUntilNextMidnight() {
  const now = new Date();
  const next = new Date(now);
  next.setHours(24, 0, 0, 0); // 次の0:00
  return next.getTime() - now.getTime();
}

function safeLoad<T>(key: string): T | null {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}
function safeSave(key: string, value: any) {
  localStorage.setItem(key, JSON.stringify(value));
}

function calcStreak(dates: string[]) {
  // dates: YYYY-MM-DD の「完了日」一覧（重複なし想定）
  const set = new Set(dates);
  let streak = 0;
  const now = new Date();
  for (;;) {
    const d = new Date(now);
    d.setDate(now.getDate() - streak);
    const key = yyyyMmDd(d);
    if (set.has(key)) streak++;
    else break;
  }
  return streak;
}

export default function Home() {
  // ニュース
  const [genre, setGenre] = useState<Genre>("ランダム");
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState("");
  const [items, setItems] = useState<FetchedItem[]>([]);
  const [selected, setSelected] = useState<FetchedItem | null>(null);

  // 3分割入力
  const [facts, setFacts] = useState("");
  const [assumptions, setAssumptions] = useState("");
  const [counter, setCounter] = useState("");

  // 結果
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<CritiqueResult | null>(null);
  const [rawText, setRawText] = useState<string>("");

  // 今日固定＆履歴
  const [todayRecord, setTodayRecord] = useState<DailyRecord | null>(null);
  const [history, setHistory] = useState<DailyRecord[]>([]);

  const today = yyyyMmDd();

  const completedDates = useMemo(() => {
    const dates = new Set<string>();
    for (const r of history) {
      if (r.completedAt) dates.add(r.date);
    }
    // 今日分がhistoryに入ってなくても（あり得る）todayRecordも見る
    if (todayRecord?.completedAt) dates.add(todayRecord.date);
    return Array.from(dates).sort();
  }, [history, todayRecord]);

  const streak = useMemo(() => calcStreak(completedDates), [completedDates]);

  const isLockedToday = useMemo(() => {
    // 今日の固定が存在し、日付も今日ならロック扱い
    return !!todayRecord && todayRecord.date === today;
  }, [todayRecord, today]);

  async function fetchNews(g: Genre) {
    setNewsLoading(true);
    setNewsError("");
    try {
      const res = await fetch(`/api/news?genre=${encodeURIComponent(g)}`);
      const data = await res.json();
      if (!res.ok) {
        setNewsError(data?.error ?? "ニュース取得エラー");
        setItems([]);
        setSelected(null);
        return;
      }
      const list: FetchedItem[] = data.items ?? [];
      setItems(list);
      setSelected(list[0] ?? null);
    } catch (e: any) {
      setNewsError(e?.message ?? "ニュース取得エラー");
      setItems([]);
      setSelected(null);
    } finally {
      setNewsLoading(false);
    }
  }

  // 起動時：今日固定と履歴を読み込み
  useEffect(() => {
    const t = safeLoad<DailyRecord>(LS_TODAY_KEY);
    const h = safeLoad<DailyRecord[]>(LS_HISTORY_KEY) ?? [];

    setHistory(h);

    if (t && t.date === today) {
      // 今日固定あり → それを採用（ニュースAPIすら不要）
      setTodayRecord(t);
      setGenre(t.genre);
      setSelected(t.news);
      setFacts(t.input.facts);
      setAssumptions(t.input.assumptions);
      setCounter(t.input.counter);
      if (t.result) setResult(t.result);
      if (t.rawText) setRawText(t.rawText);
      return;
    } else {
      // 古いtodayは捨てる（昨日など）
      if (t) localStorage.removeItem(LS_TODAY_KEY);
      setTodayRecord(null);
    }

    // 今日固定がない → ニュース取得して最初の1本を今日固定にする
    fetchNews(genre);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    
  }, []);

  useEffect(() => {
  const t = setTimeout(() => {
    resetToday();
  }, msUntilNextMidnight() + 250);

  return () => clearTimeout(t);
}, [genre]);

  // selected が初めて決まったタイミングで「今日固定」を作る（まだ無い場合）
  useEffect(() => {
    if (!selected) return;
    if (isLockedToday) return; // すでに今日固定なら触らない

    // 今日固定を作成（ドラフト状態）
    const rec: DailyRecord = {
      date: today,
      createdAt: Date.now(),
      genre,
      news: selected,
      input: { facts: "", assumptions: "", counter: "" },
    };
    setTodayRecord(rec);
    safeSave(LS_TODAY_KEY, rec);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  // 入力が変わったら todayRecord に保存（自動保存）
  useEffect(() => {
    if (!todayRecord || todayRecord.date !== today) return;
    const updated: DailyRecord = {
      ...todayRecord,
      input: { facts, assumptions, counter },
    };
    setTodayRecord(updated);
    safeSave(LS_TODAY_KEY, updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facts, assumptions, counter]);

  // ジャンル変更：今日固定があるなら基本ロック（変更したいなら「今日のニュースを変更」）
  function onGenreChange(g: Genre) {
    if (isLockedToday) return;
    setGenre(g);
    setFacts("");
    setAssumptions("");
    setCounter("");
    setResult(null);
    setRawText("");
    setError("");
    fetchNews(g);
  }

  // 別ニュース：今日固定があるなら基本ロック
  function nextNews() {
    if (isLockedToday) return;
    if (items.length <= 1) return;
    const idx = selected ? items.findIndex((x) => x.link === selected.link) : -1;
    const next = items[(idx + 1) % items.length];
    setSelected(next);
    setResult(null);
    setRawText("");
    setError("");
  }

  // 今日固定をリセットして、別のニュースを選び直す
  function resetToday() {
    localStorage.removeItem(LS_TODAY_KEY);
    setTodayRecord(null);
    setResult(null);
    setRawText("");
    setError("");
    setFacts("");
    setAssumptions("");
    setCounter("");
    // いまのgenreで取り直す
    fetchNews(genre);
  }

  const canSubmit =
    !!selected && (facts.trim() || assumptions.trim() || counter.trim());

  async function onSubmit() {
    setLoading(true);
    setError("");
    setResult(null);
    setRawText("");

    const answer = `【日付】${today}
【ジャンル】${genre}
【ニュース】${selected?.title ?? ""}
【要約】${selected?.summary ?? ""}
【リンク】${selected?.link ?? ""}

【1) 事実（観察・データ・本文に書いてあること）】
${facts}

【2) 前提（暗黙の仮定・定義・条件・比較軸）】
${assumptions}

【3) 反対意見（別の見方・代替説明・反証例）】
${counter}`;

    try {
      const res = await fetch("/api/critique", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data?.error ?? "エラーが発生しました");
        return;
      }

      let completed: DailyRecord | null = null;

      if (data?.result) {
        const r = data.result as CritiqueResult;
        setResult(r);

        // 今日レコードを完了として保存
        completed = {
          date: today,
          createdAt: todayRecord?.createdAt ?? Date.now(),
          genre,
          news: selected!,
          input: { facts, assumptions, counter },
          result: r,
          completedAt: Date.now(),
        };
      } else if (data?.resultText) {
        const t = String(data.resultText);
        setRawText(t);

        completed = {
          date: today,
          createdAt: todayRecord?.createdAt ?? Date.now(),
          genre,
          news: selected!,
          input: { facts, assumptions, counter },
          rawText: t,
          completedAt: Date.now(),
        };
      }

      if (completed) {
        // today保存
        setTodayRecord(completed);
        safeSave(LS_TODAY_KEY, completed);

        // history保存（同じ日付は上書き）
        const h = safeLoad<DailyRecord[]>(LS_HISTORY_KEY) ?? [];
        const filtered = h.filter((x) => x.date !== today);
        const nextHist = [completed, ...filtered].slice(0, 60); // 最大60件
        setHistory(nextHist);
        safeSave(LS_HISTORY_KEY, nextHist);
      }
    } catch (e: any) {
      setError(e?.message ?? "通信エラー");
    } finally {
      setLoading(false);
    }
  }

  function ScorePill({ label, value }: { label: string; value: number }) {
    const v = Math.max(0, Math.min(10, Number.isFinite(value) ? value : 0));
    return (
      <div
        style={{
          border: "1px solid #111",
          borderRadius: 999,
          padding: "6px 10px",
          fontSize: 12,
          display: "inline-flex",
          gap: 8,
          alignItems: "center",
        }}
      >
        <span style={{ opacity: 0.8 }}>{label}</span>
        <b>{v}/10</b>
      </div>
    );
  }

  function openRecord(r: DailyRecord) {
    setGenre(r.genre);
    setSelected(r.news);
    setFacts(r.input.facts);
    setAssumptions(r.input.assumptions);
    setCounter(r.input.counter);
    setResult(r.result ?? null);
    setRawText(r.rawText ?? "");
    setError("");
    setNewsError("");
  }

  function clearHistory() {
    localStorage.removeItem(LS_HISTORY_KEY);
    setHistory([]);
  }

  return (
    <main style={{ maxWidth: 980, margin: "0 auto", padding: 24 }}>
      {/* ヘッダー */}
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-end" }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 4 }}>
            News Think（習慣）
          </h1>
          <p style={{ opacity: 0.8, marginTop: 0 }}>
            今日1本固定。5分で「事実→前提→反対意見」。
          </p>
        </div>

        <div style={{ textAlign: "right" }}>
          <div style={{ fontSize: 12, opacity: 0.7 }}>Streak</div>
          <div style={{ fontSize: 28, fontWeight: 900 }}>{streak}🔥</div>
          <div style={{ fontSize: 12, opacity: 0.7 }}>
            今日: {todayRecord?.completedAt ? "完了✅" : "未完了"}
          </div>
        </div>
      </div>

      {/* 今日固定の説明 */}
      <section
        style={{
          border: "1px solid #eee",
          background: "#fafafa",
          borderRadius: 12,
          padding: 12,
          marginTop: 12,
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <div style={{ fontSize: 13, opacity: 0.85 }}>
          <b>今日の固定:</b>{" "}
          {isLockedToday ? "ON（ジャンル/別ニュースはロック中）" : "準備中"}
        </div>
        <button
          onClick={resetToday}
          style={{
            padding: "8px 12px",
            borderRadius: 10,
            border: "1px solid #111",
            background: "transparent",
            cursor: "pointer",
          }}
          title="今日の固定ニュースを取り直す"
        >
          今日のニュースを変更
        </button>
      </section>

      {/* ジャンル */}
      <section style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        {(["ランダム", "社会", "経済", "スポーツ", "軽め"] as Genre[]).map((g) => (
          <button
            key={g}
            onClick={() => onGenreChange(g)}
            disabled={isLockedToday}
            style={{
              padding: "8px 12px",
              borderRadius: 999,
              border: "1px solid #111",
              background: genre === g ? "#111" : "transparent",
              color: genre === g ? "#fff" : "#111",
              cursor: isLockedToday ? "not-allowed" : "pointer",
              opacity: isLockedToday ? 0.5 : 1,
            }}
          >
            {g}
          </button>
        ))}
      </section>

      {/* ニュース */}
      <section
        style={{
          border: "1px solid #ddd",
          borderRadius: 12,
          padding: 16,
          marginTop: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, opacity: 0.7 }}>
              今日のニュース / {selected?.genre ?? "-"}
              {selected?.source ? ` / ${selected.source}` : ""}
            </div>
            <h2 style={{ margin: "6px 0 8px", fontSize: 18 }}>
              {newsLoading ? "読み込み中..." : selected?.title ?? "ニュースがありません"}
            </h2>
          </div>

          <button
            onClick={nextNews}
            disabled={newsLoading || items.length <= 1 || isLockedToday}
            style={{
              height: 38,
              padding: "8px 12px",
              borderRadius: 10,
              border: "1px solid #111",
              background: "transparent",
              cursor: newsLoading || items.length <= 1 || isLockedToday ? "not-allowed" : "pointer",
              whiteSpace: "nowrap",
              opacity: newsLoading || items.length <= 1 || isLockedToday ? 0.5 : 1,
            }}
          >
            別ニュース
          </button>
        </div>

        {newsError && (
          <p style={{ marginTop: 8, color: "crimson" }}>ニュース取得エラー: {newsError}</p>
        )}

        <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{selected?.summary ?? ""}</p>

        {selected?.link && (
          <p style={{ marginTop: 8, fontSize: 12, opacity: 0.75 }}>
            元記事:{" "}
            <a href={selected.link} target="_blank" rel="noreferrer">
              {selected.link}
            </a>
          </p>
        )}
      </section>

      {/* 入力 */}
      <section
        style={{
          border: "1px solid #ddd",
          borderRadius: 12,
          padding: 16,
          marginTop: 16,
        }}
      >
        <h3 style={{ marginTop: 0 }}>あなたの考え（3分割）</h3>
        <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 10 }}>
          短くでOK。どれか1つでも書けば送れる。入力は自動保存される。
        </div>

        <label style={{ display: "block", fontSize: 13, fontWeight: 700 }}>
          1) 事実
        </label>
        <textarea
          value={facts}
          onChange={(e) => setFacts(e.target.value)}
          rows={3}
          style={{
            width: "100%",
            padding: 10,
            borderRadius: 10,
            border: "1px solid #ccc",
            marginTop: 6,
          }}
        />

        <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginTop: 12 }}>
          2) 前提
        </label>
        <textarea
          value={assumptions}
          onChange={(e) => setAssumptions(e.target.value)}
          rows={3}
          style={{
            width: "100%",
            padding: 10,
            borderRadius: 10,
            border: "1px solid #ccc",
            marginTop: 6,
          }}
        />

        <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginTop: 12 }}>
          3) 反対意見
        </label>
        <textarea
          value={counter}
          onChange={(e) => setCounter(e.target.value)}
          rows={3}
          style={{
            width: "100%",
            padding: 10,
            borderRadius: 10,
            border: "1px solid #ccc",
            marginTop: 6,
          }}
        />

        <button
          onClick={onSubmit}
          disabled={loading || !canSubmit}
          style={{
            marginTop: 12,
            padding: "10px 14px",
            borderRadius: 10,
            border: "1px solid #111",
            background: loading || !canSubmit ? "#eee" : "#111",
            color: loading || !canSubmit ? "#666" : "#fff",
            cursor: loading || !canSubmit ? "not-allowed" : "pointer",
          }}
        >
          {loading ? "採点中..." : todayRecord?.completedAt ? "再採点する" : "GPTに採点＆完了"}
        </button>

        {error && <p style={{ marginTop: 12, color: "crimson" }}>エラー: {error}</p>}
      </section>

      {/* 結果 */}
      {(result || rawText) && (
        <section
          style={{
            border: "1px solid #ddd",
            borderRadius: 12,
            padding: 16,
            marginTop: 16,
          }}
        >
          <h3 style={{ marginTop: 0 }}>フィードバック</h3>

          {result ? (
            <>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                <ScorePill label="論理性" value={result.scores.logic} />
                <ScorePill label="具体性" value={result.scores.specificity} />
                <ScorePill label="反証力" value={result.scores.counter} />
              </div>

              <p style={{ marginTop: 0, opacity: 0.85 }}>
                <b>要約:</b> {result.summary}
              </p>

              <div style={{ display: "grid", gap: 12 }}>
                <div>
                  <b>良い点</b>
                  <ul>
                    {result.good.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <b>飛躍/曖昧さ</b>
                  <ul>
                    {result.gaps.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <b>追加で確認すべき質問</b>
                  <ul>
                    {result.questions.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <b>次の一手（5分）</b>
                  <div style={{ whiteSpace: "pre-wrap" }}>{result.next}</div>
                </div>
              </div>
            </>
          ) : (
            <pre style={{ whiteSpace: "pre-wrap", margin: 0 }}>{rawText}</pre>
          )}
        </section>
      )}

      {/* 履歴 */}
      <section
        style={{
          border: "1px solid #ddd",
          borderRadius: 12,
          padding: 16,
          marginTop: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>履歴</h3>
          <button
            onClick={clearHistory}
            style={{
              padding: "8px 12px",
              borderRadius: 10,
              border: "1px solid #111",
              background: "transparent",
              cursor: "pointer",
            }}
          >
            履歴を消す
          </button>
        </div>

        {history.length === 0 ? (
          <p style={{ opacity: 0.7, marginTop: 10 }}>まだ履歴がありません（採点すると保存される）</p>
        ) : (
          <div style={{ marginTop: 10, display: "grid", gap: 10 }}>
            {history.map((r) => (
              <button
                key={r.date}
                onClick={() => openRecord(r)}
                style={{
                  textAlign: "left",
                  padding: 12,
                  borderRadius: 12,
                  border: "1px solid #eee",
                  background: "#fff",
                  cursor: "pointer",
                }}
              >
                <div style={{ fontSize: 12, opacity: 0.7 }}>
                  {r.date} / {r.genre} {r.completedAt ? "✅" : ""}
                </div>
                <div style={{ fontWeight: 800, marginTop: 4 }}>{r.news.title}</div>
                {r.result && (
                  <div style={{ fontSize: 12, opacity: 0.8, marginTop: 6 }}>
                    スコア: 論理{r.result.scores.logic}/10 ・ 具体{r.result.scores.specificity}/10 ・ 反証{r.result.scores.counter}/10
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </section>

      <footer style={{ marginTop: 24, opacity: 0.6, fontSize: 12 }}>
        次：①「今日のニュースを自動で0時に更新」②「ログをエクスポート」③「通知」。
      </footer>
    </main>
  );
}
